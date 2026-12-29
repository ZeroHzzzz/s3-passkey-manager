use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{SecondsFormat, Utc};
use ctap_hid_fido2::fidokey::credential_management::credential_management_params::CredentialProtectionPolicy;
use ctap_hid_fido2::public_key::PublicKeyType;
use ctap_hid_fido2::{get_fidokey_devices, Cfg, FidoKeyHid, FidoKeyHidFactory, HidInfo, HidParam};
use thiserror::Error;

use crate::types::{DeviceInfo, PasskeyCredential};

const PICOKEY_VID: u16 = 0xfeff;
const PICOKEY_PID: u16 = 0xfcfd;

#[derive(Debug, Error)]
pub enum CtapError {
    #[error("no FIDO HID device found; plug in the key and check permissions")]
    NoDevice,
    #[error("multiple FIDO HID devices found; disconnect the others or select one")]
    MultipleDevices,
    #[error("FIDO operation failed: {0}")]
    Operation(String),
}

pub struct CtapService;

impl CtapService {
    pub fn device_info() -> Result<Option<DeviceInfo>, CtapError> {
        let devices = get_fidokey_devices();
        if devices.is_empty() {
            return Ok(None);
        }
        let device_info = choose_device(&devices, None)?;
        let key = open_device(device_info)?;
        let info = key
            .get_info()
            .map_err(|error| CtapError::Operation(error.to_string()))?;
        let pin_retries = key
            .get_pin_retries()
            .ok()
            .and_then(|value| u8::try_from(value).ok());
        let client_pin = info
            .options
            .iter()
            .find(|entry| entry.0 == "clientPin")
            .is_some_and(|entry| entry.1);
        let pin_min_length = (info.min_pin_length >= 4).then_some(info.min_pin_length);
        let firmware_version = format_version(info.firmware_version);
        Ok(Some(DeviceInfo {
            path: path_of(device_info),
            product: non_empty(&device_info.product_string),
            serial: serial_of(device_info),
            firmware_version,
            firmware_version_raw: info.firmware_version,
            ctap_versions: info.versions,
            extensions: info.extensions,
            aaguid: aaguid_text(&info.aaguid),
            options: info.options.into_iter().collect(),
            transports: info.transports,
            client_pin,
            pin_min_length,
            pin_retries,
            last_seen: Some(Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)),
        }))
    }

    pub fn set_pin(pin: &str) -> Result<(), CtapError> {
        validate_new_pin(pin)?;
        open_default_device()?
            .set_new_pin(pin)
            .map_err(|error| CtapError::Operation(error.to_string()))
    }

    pub fn change_pin(current_pin: &str, new_pin: &str) -> Result<(), CtapError> {
        validate_new_pin(new_pin)?;
        open_default_device()?
            .change_pin(current_pin, new_pin)
            .map_err(|error| CtapError::Operation(error.to_string()))
    }

    pub fn list_credentials(pin: &str) -> Result<Vec<PasskeyCredential>, CtapError> {
        let key = open_default_device()?;

        let relying_parties = match key.credential_management_enumerate_rps(Some(pin)) {
            Ok(value) => value,
            Err(error) if error.to_string().contains("NO_CREDENTIALS") => return Ok(Vec::new()),
            Err(error) => return Err(CtapError::Operation(error.to_string())),
        };

        let mut credentials = Vec::new();
        for relying_party in relying_parties {
            let rp_id = relying_party.public_key_credential_rp_entity.id;
            let rp_name = non_empty(&relying_party.public_key_credential_rp_entity.name);
            let entries = match key
                .credential_management_enumerate_credentials(Some(pin), &relying_party.rpid_hash)
            {
                Ok(value) => value,
                Err(error) if error.to_string().contains("NO_CREDENTIALS") => continue,
                Err(error) => return Err(CtapError::Operation(error.to_string())),
            };
            for credential in entries {
                let user = credential.public_key_credential_user_entity;
                credentials.push(PasskeyCredential {
                    credential_id: URL_SAFE_NO_PAD
                        .encode(credential.public_key_credential_descriptor.id),
                    rp_id: rp_id.clone(),
                    rp_name: rp_name.clone(),
                    user_id: URL_SAFE_NO_PAD.encode(user.id),
                    user_name: non_empty(&user.name),
                    user_display_name: non_empty(&user.display_name),
                    algorithm: algorithm_name(&credential.public_key.key_type),
                    cred_protect: cred_protect_value(credential.cred_protect),
                    resident: true,
                    imported: false,
                    first_seen: None,
                    last_seen: None,
                    note: None,
                    tags: Vec::new(),
                });
            }
        }
        Ok(credentials)
    }
}

