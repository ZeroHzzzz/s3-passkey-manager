use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use chrono::{SecondsFormat, Utc};
use ctap_hid_fido2::fidokey::credential_management::credential_management_params::CredentialProtectionPolicy;
use ctap_hid_fido2::public_key::PublicKeyType;
use ctap_hid_fido2::{get_fidokey_devices, Cfg, FidoKeyHid, FidoKeyHidFactory, HidInfo, HidParam};
use thiserror::Error;

use crate::profile::BOARD;
use crate::types::{DeviceInfo, FidoDevice, PasskeyCredential};

const MAX_PIN_BYTES: usize = 63;
const MIN_PIN_CHARS: usize = 4;

#[derive(Debug, Error)]
pub enum CtapError {
    #[error("no FIDO HID device found; plug in the key and check permissions")]
    NoDevice,
    #[error("multiple FIDO HID devices found; disconnect the others or select one")]
    MultipleDevices,
    #[error("PIN must be at least 4 characters and at most 63 UTF-8 bytes")]
    PinLength,
    #[error("PIN policy violation")]
    PinPolicyViolation,
    #[error("PIN authentication is temporarily blocked; reconnect the key")]
    PinAuthBlocked,
    #[error("PIN is blocked; reset the authenticator")]
    PinBlocked,
    #[error("PIN authentication failed")]
    PinAuthInvalid,
    #[error("PIN is invalid")]
    PinInvalid,
    #[error("PIN is not set")]
    PinNotSet,
    #[error("no resident credentials")]
    NoCredentials,
    #[error("credential management is not supported by this authenticator")]
    CredentialManagementUnsupported,
    #[error("FIDO operation failed: {0}")]
    Operation(String),
}

impl CtapError {
    pub fn code(&self) -> &'static str {
        match self {
            CtapError::NoDevice => "no_fido_device",
            CtapError::MultipleDevices => "multiple_fido_devices",
            CtapError::PinLength => "pin_length",
            CtapError::PinPolicyViolation => "pin_policy",
            CtapError::PinAuthBlocked => "pin_auth_blocked",
            CtapError::PinBlocked => "pin_blocked",
            CtapError::PinAuthInvalid => "pin_auth_invalid",
            CtapError::PinInvalid => "pin_invalid",
            CtapError::PinNotSet => "pin_not_set",
            CtapError::NoCredentials => "no_credentials",
            CtapError::CredentialManagementUnsupported => "credential_management_unsupported",
            CtapError::Operation(_) => "fido_operation_failed",
        }
    }
}

pub struct CtapService;

impl CtapService {
    /// Cheap discovery for presence polling: enumerate HID devices without
    /// opening a CTAP session.
    pub fn list_devices() -> Result<Vec<FidoDevice>, CtapError> {
        Ok(get_fidokey_devices()
            .into_iter()
            .filter(is_target)
            .map(|device| FidoDevice {
                path: path_of(&device),
                product: non_empty(&device.product_string),
                serial: serial_of(&device),
                vid: device.vid,
                pid: device.pid,
            })
            .collect())
    }

    pub fn device_info() -> Result<Option<DeviceInfo>, CtapError> {
        let devices = get_fidokey_devices();
        if devices.is_empty() {
            return Ok(None);
        }
        let device_info = choose_device(&devices, None)?;
        let key = open_device(device_info)?;
        let info = key.get_info().map_err(map_operation)?;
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
            .map_err(map_operation)
    }

    pub fn change_pin(current_pin: &str, new_pin: &str) -> Result<(), CtapError> {
        validate_new_pin(new_pin)?;
        open_default_device()?
            .change_pin(current_pin, new_pin)
            .map_err(map_operation)
    }

    pub fn list_credentials(pin: &str) -> Result<Vec<PasskeyCredential>, CtapError> {
        if pin.len() > MAX_PIN_BYTES {
            return Err(CtapError::PinLength);
        }
        let key = open_default_device()?;

        let relying_parties = match key.credential_management_enumerate_rps(Some(pin)) {
            Ok(value) => value,
            Err(error) => match map_operation(error) {
                CtapError::NoCredentials => return Ok(Vec::new()),
                other => return Err(other),
            },
        };

        let mut credentials = Vec::new();
        for relying_party in relying_parties {
            let rp_id = relying_party.public_key_credential_rp_entity.id;
            let rp_name = non_empty(&relying_party.public_key_credential_rp_entity.name);
            let entries = match key
                .credential_management_enumerate_credentials(Some(pin), &relying_party.rpid_hash)
            {
                Ok(value) => value,
                Err(error) => match map_operation(error) {
                    CtapError::NoCredentials => continue,
                    other => return Err(other),
                },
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
                });
            }
        }
        Ok(credentials)
    }
}

pub fn validate_new_pin(pin: &str) -> Result<(), CtapError> {
    let chars = pin.chars().count();
    let bytes = pin.len();
    if chars < MIN_PIN_CHARS || bytes > MAX_PIN_BYTES {
        return Err(CtapError::PinLength);
    }
    Ok(())
}

fn map_operation(error: impl std::fmt::Display) -> CtapError {
    let message = error.to_string();
    let upper = message.to_ascii_uppercase();
    if upper.contains("0X2E") || upper.contains("NO_CREDENTIALS") {
        CtapError::NoCredentials
    } else if upper.contains("PIN_AUTH_BLOCKED") {
        CtapError::PinAuthBlocked
    } else if upper.contains("PIN_BLOCKED") {
        CtapError::PinBlocked
    } else if upper.contains("PIN_AUTH_INVALID") {
        CtapError::PinAuthInvalid
    } else if upper.contains("PIN_INVALID") {
        CtapError::PinInvalid
    } else if upper.contains("PIN_NOT_SET") {
        CtapError::PinNotSet
    } else if upper.contains("PIN_POLICY_VIOLATION") {
        CtapError::PinPolicyViolation
    } else if upper.contains("PIN IS LONGER THAN") || upper.contains("PIN LENGTH") {
        CtapError::PinLength
    } else if upper.contains("PERMISSION") && upper.contains("CM") {
        CtapError::CredentialManagementUnsupported
    } else {
        CtapError::Operation(message)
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
        .map_err(map_operation)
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
    let targets: Vec<&HidInfo> = devices.iter().filter(|device| is_target(device)).collect();
    if targets.len() == 1 {
        return Ok(targets[0]);
    }
    if targets.len() > 1 {
        return Err(CtapError::MultipleDevices);
    }
    if devices.len() == 1 {
        return Ok(&devices[0]);
    }
    Err(CtapError::MultipleDevices)
}

fn is_target(info: &HidInfo) -> bool {
    BOARD.is_fido(info.vid, info.pid) || info.product_string.to_lowercase().contains("pico")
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
    fn limits_pin_bytes_not_only_characters() {
        assert!(validate_new_pin(&"密".repeat(4)).is_ok());
        assert!(validate_new_pin(&"密".repeat(3)).is_err());
        assert!(validate_new_pin(&"密".repeat(22)).is_err());
        assert!(validate_new_pin(&"密".repeat(21)).is_ok());
    }

    #[test]
    fn rejects_pins_outside_the_policy() {
        assert!(validate_new_pin("123").is_err());
        assert!(validate_new_pin(&"a".repeat(64)).is_err());
    }
}
