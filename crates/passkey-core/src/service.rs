use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

use directories::BaseDirs;
use serde::{Deserialize, Serialize};

use crate::flash;
use crate::image::parse_firmware_image;
use crate::release::ReleaseClient;
use crate::types::{FirmwareImageInfo, ReleaseInfo};

mod backup;
mod update;

pub use update::{UpdateOptions, UpdateSafetyError};

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    backup_dir: Option<PathBuf>,
    #[serde(default)]
    external_backups: Vec<PathBuf>,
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
        let _ = fs::create_dir_all(&backup_dir);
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
        let mut preferences = read_preferences(&self.data_dir);
        preferences.backup_dir = (dir != self.data_dir.join("backups")).then_some(dir.clone());
        self.write_preferences(&preferences)?;
        Ok(dir)
    }

    fn write_preferences(&self, preferences: &Preferences) -> Result<(), crate::CoreError> {
        fs::create_dir_all(&self.data_dir)?;
        fs::write(
            self.data_dir.join("config.json"),
            serde_json::to_vec_pretty(preferences)?,
        )?;
        Ok(())
    }

    fn remember_external_backup(&self, path: &Path) -> Result<(), crate::CoreError> {
        if path.parent() == Some(self.backup_dir().as_path()) {
            return Ok(());
        }
        let mut preferences = read_preferences(&self.data_dir);
        if !preferences
            .external_backups
            .iter()
            .any(|entry| entry.as_path() == path)
        {
            preferences.external_backups.push(path.to_path_buf());
            self.write_preferences(&preferences)?;
        }
        Ok(())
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
}

fn flash_is_blank(port: &str) -> Result<bool, crate::CoreError> {
    let table = flash::read_flash_range(port, 0x8000, 0x1000)?;
    Ok(table.iter().all(|byte| *byte == 0xFF))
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
