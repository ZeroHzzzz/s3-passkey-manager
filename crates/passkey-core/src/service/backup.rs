use std::fs;
use std::path::{Path, PathBuf};

use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::flash;
use crate::image::parse_partition_table;
use crate::types::{BackupInfo, DeviceInfo};

use super::{flash_is_blank, private_dir, private_file, read_preferences, FirmwareService};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupMetadata {
    id: String,
    created_at: String,
    offset: u32,
    size: u32,
    sha256: String,
    device_serial: Option<String>,
    firmware_version: Option<String>,
    source: String,
}

impl FirmwareService {
    pub fn backup(
        &self,
        port: &str,
        before: Option<&DeviceInfo>,
        target: Option<&Path>,
    ) -> Result<BackupInfo, crate::CoreError> {
        if flash_is_blank(port)? {
            return Err(flash::FlashError::Other(
                "device flash is blank; there is no part0 to back up".into(),
            )
            .into());
        }
        let table = flash::read_flash_range(port, 0x8000, 0x1000)?;
        let partitions = parse_partition_table(&table)?;
        let part0 = partitions
            .iter()
            .find(|part| part.name == "part0")
            .ok_or_else(|| {
                flash::FlashError::Other(
                    "live partition table has no part0; refusing to guess a backup range".into(),
                )
            })?;
        let data = flash::read_flash_range(port, part0.offset, part0.size)?;
        if data.len() as u32 != part0.size {
            return Err(flash::FlashError::Other(format!(
                "part0 read size mismatch: expected {}, got {}",
                part0.size,
                data.len()
            ))
            .into());
        }
        let sha256 = hex::encode(Sha256::digest(&data));
        let created_at = Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true);

        let explicit_target = target.is_some();
        let backup_path = match target {
            Some(path) => {
                if path.exists() {
                    return Err(flash::FlashError::Other(format!(
                        "backup file already exists: {}",
                        path.display()
                    ))
                    .into());
                }
                if let Some(parent) = path.parent() {
                    fs::create_dir_all(parent)?;
                }
                path.to_path_buf()
            }
            None => {
                let backup_dir = self.backup_dir();
                fs::create_dir_all(&backup_dir)?;
                if backup_dir == self.data_dir.join("backups") {
                    private_dir(&backup_dir)?;
                }
                unique_backup_path(&backup_dir, &sha256)
            }
        };
        let id = backup_path
            .file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_else(|| "part0".to_string());
        if explicit_target {
            self.remember_external_backup(&backup_path)?;
        }
        fs::write(&backup_path, &data)?;
        private_file(&backup_path)?;

        let metadata = BackupMetadata {
            id: id.clone(),
            created_at: created_at.clone(),
            offset: part0.offset,
            size: part0.size,
            sha256: sha256.clone(),
            device_serial: before.and_then(|device| device.serial.clone()),
            firmware_version: before.map(|device| device.firmware_version.clone()),
            source: "part0".to_string(),
        };
        let metadata_path = PathBuf::from(format!("{}.json", backup_path.display()));
        fs::write(&metadata_path, serde_json::to_vec_pretty(&metadata)?)?;
        private_file(&metadata_path)?;

        Ok(BackupInfo {
            id,
            path: backup_path.to_string_lossy().to_string(),
            offset: metadata.offset,
            size: metadata.size,
            sha256,
            created_at,
            device_serial: metadata.device_serial,
            firmware_version: metadata.firmware_version,
        })
    }

    pub fn list_backups(&self) -> Result<Vec<BackupInfo>, crate::CoreError> {
        let mut sidecars: Vec<PathBuf> = Vec::new();
        if let Ok(entries) = fs::read_dir(self.backup_dir()) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|value| value.to_str()) == Some("json") {
                    sidecars.push(path);
                }
            }
        }
        for path in read_preferences(&self.data_dir).external_backups {
            let sidecar = PathBuf::from(format!("{}.json", path.display()));
            if sidecar.is_file() {
                sidecars.push(sidecar);
            }
        }

        let mut backups = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for sidecar in sidecars {
            let Some(backup) = backup_from_sidecar(&sidecar) else {
                continue;
            };
            if seen.insert(backup.path.clone()) {
                backups.push(backup);
            }
        }
        backups.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        Ok(backups)
    }

    pub fn get_backup(&self, reference: &str) -> Result<BackupInfo, crate::CoreError> {
        self.list_backups()?
            .into_iter()
            .find(|backup| backup.path == reference || backup.id == reference)
            .ok_or_else(|| {
                flash::FlashError::Other(format!("backup not found: {reference}")).into()
            })
    }

    fn verify_backup(&self, backup: &BackupInfo) -> Result<Vec<u8>, crate::CoreError> {
        let data = fs::read(&backup.path)?;
        if data.len() as u32 != backup.size {
            return Err(flash::FlashError::Other(format!(
                "backup size mismatch for {}",
                backup.path
            ))
            .into());
        }
        if hex::encode(Sha256::digest(&data)) != backup.sha256 {
            return Err(flash::FlashError::Other(format!(
                "backup sha256 mismatch for {}",
                backup.path
            ))
            .into());
        }
        Ok(data)
    }

    pub fn restore(&self, id: &str, port: &str) -> Result<Option<BackupInfo>, crate::CoreError> {
        let backup = self.get_backup(id)?;
        let data = self.verify_backup(&backup)?;
        let safety = self.backup(port, None, None)?;
        flash::write_range(port, backup.offset, &data)?;
        Ok(Some(safety))
    }
}

