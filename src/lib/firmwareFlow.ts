import {
  compareFirmwareVersions,
  displayFirmwareVersion,
  firmwareVersionNumber,
} from "./format";
import type {
  DeviceInfo,
  FirmwareImageInfo,
  JobInfo,
  ReleaseInfo,
} from "./types";

export interface FlashVersionState {
  data: string | null;
  loading: boolean;
  error: string | null;
}

export interface FirmwareViewInput {
  device: DeviceInfo | null;
  flashVersion: FlashVersionState;
  release: ReleaseInfo | null;
  image: FirmwareImageInfo | null;
  backup: boolean;
  port: string | null;
  jobId: string | null;
  job: JobInfo | null;
  jobError: string | null;
  starting: boolean;
  blockedBySecurity: boolean;
}

export type FirmwareStatusTone = "neutral" | "accent" | "success";

export interface FirmwareView {
  currentVersion: string | null;
  targetVersion: string | null;
  firmwareUnknown: boolean;
  hasFirmware: boolean;
  wantsBackup: boolean;
  upToDate: boolean;
  newer: boolean;
  running: boolean;
  resuming: boolean;
  updateBusy: boolean;
  canStart: boolean;
  statusLabel: string;
  statusTone: FirmwareStatusTone;
}

export function deriveFirmwareView(input: FirmwareViewInput): FirmwareView {
  const currentVersion = input.device?.firmwareVersion ?? input.flashVersion.data ?? null;
  // A failed flash-version read must not look like a blank chip: keep the
  // backup enabled so known resident credentials are never overwritten.
  const firmwareUnknown =
    !input.device && !input.flashVersion.loading && input.flashVersion.error !== null;
  const hasFirmware = Boolean(currentVersion) || firmwareUnknown;
  const wantsBackup = firmwareUnknown || (input.backup && hasFirmware);

  const currentNumber = firmwareVersionNumber(currentVersion);
  const targetNumber = firmwareVersionNumber(input.release?.tag);
  const comparison =
    currentNumber && targetNumber
      ? compareFirmwareVersions(currentNumber, targetNumber)
      : null;
  const upToDate = comparison === 0;
  const newer = comparison !== null && comparison > 0;

  const running = input.job?.state === "running" || input.job?.state === "queued";
  // A status-query failure while a job id is persisted means "unknown", not
  // "idle": keep the start button locked until the backend answers again.
  const resuming = input.jobId !== null && (input.job === null || input.jobError !== null);
  const updateBusy = running || input.starting || resuming;
  const canStart = Boolean(
    input.image &&
      input.port &&
      !updateBusy &&
      !input.blockedBySecurity &&
      !input.flashVersion.loading,
  );

  const statusLabel = !hasFirmware
    ? input.flashVersion.loading && !input.device
      ? "读取中…"
      : input.release || input.image
        ? "首次安装"
        : "待检查"
    : firmwareUnknown
      ? "版本未知"
      : upToDate
        ? "已是最新"
        : newer
          ? "高于最新版本"
          : input.release || input.image
            ? "可更新"
            : "待检查";
  const statusTone: FirmwareStatusTone = firmwareUnknown
    ? "neutral"
    : upToDate
      ? "success"
      : hasFirmware
        ? "accent"
        : "neutral";

  return {
    currentVersion,
    targetVersion: displayFirmwareVersion(
      input.release?.tag ?? input.image?.releaseTag ?? null,
    ),
    firmwareUnknown,
    hasFirmware,
    wantsBackup,
    upToDate,
    newer,
    running,
    resuming,
    updateBusy,
    canStart,
    statusLabel,
    statusTone,
  };
}
