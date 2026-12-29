use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use md5::Md5;
use sha2::{Digest, Sha256};
use thiserror::Error;

use crate::plan::SafetyError;
use crate::profile::BOARD;
use crate::types::{FirmwareImageInfo, PartitionInfo};

pub const PARTITION_TABLE_OFFSET: usize = BOARD.partition_table_offset as usize;
pub const PARTITION_ENTRY_SIZE: usize = 32;
pub const PARTITION_MAGIC: [u8; 2] = [0xaa, 0x50];
const PARTITION_MD5_MAGIC: [u8; 2] = [0xeb, 0xeb];
const PARTITION_ALIGNMENT: u32 = 0x1000;
pub const DEFAULT_FLASH_SIZE: u32 = BOARD.flash_size;
pub const MAX_IMAGE_SIZE: u64 = 64 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum ImageError {
    #[error("cannot read firmware image: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Invalid(String),
}

impl ImageError {
    pub fn code(&self) -> &'static str {
        match self {
            ImageError::Io(_) => "image_io",
            ImageError::Invalid(_) => "image_invalid",
        }
    }
}

#[derive(Debug, Clone)]
pub struct FirmwareImage {
    pub path: PathBuf,
    pub data: Arc<[u8]>,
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
        self.partitions
            .iter()
            .find(|part| part.name == BOARD.credential_partition)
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
    let mut md5_checked = false;

    for index in 0..data.len() / PARTITION_ENTRY_SIZE {
        let start = index * PARTITION_ENTRY_SIZE;
        let entry = &data[start..start + PARTITION_ENTRY_SIZE];
        if entry[..2] == PARTITION_MD5_MAGIC {
            let expected = &entry[16..32];
            let actual = Md5::digest(&data[..start]);
            if expected != actual.as_slice() {
                return Err(ImageError::Invalid(
                    "partition table MD5 does not match its entries".to_string(),
                ));
            }
            md5_checked = true;
            break;
        }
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
    if !md5_checked {
        return Err(ImageError::Invalid(
            "partition table has no MD5 entry; refusing a truncated table".to_string(),
        ));
    }
    validate_partition_layout(&partitions)?;
    Ok(partitions)
}

pub fn validate_partition_layout(partitions: &[PartitionInfo]) -> Result<(), ImageError> {
    let mut names = std::collections::HashSet::new();
    for part in partitions {
        if part.name.is_empty() {
            return Err(ImageError::Invalid(
                "partition has an empty name".to_string(),
            ));
        }
        if !names.insert(part.name.clone()) {
            return Err(ImageError::Invalid(format!(
                "duplicate partition name: {}",
                part.name
            )));
        }
        if part.offset % PARTITION_ALIGNMENT != 0 || part.size % PARTITION_ALIGNMENT != 0 {
            return Err(ImageError::Invalid(format!(
                "partition {} is not 4 KiB aligned",
                part.name
            )));
        }
        if part.part_type == 0x00 && part.subtype == 0x00 && part.name != "factory" {
            return Err(ImageError::Invalid(format!(
                "only one factory app partition is supported, found {}",
                part.name
            )));
        }
    }
    let mut sorted = partitions.to_vec();
    sorted.sort_by_key(|part| part.offset);
    for pair in sorted.windows(2) {
        if pair[0].end() > u64::from(pair[1].offset) {
            return Err(ImageError::Invalid(format!(
                "partitions {} and {} overlap",
                pair[0].name, pair[1].name
            )));
        }
    }
    Ok(())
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
    let metadata = fs::metadata(&path)?;
    if metadata.len() > MAX_IMAGE_SIZE {
        return Err(ImageError::Invalid(format!(
            "firmware image is larger than the {MAX_IMAGE_SIZE}-byte limit"
        )));
    }
    let data: Arc<[u8]> = fs::read(&path)?.into();
    parse_firmware_bytes(path, data)
}

pub fn parse_firmware_bytes(path: PathBuf, data: Arc<[u8]>) -> Result<FirmwareImage, ImageError> {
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
        data,
    })
}

