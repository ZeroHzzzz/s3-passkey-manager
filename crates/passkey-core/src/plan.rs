use std::fmt;
use std::sync::Arc;

use sha2::{Digest, Sha256};

use crate::flash::SecurityReport;
use crate::image::{validate_for_flash, FirmwareImage};
use crate::profile::BoardProfile;
use crate::types::{BackupInfo, DeviceInfo, PartitionInfo};

/// Safety violations are stable, machine-readable codes plus a developer
/// message. The UI localizes `code`; it never parses the message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SafetyError {
    NoAppPartition,
    NoCredentialPartition,
    CredentialPartitionMoved {
        live_offset: u32,
        live_size: u32,
        image_offset: u32,
        image_size: u32,
    },
    ImageOverlapsCredentials {
        image_end: u64,
        part0_offset: u32,
    },
    ImageOutsideAppPartition {
        image_end: u64,
        app_offset: u32,
        app_end: u64,
    },
    ImageTooLarge {
        image_size: u64,
        flash_size: u32,
    },
    ImageDeclaresLargerFlash {
        image_flash_size: u32,
        target_flash_size: u32,
    },
    PartitionTableInvalid(String),
    SecureBootEnabled,
    FlashEncryptionEnabled,
    RestorePartitionMismatch {
        backup_offset: u32,
        backup_size: u32,
        live_offset: u32,
        live_size: u32,
    },
    RestoreSizeMismatch {
        expected: u32,
        actual: usize,
    },
    RestoreHashMismatch,
    RestoreSerialMismatch {
        backup_serial: String,
        live_serial: String,
    },
    RestoreReadbackMismatch,
    LiveLayoutMissing,
    ImageHashMismatch {
        expected: String,
        actual: String,
    },
}

impl SafetyError {
    pub fn code(&self) -> &'static str {
        match self {
            SafetyError::NoAppPartition => "image_no_app_partition",
            SafetyError::NoCredentialPartition => "image_no_part0",
            SafetyError::CredentialPartitionMoved { .. } => "image_part0_moved",
            SafetyError::ImageOverlapsCredentials { .. } => "image_overlaps_part0",
            SafetyError::ImageOutsideAppPartition { .. } => "image_outside_app",
            SafetyError::ImageTooLarge { .. } => "image_too_large",
            SafetyError::ImageDeclaresLargerFlash { .. } => "image_flash_too_large",
            SafetyError::PartitionTableInvalid(_) => "partition_table_invalid",
            SafetyError::SecureBootEnabled => "secure_boot_enabled",
            SafetyError::FlashEncryptionEnabled => "flash_encryption_enabled",
            SafetyError::RestorePartitionMismatch { .. } => "restore_partition_mismatch",
            SafetyError::RestoreSizeMismatch { .. } => "restore_size_mismatch",
            SafetyError::RestoreHashMismatch => "restore_hash_mismatch",
            SafetyError::RestoreSerialMismatch { .. } => "restore_serial_mismatch",
            SafetyError::RestoreReadbackMismatch => "restore_readback_mismatch",
            SafetyError::LiveLayoutMissing => "live_layout_missing",
            SafetyError::ImageHashMismatch { .. } => "image_hash_mismatch",
        }
    }
}