fn validate_new_pin(pin: &str) -> Result<(), CtapError> {
    let length = pin.chars().count();
    if (4..=63).contains(&length) {
        Ok(())
    } else {
        Err(CtapError::Operation(format!(
            "PIN length must be between 4 and 63 characters, got {length}"
        )))
    }
}

fn open_default_device() -> Result<FidoKeyHid, CtapError> {
    let devices = get_fidokey_devices();
    if devices.is_empty() {
        return Err(CtapError::NoDevice);
    }
    open_device(choose_device(&devices, None)?)
}

fn open_device(info: &HidInfo) -> Result<FidoKeyHid, CtapError> {
    let mut cfg = Cfg::init();
    cfg.enable_keep_alive_msg = false;
    // pico-fido grants only mc|ga to the legacy getPinToken (0x05) token, so
    // credential management needs the CTAP 2.1 getPinUvAuthTokenUsingPinWithPermissions
    // path with the `cm` permission.
    cfg.use_pre_credential_management = false;
    FidoKeyHidFactory::create_by_params(std::slice::from_ref(&info.param), &cfg)
        .map_err(|error| CtapError::Operation(error.to_string()))
}

fn choose_device<'a>(
    devices: &'a [HidInfo],
    preferred_path: Option<&str>,
) -> Result<&'a HidInfo, CtapError> {
    if let Some(path) = preferred_path {
        return devices
            .iter()
            .find(|device| path_of(device) == path)
            .ok_or(CtapError::NoDevice);
    }
    let picokeys: Vec<&HidInfo> = devices.iter().filter(|device| is_picokey(device)).collect();
    if picokeys.len() == 1 {
        return Ok(picokeys[0]);
    }
    if picokeys.len() > 1 {
        return Err(CtapError::MultipleDevices);
    }
    if devices.len() == 1 {
        return Ok(&devices[0]);
    }
    Err(CtapError::MultipleDevices)
}

fn path_of(info: &HidInfo) -> String {
    match &info.param {
        HidParam::Path(path) => path.clone(),
        HidParam::VidPid { vid, pid } => format!("{vid:04x}:{pid:04x}"),
    }
}

fn serial_of(info: &HidInfo) -> Option<String> {
    info.info
        .split_whitespace()
        .find_map(|token| token.strip_prefix("serial_number="))
        .map(ToOwned::to_owned)
        .filter(|serial| !serial.is_empty())
}

fn is_picokey(info: &HidInfo) -> bool {
    (info.vid, info.pid) == (PICOKEY_VID, PICOKEY_PID)
        || info.product_string.to_lowercase().contains("pico")
}

fn non_empty(value: &str) -> Option<String> {
    if value.trim().is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

fn format_version(value: u32) -> String {
    if value == 0 {
        "unknown".to_string()
    } else {
        format!("{}.{}", (value >> 8) & 0xff, value & 0xff)
    }
}

fn aaguid_text(bytes: &[u8]) -> String {
    if bytes.len() != 16 || bytes.iter().all(|byte| *byte == 0) {
        return String::new();
    }
    format!(
        "{}-{}-{}-{}-{}",
        hex::encode(&bytes[0..4]),
        hex::encode(&bytes[4..6]),
        hex::encode(&bytes[6..8]),
        hex::encode(&bytes[8..10]),
        hex::encode(&bytes[10..16])
    )
}

fn algorithm_name(key_type: &PublicKeyType) -> Option<String> {
    match key_type {
        PublicKeyType::Ecdsa256 => Some("ES256".to_string()),
        PublicKeyType::Ed25519 => Some("EdDSA".to_string()),
        PublicKeyType::Unknown => None,
    }
}

fn cred_protect_value(policy: CredentialProtectionPolicy) -> Option<u32> {
    match policy {
        CredentialProtectionPolicy::Unknown => None,
        CredentialProtectionPolicy::UserVerificationOptional => Some(1),
        CredentialProtectionPolicy::UserVerificationOptionalWithCredentialIdList => Some(2),
        CredentialProtectionPolicy::UserVerificationRequired => Some(3),
    }
}

#[cfg(test)]
mod tests {
    use super::validate_new_pin;

    #[test]
    fn accepts_the_supported_pin_lengths() {
        assert!(validate_new_pin("1234").is_ok());
        assert!(validate_new_pin(&"a".repeat(63)).is_ok());
    }

    #[test]
    fn counts_unicode_characters_not_bytes() {
        assert!(validate_new_pin(&"密".repeat(4)).is_ok());
        assert!(validate_new_pin(&"密".repeat(3)).is_err());
    }

    #[test]
    fn rejects_pins_outside_the_policy() {
        let short = validate_new_pin("123").unwrap_err().to_string();
        let long = validate_new_pin(&"a".repeat(64)).unwrap_err().to_string();
        assert!(short.contains("4 and 63"));
        assert!(long.contains("4 and 63"));
    }
}
