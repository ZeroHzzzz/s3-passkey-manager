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
import { deriveFirmwareView } from "../lib/firmwareFlow";
import {
  backupFileName,
  displayFirmwareVersion,
  errorMessage,
  formatDate,
} from "../lib/format";
import {
  useAskBackupPath,
  useAsyncData,
  useBackupDirectory,
  useDfuPort,
  useJob,
} from "../lib/hooks";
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
  lastDevice: DeviceInfo | null;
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

export function Firmware({
  device,
  lastDevice,
  ports,
  onDeviceRefresh,
}: FirmwareProps) {
  const releaseState = useAsyncData(() => api.latestRelease(), "latest-release");
  const [image, setImage] = useState<FirmwareImageInfo | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [selectedPort, setSelectedPort] = useDfuPort(ports);
  const [backup, setBackup] = useState(true);
  const [jobId, setJobId] = useState<string | null>(() =>
    localStorage.getItem(UPDATE_JOB_KEY),
  );
  const [starting, setStarting] = useState(false);
  const { job, error: jobError, errorCode: jobErrorCode } = useJob(jobId);
  const backupDir = useBackupDirectory();
  const [askBackupPath] = useAskBackupPath();
  const flashVersion = useAsyncData(
    () => (selectedPort ? api.flashVersion(selectedPort) : Promise.resolve(null)),
    `flash-version:${selectedPort ?? ""}`,
  );
  const reloadFlashVersion = flashVersion.reload;
  const [actionError, setActionError] = useState<string | null>(null);
  const [security, setSecurity] = useState<SecurityReport | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [staleJob, setStaleJob] = useState(false);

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
    if (jobErrorCode === "job_not_found") {
      setJobId(null);
      setStaleJob(true);
    }
    if (job?.state !== "done") return;
    reloadFlashVersion();
    onDeviceRefresh();
  }, [job?.state, jobError, jobErrorCode, onDeviceRefresh, reloadFlashVersion]);

  const download = async () => {
    setImageBusy(true);
    setImageError(null);
    setActionError(null);
    setJobId(null);
    setStaleJob(false);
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
    setStaleJob(false);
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
    setStarting(true);
    try {
      let target: string | null = null;
      if (wantsBackup && askBackupPath) {
        target = await api.pickBackupFile(backupFileName());
        if (!target) {
          setStarting(false);
          return;
        }
      }
      setConfirming(false);
      const next = await api.startUpdate(
        image.path,
        image.sha256,
        selectedPort,
        wantsBackup,
        target,
        lastDevice,
      );
      setJobId(next.id);
      setStaleJob(false);
    } catch (reason) {
      setStarting(false);
      setActionError(errorMessage(reason));
    }
  };

  const release = releaseState.data;
  const blockedBySecurity = Boolean(security?.secureBoot || security?.flashEncryption);
  const view = deriveFirmwareView({
    device,
    flashVersion: {
      data: flashVersion.data,
      loading: flashVersion.loading,
      error: flashVersion.error,
    },
    release,
    image,
    backup,
    port: selectedPort,
    jobId,
    job,
    jobError,
    starting,
    blockedBySecurity,
  });
  const wantsBackup = view.wantsBackup;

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
                  view.upToDate && "firmware-version--muted",
                )}
              >
                {view.targetVersion ?? "—"}
              </span>
            </div>
            <Badge tone={view.statusTone}>{view.statusLabel}</Badge>
          </div>

          <p className="firmware-description">
            {view.firmwareUnknown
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

          {staleJob && (
            <Banner tone="warning" title="上一次更新状态未知">
              应用重启后找不到原来的任务；设备可能仍处于 DFU 或写入不完整。请重新读取版本，
              必要时重新安装固件。
            </Banner>
          )}

          {image && (
            <FirmwareImageFile
              image={image}
              running={view.running}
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
            running={view.updateBusy}
            imageBusy={imageBusy}
            blockedBySecurity={blockedBySecurity}
            canStart={view.canStart}
            canDownload={!imageBusy && !releaseState.loading && Boolean(release)}
            upToDate={view.upToDate}
            newer={view.newer}
            hasFirmware={view.hasFirmware}
            backup={view.wantsBackup}
            backupRequired={view.firmwareUnknown}
            onStart={() => setConfirming(true)}
            onDownload={download}
            onBackupChange={setBackup}
            onPortChange={setSelectedPort}
          />

          {imageError && <Banner tone="danger">{imageError}</Banner>}
          {actionError && <Banner tone="danger">{actionError}</Banner>}
          {jobError && jobErrorCode !== "job_not_found" && (
            <Banner tone="danger">{jobError}</Banner>
          )}

          <FirmwareProgress job={job} running={view.updateBusy} />

          <FirmwareDetails
            image={image}
            release={release}
            hasPort={Boolean(selectedPort)}
            running={view.updateBusy}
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
        backup={view.wantsBackup}
        blockedBySecurity={blockedBySecurity}
        canStart={view.canStart}
        hasFirmware={view.hasFirmware}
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
