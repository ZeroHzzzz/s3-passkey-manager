use std::time::Duration;

use espflash::connection::{Connection, ResetAfterOperation, ResetBeforeOperation};
use espflash::flasher::Flasher;
use espflash::target::{Chip, DefaultProgressCallback};
use serde::Serialize;
use serialport::{FlowControl, SerialPortType, UsbPortInfo};
use thiserror::Error;

use crate::image::{parse_partition_table, ImageError};
use crate::profile::BOARD;
use crate::types::{PartitionInfo, SerialPortInfo};

#[derive(Debug, Error)]
pub enum FlashError {
    #[error("serial port error: {0}")]
    Serial(#[from] serialport::Error),
    #[error("espflash error: {0}")]
    Espflash(#[from] espflash::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Image(#[from] ImageError),
    #[error("{0}")]
    Other(String),
}

impl FlashError {
    pub fn code(&self) -> &'static str {
        match self {
            FlashError::Serial(_) => "serial_error",
            FlashError::Espflash(_) => "espflash_error",
            FlashError::Io(_) => "flash_io",
            FlashError::Image(error) => error.code(),
            FlashError::Other(_) => "flash_error",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityReport {
    pub secure_boot: bool,
    pub flash_encryption: bool,
    pub flags: u32,
    pub flash_crypt_cnt: u8,
}

pub fn list_ports() -> Result<Vec<SerialPortInfo>, FlashError> {
    Ok(serialport::available_ports()?
        .into_iter()
        .map(|port| {
            let (vid, pid, description) = match port.port_type {
                SerialPortType::UsbPort(info) => (Some(info.vid), Some(info.pid), info.product),
                _ => (None, None, None),
            };
            let is_dfu = matches!((vid, pid), (Some(vid), Some(pid)) if BOARD.is_dfu(vid, pid));
            SerialPortInfo {
                device: port.port_name,
                vid,
                pid,
                description,
                is_dfu,
            }
        })
        .collect())
}

fn usb_info_for(port_name: &str) -> UsbPortInfo {
    serialport::available_ports()
        .ok()
        .and_then(|ports| ports.into_iter().find(|port| port.port_name == port_name))
        .and_then(|port| match port.port_type {
            SerialPortType::UsbPort(info) => Some(info),
            _ => None,
        })
        .unwrap_or(UsbPortInfo {
            vid: BOARD.dfu_vid,
            pid: BOARD.dfu_pid,
            serial_number: None,
            manufacturer: None,
            product: None,
        })
}

/// One serial connection for one logical operation. Opening a new `Flasher`
/// performs a ROM handshake and loads the stub, so operations that read the
/// table, back up part0, and write an image must share this session.
pub struct DfuSession {
    flasher: Flasher,
}

impl DfuSession {
    pub fn open(port: &str, after: ResetAfterOperation) -> Result<Self, FlashError> {
        let serial = serialport::new(port, 115_200)
            .flow_control(FlowControl::None)
            .timeout(Duration::from_secs(3))
            .open_native()?;
        let connection = Connection::new(
            serial,
            usb_info_for(port),
            after,
            ResetBeforeOperation::NoReset,
            115_200,
        );
        let flasher = Flasher::connect(
            connection,
            true,
            true,
            false,
            Some(Chip::Esp32s3),
            Some(460_800),
        )?;
        Ok(Self { flasher })
    }

    pub fn read(&mut self, offset: u32, size: u32) -> Result<Vec<u8>, FlashError> {
        let temp = tempfile::tempdir()?;
        let path = temp.path().join("flash.bin");
        self.flasher
            .read_flash(offset, size, 0x1000, 64, path.clone())?;
        let data = std::fs::read(&path)?;
        if data.len() as u32 != size {
            return Err(FlashError::Other(format!(
                "read_flash size mismatch: expected {size}, got {}",
                data.len()
            )));
        }
        Ok(data)
    }

    pub fn is_blank(&mut self) -> Result<bool, FlashError> {
        let table = self.read(
            BOARD.partition_table_offset,
            BOARD.partition_table_sector_size,
        )?;
        Ok(table.iter().all(|byte| *byte == 0xFF))
    }

    pub fn read_partitions(&mut self) -> Result<Vec<PartitionInfo>, FlashError> {
        let table = self.read(
            BOARD.partition_table_offset,
            BOARD.partition_table_sector_size,
        )?;
        Ok(parse_partition_table(&table)?)
    }

    pub fn app_version(&mut self) -> Result<Option<String>, FlashError> {
        let data = self.read(APP_IMAGE_OFFSET, 0x60)?;
        Ok(parse_app_version(&data))
    }

    pub fn write_image(&mut self, bytes: &[u8]) -> Result<(), FlashError> {
        self.write(0, bytes)
    }

    pub fn write(&mut self, offset: u32, data: &[u8]) -> Result<(), FlashError> {
        if data.is_empty() {
            return Err(FlashError::Other("firmware image is empty".into()));
        }
        let mut progress = DefaultProgressCallback;
        self.flasher
            .write_bin_to_flash(offset, data, &mut progress)?;
        Ok(())
    }

    pub fn reset_to_flash(&mut self) -> Result<(), FlashError> {
        self.flasher.connection().reset_to_flash(true)?;
        Ok(())
    }

    pub fn security_report(&mut self) -> Result<SecurityReport, FlashError> {
        let info = self.flasher.security_info()?;
        Ok(SecurityReport {
            secure_boot: info.flags & 1 != 0,
            flash_encryption: info.flash_crypt_cnt.count_ones() % 2 == 1,
            flags: info.flags,
            flash_crypt_cnt: info.flash_crypt_cnt,
        })
    }
}

const APP_IMAGE_OFFSET: u32 = BOARD.app_offset;
const APP_DESC_MAGIC: u32 = 0xABCD5432;
const APP_DESC_VERSION: usize = 0x30;
const APP_DESC_VERSION_LEN: usize = 32;

fn parse_app_version(data: &[u8]) -> Option<String> {
    let magic = data.get(0x20..0x24)?;
    if u32::from_le_bytes(magic.try_into().ok()?) != APP_DESC_MAGIC {
        return None;
    }
    let raw = data.get(APP_DESC_VERSION..APP_DESC_VERSION + APP_DESC_VERSION_LEN)?;
    let end = raw.iter().position(|byte| *byte == 0).unwrap_or(raw.len());
    let version = String::from_utf8_lossy(&raw[..end]).trim().to_string();
    (!version.is_empty()).then_some(version)
}

pub fn security_report(port: &str) -> Result<SecurityReport, FlashError> {
    DfuSession::open(port, ResetAfterOperation::NoReset)?.security_report()
}

pub fn app_version(port: &str) -> Result<Option<String>, FlashError> {
    DfuSession::open(port, ResetAfterOperation::NoReset)?.app_version()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn descriptor(version: &str) -> Vec<u8> {
        let mut data = vec![0u8; 0x60];
        data[0x20..0x24].copy_from_slice(&APP_DESC_MAGIC.to_le_bytes());
        data[APP_DESC_VERSION..APP_DESC_VERSION + version.len()]
            .copy_from_slice(version.as_bytes());
        data
    }

    #[test]
    fn parses_descriptor_version() {
        assert_eq!(
            parse_app_version(&descriptor("v8.0-dirty")).as_deref(),
            Some("v8.0-dirty")
        );
    }

    #[test]
    fn rejects_missing_descriptor_or_empty_version() {
        assert_eq!(parse_app_version(&[0xFF; 0x60]), None);
        assert_eq!(parse_app_version(&[0x00; 16]), None);
        assert_eq!(parse_app_version(&descriptor("")), None);
    }
}
