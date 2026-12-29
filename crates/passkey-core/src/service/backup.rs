use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::flash::{DfuSession, FlashError};
use crate::image::parse_partition_table;
use crate::plan::{plan_restore, SafetyError};
use crate::profile::BOARD;
use crate::types::{BackupInfo, DeviceInfo, PartitionInfo};

use super::{private_dir, private_file, FirmwareService};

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
}

impl FirmwareService {
    pub fn read_live_layout(
        &self,
        session: &mut DfuSession,
    ) -> Result<Option<Vec<PartitionInfo>>, crate::CoreError> {
        let table = session.read(
            BOARD.partition_table_offset,
            BOARD.partition_table_sector_size,
        )?;
        if table.iter().all(|byte| *byte == 0xFF) {
            return Ok(None);
        }
        Ok(Some(parse_partition_table(&table)?))
    }

    pub fn backup(
        &self,
        port: &str,
        before: Option<&DeviceInfo>,
        target: Option<&Path>,
    ) -> Result<BackupInfo, crate::CoreError> {
        let mut session =
            DfuSession::open(port, espflash::connection::ResetAfterOperation::NoReset)?;
        let layout = self.read_live_layout(&mut session)?.ok_or_else(|| {
            FlashError::Other("device flash is blank; there is no part0 to back up".into())
        })?;
        self.backup_with_layout(&mut session, before, target, &layout)
    }

    pub fn backup_with_layout(
        &self,
        session: &mut DfuSession,
        before: Option<&DeviceInfo>,
        target: Option<&Path>,
        layout: &[PartitionInfo],
    ) -> Result<BackupInfo, crate::CoreError> {
        let part0 = layout
            .iter()
            .find(|part| part.name == BOARD.credential_partition)
            .ok_or_else(|| {
                FlashError::Other(
                    "live partition table has no part0; refusing to guess a backup range".into(),
                )
            })?;
        if part0.end() > u64::from(BOARD.flash_size) {
            return Err(SafetyError::PartitionTableInvalid(format!(
                "live part0 ends at 0x{:x}, beyond the {}-byte flash",
                part0.end(),
                BOARD.flash_size
            ))
            .into());
        }

        let data = session.read(part0.offset, part0.size)?;
        if data.len() as u32 != part0.size {
            return Err(FlashError::Other(format!(
                "part0 read size mismatch: expected {}, got {}",
                part0.size,
                data.len()
            ))
            .into());
        }
        let sha256 = hex::encode(Sha256::digest(&data));
        let created_at = Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true);

        let (backup_path, mut file) = match target {
            Some(path) => {
                if let Some(parent) = path.parent() {
                    fs::create_dir_all(parent)?;
                }
                let file = create_new_file(path)?;
                (path.to_path_buf(), file)
            }
            None => {
                let backup_dir = self.backup_dir();
                fs::create_dir_all(&backup_dir)?;
                if backup_dir == self.data_dir().join("backups") {
                    private_dir(&backup_dir)?;
                }
                create_unique_backup(&backup_dir, &sha256)?
            }
        };
        file.write_all(&data)?;
        file.sync_all()?;
        drop(file);
        private_file(&backup_path)?;

        let id = backup_path
            .file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_else(|| "part0".to_string());
        let metadata = BackupMetadata {
            id: id.clone(),
            created_at: created_at.clone(),
            offset: part0.offset,
            size: part0.size,
            sha256: sha256.clone(),
            device_serial: before.and_then(|device| device.serial.clone()),
            firmware_version: before.map(|device| device.firmware_version.clone()),
        };
        let metadata_path = sidecar_path(&backup_path);
        let mut metadata_file = create_new_file(&metadata_path)?;
        metadata_file.write_all(&serde_json::to_vec_pretty(&metadata)?)?;
        metadata_file.sync_all()?;
        drop(metadata_file);
        private_file(&metadata_path)?;

