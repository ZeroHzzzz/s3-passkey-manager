use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::ctap::CtapService;
use crate::flash::DfuSession;
use crate::image::parse_firmware_image;
use crate::plan::plan_update;
use crate::profile::BOARD;
use crate::types::{DeviceInfo, UpdateOutcome};

use super::FirmwareService;

pub struct UpdateOptions<'a> {
    pub backup: bool,
    pub backup_target: Option<&'a Path>,
    pub before: Option<&'a DeviceInfo>,
    pub expected_sha256: Option<&'a str>,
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
            expected_sha256,
        } = options;
        let image = parse_firmware_image(image_path)?;
        if let Some(expected) = expected_sha256 {
            if image.sha256 != expected {
                return Err(crate::plan::SafetyError::ImageHashMismatch {
                    expected: expected.to_string(),
                    actual: image.sha256.clone(),
                }
                .into());
            }
        }

        let mut session =
            DfuSession::open(port, espflash::connection::ResetAfterOperation::NoReset)?;
        let security = session.security_report()?;
        let layout = self.read_live_layout(&mut session)?;
        let live_partitions = layout.clone().unwrap_or_default();
        let plan = plan_update(image, live_partitions, &security, &BOARD)?;

        progress(5, "image validated".to_string());
        log(format!(
            "image {} bytes, sha256 {}",
            plan.image.size, plan.image.sha256
        ));

        let backup_info = if backup {
            match &plan.backup {
                None => {
                    log("blank flash: no partition table, skipping part0 backup".to_string());
                    progress(45, "blank flash; part0 backup skipped".to_string());
                    None
                }
                Some(range) => {
                    log(format!(
                        "backing up live part0 0x{:x}..0x{:x}",
                        range.offset,
                        u64::from(range.offset) + u64::from(range.size)
                    ));
                    progress(15, "reading part0".to_string());
                    let record = self.backup_with_layout(
                        &mut session,
                        before,
                        backup_target,
                        &plan.live_partitions,
                    )?;
                    progress(45, "part0 backup complete".to_string());
                    log(format!("backup written: {}", record.path));
                    Some(record)
                }
            }
        } else {
            None
        };

        progress(55, "writing image".to_string());
        log(format!("flashing {} at 0x0", image_path.display()));
        session.write_image(&plan.image.data)?;
        session.reset_to_flash()?;
        progress(85, "waiting for the device to re-appear".to_string());
        log("waiting for the CTAP2 HID device to re-appear".to_string());
        let after = self.wait_for_device(Duration::from_secs(25));
        if after.is_none() {
            log("warning: the device did not appear over USB HID in time".to_string());
        }
        progress(100, "update complete".to_string());

        Ok(UpdateOutcome {
            image: plan.image.to_info(None),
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
