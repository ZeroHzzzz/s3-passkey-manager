use std::path::PathBuf;
use std::sync::Arc;

use passkey_core::{
    CtapError, CtapService, DeviceInfo, FidoDevice, FirmwareImageInfo, FlashError,
    PasskeyCredential, ReleaseError, ReleaseInfo, SerialPortInfo,
};
use tauri::State;

use crate::jobs::{JobInfo, OperationGuard};
use crate::AppState;

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl CommandError {
    fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }
}

impl From<passkey_core::CoreError> for CommandError {
    fn from(error: passkey_core::CoreError) -> Self {
        Self::new(error.code(), error.to_string())
    }
}

impl From<CtapError> for CommandError {
    fn from(error: CtapError) -> Self {
        Self::new(error.code(), error.to_string())
    }
}

impl From<FlashError> for CommandError {
    fn from(error: FlashError) -> Self {
        Self::new(error.code(), error.to_string())
    }
}

impl From<ReleaseError> for CommandError {
    fn from(error: ReleaseError) -> Self {
        Self::new(error.code(), error.to_string())
    }
}

fn internal(error: impl std::fmt::Display) -> CommandError {
    CommandError::new("internal", error.to_string())
}

fn busy() -> CommandError {
    CommandError::new("device_busy", "another device operation is already running")
}

fn acquire(state: &AppState) -> Result<OperationGuard, CommandError> {
    state.operations.try_acquire().ok_or_else(busy)
}

#[tauri::command]
pub async fn list_fido_devices() -> Result<Vec<FidoDevice>, CommandError> {
    tauri::async_runtime::spawn_blocking(CtapService::list_devices)
        .await
        .map_err(internal)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn device_info() -> Result<Option<DeviceInfo>, CommandError> {
    tauri::async_runtime::spawn_blocking(CtapService::device_info)
        .await
        .map_err(internal)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn set_pin(state: State<'_, AppState>, pin: String) -> Result<(), CommandError> {
    let guard = acquire(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        CtapService::set_pin(&pin)
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn change_pin(
    state: State<'_, AppState>,
    current_pin: String,
    new_pin: String,
) -> Result<(), CommandError> {
    let guard = acquire(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        CtapService::change_pin(&current_pin, &new_pin)
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn list_credentials(
    state: State<'_, AppState>,
    pin: String,
) -> Result<Vec<PasskeyCredential>, CommandError> {
    let guard = acquire(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        CtapService::list_credentials(&pin)
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn list_ports() -> Result<Vec<SerialPortInfo>, CommandError> {
    tauri::async_runtime::spawn_blocking(passkey_core::list_ports)
        .await
        .map_err(internal)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn flash_firmware_version(
    state: State<'_, AppState>,
    port: String,
) -> Result<Option<String>, CommandError> {
    let guard = acquire(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        passkey_core::flash_app_version(&port)
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub fn backup_dir(state: State<'_, AppState>) -> String {
    state.service.backup_dir().to_string_lossy().into_owned()
}

#[tauri::command]
pub fn set_backup_dir(
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<String, CommandError> {
    state
        .service
        .set_backup_dir(path.map(PathBuf::from))
        .map(|dir| dir.to_string_lossy().into_owned())
        .map_err(Into::into)
}

#[tauri::command]
pub fn data_dir(state: State<'_, AppState>) -> String {
    state.service.data_dir().to_string_lossy().into_owned()
}

#[tauri::command]
pub fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub async fn security_report(
    state: State<'_, AppState>,
    port: String,
) -> Result<passkey_core::SecurityReport, CommandError> {
    let guard = acquire(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        passkey_core::security_report(&port)
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn latest_release(state: State<'_, AppState>) -> Result<ReleaseInfo, CommandError> {
    state.service.latest_release().await.map_err(Into::into)
}

#[tauri::command]
pub async fn download_latest_firmware(
    state: State<'_, AppState>,
) -> Result<FirmwareImageInfo, CommandError> {
    state
        .service
        .download_latest()
        .await
        .map(|(_, image)| image)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn inspect_firmware(
    state: State<'_, AppState>,
    path: String,
) -> Result<FirmwareImageInfo, CommandError> {
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || service.inspect(PathBuf::from(path)))
        .await
        .map_err(internal)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn list_backups(
    state: State<'_, AppState>,
) -> Result<Vec<passkey_core::BackupInfo>, CommandError> {
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || service.list_backups())
        .await
        .map_err(internal)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn create_backup(
    state: State<'_, AppState>,
    port: Option<String>,
    path: Option<String>,
    before: Option<DeviceInfo>,
) -> Result<passkey_core::BackupInfo, CommandError> {
    let port = port.ok_or_else(|| CommandError::new("no_dfu_port", "no DFU port selected"))?;
    let guard = acquire(&state)?;
    let target = path.map(PathBuf::from);
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        service.backup(&port, before.as_ref(), target.as_deref())
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn restore_backup(
    state: State<'_, AppState>,
    id: String,
    port: Option<String>,
    before: Option<DeviceInfo>,
) -> Result<Option<passkey_core::BackupInfo>, CommandError> {
    let port = port.ok_or_else(|| CommandError::new("no_dfu_port", "no DFU port selected"))?;
    let guard = acquire(&state)?;
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        service.restore(&id, &port, before.as_ref())
    })
    .await
    .map_err(internal)?
    .map_err(Into::into)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn start_update(
    state: State<'_, AppState>,
    image_path: String,
    port: String,
    backup: bool,
    backup_path: Option<String>,
    before: Option<DeviceInfo>,
    expected_sha256: String,
) -> Result<JobInfo, CommandError> {
    if !PathBuf::from(&image_path).is_file() {
        return Err(CommandError::new(
            "image_not_found",
            format!("firmware image not found: {image_path}"),
        ));
    }
    let guard = acquire(&state)?;
    let id = state.jobs.create("firmware-update");
    state.jobs.running(&id, "starting update");

    let jobs = state.jobs.clone();
    let service = Arc::clone(&state.service);
    let job_id = id.clone();
    let backup_target = backup_path.map(PathBuf::from);
    std::thread::spawn(move || {
        let guard = guard;
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            service.update(
                &PathBuf::from(&image_path),
                &port,
                passkey_core::UpdateOptions {
                    backup,
                    backup_target: backup_target.as_deref(),
                    before: before.as_ref(),
                    expected_sha256: Some(expected_sha256.as_str()),
                },
                |line| jobs.log(&job_id, line),
                |value, message| jobs.progress(&job_id, value, message),
            )
        }));
        // Release the lease before publishing the terminal job state: the UI
        // polls status and immediately refreshes the flash version.
        drop(guard);
        match result {
            Ok(Ok(outcome)) => {
                let message = if outcome.after.is_some() {
                    "update complete; device reconnected"
                } else {
                    "write complete; device did not reconnect, replug USB or press RESET"
                };
                match serde_json::to_value(outcome) {
                    Ok(value) => jobs.finish(&job_id, message, value),
                    Err(error) => jobs.fail(&job_id, "json_error", error.to_string()),
                }
            }
            Ok(Err(error)) => jobs.fail(&job_id, error.code(), error.to_string()),
            Err(_) => jobs.fail(&job_id, "panic", "update task panicked"),
        }
    });

    state
        .jobs
        .get(&id)
        .ok_or_else(|| CommandError::new("job_create_failed", "cannot create update job"))
}

#[tauri::command]
pub fn job_status(state: State<'_, AppState>, id: String) -> Result<JobInfo, CommandError> {
    state
        .jobs
        .get(&id)
        .ok_or_else(|| CommandError::new("job_not_found", format!("job not found: {id}")))
}
