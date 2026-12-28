import {
  Archive,
  Fingerprint,
  HardDriveDownload,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Usb,
} from "lucide-react";

import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { DeviceIllustration } from "../components/DeviceIllustration";
import { PageHeader } from "../components/PageHeader";
import { Stat } from "../components/Stat";
import { formatRelative } from "../lib/format";
import type { PageId, PresenceState } from "../lib/types";
import { cx } from "../lib/cx";

interface DashboardProps {
  presence: PresenceState;
  onNavigate: (page: PageId) => void;
}

export function Dashboard({ presence, onNavigate }: DashboardProps) {
  const { device, kind, dfuPort, error, loading, refresh } = presence;
  const isFido = kind === "fido" && device != null;
  const isDfu = kind === "dfu";
  const isSerial = kind === "serial";
  const isError = kind === "error";
  const hardeningKnown =
    isFido && device.secureBoot != null && device.flashEncryption != null;
  const hardened = Boolean(device?.secureBoot && device?.flashEncryption);
  const pinTone =
    isFido && device.pinRetries != null
      ? device.pinRetries <= 3
        ? "danger"
        : "success"
      : undefined;
  const dotClass = isFido
    ? "is-online"
    : isDfu
      ? "is-dfu"
      : isError
        ? "is-error"
        : isSerial
          ? "is-warning"
          : undefined;

  const kicker = isFido
    ? "FIDO connected"
    : isDfu
      ? "ESP32-S3 download mode"
      : isSerial
        ? "USB serial"
        : isError
          ? "Device error"
          : "Waiting for device";

  return (
    <>
      <PageHeader
        eyebrow="Device overview"
        title="概览"
        description="设备状态、固件版本与 resident passkey 清单。"
        actions={
          <>
            <Button variant="ghost" onClick={refresh} disabled={loading}>
              <RefreshCw size={15} className={cx(loading && "ui-spin")} />
              刷新
            </Button>
            <Button variant="primary" onClick={() => onNavigate("firmware")}>
              <HardDriveDownload size={15} />
              固件
            </Button>
          </>
        }
      />

      <div className="stack-lg">
        <section className="dashboard-hero">
          <div className="dashboard-hero__body">
            <div className="hero-kicker">
              <span className={cx("status-dot", dotClass)} />
              {kicker}
            </div>
            <div>
              <h2 className="hero-title">
                {isFido ? (
                  <>
                    你的 <em>pico-fido</em> 已就绪
                  </>
                ) : isDfu ? (
                  <>
                    检测到 <em>ESP32-S3</em> 下载模式
                  </>
                ) : isSerial ? (
                  <>检测到 USB 串口设备</>
                ) : isError ? (
                  <>设备访问失败</>
                ) : (
                  <>插入你的安全密钥</>
                )}
              </h2>
              <p className="hero-subtitle">
                {isFido
                  ? "通过 USB HID 连接。可以管理 resident passkey、备份凭证分区，或检查官方固件更新。"
                  : isDfu
                    ? "还没有运行 pico-fido。可以安装官方固件；安装前会先备份 part0。"
                    : isSerial
                      ? "这个端口不是 FIDO key。若它是 ESP32-S3，按住 BOOT 插 USB 进入下载模式，再安装固件。"
                      : isError
                        ? (error ?? "无法打开设备，请检查权限或是否被其他程序占用。")
                        : "插上 ESP32-S3 SuperMini。应用每 4 秒自动检测，不需要手动刷新。"}
              </p>
            </div>

            <div className="hero-meta">
              {isFido && device ? (
                <>
                  <span>
                    设备 <strong>{device.product ?? "—"}</strong>
                  </span>
                  <span>
                    序列号 <strong>{device.serial ?? "—"}</strong>
                  </span>
                  <span>
                    固件 <strong>{device.firmwareVersion}</strong>
                  </span>
                  <span>
                    最近 <strong>{formatRelative(device.lastSeen)}</strong>
                  </span>
                </>
              ) : isDfu ? (
                <>
                  <span>
                    端口 <strong>{dfuPort?.device ?? "—"}</strong>
                  </span>
                  <span>
                    状态 <strong>下载模式</strong>
                  </span>
                  <span>
                    建议 <strong>安装固件</strong>
                  </span>
                </>
              ) : isSerial ? (
                <>
                  <span>
                    端口 <strong>{presence.serialPort?.device ?? "—"}</strong>
                  </span>
                  <span>
                    状态 <strong>非 FIDO 设备</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    设备 <strong>—</strong>
                  </span>
                  <span>
                    固件 <strong>—</strong>
                  </span>
                </>
              )}
            </div>

            <div className="hero-actions">
              {isFido ? (
                <>
                  <Button variant="primary" onClick={() => onNavigate("passkeys")}>
                    <KeyRound size={15} />
                    管理 Passkeys
                  </Button>
                  <Button onClick={() => onNavigate("backups")}>
                    <Archive size={15} />
                    备份凭证
                  </Button>
                </>
              ) : isDfu ? (
                <>
                  <Button variant="primary" onClick={() => onNavigate("firmware")}>
                    <HardDriveDownload size={15} />
                    安装固件
                  </Button>
                  <Button onClick={() => onNavigate("backups")}>
                    <Archive size={15} />
                    查看备份
                  </Button>
                </>
              ) : isSerial ? (
                <>
                  <Button variant="primary" onClick={() => onNavigate("firmware")}>
                    <HardDriveDownload size={15} />
                    打开固件页
                  </Button>
                  <Button variant="ghost" onClick={refresh} disabled={loading}>
                    <RefreshCw size={15} />
                    重新检测
                  </Button>
                </>
              ) : isError ? (
                <>
                  <Button variant="primary" onClick={refresh} disabled={loading}>
                    <RefreshCw size={15} className={cx(loading && "ui-spin")} />
                    重试
                  </Button>
                  <Button variant="ghost" onClick={() => onNavigate("firmware")}>
                    打开固件页
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" onClick={() => onNavigate("firmware")}>
                    <HardDriveDownload size={15} />
                    安装固件
                  </Button>
                  <Button variant="ghost" onClick={() => onNavigate("passkeys")}>
                    管理 Passkeys
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="dashboard-hero__aside">
            <DeviceIllustration />
          </div>
        </section>

        <div className="stat-grid">
          <Stat
            label="固件版本"
            value={isFido && device ? device.firmwareVersion : "—"}
            note={
              isFido && device
                ? `CTAP ${device.ctapVersions.at(-1) ?? "—"}`
                : isDfu
                  ? "未运行 pico-fido"
                  : isSerial
                    ? "非 FIDO 设备"
                    : isError
                      ? "访问失败"
                      : "未连接"
            }
            icon={<Fingerprint size={15} />}
            tone={isFido ? "accent" : undefined}
          />
          <Stat
            label="Resident Keys"
            value={
              isFido && device?.residentCredentials != null
                ? `${device.residentCredentials}${device.maxResidentCredentials ? ` / ${device.maxResidentCredentials}` : ""}`
                : "—"
            }
            note={isFido ? "在 Passkeys 页输入 PIN 后读取" : "连接 pico-fido 后可用"}
            icon={<KeyRound size={15} />}
          />
          <Stat
            label="PIN 重试"
            value={isFido && device?.pinRetries != null ? device.pinRetries : "—"}
            note={
              isFido
                ? device?.pinRetries === 0
                  ? "PIN 已锁定，需要重置"
                  : "剩余尝试次数"
                : "—"
            }
            icon={<LockKeyhole size={15} />}
            tone={pinTone}
          />
          <Stat
            label="安全状态"
            value={
              isFido
                ? hardeningKnown
                  ? hardened
                    ? "已加固"
                    : "未加固"
                  : "未知"
                : "—"
            }
            note={
              isFido
                ? hardeningKnown
                  ? hardened
                    ? "Secure Boot + Flash Encryption"
                    : "未启用 Secure Boot / 加密"
                  : "HID 模式不可读"
                : isDfu
                  ? "安装后可检测"
                  : "需要 pico-fido"
            }
            icon={hardened ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
            tone={isFido && hardeningKnown ? (hardened ? "success" : "warning") : undefined}
          />
        </div>

        <div className="grid-2">
          <Card title="设备详情" description="来自 USB 与 CTAP2 GetInfo 的信息。">
            {isFido && device ? (
              <dl className="ui-kv">
                <dt>产品</dt>
                <dd>{device.product ?? "—"}</dd>
                <dt>AAGUID</dt>
                <dd className="mono">{device.aaguid || "—"}</dd>
                <dt>CTAP</dt>
                <dd>{device.ctapVersions.join(" · ") || "—"}</dd>
                <dt>传输</dt>
                <dd>{device.transports.join(" · ") || "—"}</dd>
                <dt>USB 路径</dt>
                <dd className="mono">{device.path}</dd>
              </dl>
            ) : isDfu ? (
              <dl className="ui-kv">
                <dt>USB 端口</dt>
                <dd className="mono">{dfuPort?.device ?? "—"}</dd>
                <dt>状态</dt>
                <dd>ESP32-S3 下载模式</dd>
                <dt>固件</dt>
                <dd>未运行 pico-fido</dd>
                <dt>建议</dt>
                <dd>安装官方固件</dd>
              </dl>
            ) : isSerial ? (
              <dl className="ui-kv">
                <dt>USB 端口</dt>
                <dd className="mono">{presence.serialPort?.device ?? "—"}</dd>
                <dt>状态</dt>
                <dd>非 FIDO 设备</dd>
                <dt>提示</dt>
                <dd>按住 BOOT 插 USB 可进入下载模式</dd>
              </dl>
            ) : isError ? (
              <dl className="ui-kv">
                <dt>状态</dt>
                <dd>无法打开设备</dd>
                <dt>错误</dt>
                <dd>{error ?? "未知错误"}</dd>
              </dl>
            ) : (
              <dl className="ui-kv">
                <dt>产品</dt>
                <dd>—</dd>
                <dt>CTAP</dt>
                <dd>—</dd>
                <dt>USB 路径</dt>
                <dd>—</dd>
              </dl>
            )}
          </Card>

          <Card title="安全与边界" description="设备状态，以及 FIDO2 本身的限制。">
            <div className="image-meta">
              <div className="image-meta__row">
                <span className="image-meta__label">Secure Boot</span>
                <span className="image-meta__value">
                  {isFido && device?.secureBoot != null
                    ? device.secureBoot
                      ? "已启用"
                      : "未启用"
                    : "未知"}
                </span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">Flash Encryption</span>
                <span className="image-meta__value">
                  {isFido && device?.flashEncryption != null
                    ? device.flashEncryption
                      ? "已启用"
                      : "未启用"
                    : "未知"}
                </span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">Passkey 清单</span>
                <span className="image-meta__value">
                  {isFido ? "仅 resident key" : "未运行 pico-fido"}
                </span>
              </div>
            </div>

            <div className="dashboard-note">
              <div className="ui-inline">
                <Usb size={14} className="ui-muted" />
                <span className="ui-hint">non-resident passkey 不会出现在设备清单里</span>
              </div>
              <div className="ui-inline">
                <ShieldCheck size={14} className="ui-muted" />
                <span className="ui-hint">私钥永远不离开设备，管理端只读元数据</span>
              </div>
            </div>

            {isFido ? (
              !hardeningKnown ? (
                <Banner tone="info">
                  Secure Boot / Flash Encryption 状态需要在固件页进入 DFU 后读取。
                </Banner>
              ) : !hardened ? (
                <Banner tone="warning" title="这把钥匙还没有硬件级保护">
                  默认 pico-fido 不加密 <code>part0</code>。设备丢失后可能被 dump；启用
                  Secure Boot v2 与 Flash Encryption 需要自行烧写 eFuse。
                </Banner>
              ) : (
                <Banner tone="accent">
                  安全启动与 Flash Encryption 已启用。固件更新必须使用匹配的签名镜像。
                </Banner>
              )
            ) : isDfu ? (
              <Banner tone="info" title="ESP32-S3 处于下载模式">
                pico-fido 还没有运行。安装固件后可读取安全状态与 passkey 清单。
              </Banner>
            ) : isSerial ? (
              <Banner tone="info">
                检测到串口，但不是 FIDO HID。若这是 ESP32-S3，按住 BOOT 插 USB 进入下载模式。
              </Banner>
            ) : isError ? (
              <Banner tone="danger">{error ?? "无法打开设备。"}</Banner>
            ) : (
              <Banner tone="info">
                插上设备后每 4 秒自动检测；也可以点右上角“刷新”。
              </Banner>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
