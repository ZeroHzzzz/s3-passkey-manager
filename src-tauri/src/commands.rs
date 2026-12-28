use std::path::PathBuf;
use std::sync::Arc;

use passkey_core::{
    CtapService, DeviceInfo, FirmwareImageInfo, PasskeyCredential, ReleaseInfo, SerialPortInfo,
};
use tauri::State;

use crate::jobs::JobInfo;
use crate::AppState;

fn map_err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[tauri::command]
pub async fn device_info() -> Result<Option<DeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(CtapService::device_info)
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn set_pin(pin: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || CtapService::set_pin(&pin))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn change_pin(current_pin: String, new_pin: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || CtapService::change_pin(&current_pin, &new_pin))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn list_credentials(pin: String) -> Result<Vec<PasskeyCredential>, String> {
    tauri::async_runtime::spawn_blocking(move || CtapService::list_credentials(&pin))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub fn list_ports() -> Vec<SerialPortInfo> {
    passkey_core::list_ports()
}

#[tauri::command]
pub async fn flash_firmware_version(port: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || passkey_core::flash_app_version(&port))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub fn backup_dir(state: State<'_, AppState>) -> String {
    state.service.backup_dir().to_string_lossy().into_owned()
}

#[tauri::command]
pub fn set_backup_dir(state: State<'_, AppState>, path: Option<String>) -> Result<String, String> {
    state
        .service
        .set_backup_dir(path.map(PathBuf::from))
        .map(|dir| dir.to_string_lossy().into_owned())
        .map_err(map_err)
}

#[tauri::command]
pub fn data_dir() -> String {
    passkey_core::default_data_dir()
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
pub async fn security_report(port: String) -> Result<passkey_core::SecurityReport, String> {
    tauri::async_runtime::spawn_blocking(move || passkey_core::security_report(&port))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn latest_release(state: State<'_, AppState>) -> Result<ReleaseInfo, String> {
    state.service.latest_release().await.map_err(map_err)
}

#[tauri::command]
pub async fn download_latest_firmware(
    state: State<'_, AppState>,
) -> Result<FirmwareImageInfo, String> {
    state
        .service
        .download_latest()
        .await
        .map(|(_, image)| image)
        .map_err(map_err)
}

#[tauri::command]
pub fn inspect_firmware(
    state: State<'_, AppState>,
    path: String,
) -> Result<FirmwareImageInfo, String> {
    state.service.inspect(PathBuf::from(path)).map_err(map_err)
}

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> Result<Vec<passkey_core::BackupInfo>, String> {
    state.service.list_backups().map_err(map_err)
}

#[tauri::command]
pub async fn create_backup(
    state: State<'_, AppState>,
    port: Option<String>,
    path: Option<String>,
) -> Result<passkey_core::BackupInfo, String> {
    let port = port.ok_or_else(|| "no DFU port selected".to_string())?;
    let target = path.map(PathBuf::from);
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || service.backup(&port, None, target.as_deref()))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub async fn restore_backup(
    state: State<'_, AppState>,
    id: String,
    port: Option<String>,
) -> Result<Option<passkey_core::BackupInfo>, String> {
    let port = port.ok_or_else(|| "no DFU port selected".to_string())?;
    let service = Arc::clone(&state.service);
    tauri::async_runtime::spawn_blocking(move || service.restore(&id, &port))
        .await
        .map_err(map_err)?
        .map_err(map_err)
}

#[tauri::command]
pub fn start_update(
    state: State<'_, AppState>,
    image_path: String,
    port: String,
    backup: bool,
    backup_path: Option<String>,
) -> Result<JobInfo, String> {
    if !PathBuf::from(&image_path).is_file() {
        return Err(format!("firmware image not found: {image_path}"));
    }
    let id = state.jobs.create("firmware-update");
    state.jobs.running(&id, "准备更新");

    let jobs = state.jobs.clone();
    let service = Arc::clone(&state.service);
    let job_id = id.clone();
    let backup_target = backup_path.map(PathBuf::from);
    let before = CtapService::device_info().ok().flatten();

    std::thread::spawn(move || {
        let result = service.update(
            &PathBuf::from(&image_path),
            &port,
            passkey_core::UpdateOptions {
                backup,
                backup_target: backup_target.as_deref(),
                before: before.as_ref(),
            },
            |line| jobs.log(&job_id, line),
            |value, message| jobs.progress(&job_id, value, message),
        );
        match result {
            Ok(outcome) => {
                let message = if outcome.after.is_some() {
                    "更新完成，设备已重新连接"
                } else {
                    "写入完成，设备未重新连接；请拔插 USB 或按 RESET"
                };
                match serde_json::to_value(outcome) {
                    Ok(value) => jobs.finish(&job_id, message, value),
                    Err(error) => jobs.fail(&job_id, error.to_string()),
                }
            }
            Err(error) => jobs.fail(&job_id, error.to_string()),
        }
    });

    state
        .jobs
        .get(&id)
        .ok_or_else(|| "cannot create update job".to_string())
}

#[tauri::command]
pub fn job_status(state: State<'_, AppState>, id: String) -> Result<JobInfo, String> {
    state
        .jobs
        .get(&id)
        .ok_or_else(|| format!("job not found: {id}"))
}
