import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Usb,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { CopyButton } from "../components/CopyButton";
import { LogPanel } from "../components/LogPanel";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { api } from "../lib/api";
import { useAsyncData, useJob } from "../lib/hooks";
import { errorMessage, formatBytes, formatDate, formatOffset, shortHex } from "../lib/format";
import type {
  DeviceInfo,
  FirmwareImageInfo,
  JobInfo,
  SecurityReport,
  SerialPortInfo,
} from "../lib/types";
import { cx } from "../lib/cx";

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

function jobProgress(job: JobInfo | null): number {
  return job?.progress ?? 0;
}

export function Firmware({ device, ports, onDeviceRefresh }: FirmwareProps) {
  const releaseState = useAsyncData(() => api.latestRelease(), []);
  const [image, setImage] = useState<FirmwareImageInfo | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [selectedPort, setSelectedPort] = useState<string | null>(null);
  const [backup, setBackup] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: jobError } = useJob(jobId);
  const [actionError, setActionError] = useState<string | null>(null);
  const [security, setSecurity] = useState<SecurityReport | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setSelectedPort((current) => {
      if (current && ports.some((port) => port.device === current)) return current;
      return ports.find((port) => port.isDfu)?.device ?? null;
    });
  }, [ports]);

  useEffect(() => {
    setSecurity(null);
    setSecurityError(null);
  }, [selectedPort]);

  useEffect(() => {
    if (job?.state === "done") onDeviceRefresh();
  }, [job?.state, onDeviceRefresh]);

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
    setConfirming(false);
    setActionError(null);
    try {
      const next = await api.startUpdate(image.path, selectedPort, backup);
      setJobId(next.id);
    } catch (reason) {
      setActionError(errorMessage(reason));
    }
  };

  const release = releaseState.data;
  const running = job?.state === "running" || job?.state === "queued";
  const blockedBySecurity = Boolean(security?.secureBoot || security?.flashEncryption);
  const upToDate = Boolean(
    device && release && device.firmwareVersion === release.tag.replace(/^v/, ""),
  );
  const progress = jobProgress(job);
  const canStart = Boolean(image && selectedPort && !running && !blockedBySecurity);
  const statusLabel = !device
    ? "首次安装"
    : upToDate
      ? "已是最新"
      : release || image
        ? "可更新"
        : "待检查";

  return (
    <>
      <PageHeader
        eyebrow="Firmware"
        title="固件"
        description="首次安装和更新走同一条路径。先备份 part0，再写入合并镜像。"
        actions={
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
        }
      />

      <div className="firmware-page">
        <section className="firmware-card">
          <div className="firmware-head">
            <div className="firmware-version-block">
              <span className="firmware-label">当前设备</span>
              <span className="firmware-version">{device?.firmwareVersion ?? "—"}</span>
            </div>
            <ArrowRight size={18} className="firmware-arrow" />
            <div className="firmware-version-block">
              <span className="firmware-label">最新版本</span>
              <span className="firmware-version firmware-version--muted">
                {release?.tag ?? image?.releaseTag ?? "—"}
              </span>
            </div>
            <Badge
              tone={
                upToDate ? "success" : device && (release || image) ? "accent" : "neutral"
              }
            >
              {statusLabel}
            </Badge>
          </div>

          <p className="firmware-description">
            {release
              ? `${release.name} · ${formatDate(release.publishedAt)} · 写入 0x0，不覆盖 part0`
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
            <div className="firmware-file">
              <div className="firmware-file__icon">
                <FileCheck2 size={18} />
              </div>
              <div className="firmware-file__copy">
                <strong>{image.path.split("/").at(-1)}</strong>
                <span>
                  {formatBytes(image.size)} · {image.flashSizeText} · part0 保留
                </span>
              </div>
              <CopyButton
                value={image.sha256}
                display={shortHex(image.sha256, 8, 6)}
                label="复制 SHA-256"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImage(null);
                  setJobId(null);
                }}
                disabled={running}
              >
                <X size={13} />
                更换
              </Button>
            </div>
          )}

          <div className="firmware-actions">
            {image ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => setConfirming(true)}
                disabled={!canStart}
              >
                {running ? (
                  <Loader2 size={16} className="ui-spin" />
                ) : blockedBySecurity ? (
                  <ShieldAlert size={16} />
                ) : (
                  <Play size={16} />
                )}
                {running
                  ? "更新中…"
                  : blockedBySecurity
                    ? "安全状态不允许"
                    : selectedPort
                      ? device
                        ? "开始更新"
                        : "开始首次安装"
                      : "等待进入 DFU"}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                onClick={download}
                disabled={imageBusy || releaseState.loading || !release}
              >
                {imageBusy ? (
                  <Loader2 size={16} className="ui-spin" />
                ) : (
                  <Download size={16} />
                )}
                {imageBusy ? "正在下载" : upToDate ? "重新安装固件" : "下载最新固件"}
              </Button>
            )}

            {upToDate && !image && (
              <span className="ui-hint">当前已是最新，仍可重新安装。</span>
            )}

            {image && (
              <label className="ui-check firmware-backup">
                <input
                  type="checkbox"
                  checked={backup}
                  onChange={(event) => setBackup(event.target.checked)}
                  disabled={running}
                />
                刷写前备份 part0
              </label>
            )}
          </div>

          {image && !selectedPort && (
            <div className="dfu-inline">
              <span className="dfu-inline__title">进入 DFU</span>
              <span>
                <b>1</b> 按住 <span className="ui-key">BOOT</span>
              </span>
              <ArrowRight size={12} />
              <span>
                <b>2</b> 插拔 USB
              </span>
              <ArrowRight size={12} />
              <span>
                <b>3</b> 松开 <span className="ui-key">BOOT</span>
              </span>
              <span className="dfu-inline__detect">
                <Loader2 size={12} className="ui-spin" />
                正在检测
              </span>
            </div>
          )}

          {image && selectedPort && (
            <div className="firmware-port">
              <Usb size={13} />
              DFU 端口 <code>{selectedPort}</code>
              {ports.length > 1 && (
                <select
                  className="ui-input firmware-port__select"
                  value={selectedPort}
                  onChange={(event) => setSelectedPort(event.target.value)}
                  disabled={running}
                >
                  {ports.map((port) => (
                    <option key={port.device} value={port.device}>
                      {port.device}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {imageError && <Banner tone="danger">{imageError}</Banner>}
          {actionError && <Banner tone="danger">{actionError}</Banner>}
          {jobError && <Banner tone="danger">{jobError}</Banner>}

          {job && (
            <div className="update-simple">
              <div className="update-simple__row">
                <span className="update-simple__message">
                  {job.state === "done" ? (
                    <CheckCircle2 size={15} />
                  ) : running ? (
                    <Loader2 size={15} className="ui-spin" />
                  ) : null}
                  {job.message}
                </span>
                <span className="update-simple__percent">{progress}%</span>
              </div>
              <div className="ui-progress">
                <div
                  className={cx(
                    "ui-progress__bar",
                    running && progress === 0 && "ui-progress__bar--indeterminate",
                  )}
                  style={{ width: `${progress}%` }}
                />
              </div>
              {job.state === "done" && (
                <Banner tone="accent">
                  更新完成。设备已重新连接，正在读取新的固件版本。
                </Banner>
              )}
              {job.log.length > 0 && (
                <details className="advanced advanced--log" open={running}>
                  <summary>查看日志</summary>
                  <LogPanel lines={job.log} />
                </details>
              )}
            </div>
          )}

          <details className="advanced">
            <summary>镜像详情、备份与安全</summary>
            <div className="advanced__body">
              {image ? (
                <div className="image-meta">
                  <div className="image-meta__row">
                    <span className="image-meta__label">大小</span>
                    <span className="image-meta__value">{formatBytes(image.size)}</span>
                  </div>
                  <div className="image-meta__row">
                    <span className="image-meta__label">Flash</span>
                    <span className="image-meta__value">
                      {image.flashSizeText} · {image.flashMode} · {image.flashFreq}
                    </span>
                  </div>
                  <div className="image-meta__row">
                    <span className="image-meta__label">SHA-256</span>
                    <CopyButton value={image.sha256} display={shortHex(image.sha256, 10, 8)} />
                  </div>
                  {image.credentialPartition && (
                    <div className="image-meta__row">
                      <span className="image-meta__label">part0</span>
                      <span className="image-meta__value">
                        {formatOffset(image.credentialPartition.offset)} ·{" "}
                        {formatBytes(image.credentialPartition.size)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="ui-muted text-12">
                  还没有选择镜像。下载官方 release，或从本地选择一个 ESP32-S3 合并 bin。
                </p>
              )}

              {image && image.warnings.length > 0 && (
                <Banner tone="warning" title="镜像带有警告">
                  {image.warnings.join("；")}
                </Banner>
              )}

              <div className="ui-inline ui-inline--between">
                <span className="ui-muted">eFuse 安全状态</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={checkSecurity}
                  disabled={!selectedPort || securityBusy || running}
                >
                  {securityBusy ? <Loader2 size={13} className="ui-spin" /> : "检测"}
                </Button>
              </div>
              {securityError && <div className="ui-hint">{securityError}</div>}
              {security && (
                <div className="stack">
                  <div className="ui-inline">
                    <Badge tone={security.secureBoot ? "warning" : "neutral"}>
                      Secure Boot {security.secureBoot ? "on" : "off"}
                    </Badge>
                    <Badge tone={security.flashEncryption ? "warning" : "neutral"}>
                      Flash Encryption {security.flashEncryption ? "on" : "off"}
                    </Badge>
                  </div>
                  {security.secureBoot && (
                    <Banner tone="danger">
                      Secure Boot 已启用。更新器会拒绝未签名镜像；请使用匹配 eFuse
                      的设备密钥签名。
                    </Banner>
                  )}
                  {security.flashEncryption && (
                    <Banner tone="warning">
                      Flash Encryption 已启用。明文镜像可能无法启动，请确认镜像已按设备方式处理。
                    </Banner>
                  )}
                </div>
              )}

              <div className="ui-inline">
                <ShieldCheck size={14} className="ui-muted" />
                <span className="ui-hint">更新不会整片 erase；part0 会先备份。</span>
              </div>
              {release?.htmlUrl && (
                <button
                  type="button"
                  className="ui-copy"
                  onClick={() => void api.openUrl(release.htmlUrl)}
                >
                  <span>release notes</span>
                  <ArrowRight size={12} />
                </button>
              )}
            </div>
          </details>
        </section>
      </div>

      <Modal
        open={confirming}
        title="确认刷写固件"
        onClose={() => setConfirming(false)}
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>取消</Button>
            <Button
              variant="primary"
              onClick={confirmStart}
              disabled={!canStart || !image}
            >
              {device ? "确认更新" : "确认安装"}
            </Button>
          </>
        }
      >
        {image && (
          <div className="stack">
            <p>
              将把 <strong>{image.path.split("/").at(-1)}</strong> 写入{" "}
              <code>{selectedPort ?? "未选择的端口"}</code>。
            </p>
            <dl className="ui-kv">
              <dt>目标版本</dt>
              <dd>{image.releaseTag ?? "本地镜像"}</dd>
              <dt>大小</dt>
              <dd>{formatBytes(image.size)}</dd>
              <dt>SHA-256</dt>
              <dd className="mono">{shortHex(image.sha256, 12, 10)}</dd>
              <dt>part0</dt>
              <dd>{backup ? "刷写前自动备份" : "不备份（不推荐）"}</dd>
            </dl>
            {blockedBySecurity && (
              <Banner tone="danger">
                目标设备启用了 Secure Boot / Flash Encryption，更新器拒绝未签名镜像。
              </Banner>
            )}
            <Banner tone="info">正式写入前不会清空整片 flash；更新期间不要拔掉 USB。</Banner>
          </div>
        )}
      </Modal>
    </>
  );
}
