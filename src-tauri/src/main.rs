// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    s3_passkey_manager_lib::run().expect("error while running tauri application");
}
