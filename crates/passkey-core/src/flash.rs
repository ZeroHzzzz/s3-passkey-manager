use std::path::Path;
use std::time::Duration;

use espflash::connection::{Connection, ResetAfterOperation, ResetBeforeOperation};
use espflash::flasher::Flasher;
use espflash::target::{Chip, DefaultProgressCallback};
use serde::Serialize;
use serialport::{FlowControl, SerialPortType, UsbPortInfo};
use thiserror::Error;

use crate::types::SerialPortInfo;

const ESP32S3_VID: u16 = 0x303a;
const ESP32S3_USB_JTAG_PID: u16 = 0x1001;

#[derive(Debug, Error)]
pub enum FlashError {
    #[error("serial port error: {0}")]
    Serial(#[from] serialport::Error),
    #[error("espflash error: {0}")]
    Espflash(#[from] espflash::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Other(String),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityReport {
    pub secure_boot: bool,
    pub flash_encryption: bool,
    pub flags: u32,
    pub flash_crypt_cnt: u8,
}

pub fn list_ports() -> Vec<SerialPortInfo> {
    serialport::available_ports()
        .unwrap_or_default()
        .into_iter()
        .map(|port| {
            let (vid, pid, description) = match port.port_type {
                SerialPortType::UsbPort(info) => (Some(info.vid), Some(info.pid), info.product),
                _ => (None, None, None),
            };
            let is_dfu = (vid, pid) == (Some(ESP32S3_VID), Some(ESP32S3_USB_JTAG_PID))
                || description
                    .as_deref()
                    .map(|text| text.to_lowercase().contains("jtag"))
                    .unwrap_or(false);
            SerialPortInfo {
                device: port.port_name,
                vid,
                pid,
                description,
                is_dfu,
            }
        })
        .collect()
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
            vid: ESP32S3_VID,
            pid: ESP32S3_USB_JTAG_PID,
            serial_number: None,
            manufacturer: None,
            product: None,
        })
}

fn open_flasher(port: &str, after: ResetAfterOperation) -> Result<Flasher, FlashError> {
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
    Flasher::connect(
        connection,
        true,
        true,
        false,
        Some(Chip::Esp32s3),
        Some(460_800),
    )
    .map_err(FlashError::Espflash)
}

pub fn read_flash_range(port: &str, offset: u32, size: u32) -> Result<Vec<u8>, FlashError> {
    let mut flasher = open_flasher(port, ResetAfterOperation::NoReset)?;
    let temp = tempfile::tempdir()?;
    let path = temp.path().join("flash.bin");
    flasher.read_flash(offset, size, 0x1000, 64, path.clone())?;
    let data = std::fs::read(&path)?;
    if data.len() as u32 != size {
        return Err(FlashError::Other(format!(
            "read_flash size mismatch: expected {size}, got {}",
            data.len()
        )));
    }
    Ok(data)
}

const APP_IMAGE_OFFSET: u32 = 0x20000;
const APP_DESC_MAGIC: u32 = 0xABCD5432;
const APP_DESC_VERSION: usize = 0x30;
const APP_DESC_VERSION_LEN: usize = 32;

/// Version string from the ESP-IDF application descriptor, readable in ROM DFU
/// mode where no CTAP device is available.
pub fn app_version(port: &str) -> Result<Option<String>, FlashError> {
    let data = read_flash_range(port, APP_IMAGE_OFFSET, 0x60)?;
    Ok(parse_app_version(&data))
}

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

pub fn write_image(port: &str, image: &Path) -> Result<(), FlashError> {
    let bytes = std::fs::read(image)?;
    if bytes.is_empty() {
        return Err(FlashError::Other("firmware image is empty".into()));
    }
    let mut flasher = open_flasher(port, ResetAfterOperation::HardReset)?;
    let mut progress = DefaultProgressCallback;
    flasher.write_bin_to_flash(0, &bytes, &mut progress)?;
    Ok(())
}

pub fn write_range(port: &str, offset: u32, data: &[u8]) -> Result<(), FlashError> {
    if data.is_empty() {
        return Err(FlashError::Other("flash range is empty".into()));
    }
    let mut flasher = open_flasher(port, ResetAfterOperation::HardReset)?;
    let mut progress = DefaultProgressCallback;
    flasher.write_bin_to_flash(offset, data, &mut progress)?;
    Ok(())
}

pub fn security_report(port: &str) -> Result<SecurityReport, FlashError> {
    let mut flasher = open_flasher(port, ResetAfterOperation::NoReset)?;
    let info = flasher.security_info()?;
    Ok(SecurityReport {
        secure_boot: info.flags & 1 != 0,
        flash_encryption: info.flash_crypt_cnt.count_ones() % 2 == 1,
        flags: info.flags,
        flash_crypt_cnt: info.flash_crypt_cnt,
    })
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
