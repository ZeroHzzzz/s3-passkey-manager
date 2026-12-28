use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};
use thiserror::Error;

use crate::types::{FirmwareImageInfo, PartitionInfo};

pub const PARTITION_TABLE_OFFSET: usize = 0x8000;
pub const PARTITION_ENTRY_SIZE: usize = 32;
const PARTITION_MAGIC: [u8; 2] = [0xaa, 0x50];
pub const DEFAULT_FLASH_SIZE: u32 = 4 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum ImageError {
    #[error("cannot read firmware image: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Invalid(String),
}

#[derive(Debug, Clone)]
pub struct FirmwareImage {
    pub path: PathBuf,
    pub size: u64,
    pub sha256: String,
    pub flash_size: u32,
    pub flash_mode: String,
    pub flash_freq: String,
    pub partitions: Vec<PartitionInfo>,
    pub warnings: Vec<String>,
}

impl FirmwareImage {
    pub fn credential_partition(&self) -> Option<&PartitionInfo> {
        self.partitions.iter().find(|part| part.name == "part0")
    }

    pub fn app_partition(&self) -> Option<&PartitionInfo> {
        self.partitions
            .iter()
            .find(|part| part.part_type == 0x00 && part.subtype == 0x00)
    }

    pub fn flash_size_text(&self) -> String {
        if self.flash_size == 0 {
            return "unknown".to_string();
        }
        format!("{} MB", self.flash_size / (1024 * 1024))
    }

    pub fn to_info(&self, release_tag: Option<String>) -> FirmwareImageInfo {
        FirmwareImageInfo {
            path: self.path.to_string_lossy().to_string(),
            size: self.size,
            sha256: self.sha256.clone(),
            flash_size: self.flash_size,
            flash_size_text: self.flash_size_text(),
            flash_mode: self.flash_mode.clone(),
            flash_freq: self.flash_freq.clone(),
            partitions: self.partitions.clone(),
            credential_partition: self.credential_partition().cloned(),
            app_partition: self.app_partition().cloned(),
            warnings: self.warnings.clone(),
            release_tag,
        }
    }
}

fn flash_size_for(code: u8) -> u32 {
    match code {
        0 => 1024 * 1024,
        1 => 2 * 1024 * 1024,
        2 => 4 * 1024 * 1024,
        3 => 8 * 1024 * 1024,
        4 => 16 * 1024 * 1024,
        5 => 32 * 1024 * 1024,
        6 => 64 * 1024 * 1024,
        7 => 128 * 1024 * 1024,
        _ => 0,
    }
}

fn flash_mode_for(value: u8) -> &'static str {
    match value & 0x03 {
        0 => "qio",
        1 => "qout",
        2 => "dio",
        _ => "dout",
    }
}

fn flash_freq_for(value: u8) -> &'static str {
    match value & 0x0f {
        0x0 => "40 MHz",
        0x1 => "26 MHz",
        0x2 => "20 MHz",
        0xf => "80 MHz",
        _ => "unknown",
    }
}

pub fn parse_partition_table(data: &[u8]) -> Result<Vec<PartitionInfo>, ImageError> {
    let mut partitions = Vec::new();
    for index in 0..data.len() / PARTITION_ENTRY_SIZE {
        let entry = &data[index * PARTITION_ENTRY_SIZE..(index + 1) * PARTITION_ENTRY_SIZE];
        if entry[..2] != PARTITION_MAGIC {
            break;
        }
        let part_type = entry[2];
        let subtype = entry[3];
        let offset = u32::from_le_bytes(entry[4..8].try_into().expect("4-byte offset"));
        let size = u32::from_le_bytes(entry[8..12].try_into().expect("4-byte size"));
        let label_bytes = &entry[12..28];
        let label_end = label_bytes
            .iter()
            .position(|byte| *byte == 0)
            .unwrap_or(label_bytes.len());
        let name = String::from_utf8_lossy(&label_bytes[..label_end]).to_string();
        let flags = u32::from_le_bytes(entry[28..32].try_into().expect("4-byte flags"));
        if size == 0 || u64::from(offset) + u64::from(size) > u64::from(u32::MAX) {
            return Err(ImageError::Invalid(format!(
                "invalid partition entry {index}: {name}"
            )));
        }
        partitions.push(PartitionInfo {
            name,
            part_type,
            subtype,
            offset,
            size,
            flags,
        });
    }
    if partitions.is_empty() {
        return Err(ImageError::Invalid(
            "partition table is empty or has no 0xAA50 entries".to_string(),
        ));
    }
    Ok(partitions)
}

pub fn find_partition_table_offset(data: &[u8]) -> Result<usize, ImageError> {
    if data.len() >= PARTITION_TABLE_OFFSET + 2
        && data[PARTITION_TABLE_OFFSET..PARTITION_TABLE_OFFSET + 2] == PARTITION_MAGIC
    {
        return Ok(PARTITION_TABLE_OFFSET);
    }
    let scan_end = data.len().min(0x10000).saturating_sub(PARTITION_ENTRY_SIZE);
    for offset in (0x1000..scan_end).step_by(0x1000) {
        if data[offset..offset + 2] == PARTITION_MAGIC {
            return Ok(offset);
        }
    }
    Err(ImageError::Invalid(
        "partition table not found (expected at 0x8000)".to_string(),
    ))
}