impl fmt::Display for SafetyError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SafetyError::NoAppPartition => {
                write!(formatter, "image has no factory app partition")
            }
            SafetyError::NoCredentialPartition => {
                write!(formatter, "image has no part0 partition")
            }
            SafetyError::CredentialPartitionMoved {
                live_offset,
                live_size,
                image_offset,
                image_size,
            } => write!(
                formatter,
                "part0 moved: live 0x{live_offset:x} size 0x{live_size:x}, image 0x{image_offset:x} size 0x{image_size:x}; refusing to strand resident credentials"
            ),
            SafetyError::ImageOverlapsCredentials {
                image_end,
                part0_offset,
            } => write!(
                formatter,
                "image ends at 0x{image_end:x}, overlapping part0 at 0x{part0_offset:x}"
            ),
            SafetyError::ImageOutsideAppPartition {
                image_end,
                app_offset,
                app_end,
            } => write!(
                formatter,
                "image ends at 0x{image_end:x}, outside app partition 0x{app_offset:x}..0x{app_end:x}"
            ),
            SafetyError::ImageTooLarge {
                image_size,
                flash_size,
            } => write!(
                formatter,
                "image is {image_size} bytes, larger than the {flash_size}-byte flash"
            ),
            SafetyError::ImageDeclaresLargerFlash {
                image_flash_size,
                target_flash_size,
            } => write!(
                formatter,
                "image declares {image_flash_size} bytes of flash but the target has {target_flash_size}"
            ),
            SafetyError::PartitionTableInvalid(reason) => {
                write!(formatter, "invalid partition table: {reason}")
            }
            SafetyError::SecureBootEnabled => {
                write!(formatter, "target has Secure Boot enabled; unsigned image refused")
            }
            SafetyError::FlashEncryptionEnabled => {
                write!(
                    formatter,
                    "target has Flash Encryption enabled; plaintext image refused"
                )
            }
            SafetyError::RestorePartitionMismatch {
                backup_offset,
                backup_size,
                live_offset,
                live_size,
            } => write!(
                formatter,
                "backup is for part0 0x{backup_offset:x}..0x{:x}, but the live device has 0x{live_offset:x}..0x{:x}",
                u64::from(*backup_offset) + u64::from(*backup_size),
                u64::from(*live_offset) + u64::from(*live_size)
            ),
            SafetyError::RestoreSizeMismatch { expected, actual } => write!(
                formatter,
                "backup size mismatch: expected {expected} bytes, got {actual}"
            ),
            SafetyError::RestoreHashMismatch => {
                write!(formatter, "backup sha256 does not match its metadata")
            }
            SafetyError::RestoreSerialMismatch {
                backup_serial,
                live_serial,
            } => write!(
                formatter,
                "backup belongs to device {backup_serial}, but the connected device is {live_serial}"
            ),
            SafetyError::RestoreReadbackMismatch => {
                write!(formatter, "flash read-back does not match the backup")
            }
            SafetyError::LiveLayoutMissing => {
                write!(formatter, "live device has no valid partition table")
            }
            SafetyError::ImageHashMismatch { expected, actual } => write!(
                formatter,
                "firmware image changed after confirmation: expected {expected}, got {actual}"
            ),
        }
    }
}

impl std::error::Error for SafetyError {}

#[derive(Debug, Clone)]
pub struct PartitionRange {
    pub offset: u32,
    pub size: u32,
}

#[derive(Debug, Clone)]
pub struct UpdatePlan {
    pub image: FirmwareImage,
    /// `None` means the flash is blank and there is no part0 to preserve.
    pub backup: Option<PartitionRange>,
    pub live_partitions: Vec<PartitionInfo>,
}

#[derive(Debug)]
pub struct RestorePlan {
    pub backup: BackupInfo,
    pub data: Arc<[u8]>,
    pub live_offset: u32,
    pub live_size: u32,
}

pub fn plan_update(
    image: FirmwareImage,
    live_partitions: Vec<PartitionInfo>,
    security: &SecurityReport,
    profile: &BoardProfile,
) -> Result<UpdatePlan, SafetyError> {
    if security.secure_boot {
        return Err(SafetyError::SecureBootEnabled);
    }
    if security.flash_encryption {
        return Err(SafetyError::FlashEncryptionEnabled);
    }

    validate_for_flash(&image, profile.flash_size)?;

    let image_part0 = image
        .credential_partition()
        .ok_or(SafetyError::NoCredentialPartition)?;
    let backup = if live_partitions.is_empty() {
        None
    } else {
        let live_part0 = find_part0(&live_partitions, profile.credential_partition)?;
        if live_part0.offset != image_part0.offset || live_part0.size != image_part0.size {
            return Err(SafetyError::CredentialPartitionMoved {
                live_offset: live_part0.offset,
                live_size: live_part0.size,
                image_offset: image_part0.offset,
                image_size: image_part0.size,
            });
        }
        Some(PartitionRange {
            offset: live_part0.offset,
            size: live_part0.size,
        })
    };

    Ok(UpdatePlan {
        image,
        backup,
        live_partitions,
    })
}

