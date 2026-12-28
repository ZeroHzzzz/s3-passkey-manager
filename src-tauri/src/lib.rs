mod commands;
mod jobs;

use std::sync::Arc;

use passkey_core::FirmwareService;

use jobs::Jobs;

pub struct AppState {
    pub service: Arc<FirmwareService>,
    pub jobs: Jobs,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState {
        service: Arc::new(FirmwareService::new().expect("cannot initialize firmware service")),
        jobs: Jobs::new(),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::device_info,
            commands::set_pin,
            commands::change_pin,
            commands::list_credentials,
            commands::list_ports,
            commands::data_dir,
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
        .expect("error while running tauri application");
}
