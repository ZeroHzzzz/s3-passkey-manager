import { ArrowRight, FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { FirmwareActions } from "../components/FirmwareActions";
import { FirmwareDetails } from "../components/FirmwareDetails";
import { FirmwareImageFile } from "../components/FirmwareImageFile";
import { FirmwareProgress } from "../components/FirmwareProgress";
import { FirmwareUpdateDialog } from "../components/FirmwareUpdateDialog";
import { api } from "../lib/api";
import {
  useAskBackupPath,
  useAsyncData,
  useBackupDirectory,
  useDfuPort,
  useJob,
} from "../lib/hooks";
import {
  backupFileName,
  compareFirmwareVersions,
  displayFirmwareVersion,
  errorMessage,
  firmwareVersionNumber,
  formatDate,
} from "../lib/format";
import type {
  DeviceInfo,
  FirmwareImageInfo,
  SecurityReport,
  SerialPortInfo,
} from "../lib/types";
import { cx } from "../lib/cx";

const UPDATE_JOB_KEY = "s3pm.updateJob";

interface FirmwareProps {
  device: DeviceInfo | null;
  ports: SerialPortInfo[];
  onDeviceRefresh: () => void;
}

function friendlyReleaseError(message: string): string {
  if (message.includes("no ESP32-S3") || message.includes("invalid release metadata")) {
    return "官方 release 中没有找到 ESP32-S3 固件。可以改用本地文件。";
  }
  if (message.includes("GitHub") || message.includes("cannot reach")) {
    return "无法访问 GitHub release。请检查网络，或改用本地固件。";
  }
  return message;
}

export function Firmware({ device, ports, onDeviceRefresh }: FirmwareProps) {
  const releaseState = useAsyncData(() => api.latestRelease(), []);
  const [image, setImage] = useState<FirmwareImageInfo | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [selectedPort, setSelectedPort] = useDfuPort(ports);
  const [backup, setBackup] = useState(true);
  const [jobId, setJobId] = useState<string | null>(() =>
    localStorage.getItem(UPDATE_JOB_KEY),
  );
  const [starting, setStarting] = useState(false);
  const { job, error: jobError } = useJob(jobId);
  const backupDir = useBackupDirectory();
  const [askBackupPath] = useAskBackupPath();
  const flashVersion = useAsyncData(
    () => (selectedPort ? api.flashVersion(selectedPort) : Promise.resolve(null)),
    [selectedPort],
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [security, setSecurity] = useState<SecurityReport | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setSecurity(null);
    setSecurityError(null);
  }, [selectedPort]);

  useEffect(() => {
    if (jobId) localStorage.setItem(UPDATE_JOB_KEY, jobId);
    else localStorage.removeItem(UPDATE_JOB_KEY);
  }, [jobId]);

  useEffect(() => {
    if (job?.state === "done" || job?.state === "error" || jobError) {
      setStarting(false);
    }
    if (jobError?.includes("job not found")) setJobId(null);
    if (job?.state !== "done") return;
    flashVersion.reload();
    onDeviceRefresh();
  }, [job?.state, jobId, jobError, onDeviceRefresh, flashVersion.reload]);

  const download = async () => {
    setImageBusy(true);
    setImageError(null);
    setActionError(null);
    setJobId(null);
    try {
      setImage(await api.downloadLatestFirmware());
    } catch (reason) {
      setImageError(errorMessage(reason));
    } finally {
      setImageBusy(false);
    }
  };

  const pickLocal = async () => {
    setImageBusy(true);
    setImageError(null);
    setActionError(null);
    setJobId(null);
    try {
      const path = await api.pickFirmwareFile();
      if (path) setImage(await api.inspectFirmware(path));
    } catch (reason) {
      setImageError(errorMessage(reason));
    } finally {
      setImageBusy(false);
    }
  };

  const checkSecurity = async () => {
    if (!selectedPort) return;
    setSecurityBusy(true);
    setSecurityError(null);
    try {
      setSecurity(await api.securityReport(selectedPort));
    } catch (reason) {
      setSecurityError(errorMessage(reason));
    } finally {
      setSecurityBusy(false);
    }
  };

  const confirmStart = async () => {
    if (!image || !selectedPort) return;
    setActionError(null);
    try {
      let target: string | null = null;
      if (wantsBackup && askBackupPath) {
        target = await api.pickBackupFile(backupFileName());
        if (!target) return;
      }
      setConfirming(false);
      setStarting(true);
      try {
        const next = await api.startUpdate(image.path, selectedPort, wantsBackup, target);
        setJobId(next.id);
      } catch (reason) {
        setStarting(false);
        setActionError(errorMessage(reason));
      }
    } catch (reason) {
      setActionError(errorMessage(reason));
    }
  };

  const release = releaseState.data;
  const running = job?.state === "running" || job?.state === "queued";
  const resuming = jobId !== null && job === null && !jobError;
  const updateBusy = running || starting || resuming;
  const blockedBySecurity = Boolean(security?.secureBoot || security?.flashEncryption);
  const currentVersion = device?.firmwareVersion ?? flashVersion.data ?? null;
  const firmwareUnknown = !device && !flashVersion.loading && flashVersion.error !== null;
  // A failed version read must not look like a blank chip: keep the backup
  // enabled so a known part0 is never overwritten without one.
  const hasFirmware = Boolean(currentVersion) || firmwareUnknown;
  const wantsBackup = firmwareUnknown || (backup && hasFirmware);
  const currentNumber = firmwareVersionNumber(currentVersion);
  const targetNumber = firmwareVersionNumber(release?.tag);
  const comparison =
    currentNumber && targetNumber
      ? compareFirmwareVersions(currentNumber, targetNumber)
      : null;
  const upToDate = comparison === 0;
  const newer = comparison !== null && comparison > 0;
  const canStart = Boolean(
    image && selectedPort && !updateBusy && !blockedBySecurity && !flashVersion.loading,
  );
  const statusLabel = !hasFirmware
    ? flashVersion.loading && !device
      ? "读取中…"
      : release || image
        ? "首次安装"
        : "待检查"
    : firmwareUnknown
      ? "版本未知"
      : upToDate
        ? "已是最新"
        : newer
          ? "高于最新版本"
          : release || image
            ? "可更新"
            : "待检查";

  const headerActions = (
    <>
      <Button variant="ghost" onClick={releaseState.reload} disabled={releaseState.loading}>
        <RefreshCw size={15} className={cx(releaseState.loading && "ui-spin")} />
        检查更新
      </Button>
      <Button variant="ghost" onClick={pickLocal} disabled={imageBusy}>
        <FolderOpen size={15} />
        本地文件
      </Button>
    </>
  );

  return (
    <>
      <div className="ui-inline mb-16">{headerActions}</div>

      <div className="firmware-page">
        <section className="firmware-card">
          <div className="firmware-head">
            <div className="firmware-version-block">
              <span className="firmware-label">
                {device ? "当前设备" : "Flash 中的固件"}
              </span>
              <span className="firmware-version">
                {device
                  ? (displayFirmwareVersion(device.firmwareVersion) ?? "—")
                  : flashVersion.error
                    ? "读取失败"
                    : flashVersion.loading
                      ? "读取中…"
                      : (displayFirmwareVersion(flashVersion.data) ?? "—")}
              </span>
            </div>
            <ArrowRight size={18} className="firmware-arrow" />
            <div className="firmware-version-block">
              <span className="firmware-label">最新版本</span>
              <span
                className={cx(
                  "firmware-version",
                  upToDate && "firmware-version--muted",
                )}
              >
                {displayFirmwareVersion(release?.tag ?? image?.releaseTag ?? null) ??
                  "—"}
              </span>
            </div>
            <Badge
              tone={
                firmwareUnknown
                  ? "neutral"
                  : upToDate
                    ? "success"
                    : hasFirmware
                      ? "accent"
                      : "neutral"
              }
            >
              {statusLabel}
            </Badge>
          </div>

          <p className="firmware-description">
            {firmwareUnknown
              ? "无法读取当前版本。为避免覆盖现有凭据，更新必须附带 part0 备份。"
              : release
                ? `发布于 ${formatDate(release.publishedAt)}；写入 0x0，不覆盖 part0`
                : "官方 ESP32-S3 合并镜像。下载后会自动校验分区表，再引导你进入 DFU。"}
          </p>

          {releaseState.loading && (
            <div className="firmware-loading">
              <Loader2 size={14} className="ui-spin" />
              正在读取官方 release…
            </div>
          )}

          {releaseState.error && (
            <Banner tone="warning" title="无法获取官方 release">
              {friendlyReleaseError(releaseState.error)} 也可以直接选择本地 `.bin`。
            </Banner>
          )}

          {image && (
            <FirmwareImageFile
              image={image}
              running={running}
              onClear={() => {
                setImage(null);
                setJobId(null);
              }}
            />
          )}

          <FirmwareActions
            image={image}
            ports={ports}
            port={selectedPort}
            running={updateBusy}
            imageBusy={imageBusy}
            blockedBySecurity={blockedBySecurity}
            canStart={canStart}
            canDownload={!imageBusy && !releaseState.loading && Boolean(release)}
            upToDate={upToDate}
            newer={newer}
            hasFirmware={hasFirmware}
            backup={wantsBackup}
            backupRequired={firmwareUnknown}
            onStart={() => setConfirming(true)}
            onDownload={download}
            onBackupChange={setBackup}
            onPortChange={setSelectedPort}
          />

          {imageError && <Banner tone="danger">{imageError}</Banner>}
          {actionError && <Banner tone="danger">{actionError}</Banner>}
          {jobError && !jobError.includes("job not found") && (
            <Banner tone="danger">{jobError}</Banner>
          )}

          <FirmwareProgress job={job} running={updateBusy} />

      <FirmwareDetails
        image={image}
        release={release}
        hasPort={Boolean(selectedPort)}
            running={updateBusy}
            security={security}
        securityBusy={securityBusy}
        securityError={securityError}
        onCheckSecurity={checkSecurity}
      />
        </section>
      </div>

      <FirmwareUpdateDialog
        open={confirming}
        image={image}
        port={selectedPort}
        backup={wantsBackup}
        blockedBySecurity={blockedBySecurity}
        canStart={canStart}
        hasFirmware={hasFirmware}
        backupDir={backupDir.path}
        backupDirError={backupDir.error}
        askBackup={askBackupPath}
        onChangeBackupDir={backupDir.choose}
        onClose={() => setConfirming(false)}
        onConfirm={confirmStart}
      />
    </>
  );
}