fn backup_from_sidecar(sidecar: &Path) -> Option<BackupInfo> {
    let bytes = fs::read(sidecar).ok()?;
    let metadata: BackupMetadata = serde_json::from_slice(&bytes).ok()?;
    let name = sidecar.file_name()?.to_str()?;
    let data_name = name.strip_suffix(".json")?;
    let data_path = sidecar.with_file_name(data_name);
    let legacy_path = sidecar.with_extension("bin");
    let backup_path = if data_path.is_file() {
        data_path
    } else if legacy_path.is_file() {
        legacy_path
    } else {
        return None;
    };
    Some(BackupInfo {
        id: metadata.id,
        path: backup_path.to_string_lossy().to_string(),
        offset: metadata.offset,
        size: metadata.size,
        sha256: metadata.sha256,
        created_at: metadata.created_at,
        device_serial: metadata.device_serial,
        firmware_version: metadata.firmware_version,
    })
}

fn unique_backup_path(dir: &Path, sha256: &str) -> PathBuf {
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let base = format!("part0-{stamp}-{}", &sha256[..8]);
    let mut path = dir.join(format!("{base}.bin"));
    let mut index = 1;
    while path.exists() {
        path = dir.join(format!("{base}-{index}.bin"));
        index += 1;
    }
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_backup_files(dir: &Path, name: &str) -> PathBuf {
        fs::create_dir_all(dir).unwrap();
        let data_path = dir.join(name);
        fs::write(&data_path, b"data").unwrap();
        let metadata = BackupMetadata {
            id: Path::new(name)
                .file_stem()
                .unwrap()
                .to_string_lossy()
                .into_owned(),
            created_at: "2026-01-01T00:00:00Z".to_string(),
            offset: 0x20_0000,
            size: 4,
            sha256: "00".to_string(),
            device_serial: None,
            firmware_version: None,
            source: "part0".to_string(),
        };
        fs::write(
            PathBuf::from(format!("{}.json", data_path.display())),
            serde_json::to_vec(&metadata).unwrap(),
        )
        .unwrap();
        data_path
    }

    #[test]
    fn lists_backups_with_custom_file_names() {
        let temp = tempfile::tempdir().unwrap();
        let data_path = write_backup_files(&temp.path().join("backups"), "custom-name.dat");

        let service = FirmwareService::with_data_dir(temp.path().to_path_buf()).unwrap();
        let backups = service.list_backups().unwrap();
        assert_eq!(backups.len(), 1);
        assert_eq!(backups[0].path, data_path.to_string_lossy());
    }

    #[test]
    fn external_backups_are_indexed_and_persisted() {
        let temp = tempfile::tempdir().unwrap();
        let service = FirmwareService::with_data_dir(temp.path().to_path_buf()).unwrap();
        let data_path = write_backup_files(&temp.path().join("elsewhere"), "chosen.dat");
        service.remember_external_backup(&data_path).unwrap();

        let listed = service.list_backups().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].path, data_path.to_string_lossy());

        let reopened = FirmwareService::with_data_dir(temp.path().to_path_buf()).unwrap();
        reopened
            .set_backup_dir(Some(temp.path().join("another")))
            .unwrap();
        let listed = reopened.list_backups().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].path, data_path.to_string_lossy());
    }

    #[test]
    fn resolves_backups_by_path_when_ids_collide() {
        let temp = tempfile::tempdir().unwrap();
        let service = FirmwareService::with_data_dir(temp.path().to_path_buf()).unwrap();
        let first = write_backup_files(&temp.path().join("one"), "same.bin");
        let second = write_backup_files(&temp.path().join("two"), "same.bin");
        service.remember_external_backup(&first).unwrap();
        service.remember_external_backup(&second).unwrap();

        assert_eq!(service.list_backups().unwrap().len(), 2);
        let resolved = service.get_backup(&second.to_string_lossy()).unwrap();
        assert_eq!(resolved.path, second.to_string_lossy());
    }

    #[test]
    fn unique_backup_path_never_overwrites() {
        let temp = tempfile::tempdir().unwrap();
        let first = unique_backup_path(temp.path(), "abcdef0123456789");
        fs::write(&first, b"one").unwrap();

        let second = unique_backup_path(temp.path(), "abcdef0123456789");
        assert_ne!(first, second);
        assert!(!second.exists());
    }
}
