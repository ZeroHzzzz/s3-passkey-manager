import { invoke as invokeCommand } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";

import type { DemoApi } from "./demo";
import type {
  BackupInfo,
  CommandErrorShape,
  DeviceInfo,
  FidoDevice,
  FirmwareImageInfo,
  JobInfo,
  PasskeyCredential,
  ReleaseInfo,
  SecurityReport,
  SerialPortInfo,
} from "./types";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class AppError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

function normalize(reason: unknown): CommandErrorShape {
  if (typeof reason === "object" && reason !== null) {
    const candidate = reason as Partial<CommandErrorShape>;
    if (typeof candidate.code === "string" && typeof candidate.message === "string") {
      return { code: candidate.code, message: candidate.message };
    }
    if (reason instanceof Error) {
      return { code: "frontend_error", message: reason.message };
    }
  }
  if (typeof reason === "string") {
    return { code: "frontend_error", message: reason };
  }
  return { code: "frontend_error", message: "发生未知错误" };
}

export function toAppError(reason: unknown): AppError {
  if (reason instanceof AppError) return reason;
  const { code, message } = normalize(reason);
  return new AppError(code, message);
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invokeCommand<T>(command, args);
  } catch (reason) {
    throw toAppError(reason);
  }
}

// The demo backend is a development-only bundle slice; a static import would
// ship its fixtures in the production desktop binary.
let demoPromise: Promise<DemoApi> | null = null;

function demoBackend(): Promise<DemoApi> {
  demoPromise ??= import("./demo").then((module) => module.demo);
  return demoPromise;
}

async function demoCall<T>(callDemo: (demo: DemoApi) => Promise<T>): Promise<T> {
  try {
    return await callDemo(await demoBackend());
  } catch (reason) {
    throw toAppError(reason);
  }
}

export const api = {
  isDemo: !isTauri,
  isTauri,

  deviceInfo(): Promise<DeviceInfo | null> {
    return isTauri ? call("device_info") : demoCall((demo) => demo.deviceInfo());
  },

  listFidoDevices(): Promise<FidoDevice[]> {
    return isTauri ? call("list_fido_devices") : demoCall((demo) => demo.listFidoDevices());
  },

  setPin(pin: string): Promise<void> {
    return isTauri ? call("set_pin", { pin }) : demoCall((demo) => demo.setPin(pin));
  },

  changePin(currentPin: string, newPin: string): Promise<void> {
    return isTauri
      ? call("change_pin", { currentPin, newPin })
      : demoCall((demo) => demo.changePin(currentPin, newPin));
  },

  listCredentials(pin: string): Promise<PasskeyCredential[]> {
    return isTauri
      ? call("list_credentials", { pin })
      : demoCall((demo) => demo.listCredentials(pin));
  },

  latestRelease(): Promise<ReleaseInfo> {
    return isTauri ? call("latest_release") : demoCall((demo) => demo.latestRelease());
  },

  downloadLatestFirmware(): Promise<FirmwareImageInfo> {
    return isTauri
      ? call("download_latest_firmware")
      : demoCall((demo) => demo.downloadLatest());
  },

  inspectFirmware(path: string): Promise<FirmwareImageInfo> {
    return isTauri
      ? call("inspect_firmware", { path })
      : demoCall((demo) => demo.inspectFirmware(path));
  },

  listPorts(): Promise<SerialPortInfo[]> {
    return isTauri ? call("list_ports") : demoCall((demo) => demo.listPorts());
  },

  dataDir(): Promise<string> {
    return isTauri ? call("data_dir") : demoCall((demo) => demo.dataDir());
  },

  version(): Promise<string> {
    return isTauri ? call("app_version") : demoCall((demo) => demo.version());
  },

  backupDir(): Promise<string> {
    return isTauri ? call("backup_dir") : demoCall((demo) => demo.backupDir());
  },

  setBackupDir(path: string | null): Promise<string> {
    return isTauri
      ? call("set_backup_dir", { path })
      : demoCall((demo) => demo.setBackupDir(path));
  },

  async pickBackupFile(name: string): Promise<string | null> {
    if (!isTauri) return `/demo/backups/${name}`;
    const dir = await call<string>("backup_dir");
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
      ? call("flash_firmware_version", { port })
      : demoCall((demo) => demo.flashVersion(port));
  },

  securityReport(port: string): Promise<SecurityReport> {
    return isTauri
      ? call("security_report", { port })
      : demoCall((demo) => demo.securityReport(port));
  },

  listBackups(): Promise<BackupInfo[]> {
    return isTauri ? call("list_backups") : demoCall((demo) => demo.listBackups());
  },

  createBackup(
    port?: string | null,
    path?: string | null,
    before?: DeviceInfo | null,
  ): Promise<BackupInfo> {
    return isTauri
      ? call("create_backup", { port: port ?? null, path: path ?? null, before: before ?? null })
      : demoCall((demo) => demo.createBackup());
  },

  restoreBackup(
    id: string,
    port?: string | null,
    before?: DeviceInfo | null,
  ): Promise<BackupInfo | null> {
    return isTauri
      ? call("restore_backup", { id, port: port ?? null, before: before ?? null })
      : demoCall((demo) => demo.restoreBackup(id));
  },

  startUpdate(
    imagePath: string,
    expectedSha256: string,
    port: string,
    backup: boolean,
    backupPath?: string | null,
    before?: DeviceInfo | null,
  ): Promise<JobInfo> {
    return isTauri
      ? call("start_update", {
          imagePath,
          expectedSha256,
          port,
          backup,
          backupPath: backupPath ?? null,
          before: before ?? null,
        })
      : demoCall((demo) => demo.startUpdate());
  },

  jobStatus(id: string): Promise<JobInfo> {
    return isTauri ? call("job_status", { id }) : demoCall((demo) => demo.jobStatus(id));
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

  async onCloseBlocked(handler: () => void): Promise<() => void> {
    if (!isTauri) return () => undefined;
    return listen("close-blocked", () => handler());
  },
};
