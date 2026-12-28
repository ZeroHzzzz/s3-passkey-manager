import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";

import { demo } from "./demo";
import type {
  BackupInfo,
  DeviceInfo,
  FirmwareImageInfo,
  JobInfo,
  PasskeyCredential,
  ReleaseInfo,
  SecurityReport,
  SerialPortInfo,
} from "./types";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const api = {
  isDemo: !isTauri,

  deviceInfo(): Promise<DeviceInfo | null> {
    return isTauri ? invoke("device_info") : demo.deviceInfo();
  },

  setPin(pin: string): Promise<void> {
    return isTauri ? invoke("set_pin", { pin }) : Promise.resolve();
  },

  changePin(currentPin: string, newPin: string): Promise<void> {
    return isTauri
      ? invoke("change_pin", { currentPin, newPin })
      : Promise.resolve();
  },

  listCredentials(pin: string): Promise<PasskeyCredential[]> {
    return isTauri ? invoke("list_credentials", { pin }) : demo.listCredentials(pin);
  },

  latestRelease(): Promise<ReleaseInfo> {
    return isTauri ? invoke("latest_release") : demo.latestRelease();
  },

  downloadLatestFirmware(): Promise<FirmwareImageInfo> {
    return isTauri ? invoke("download_latest_firmware") : demo.downloadLatest();
  },

  inspectFirmware(path: string): Promise<FirmwareImageInfo> {
    return isTauri ? invoke("inspect_firmware", { path }) : demo.inspectFirmware(path);
  },

  listPorts(): Promise<SerialPortInfo[]> {
    return isTauri ? invoke("list_ports") : demo.listPorts();
  },

  dataDir(): Promise<string> {
    return isTauri ? invoke("data_dir") : demo.dataDir();
  },

  backupDir(): Promise<string> {
    return isTauri ? invoke("backup_dir") : Promise.resolve("/demo/backups");
  },

  setBackupDir(path: string | null): Promise<string> {
    return isTauri
      ? invoke("set_backup_dir", { path })
      : Promise.resolve(path ?? "/demo/backups");
  },

  async pickBackupFile(name: string): Promise<string | null> {
    if (!isTauri) return `/demo/backups/${name}`;
    const dir = await invoke<string>("backup_dir");
    const selected = await save({
      defaultPath: `${dir}/${name}`,
      filters: [{ name: "part0 backup", extensions: ["bin"] }],
    });
    return selected ?? null;
  },

  async pickDirectory(): Promise<string | null> {
    if (!isTauri) return "/demo/backups";
    const selected = await open({ multiple: false, directory: true });
    return typeof selected === "string" ? selected : null;
  },

  flashVersion(port: string): Promise<string | null> {
    return isTauri
      ? invoke("flash_firmware_version", { port })
      : Promise.resolve("v8.0-demo");
  },

  securityReport(port: string): Promise<SecurityReport> {
    return isTauri ? invoke("security_report", { port }) : demo.securityReport();
  },

  listBackups(): Promise<BackupInfo[]> {
    return isTauri ? invoke("list_backups") : demo.listBackups();
  },

  createBackup(port?: string | null, path?: string | null): Promise<BackupInfo> {
    return isTauri
      ? invoke("create_backup", { port: port ?? null, path: path ?? null })
      : demo.createBackup();
  },

  restoreBackup(id: string, port?: string | null): Promise<BackupInfo | null> {
    return isTauri
      ? invoke("restore_backup", { id, port: port ?? null })
      : demo.deviceInfo().then(() => null);
  },

  startUpdate(
    imagePath: string,
    port: string,
    backup: boolean,
    backupPath?: string | null,
  ): Promise<JobInfo> {
    return isTauri
      ? invoke("start_update", {
          imagePath,
          port,
          backup,
          backupPath: backupPath ?? null,
        })
      : demo.startUpdate();
  },

  jobStatus(id: string): Promise<JobInfo> {
    return isTauri ? invoke("job_status", { id }) : demo.jobStatus(id);
  },

  async pickFirmwareFile(): Promise<string | null> {
    if (!isTauri) return "/demo/pico_fido_esp32-s3_8.0.bin";
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "ESP32-S3 firmware", extensions: ["bin"] }],
    });
    return typeof selected === "string" ? selected : null;
  },

  async openPath(path: string): Promise<void> {
    if (!isTauri) return;
    await openPath(path);
  },

  async openUrl(url: string): Promise<void> {
    if (!isTauri) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    await openUrl(url);
  },

  async copyText(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
  },
};