pub fn parse_firmware_image(path: impl AsRef<Path>) -> Result<FirmwareImage, ImageError> {
    let path = path.as_ref().to_path_buf();
    let data = fs::read(&path)?;
    if data.len() < 0x100 {
        return Err(ImageError::Invalid(
            "file is too small to be an ESP32-S3 image".to_string(),
        ));
    }
    if data[0] != 0xe9 {
        return Err(ImageError::Invalid(
            "missing ESP image magic byte 0xE9 at offset 0".to_string(),
        ));
    }

    let flash_size = flash_size_for(data[3] >> 4);
    let flash_mode = flash_mode_for(data[2]).to_string();
    let flash_freq = flash_freq_for(data[3]).to_string();
    let table_offset = find_partition_table_offset(&data)?;
    let partitions = parse_partition_table(&data[table_offset..])?;

    let mut warnings = Vec::new();
    if table_offset != PARTITION_TABLE_OFFSET {
        warnings.push(format!(
            "partition table is at 0x{table_offset:x}, not 0x8000"
        ));
    }
    if flash_size == 0 {
        warnings.push(format!(
            "unknown flash-size code {} in image header",
            data[3] >> 4
        ));
    }
    if !partitions
        .iter()
        .any(|part| part.part_type == 0x00 && part.subtype == 0x00)
    {
        warnings.push("no factory app partition found in the image".to_string());
    }

    let sha256 = hex::encode(Sha256::digest(&data));
    Ok(FirmwareImage {
        path,
        size: data.len() as u64,
        sha256,
        flash_size,
        flash_mode,
        flash_freq,
        partitions,
        warnings,
    })
}

pub fn validate_for_flash(image: &FirmwareImage, target_flash_size: u32) -> Vec<String> {
    let mut errors = Vec::new();
    if image.size > u64::from(target_flash_size) {
        errors.push(format!(
            "image is {} bytes, larger than the {}-byte target flash",
            image.size, target_flash_size
        ));
    }
    if image.flash_size != 0 && image.flash_size > target_flash_size {
        errors.push(format!(
            "image declares {} but the target has {} MB",
            image.flash_size_text(),
            target_flash_size / (1024 * 1024)
        ));
    }

    match image.credential_partition() {
        None => errors.push(
            "image has no part0 partition; refusing to update because resident credentials \
             could not be preserved"
                .to_string(),
        ),
        Some(part0) => {
            if image.size > u64::from(part0.offset) {
                errors.push(format!(
                    "image ({} bytes) reaches 0x{:x}, which overlaps part0 at 0x{:x}; \
                     flashing would overwrite credentials",
                    image.size, image.size, part0.offset
                ));
            }
            if part0.end() > u64::from(target_flash_size) {
                errors.push(format!(
                    "part0 ends at 0x{:x}, beyond the {}-byte flash",
                    part0.end(),
                    target_flash_size
                ));
            }
        }
    }

    if let Some(app) = image.app_partition() {
        if image.size < u64::from(app.offset) {
            errors.push(format!(
                "image ends at 0x{:x}, before the app partition at 0x{:x}",
                image.size, app.offset
            ));
        } else if image.size > app.end() {
            errors.push(format!(
                "image ({} bytes) extends past the app partition end 0x{:x}",
                image.size,
                app.end()
            ));
        }
    }

    errors
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn image_bytes(part0_offset: u32, part0_size: u32, file_len: usize) -> Vec<u8> {
        let mut data = vec![0u8; file_len.max(0x9000)];
        data[0] = 0xe9;
        data[2] = 2;
        data[3] = 0x2f;
        let table = PARTITION_TABLE_OFFSET;
        data[table..table + 32].copy_from_slice(&entry("nvs", 1, 2, 0x11000, 0x6000));
        data[table + 32..table + 64].copy_from_slice(&entry("factory", 0, 0, 0x20000, 0x100000));
        data[table + 64..table + 96].copy_from_slice(&entry(
            "part0",
            0x40,
            1,
            part0_offset,
            part0_size,
        ));
        data
    }

    #[test]
    fn parses_a_merged_image() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, image_bytes(0x200000, 0x100000, 0xb76f0)).unwrap();
        let image = parse_firmware_image(&path).unwrap();
        assert_eq!(image.flash_size, DEFAULT_FLASH_SIZE);
        assert_eq!(image.flash_mode, "dio");
        assert_eq!(image.flash_freq, "80 MHz");
        assert_eq!(image.credential_partition().unwrap().offset, 0x200000);
        assert_eq!(image.app_partition().unwrap().offset, 0x20000);
        assert!(validate_for_flash(&image, DEFAULT_FLASH_SIZE).is_empty());
    }

    #[test]
    fn refuses_an_image_that_overlaps_part0() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, image_bytes(0x8000, 0x1000, 0x9000)).unwrap();
        let image = parse_firmware_image(&path).unwrap();
        let errors = validate_for_flash(&image, DEFAULT_FLASH_SIZE);
        assert!(errors.iter().any(|error| error.contains("overlaps part0")));
    }

    #[test]
    fn refuses_an_image_without_part0() {
        let mut data = image_bytes(0x200000, 0x100000, 0x9000);
        data[PARTITION_TABLE_OFFSET + 64..PARTITION_TABLE_OFFSET + 66].fill(0xff);
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, data).unwrap();
        let image = parse_firmware_image(&path).unwrap();
        let errors = validate_for_flash(&image, DEFAULT_FLASH_SIZE);
        assert!(errors.iter().any(|error| error.contains("no part0")));
    }

    #[test]
    fn rejects_non_esp_images() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, vec![0u8; 0x200]).unwrap();
        assert!(parse_firmware_image(&path).is_err());
    }
}