pub fn plan_restore(
    backup: BackupInfo,
    data: Arc<[u8]>,
    live_partitions: &[PartitionInfo],
    live_device: Option<&DeviceInfo>,
    profile: &BoardProfile,
) -> Result<RestorePlan, SafetyError> {
    if live_partitions.is_empty() {
        return Err(SafetyError::LiveLayoutMissing);
    }
    let live_part0 = find_part0(live_partitions, profile.credential_partition)?;

    if data.len() as u32 != backup.size {
        return Err(SafetyError::RestoreSizeMismatch {
            expected: backup.size,
            actual: data.len(),
        });
    }
    let digest = hex::encode(Sha256::digest(&data));
    if digest != backup.sha256 {
        return Err(SafetyError::RestoreHashMismatch);
    }
    if live_part0.offset != backup.offset || live_part0.size != backup.size {
        return Err(SafetyError::RestorePartitionMismatch {
            backup_offset: backup.offset,
            backup_size: backup.size,
            live_offset: live_part0.offset,
            live_size: live_part0.size,
        });
    }
    if live_part0.end() > u64::from(profile.flash_size) {
        return Err(SafetyError::PartitionTableInvalid(format!(
            "live part0 ends at 0x{:x}, beyond the {}-byte flash",
            live_part0.end(),
            profile.flash_size
        )));
    }

    if let (Some(backup_serial), Some(device)) = (&backup.device_serial, live_device) {
        if let Some(live_serial) = &device.serial {
            if backup_serial != live_serial {
                return Err(SafetyError::RestoreSerialMismatch {
                    backup_serial: backup_serial.clone(),
                    live_serial: live_serial.clone(),
                });
            }
        }
    }

    Ok(RestorePlan {
        backup,
        data,
        live_offset: live_part0.offset,
        live_size: live_part0.size,
    })
}

