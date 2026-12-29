use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use directories::BaseDirs;
use serde::{Deserialize, Serialize};

use crate::image::parse_firmware_image;
use crate::release::ReleaseClient;
use crate::types::{FirmwareImageInfo, ReleaseInfo};

mod backup;
mod update;

pub use update::UpdateOptions;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    #[serde(default)]
    schema_version: u32,
    backup_dir: Option<PathBuf>,
    #[serde(default)]
    external_backups: Vec<PathBuf>,
}

pub struct PreferencesStore {
    data_dir: PathBuf,
    config_path: PathBuf,
    inner: Mutex<Preferences>,
}

impl PreferencesStore {
    pub fn load(data_dir: PathBuf) -> Result<Self, crate::CoreError> {
        fs::create_dir_all(&data_dir)?;
        private_dir(&data_dir)?;
        let config_path = data_dir.join("config.json");
        let preferences = match fs::read(&config_path) {
            Ok(bytes) => match serde_json::from_slice::<Preferences>(&bytes) {
                Ok(preferences) => preferences,
                Err(error) => {
                    let corrupt = data_dir.join(format!(
                        "config.corrupt-{}.json",
                        std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|duration| duration.as_secs())
                            .unwrap_or_default()
                    ));
                    let _ = fs::rename(&config_path, &corrupt);
                    return Err(crate::CoreError::Preferences(format!(
                        "config.json is invalid ({error}); moved to {}",
                        corrupt.display()
                    )));
                }
            },
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Preferences::default(),
            Err(error) => return Err(error.into()),
        };
        Ok(Self {
            data_dir,
            config_path,
            inner: Mutex::new(preferences),
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Preferences> {
        self.inner
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn backup_dir(&self) -> PathBuf {
        self.lock()
            .backup_dir
            .clone()
            .unwrap_or_else(|| self.data_dir.join("backups"))
    }

    pub fn set_backup_dir(&self, dir: Option<PathBuf>) -> Result<PathBuf, crate::CoreError> {
        let dir = dir.unwrap_or_else(|| self.data_dir.join("backups"));
        fs::create_dir_all(&dir)?;
        let mut next = self.lock().clone();
        next.schema_version = 1;
        next.backup_dir = (dir != self.data_dir.join("backups")).then_some(dir.clone());
        self.save(&next)?;
        *self.lock() = next;
        Ok(dir)
    }

    pub fn remember_external_backup(&self, path: &Path) -> Result<(), crate::CoreError> {
        if path.parent() == Some(self.backup_dir().as_path()) {
            return Ok(());
        }
        let mut next = self.lock().clone();
        if next.external_backups.iter().any(|entry| entry == path) {
            return Ok(());
        }
        next.schema_version = 1;
        next.external_backups.push(path.to_path_buf());
        self.save(&next)?;
        *self.lock() = next;
        Ok(())
    }

    pub fn external_backups(&self) -> Vec<PathBuf> {
        self.lock().external_backups.clone()
    }

    pub fn prune_external_backups(
        &self,
        keep: impl Fn(&Path) -> bool,
    ) -> Result<(), crate::CoreError> {
        let mut next = self.lock().clone();
        let before = next.external_backups.len();
        next.external_backups.retain(|path| keep(path));
        if next.external_backups.len() == before {
            return Ok(());
        }
        self.save(&next)?;
        *self.lock() = next;
        Ok(())
    }

    fn save(&self, preferences: &Preferences) -> Result<(), crate::CoreError> {
        fs::create_dir_all(&self.data_dir)?;
        let mut temp = tempfile::NamedTempFile::new_in(&self.data_dir)?;
        temp.write_all(&serde_json::to_vec_pretty(preferences)?)?;
        temp.as_file().sync_all()?;
        private_file(temp.path())?;
        temp.persist(&self.config_path)
            .map_err(|error| crate::CoreError::Io(error.error))?;
        private_file(&self.config_path)?;
        Ok(())
    }
}

pub struct FirmwareService {
    releases: ReleaseClient,
    preferences: PreferencesStore,
    firmware_dir: PathBuf,
}

impl FirmwareService {
    pub fn new() -> Result<Self, crate::CoreError> {
        Self::with_data_dir(default_data_dir())
    }

    pub fn with_data_dir(data_dir: PathBuf) -> Result<Self, crate::CoreError> {
        let preferences = PreferencesStore::load(data_dir.clone())?;
        let backup_dir = preferences.backup_dir();
        fs::create_dir_all(&backup_dir)?;
        if backup_dir == data_dir.join("backups") {
            private_dir(&backup_dir)?;
        }
        let firmware_dir = data_dir.join("firmware");
        fs::create_dir_all(&firmware_dir)?;
        Ok(Self {
            releases: ReleaseClient::new()?,
            preferences,
            firmware_dir,
        })
    }

    pub fn data_dir(&self) -> &Path {
        self.preferences.data_dir()
    }

    pub fn backup_dir(&self) -> PathBuf {
        self.preferences.backup_dir()
    }

    pub fn set_backup_dir(&self, dir: Option<PathBuf>) -> Result<PathBuf, crate::CoreError> {
        self.preferences.set_backup_dir(dir)
    }

    pub fn remember_external_backup(&self, path: &Path) -> Result<(), crate::CoreError> {
        self.preferences.remember_external_backup(path)
    }

    pub(crate) fn external_backups(&self) -> Vec<PathBuf> {
        self.preferences.external_backups()
    }

    pub(crate) fn prune_external_backups(
        &self,
        keep: impl Fn(&Path) -> bool,
    ) -> Result<(), crate::CoreError> {
        self.preferences.prune_external_backups(keep)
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

pub fn default_data_dir() -> PathBuf {
    BaseDirs::new()
        .map(|dirs| dirs.data_dir().join("passkey-manager"))
        .unwrap_or_else(|| PathBuf::from("passkey-manager-data"))
}

#[cfg(unix)]
pub(crate) fn private_file(path: &Path) -> Result<(), std::io::Error> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600))
}

#[cfg(not(unix))]
pub(crate) fn private_file(_: &Path) -> Result<(), std::io::Error> {
    Ok(())
}

#[cfg(unix)]
pub(crate) fn private_dir(path: &Path) -> Result<(), std::io::Error> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o700))
}

#[cfg(not(unix))]
pub(crate) fn private_dir(_: &Path) -> Result<(), std::io::Error> {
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

    #[test]
    fn invalid_config_is_preserved_and_reported() {
        let temp = tempfile::tempdir().unwrap();
        let config = temp.path().join("config.json");
        fs::write(&config, b"{not json").unwrap();

        let error = match FirmwareService::with_data_dir(temp.path().to_path_buf()) {
            Ok(_) => panic!("invalid config must fail to load"),
            Err(error) => error,
        };
        assert!(error.to_string().contains("config.json is invalid"));
        assert!(!config.exists());
        let preserved = fs::read_dir(temp.path()).unwrap().flatten().any(|entry| {
            entry
                .file_name()
                .to_string_lossy()
                .starts_with("config.corrupt-")
        });
        assert!(preserved);
    }
}