        if target.is_some() {
            self.remember_external_backup(&backup_path)?;
        }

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
        let external = self.external_backups();
        for path in &external {
            let sidecar = sidecar_path(path);
            if sidecar.is_file() {
                sidecars.push(sidecar);
            }
        }
        self.prune_external_backups(|path| path.is_file() && sidecar_path(path).is_file())?;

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
        let backups = self.list_backups()?;
        if let Some(backup) = backups.iter().find(|backup| backup.path == reference) {
            return Ok(backup.clone());
        }
        let matches: Vec<&BackupInfo> = backups
            .iter()
            .filter(|backup| backup.id == reference)
            .collect();
        match matches.as_slice() {
            [backup] => Ok((*backup).clone()),
            [] => Err(FlashError::Other(format!("backup not found: {reference}")).into()),
            _ => Err(FlashError::Other(format!(
                "backup id is ambiguous; use the full path: {reference}"
            ))
            .into()),
        }
    }

    pub fn restore(
        &self,
        id: &str,
        port: &str,
        live_device: Option<&DeviceInfo>,
    ) -> Result<Option<BackupInfo>, crate::CoreError> {
        let backup = self.get_backup(id)?;
        let data: Arc<[u8]> = fs::read(&backup.path)?.into();
        let mut session =
            DfuSession::open(port, espflash::connection::ResetAfterOperation::NoReset)?;
        let layout = self
            .read_live_layout(&mut session)?
            .ok_or(SafetyError::LiveLayoutMissing)?;
        let plan = plan_restore(backup, data, &layout, live_device, &BOARD)?;
        let safety = self.backup_with_layout(&mut session, live_device, None, &layout)?;
        session.write(plan.live_offset, &plan.data)?;
        let readback = session.read(plan.live_offset, plan.live_size)?;
        if hex::encode(Sha256::digest(&readback)) != plan.backup.sha256 {
            return Err(SafetyError::RestoreReadbackMismatch.into());
        }
        session.reset_to_flash()?;
        Ok(Some(safety))
    }
}

fn create_new_file(path: &Path) -> Result<File, crate::CoreError> {
    let file = OpenOptions::new().write(true).create_new(true).open(path)?;
    private_file(path)?;
    Ok(file)
}

fn create_unique_backup(dir: &Path, sha256: &str) -> Result<(PathBuf, File), crate::CoreError> {
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let base = format!("part0-{stamp}-{}", &sha256[..8]);
    let mut index = 1;
    loop {
        let name = if index == 1 {
            format!("{base}.bin")
        } else {
            format!("{base}-{index}.bin")
        };
        let path = dir.join(name);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => {
                private_file(&path)?;
                return Ok((path, file));
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                index += 1;
            }
            Err(error) => return Err(error.into()),
        }
    }
}

fn sidecar_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(".json");
    PathBuf::from(name)
}

fn backup_from_sidecar(sidecar: &Path) -> Option<BackupInfo> {
    let bytes = fs::read(sidecar).ok()?;
    let metadata: BackupMetadata = serde_json::from_slice(&bytes).ok()?;
    let name = sidecar.file_name()?.to_str()?;
    let data_name = name.strip_suffix(".json")?;
    let data_path = sidecar.with_file_name(data_name);
    if !data_path.is_file() {
        return None;
    }
    Some(BackupInfo {
        id: metadata.id,
        path: data_path.to_string_lossy().to_string(),
        offset: metadata.offset,
        size: metadata.size,
        sha256: metadata.sha256,
        created_at: metadata.created_at,
        device_serial: metadata.device_serial,
        firmware_version: metadata.firmware_version,
    })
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
        };
        fs::write(
            sidecar_path(&data_path),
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
        assert!(service.get_backup("same").is_err());
    }

    #[test]
    fn unique_backup_path_never_overwrites() {
        let temp = tempfile::tempdir().unwrap();
        let (first, file) = create_unique_backup(temp.path(), "abcdef0123456789").unwrap();
        drop(file);
        let (second, file) = create_unique_backup(temp.path(), "abcdef0123456789").unwrap();
        drop(file);
        assert_ne!(first, second);
        assert!(first.exists());
    }

    #[test]
    fn sidecar_path_appends_json_without_losing_unicode() {
        let path = Path::new("/tmp/备份 文件.bin");
        assert_eq!(sidecar_path(path), Path::new("/tmp/备份 文件.bin.json"));
    }
}
