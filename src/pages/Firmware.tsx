import {
  Cable,
  CheckCircle2,
  Download,
  ExternalLink,
  FileWarning,
  FolderOpen,
  HardDriveDownload,
  Info,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Usb,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CopyButton } from "../components/CopyButton";
import { LogPanel } from "../components/LogPanel";
import { PageHeader } from "../components/PageHeader";
import { Stepper, type Step } from "../components/Stepper";
import { api } from "../lib/api";
import { useAsyncData, useJob, usePorts } from "../lib/hooks";
import {
  errorMessage,
  formatBytes,
  formatDate,
  formatOffset,
  shortHex,
} from "../lib/format";
import type {
  DeviceInfo,
  FirmwareImageInfo,
  JobInfo,
  SecurityReport,
} from "../lib/types";
import { cx } from "../lib/cx";

interface FirmwareProps {
  device: DeviceInfo | null;
  onDeviceRefresh: () => void;
}

function phaseFor(job: JobInfo | null, image: FirmwareImageInfo | null, port: string | null) {
  if (!job) {
    if (image && port) return 3;
    if (image) return 2;
    return 0;
  }
  if (job.state === "done") return 6;
  if (job.state === "error") return 1;
  if (job.progress < 15) return 1;
  if (job.progress < 30) return 2;
  if (job.progress < 50) return 3;
  if (job.progress < 75) return 4;
  return 5;
}

