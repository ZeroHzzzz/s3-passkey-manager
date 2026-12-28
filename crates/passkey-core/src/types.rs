use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub path: String,
    pub product: Option<String>,
    pub serial: Option<String>,
    pub firmware_version: String,
    pub firmware_version_raw: u32,
    pub ctap_versions: Vec<String>,
    pub extensions: Vec<String>,
    pub aaguid: String,
    pub options: BTreeMap<String, bool>,
    pub transports: Vec<String>,
    pub client_pin: bool,
    pub pin_min_length: Option<u32>,
    pub pin_retries: Option<u8>,
    pub resident_credentials: Option<u32>,
    pub remaining_credentials: Option<u32>,
    pub max_resident_credentials: Option<u32>,
    pub secure_boot: Option<bool>,
    pub flash_encryption: Option<bool>,
    pub is_picokey: bool,
    pub last_seen: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasskeyCredential {
    pub credential_id: String,
    pub rp_id: String,
    pub rp_name: Option<String>,
    pub user_id: String,
    pub user_name: Option<String>,
    pub user_display_name: Option<String>,
    pub algorithm: Option<String>,
    pub cred_protect: Option<u32>,
    pub resident: bool,
    pub imported: bool,
    pub first_seen: Option<String>,
    pub last_seen: Option<String>,
    pub note: Option<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseAsset {
    pub name: String,
    pub url: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub tag: String,
    pub name: String,
    pub html_url: String,
    pub body: String,
    pub published_at: String,
    pub asset: ReleaseAsset,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartitionInfo {
    pub name: String,
    #[serde(rename = "type")]
    pub part_type: u8,
    pub subtype: u8,
    pub offset: u32,
    pub size: u32,
    pub flags: u32,
}

impl PartitionInfo {
    pub fn end(&self) -> u64 {
        u64::from(self.offset) + u64::from(self.size)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FirmwareImageInfo {
    pub path: String,
    pub size: u64,
    pub sha256: String,
    pub flash_size: u32,
    pub flash_size_text: String,
    pub flash_mode: String,
    pub flash_freq: String,
    pub partitions: Vec<PartitionInfo>,
    pub credential_partition: Option<PartitionInfo>,
    pub app_partition: Option<PartitionInfo>,
    pub warnings: Vec<String>,
    pub release_tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortInfo {
    pub device: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
    pub description: Option<String>,
    pub is_dfu: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub id: String,
    pub path: String,
    pub offset: u32,
    pub size: u32,
    pub sha256: String,
    pub created_at: String,
    pub device_serial: Option<String>,
    pub firmware_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateOutcome {
    pub image: FirmwareImageInfo,
    pub port: String,
    pub backup: Option<BackupInfo>,
    pub before: Option<DeviceInfo>,
    pub after: Option<DeviceInfo>,
}
