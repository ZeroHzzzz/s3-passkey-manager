use std::fmt;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::ctap::CtapService;
use crate::flash;
use crate::image::{parse_firmware_image, validate_for_flash, FirmwareImage, DEFAULT_FLASH_SIZE};
use crate::types::{DeviceInfo, UpdateOutcome};

use super::{flash_is_blank, FirmwareService};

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

pub struct UpdateOptions<'a> {
    pub backup: bool,
    pub backup_target: Option<&'a Path>,
    pub before: Option<&'a DeviceInfo>,
}

impl FirmwareService {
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
            if flash_is_blank(port)? {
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
