use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use std::thread::sleep;
use std::time::{Duration, Instant};

use chrono::{SecondsFormat, Utc};
use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::ctap::CtapService;
use crate::flash;
use crate::image::{
    parse_firmware_image, parse_partition_table, validate_for_flash, FirmwareImage,
    DEFAULT_FLASH_SIZE,
};
use crate::release::ReleaseClient;
use crate::types::{BackupInfo, DeviceInfo, FirmwareImageInfo, ReleaseInfo, UpdateOutcome};

#[derive(Debug)]
pub struct UpdateSafetyError {
    pub errors: Vec<String>,
}

impl fmt::Display for UpdateSafetyError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.errors.join("; "))
    }
}

impl std::error::Error for UpdateSafetyError {}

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

pub struct UpdateOptions<'a> {
    pub backup: bool,
    pub backup_target: Option<&'a Path>,
    pub before: Option<&'a DeviceInfo>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    backup_dir: Option<PathBuf>,
}

pub struct FirmwareService {
    releases: ReleaseClient,
    data_dir: PathBuf,
    backup_dir: RwLock<PathBuf>,
    firmware_dir: PathBuf,
}

impl FirmwareService {
    pub fn new() -> Result<Self, crate::CoreError> {
        Self::with_data_dir(default_data_dir())
    }

    fn with_data_dir(data_dir: PathBuf) -> Result<Self, crate::CoreError> {
        let preferences = read_preferences(&data_dir);
        let backup_dir = preferences
            .backup_dir
            .unwrap_or_else(|| data_dir.join("backups"));
        let firmware_dir = data_dir.join("firmware");
        Ok(Self {
            releases: ReleaseClient::new()?,
            data_dir,
            backup_dir: RwLock::new(backup_dir),
            firmware_dir,
        })
    }

    pub fn backup_dir(&self) -> PathBuf {
        self.backup_dir
            .read()
            .map(|dir| dir.clone())
            .unwrap_or_else(|_| self.data_dir.join("backups"))
    }

    pub fn set_backup_dir(&self, dir: Option<PathBuf>) -> Result<PathBuf, crate::CoreError> {
        let dir = dir.unwrap_or_else(|| self.data_dir.join("backups"));
        fs::create_dir_all(&dir)?;
        if let Ok(mut current) = self.backup_dir.write() {
            *current = dir.clone();
        }
        let preferences = Preferences {
            backup_dir: (dir != self.data_dir.join("backups")).then_some(dir.clone()),
        };
        fs::create_dir_all(&self.data_dir)?;
        fs::write(
            self.data_dir.join("config.json"),
            serde_json::to_vec_pretty(&preferences)?,
        )?;
        Ok(dir)
    }

    pub async fn latest_release(&self) -> Result<ReleaseInfo, crate::CoreError> {
        Ok(self.releases.latest().await?)
    }

    pub async fn download_latest(
        &self,
    ) -> Result<(ReleaseInfo, FirmwareImageInfo), crate::CoreError> {
        let release = self.releases.latest().await?;
        let downloaded = self
            .releases
            .download(&release.asset, &self.firmware_dir)
            .await?;
        let image = parse_firmware_image(&downloaded.path)?;
        Ok((release.clone(), image.to_info(Some(release.tag))))
    }

    pub fn inspect(&self, path: impl AsRef<Path>) -> Result<FirmwareImageInfo, crate::CoreError> {
        Ok(parse_firmware_image(path)?.to_info(None))
    }