export function Firmware({ device, onDeviceRefresh }: FirmwareProps) {
  const releaseState = useAsyncData(() => api.latestRelease(), []);
  const [image, setImage] = useState<FirmwareImageInfo | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const ports = usePorts();
  const [selectedPort, setSelectedPort] = useState<string | null>(null);
  const [backup, setBackup] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: jobError } = useJob(jobId);
  const [actionError, setActionError] = useState<string | null>(null);
  const [security, setSecurity] = useState<SecurityReport | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPort((current) => {
      if (current && ports.some((port) => port.device === current)) return current;
      return ports.find((port) => port.isDfu)?.device ?? null;
    });
  }, [ports]);

  useEffect(() => {
    if (job?.state === "done") onDeviceRefresh();
  }, [job?.state, onDeviceRefresh]);

  useEffect(() => {
    setSecurity(null);
    setSecurityError(null);
  }, [selectedPort]);

  const download = async () => {
    setImageBusy(true);
    setImageError(null);
    setActionError(null);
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

  const start = async () => {
    if (!image || !selectedPort) return;
    setActionError(null);
    try {
      const next = await api.startUpdate(image.path, selectedPort, backup);
      setJobId(next.id);
    } catch (reason) {
      setActionError(errorMessage(reason));
    }
  };

  const steps = useMemo<Step[]>(() => {
    const phase = phaseFor(job, image, selectedPort);
    const state = (index: number) => {
      if (job?.state === "error" && index === phase) return "error" as const;
      if (phase >= 6) return "done" as const;
      if (index < phase) return "done" as const;
      if (index === phase) return "active" as const;
      return "pending" as const;
    };
    return [
      {
        title: "获取镜像",
        description: image?.releaseTag ? `pico-fido ${image.releaseTag}` : "官方 release 或本地文件",
        state: state(0),
      },
      {
        title: "校验镜像",
        description: "ESP32-S3 头部、分区表、part0 重叠检查",
        state: state(1),
      },
      {
        title: "进入 DFU",
        description: selectedPort ? `检测到 ${selectedPort}` : "按住 BOOT，插拔 USB",
        state: state(2),
      },
      {
        title: "备份 part0",
        description: backup ? "写入本地备份，保留 resident keys" : "已跳过备份",
        state: state(3),
      },
      {
        title: "写入镜像",
        description: "合并 bin 写入 0x0，不整片 erase",
        state: state(4),
      },
      {
        title: "验证版本",
        description: "等待 HID 重新枚举并读取固件版本",
        state: state(5),
      },
    ];
  }, [job, image, selectedPort, backup]);

  const running = job?.state === "running" || job?.state === "queued";
  const release = releaseState.data;
  const upToDate = Boolean(device && release && device.firmwareVersion === release.tag.replace(/^v/, ""));

  return (
    <>
      <PageHeader
        eyebrow="Firmware lifecycle"
        title="固件"
        description="下载官方 pico-fido 固件，校验后通过 ESP32-S3 ROM DFU 写入。更新不会覆盖 part0。"
        actions={
          <>
            <Button
              variant="ghost"
              onClick={releaseState.reload}
              disabled={releaseState.loading}
            >
              <RefreshCw size={15} className={cx(releaseState.loading && "ui-spin")} />
              检查更新
            </Button>
            <Button variant="secondary" onClick={pickLocal} disabled={imageBusy}>
              <FolderOpen size={15} />
              选择本地文件
            </Button>
          </>
        }
      />

      <div className="firmware-layout">
        <div className="stack">
          <section className="release-card">
            <div className="ui-inline ui-inline--between">
              <div className="release-versions">
                <div className="release-version">
                  <span className="release-version__label">当前设备</span>
                  <span className="release-version__value">
                    {device?.firmwareVersion ?? "—"}
                  </span>
                </div>
                <span className="release-arrow">→</span>
                <div className="release-version">
                  <span className="release-version__label">最新 release</span>
                  <span className="release-version__value release-version__value--muted">
                    {release?.tag ?? "—"}
                  </span>
                </div>
              </div>
              {upToDate ? (
                <Badge tone="success">
                  <CheckCircle2 size={11} />
                  已是最新
                </Badge>
              ) : (
                <Badge tone={device ? "accent" : "neutral"}>
                  {device ? "可更新" : "首次安装"}
                </Badge>
              )}
            </div>

            {releaseState.loading && (
              <div className="ui-inline ui-muted">
                <Loader2 size={14} className="ui-spin" />
                正在读取 GitHub release…
              </div>
            )}
            {releaseState.error && <Banner tone="danger">{releaseState.error}</Banner>}
            {release && (
              <>
                <p className="ui-muted text-12">
                  {release.name} · 发布于 {formatDate(release.publishedAt)} ·{" "}
                  {release.asset.name} · {formatBytes(release.asset.size)}
                </p>
                <div className="release-meta">
                  <Badge tone="neutral">ESP32-S3</Badge>
                  <Badge tone="neutral">4 MB flash</Badge>
                  <Badge tone="neutral">merged bin</Badge>
                  {release.htmlUrl && (
                    <button
                      type="button"
                      className="ui-copy"
                      onClick={() => void api.openUrl(release.htmlUrl)}
                    >
                      <span>release notes</span>
                      <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="release-actions">
              <Button variant="primary" onClick={download} disabled={imageBusy}>
                {imageBusy ? <Loader2 size={15} className="ui-spin" /> : <Download size={15} />}
                {image ? "重新下载" : "下载最新固件"}
              </Button>
              {image && (
                <Button variant="secondary" onClick={() => setImage(null)}>
                  清除镜像
                </Button>
              )}
            </div>
          </section>

          {(imageError || actionError || jobError) && (
            <Banner tone="danger">{imageError ?? actionError ?? jobError}</Banner>
          )}

          <Card
            title="更新流程"
            description="先备份 part0，再写入合并镜像；不执行整片 erase。"
            actions={
              job ? (
                <Badge tone={job.state === "done" ? "success" : job.state === "error" ? "danger" : "accent"}>
                  {job.state === "done" ? "完成" : job.state === "error" ? "失败" : "进行中"}
                </Badge>
              ) : (
                <Badge tone="neutral">待开始</Badge>
              )
            }
          >
            <div className="update-panel">
              <div className="update-status">
                <div>
                  <div className="update-status__text">
                    {job?.message ?? (image ? "镜像已就绪" : "等待选择固件")}
                  </div>
                  <div className="update-status__meta">
                    {job
                      ? `${job.progress}% · ${job.kind}`
                      : selectedPort
                        ? `DFU 端口 ${selectedPort}`
                        : "未检测到 ESP32-S3 下载端口"}
                  </div>
                </div>
                {running ? (
                  <Loader2 size={18} className="ui-spin ui-muted" />
                ) : job?.state === "done" ? (
                  <CheckCircle2 size={18} className="ui-muted" />
                ) : (
                  <HardDriveDownload size={18} className="ui-muted" />
                )}
              </div>

              <div className="ui-progress">
                <div
                  className={cx(
                    "ui-progress__bar",
                    running && !job?.progress && "ui-progress__bar--indeterminate",
                  )}
                  style={{ width: `${job?.progress ?? 0}%` }}
                />
              </div>

              <Stepper steps={steps} />

              <div className="ui-divider" />

              <div className="stack">
                <label className="ui-field">
                  <span className="ui-label">DFU 端口</span>
                  <select
                    className="ui-input"
                    value={selectedPort ?? ""}
                    onChange={(event) => setSelectedPort(event.target.value || null)}
                    disabled={running}
                  >
                    <option value="">未检测到下载端口</option>
                    {ports.map((port) => (
                      <option key={port.device} value={port.device}>
                        {port.device} · {port.description ?? "ESP32-S3"}
                      </option>
                    ))}
                  </select>
                  <span className="ui-hint">
                    如果列表为空：按住 BOOT，插拔 USB（或按 RESET），然后松开 BOOT。
                  </span>
                </label>

                <label className="ui-check">
                  <input
                    type="checkbox"
                    checked={backup}
                    onChange={(event) => setBackup(event.target.checked)}
                    disabled={running}
                  />
                  刷写前备份 part0（推荐，保留 resident keys）
                </label>

                <div className="ui-inline">
                  <Button
                    variant="primary"
                    onClick={start}
                    disabled={!image || !selectedPort || running || imageBusy}
                  >
                    <Play size={15} />
                    {running ? "更新中…" : device ? "开始更新" : "开始首次安装"}
                  </Button>
                  {!selectedPort && (
                    <span className="ui-hint">
                      <Cable size={12} /> 等待设备进入 DFU
                    </span>
                  )}
                </div>
              </div>

              {job && job.log.length > 0 && <LogPanel lines={job.log} />}
            </div>
          </Card>
        </div>

        <div className="stack">
          <Card title="镜像详情" description="写入前会再次执行同样的校验。">
            {image ? (
              <div className="image-meta">
                <div className="image-meta__row">
                  <span className="image-meta__label">文件</span>
                  <span className="image-meta__value">{image.path.split("/").at(-1)}</span>
                </div>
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
                  <CopyButton
                    value={image.sha256}
                    display={shortHex(image.sha256, 10, 8)}
                    label="复制 SHA-256"
                  />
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
                {image.appPartition && (
                  <div className="image-meta__row">
                    <span className="image-meta__label">app</span>
                    <span className="image-meta__value">
                      {formatOffset(image.appPartition.offset)} ·{" "}
                      {formatBytes(image.appPartition.size)}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="ui-muted text-12">
                还没有选择镜像。可以下载官方 release，或从本地选择一个 ESP32-S3 合并 bin。
              </div>
            )}

            {image && image.warnings.length > 0 && (
              <div className="mt-14">
                <Banner tone="warning" title="镜像带有警告" icon={<FileWarning size={15} />}>
                  {image.warnings.join("；")}
                </Banner>
              </div>
            )}
          </Card>

          <Card title="DFU 操作" description="pico-fido 当前没有软件重启到下载模式的命令。">
            <div className="dfu-instructions">
              <div className="dfu-step">
                <span className="dfu-step__num">1</span>
                <span>
                  按住板上的 <span className="ui-key">BOOT</span> 键。
                </span>
              </div>
              <div className="dfu-step">
                <span className="dfu-step__num">2</span>
                <span>
                  插拔 USB，或按一下 <span className="ui-key">RESET</span>。
                </span>
              </div>
              <div className="dfu-step">
                <span className="dfu-step__num">3</span>
                <span>松开 BOOT，等待端口列表里出现 ESP32-S3。</span>
              </div>
              <div className="dfu-step">
                <span className="dfu-step__num">4</span>
                <span>点击“开始更新”。刷写完成后设备会自动重启。</span>
              </div>
            </div>
            <div className="mt-14">
              <Banner tone="info" icon={<Usb size={15} />}>
                ESP32-S3 的 USB Serial/JTAG 端口在设备正常运行时不可见，因为 pico-fido 的
                USB OTG 占用了 PHY。必须进入 ROM 下载模式。
              </Banner>
            </div>
          </Card>

          <Card title="安全边界" description="更新器不会替你处理 eFuse。">
            <div className="stack">
              <div className="ui-inline">
                <ShieldCheck size={15} className="ui-muted" />
                <span className="ui-muted">写入前检查镜像不会覆盖 part0</span>
              </div>
              <div className="ui-inline">
                <ShieldAlert size={15} className="ui-muted" />
                <span className="ui-muted">Secure Boot 设备需要匹配签名的镜像</span>
              </div>
              <div className="ui-inline">
                <Info size={15} className="ui-muted" />
                <span className="ui-muted">官方二进制没有独立校验和签名，SHA-256 只用于比对</span>
              </div>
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
                    <Banner tone="warning">
                      Secure Boot 已启用。更新器会拒绝写入未签名的镜像；请使用匹配 eFuse
                      的设备密钥签名。
                    </Banner>
                  )}
                  {security.flashEncryption && (
                    <Banner tone="warning">
                      Flash Encryption 已启用。明文镜像可能无法启动，更新前请确认镜像已按设备
                      的加密方式处理。
                    </Banner>
                  )}
                </div>
              )}
              {device?.secureBoot === false && (
                <Banner tone="warning">
                  当前设备未启用 Secure Boot / Flash Encryption。更新可以正常进行，但设备丢失后
                  part0 可能被读取。
                </Banner>
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
