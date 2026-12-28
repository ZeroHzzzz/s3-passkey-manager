mod ctap;
mod flash;
mod image;
mod release;
mod service;
mod types;

pub use ctap::CtapService;
pub use flash::{
    app_version as flash_app_version, list_ports, security_report, FlashError, SecurityReport,
};
pub use image::{
    parse_firmware_image, parse_partition_table, validate_for_flash, FirmwareImage, ImageError,
    DEFAULT_FLASH_SIZE,
};
pub use release::ReleaseClient;
pub use service::{default_data_dir, FirmwareService, UpdateOptions, UpdateSafetyError};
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
    Safety(#[from] service::UpdateSafetyError),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
}