    pub fn backup(
        &self,
        port: &str,
        before: Option<&DeviceInfo>,
        target: Option<&Path>,
    ) -> Result<BackupInfo, crate::CoreError> {
        if Self::flash_is_blank(port)? {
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
        let metadata_path = backup_path.with_extension("json");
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
        let mut backups = Vec::new();
        let Ok(entries) = fs::read_dir(self.backup_dir()) else {
            return Ok(backups);
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("json") {
                continue;
            }
            let Ok(bytes) = fs::read(&path) else {
                continue;
            };
            let Ok(metadata) = serde_json::from_slice::<BackupMetadata>(&bytes) else {
                continue;
            };
            let backup_path = path.with_extension("bin");
            if !backup_path.is_file() {
                continue;
            }
            backups.push(BackupInfo {
                id: metadata.id,
                path: backup_path.to_string_lossy().to_string(),
                offset: metadata.offset,
                size: metadata.size,
                sha256: metadata.sha256,
                created_at: metadata.created_at,
                device_serial: metadata.device_serial,
                firmware_version: metadata.firmware_version,
            });
        }
        backups.sort_by(|left, right| right.created_at.cmp(&left.created_at));
        Ok(backups)
    }

    pub fn get_backup(&self, id: &str) -> Result<BackupInfo, crate::CoreError> {
        self.list_backups()?
            .into_iter()
            .find(|backup| backup.id == id)
            .ok_or_else(|| flash::FlashError::Other(format!("backup not found: {id}")).into())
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

    pub fn update<F, G>(
        &self,
        image_path: &Path,
        port: &str,
        options: UpdateOptions<'_>,
        mut log: F,
        mut progress: G,
    ) -> Result<UpdateOutcome, crate::CoreError>
    where
        F: FnMut(String),
        G: FnMut(u8, String),
    {
        let UpdateOptions {
            backup,
            backup_target,
            before,
        } = options;
        let image: FirmwareImage = parse_firmware_image(image_path)?;
        let errors = validate_for_flash(&image, DEFAULT_FLASH_SIZE);
        if !errors.is_empty() {
            return Err(UpdateSafetyError { errors }.into());
        }
        progress(5, "镜像校验通过".to_string());
        log(format!(
            "image {} bytes, sha256 {}",
            image.size, image.sha256
        ));

        let security = flash::security_report(port)?;
        if security.secure_boot || security.flash_encryption {
            return Err(UpdateSafetyError {
                errors: vec![format!(
                    "target security state: Secure Boot={}, Flash Encryption={}; refusing to \
                     flash an unsigned image",
                    security.secure_boot, security.flash_encryption
                )],
            }
            .into());
        }

        let backup_info = if backup {
            progress(15, "读取 part0".to_string());
            if Self::flash_is_blank(port)? {
                log("blank flash: no partition table, skipping part0 backup".to_string());
                progress(45, "空片，跳过 part0 备份".to_string());
                None
            } else {
                log("backing up part0 before flashing".to_string());
                let record = self.backup(port, before, backup_target)?;
                progress(45, "part0 备份完成".to_string());
                log(format!("backup written: {}", record.path));
                Some(record)
            }
        } else {
            None
        };

        progress(55, "写入镜像".to_string());
        log(format!("flashing {} at 0x0", image_path.display()));
        flash::write_image(port, image_path)?;
        progress(85, "等待设备重新连接".to_string());
        log("waiting for the CTAP2 HID device to re-appear".to_string());
        let after = self.wait_for_device(Duration::from_secs(25));
        if after.is_none() {
            log("warning: the device did not appear over USB HID in time".to_string());
        }
        progress(100, "更新完成".to_string());

        Ok(UpdateOutcome {
            image: image.to_info(None),
            port: port.to_string(),
            backup: backup_info,
            before: before.cloned(),
            after,
        })
    }

    fn flash_is_blank(port: &str) -> Result<bool, crate::CoreError> {
        let table = flash::read_flash_range(port, 0x8000, 0x1000)?;
        Ok(table.iter().all(|byte| *byte == 0xFF))
    }

    fn wait_for_device(&self, timeout: Duration) -> Option<DeviceInfo> {
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline {
            if let Ok(Some(info)) = CtapService::device_info() {
                return Some(info);
            }
            sleep(Duration::from_millis(500));
        }
        None
    }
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

fn read_preferences(data_dir: &Path) -> Preferences {
    fs::read(data_dir.join("config.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn default_data_dir() -> PathBuf {
    BaseDirs::new()
        .map(|dirs| dirs.data_dir().join("passkey-manager"))
        .unwrap_or_else(|| PathBuf::from("passkey-manager-data"))
}

#[cfg(unix)]
fn private_file(path: &Path) -> Result<(), std::io::Error> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600))
}

#[cfg(not(unix))]
fn private_file(_: &Path) -> Result<(), std::io::Error> {
    Ok(())
}

#[cfg(unix)]
fn private_dir(path: &Path) -> Result<(), std::io::Error> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o700))
}

#[cfg(not(unix))]
fn private_dir(_: &Path) -> Result<(), std::io::Error> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unique_backup_path_never_overwrites() {
        let temp = tempfile::tempdir().unwrap();
        let first = unique_backup_path(temp.path(), "abcdef0123456789");
        fs::write(&first, b"one").unwrap();

        let second = unique_backup_path(temp.path(), "abcdef0123456789");
        assert_ne!(first, second);
        assert!(!second.exists());
    }

    #[test]
    fn backup_dir_defaults_persists_and_resets() {
        let temp = tempfile::tempdir().unwrap();
        let data_dir = temp.path().to_path_buf();
        let default_dir = data_dir.join("backups");

        let service = FirmwareService::with_data_dir(data_dir.clone()).unwrap();
        assert_eq!(service.backup_dir(), default_dir);

        let custom = temp.path().join("custom");
        service.set_backup_dir(Some(custom.clone())).unwrap();
        assert_eq!(service.backup_dir(), custom);

        let reopened = FirmwareService::with_data_dir(data_dir.clone()).unwrap();
        assert_eq!(reopened.backup_dir(), custom);

        reopened.set_backup_dir(None).unwrap();
        assert_eq!(reopened.backup_dir(), default_dir);
        let reset = FirmwareService::with_data_dir(data_dir).unwrap();
        assert_eq!(reset.backup_dir(), default_dir);
    }
}