fn find_part0<'a>(
    partitions: &'a [PartitionInfo],
    name: &str,
) -> Result<&'a PartitionInfo, SafetyError> {
    partitions
        .iter()
        .find(|part| part.name == name)
        .ok_or(SafetyError::NoCredentialPartition)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::image::{parse_firmware_image, PARTITION_MAGIC};
    use std::fs;

    fn entry(name: &str, part_type: u8, subtype: u8, offset: u32, size: u32) -> [u8; 32] {
        let mut bytes = [0u8; 32];
        bytes[..2].copy_from_slice(&PARTITION_MAGIC);
        bytes[2] = part_type;
        bytes[3] = subtype;
        bytes[4..8].copy_from_slice(&offset.to_le_bytes());
        bytes[8..12].copy_from_slice(&size.to_le_bytes());
        bytes[12..12 + name.len()].copy_from_slice(name.as_bytes());
        bytes
    }

    fn image(part0_offset: u32, part0_size: u32, app: bool) -> FirmwareImage {
        use md5::{Digest as _, Md5};

        let mut data = vec![0u8; 0x21000];
        data[0] = 0xe9;
        data[2] = 2;
        data[3] = 0x2f;
        let table = crate::profile::BOARD.partition_table_offset as usize;
        let mut entries = Vec::new();
        entries.extend_from_slice(&entry("nvs", 1, 2, 0x11000, 0x6000));
        if app {
            entries.extend_from_slice(&entry("factory", 0, 0, 0x20000, 0x100000));
        }
        entries.extend_from_slice(&entry("part0", 0x40, 1, part0_offset, part0_size));
        let mut md5_entry = [0xffu8; 32];
        md5_entry[..2].copy_from_slice(&[0xeb, 0xeb]);
        md5_entry[16..].copy_from_slice(&Md5::digest(&entries));
        entries.extend_from_slice(&md5_entry);
        data[table..table + entries.len()].copy_from_slice(&entries);

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("image.bin");
        fs::write(&path, data).unwrap();
        parse_firmware_image(path).unwrap()
    }

    fn live(part0_offset: u32, part0_size: u32) -> Vec<PartitionInfo> {
        vec![
            PartitionInfo {
                name: "nvs".into(),
                part_type: 1,
                subtype: 2,
                offset: 0x11000,
                size: 0x6000,
                flags: 0,
            },
            PartitionInfo {
                name: "factory".into(),
                part_type: 0,
                subtype: 0,
                offset: 0x20000,
                size: 0x100000,
                flags: 0,
            },
            PartitionInfo {
                name: "part0".into(),
                part_type: 0x40,
                subtype: 1,
                offset: part0_offset,
                size: part0_size,
                flags: 0,
            },
        ]
    }

    fn security() -> SecurityReport {
        SecurityReport {
            secure_boot: false,
            flash_encryption: false,
            flags: 0,
            flash_crypt_cnt: 0,
        }
    }

    #[test]
    fn refuses_to_move_part0() {
        let plan = plan_update(
            image(0x200000, 0x100000, true),
            live(0x200000, 0x100000),
            &security(),
            &crate::profile::BOARD,
        );
        assert!(plan.is_ok());

        let plan = plan_update(
            image(0x210000, 0x100000, true),
            live(0x200000, 0x100000),
            &security(),
            &crate::profile::BOARD,
        );
        assert!(matches!(
            plan,
            Err(SafetyError::CredentialPartitionMoved { .. })
        ));
    }

    #[test]
    fn refuses_a_blank_image_without_app() {
        let plan = plan_update(
            image(0x200000, 0x100000, false),
            live(0x200000, 0x100000),
            &security(),
            &crate::profile::BOARD,
        );
        assert!(matches!(plan, Err(SafetyError::NoAppPartition)));
    }

    #[test]
    fn blank_flash_skips_backup_but_still_requires_a_valid_image() {
        let plan = plan_update(
            image(0x200000, 0x100000, true),
            Vec::new(),
            &security(),
            &crate::profile::BOARD,
        )
        .unwrap();
        assert!(plan.backup.is_none());
    }

    #[test]
    fn restore_refuses_a_different_partition_layout() {
        let data = Arc::<[u8]>::from(vec![0u8; 0x1000]);
        let backup = BackupInfo {
            id: "b".into(),
            path: "/tmp/b.bin".into(),
            offset: 0x200000,
            size: 0x1000,
            sha256: hex::encode(Sha256::digest(&*data)),
            created_at: "2026-01-01T00:00:00Z".into(),
            device_serial: None,
            firmware_version: None,
        };
        let result = plan_restore(
            backup.clone(),
            data.clone(),
            &live(0x210000, 0x1000),
            None,
            &crate::profile::BOARD,
        );
        assert!(matches!(
            result,
            Err(SafetyError::RestorePartitionMismatch { .. })
        ));
    }

    #[test]
    fn restore_refuses_a_hash_mismatch() {
        let data = Arc::<[u8]>::from(vec![0u8; 0x1000]);
        let backup = BackupInfo {
            id: "b".into(),
            path: "/tmp/b.bin".into(),
            offset: 0x200000,
            size: 0x1000,
            sha256: "00".into(),
            created_at: "2026-01-01T00:00:00Z".into(),
            device_serial: None,
            firmware_version: None,
        };
        assert!(matches!(
            plan_restore(
                backup,
                data,
                &live(0x200000, 0x1000),
                None,
                &crate::profile::BOARD
            ),
            Err(SafetyError::RestoreHashMismatch)
        ));
    }

    #[test]
    fn restore_refuses_a_different_serial() {
        let data = Arc::<[u8]>::from(vec![0u8; 0x1000]);
        let backup = BackupInfo {
            id: "b".into(),
            path: "/tmp/b.bin".into(),
            offset: 0x200000,
            size: 0x1000,
            sha256: hex::encode(Sha256::digest(&*data)),
            created_at: "2026-01-01T00:00:00Z".into(),
            device_serial: Some("A".into()),
            firmware_version: None,
        };
        let device = DeviceInfo {
            path: "/dev/hidraw0".into(),
            product: None,
            serial: Some("B".into()),
            firmware_version: "8.4".into(),
            firmware_version_raw: 0x0804,
            ctap_versions: Vec::new(),
            extensions: Vec::new(),
            aaguid: String::new(),
            options: Default::default(),
            transports: Vec::new(),
            client_pin: true,
            pin_min_length: None,
            pin_retries: None,
            last_seen: None,
        };
        assert!(matches!(
            plan_restore(
                backup,
                data,
                &live(0x200000, 0x1000),
                Some(&device),
                &crate::profile::BOARD
            ),
            Err(SafetyError::RestoreSerialMismatch { .. })
        ));
    }
}