/// Hard safety checks for writing a merged image at 0x0.
///
/// This is intentionally stricter than "the editor can parse it": the image
/// must contain exactly the app and credential partitions the board expects.
pub fn validate_for_flash(
    image: &FirmwareImage,
    target_flash_size: u32,
) -> Result<(), SafetyError> {
    if image.size > u64::from(target_flash_size) {
        return Err(SafetyError::ImageTooLarge {
            image_size: image.size,
            flash_size: target_flash_size,
        });
    }
    if image.flash_size != 0 && image.flash_size > target_flash_size {
        return Err(SafetyError::ImageDeclaresLargerFlash {
            image_flash_size: image.flash_size,
            target_flash_size,
        });
    }

    let part0 = image
        .credential_partition()
        .ok_or(SafetyError::NoCredentialPartition)?;
    if image.size > u64::from(part0.offset) {
        return Err(SafetyError::ImageOverlapsCredentials {
            image_end: image.size,
            part0_offset: part0.offset,
        });
    }
    if part0.end() > u64::from(target_flash_size) {
        return Err(SafetyError::PartitionTableInvalid(format!(
            "part0 ends at 0x{:x}, beyond the {}-byte flash",
            part0.end(),
            target_flash_size
        )));
    }

    let app = image.app_partition().ok_or(SafetyError::NoAppPartition)?;
    if app.offset != BOARD.app_offset {
        return Err(SafetyError::PartitionTableInvalid(format!(
            "app partition is at 0x{:x}, expected 0x{:x}",
            app.offset, BOARD.app_offset
        )));
    }
    if image.size < u64::from(app.offset) {
        return Err(SafetyError::ImageOutsideAppPartition {
            image_end: image.size,
            app_offset: app.offset,
            app_end: app.end(),
        });
    }
    if image.size > app.end() {
        return Err(SafetyError::ImageOutsideAppPartition {
            image_end: image.size,
            app_offset: app.offset,
            app_end: app.end(),
        });
    }
    if app.end() > u64::from(target_flash_size) {
        return Err(SafetyError::PartitionTableInvalid(format!(
            "app partition ends at 0x{:x}, beyond the {}-byte flash",
            app.end(),
            target_flash_size
        )));
    }

    for part in &image.partitions {
        if part.end() > u64::from(target_flash_size) {
            return Err(SafetyError::PartitionTableInvalid(format!(
                "partition {} ends beyond the target flash",
                part.name
            )));
        }
    }
    Ok(())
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

    fn table(entries: &[[u8; 32]]) -> Vec<u8> {
        let mut raw = Vec::new();
        for entry in entries {
            raw.extend_from_slice(entry);
        }
        let mut md5_entry = [0xffu8; 32];
        md5_entry[..2].copy_from_slice(&PARTITION_MD5_MAGIC);
        md5_entry[16..].copy_from_slice(&Md5::digest(&raw));
        raw.extend_from_slice(&md5_entry);
        raw
    }

    fn image_bytes(part0_offset: u32, part0_size: u32, file_len: usize, app: bool) -> Vec<u8> {
        let mut data = vec![0u8; file_len.max(0x9000)];
        data[0] = 0xe9;
        data[2] = 2;
        data[3] = 0x2f;
        let mut entries = vec![entry("nvs", 1, 2, 0x11000, 0x6000)];
        if app {
            entries.push(entry("factory", 0, 0, 0x20000, 0x100000));
        }
        entries.push(entry("part0", 0x40, 1, part0_offset, part0_size));
        let raw = table(&entries);
        let table_offset = PARTITION_TABLE_OFFSET;
        data[table_offset..table_offset + raw.len()].copy_from_slice(&raw);
        data
    }

    fn parse(data: Vec<u8>) -> FirmwareImage {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, data).unwrap();
        parse_firmware_image(path).unwrap()
    }

    #[test]
    fn parses_a_merged_image() {
        let image = parse(image_bytes(0x200000, 0x100000, 0xb76f0, true));
        assert_eq!(image.flash_size, DEFAULT_FLASH_SIZE);
        assert_eq!(image.flash_mode, "dio");
        assert_eq!(image.flash_freq, "80 MHz");
        assert_eq!(image.credential_partition().unwrap().offset, 0x200000);
        assert_eq!(image.app_partition().unwrap().offset, 0x20000);
        assert!(validate_for_flash(&image, DEFAULT_FLASH_SIZE).is_ok());
    }

    #[test]
    fn refuses_an_image_that_overlaps_part0() {
        let image = parse(image_bytes(0x8000, 0x1000, 0x9000, true));
        let error = validate_for_flash(&image, DEFAULT_FLASH_SIZE).unwrap_err();
        assert_eq!(error.code(), "image_overlaps_part0");
    }

    #[test]
    fn refuses_an_image_without_part0() {
        let entries = vec![
            entry("nvs", 1, 2, 0x11000, 0x6000),
            entry("factory", 0, 0, 0x20000, 0x100000),
        ];
        let mut data = image_bytes(0x200000, 0x100000, 0x9000, true);
        let raw = table(&entries);
        data[PARTITION_TABLE_OFFSET..PARTITION_TABLE_OFFSET + raw.len()].copy_from_slice(&raw);
        let image = parse(data);
        let error = validate_for_flash(&image, DEFAULT_FLASH_SIZE).unwrap_err();
        assert_eq!(error.code(), "image_no_part0");
    }

    #[test]
    fn refuses_an_image_without_app() {
        let image = parse(image_bytes(0x200000, 0x100000, 0x9000, false));
        let error = validate_for_flash(&image, DEFAULT_FLASH_SIZE).unwrap_err();
        assert_eq!(error.code(), "image_no_app_partition");
    }

    #[test]
    fn rejects_a_tampered_partition_table() {
        let mut data = image_bytes(0x200000, 0x100000, 0x9000, true);
        data[PARTITION_TABLE_OFFSET + 12] = b'X';
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, data).unwrap();
        let error = parse_firmware_image(path).unwrap_err();
        assert!(error.to_string().contains("MD5"));
    }

    #[test]
    fn rejects_a_table_without_md5() {
        let mut data = image_bytes(0x200000, 0x100000, 0x9000, true);
        data[PARTITION_TABLE_OFFSET + 3 * PARTITION_ENTRY_SIZE] = 0xff;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, data).unwrap();
        assert!(parse_firmware_image(path).is_err());
    }

    #[test]
    fn rejects_non_esp_images() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("firmware.bin");
        fs::write(&path, vec![0u8; 0x200]).unwrap();
        assert!(parse_firmware_image(path).is_err());
    }
}
