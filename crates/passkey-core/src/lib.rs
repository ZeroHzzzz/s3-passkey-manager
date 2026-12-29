mod ctap;
mod flash;
mod image;
mod plan;
mod profile;
mod release;
mod service;
mod types;

pub use ctap::{CtapError, CtapService};
pub use flash::{
    app_version as flash_app_version, list_ports, security_report, DfuSession, FlashError,
    SecurityReport,
};
pub use image::{
    parse_firmware_image, parse_partition_table, validate_for_flash, FirmwareImage, ImageError,
    DEFAULT_FLASH_SIZE,
};
pub use plan::{plan_restore, plan_update, RestorePlan, SafetyError, UpdatePlan};
pub use profile::{BoardProfile, BOARD};
pub use release::{ReleaseClient, ReleaseError};
pub use service::{default_data_dir, FirmwareService, PreferencesStore, UpdateOptions};
pub use types::*;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error(transparent)]
    Image(#[from] ImageError),
    #[error(transparent)]
    Release(#[from] release::ReleaseError),
    #[error(transparent)]
    Flash(#[from] FlashError),
    #[error(transparent)]
    Ctap(#[from] ctap::CtapError),
    #[error(transparent)]
    Safety(#[from] plan::SafetyError),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Preferences(String),
}

impl CoreError {
    /// Stable machine-readable code. The frontend switches on this; it never
    /// parses the human-readable message.
    pub fn code(&self) -> &'static str {
        match self {
            CoreError::Image(error) => error.code(),
            CoreError::Release(error) => error.code(),
            CoreError::Flash(error) => error.code(),
            CoreError::Ctap(error) => error.code(),
            CoreError::Safety(error) => error.code(),
            CoreError::Io(_) => "io_error",
            CoreError::Json(_) => "json_error",
            CoreError::Preferences(_) => "preferences_invalid",
        }
    }
}
