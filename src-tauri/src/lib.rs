mod commands;
mod jobs;

use std::sync::Arc;

use passkey_core::FirmwareService;
use tauri::{Emitter, Manager};

use jobs::{Jobs, OperationGate};

pub struct AppState {
    pub service: Arc<FirmwareService>,
    pub jobs: Jobs,
    pub operations: OperationGate,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let service = FirmwareService::new().map_err(|error| {
                std::io::Error::other(format!("cannot initialize firmware service: {error}"))
            })?;
            app.manage(AppState {
                service: Arc::new(service),
                jobs: Jobs::new(),
                operations: OperationGate::default(),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.jobs.has_active() || state.operations.is_active() {
                    api.prevent_close();
                    let _ = window.emit("close-blocked", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_fido_devices,
            commands::device_info,
            commands::set_pin,
            commands::change_pin,
            commands::list_credentials,
            commands::list_ports,
            commands::data_dir,
            commands::app_version,
            commands::backup_dir,
            commands::set_backup_dir,
            commands::security_report,
            commands::flash_firmware_version,
            commands::latest_release,
            commands::download_latest_firmware,
            commands::inspect_firmware,
            commands::list_backups,
            commands::create_backup,
            commands::restore_backup,
            commands::start_update,
            commands::job_status,
        ])
        .run(tauri::generate_context!())
}
