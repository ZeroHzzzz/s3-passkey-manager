use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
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

pub struct FirmwareService {
    releases: ReleaseClient,
    backup_dir: PathBuf,
    firmware_dir: PathBuf,
}

impl FirmwareService {
    pub fn new() -> Result<Self, crate::CoreError> {
        let data_dir = default_data_dir();
        Ok(Self {
            releases: ReleaseClient::new()?,
            backup_dir: data_dir.join("backups"),
            firmware_dir: data_dir.join("firmware"),
        })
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
    ) -> Result<BackupInfo, crate::CoreError> {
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
        let stamp = Utc::now().format("%Y%m%d-%H%M%S");
        let id = format!("part0-{stamp}-{}", &sha256[..8]);

        fs::create_dir_all(&self.backup_dir)?;
        private_dir(&self.backup_dir)?;
        let backup_path = self.backup_dir.join(format!("{id}.bin"));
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
        let Ok(entries) = fs::read_dir(&self.backup_dir) else {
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
        let safety = self.backup(port, None)?;
        flash::write_range(port, backup.offset, &data)?;
        Ok(Some(safety))
    }

    pub fn update<F, G>(
        &self,
        image_path: &Path,
        port: &str,
        backup: bool,
        before: Option<&DeviceInfo>,
        mut log: F,
        mut progress: G,
    ) -> Result<UpdateOutcome, crate::CoreError>
    where
        F: FnMut(String),
        G: FnMut(u8, String),
    {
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
            log("backing up part0 before flashing".to_string());
            let record = self.backup(port, before)?;
            progress(45, "part0 备份完成".to_string());
            log(format!("backup written: {}", record.path));
            Some(record)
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
