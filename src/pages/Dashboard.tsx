import {
  Archive,
  ChevronRight,
  Cpu,
  Fingerprint,
  HardDriveDownload,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Usb,
} from "lucide-react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { DeviceIllustration } from "../components/DeviceIllustration";
import { PageHeader } from "../components/PageHeader";
import { Stat } from "../components/Stat";
import { formatRelative } from "../lib/format";
import type { DeviceInfo, PageId } from "../lib/types";
import { cx } from "../lib/cx";

interface DashboardProps {
  device: DeviceInfo | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigate: (page: PageId) => void;
}

export function Dashboard({
  device,
  loading,
  error,
  onRefresh,
  onNavigate,
}: DashboardProps) {
  const hardeningKnown =
    device != null && device.secureBoot != null && device.flashEncryption != null;
  const hardened = Boolean(device?.secureBoot && device?.flashEncryption);
  const pinTone =
    device?.pinRetries == null ? "neutral" : device.pinRetries <= 3 ? "danger" : "success";

  return (
    <>
      <PageHeader
        eyebrow="Device overview"
        title="概览"
        description="设备状态、固件版本与 resident passkey 清单一目了然。"
        actions={
          <>
            <Button variant="ghost" onClick={onRefresh} disabled={loading}>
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
        {error && <Banner tone="danger">{error}</Banner>}
        <section className="dashboard-hero">
          <div className="dashboard-hero__body">
            <div className="hero-kicker">
              <span className={cx("status-dot", device && "is-online")} />
              {device ? "Connected over USB" : "Waiting for device"}
            </div>
            <div>
              <h2 className="hero-title">
                {device ? (
                  <>
                    你的 <em>pico-fido</em> 已就绪
                  </>
                ) : (
                  <>插入你的安全密钥</>
                )}
              </h2>
              <p className="hero-subtitle">
                {device
                  ? "设备通过 USB HID 连接。可以管理 resident passkey、备份凭证分区，或检查官方固件更新。"
                  : "将 ESP32-S3 SuperMini 插入 USB。若系统未识别，请检查 udev 规则或换一根数据线。"}
              </p>
            </div>

            <div className="hero-meta">
              <span>
                设备 <strong>{device?.product ?? "—"}</strong>
              </span>
              <span>
                序列号 <strong>{device?.serial ?? "—"}</strong>
              </span>
              <span>
                固件 <strong>{device?.firmwareVersion ?? "—"}</strong>
              </span>
              <span>
                最近 <strong>{device ? formatRelative(device.lastSeen) : "—"}</strong>
              </span>
            </div>

            <div className="hero-actions">
              <Button variant="primary" onClick={() => onNavigate("passkeys")}>
                <KeyRound size={15} />
                管理 Passkeys
              </Button>
              <Button onClick={() => onNavigate("backups")}>
                <Archive size={15} />
                备份凭证
              </Button>
            </div>
          </div>
          <div className="dashboard-hero__aside">
            <DeviceIllustration />
          </div>
        </section>

        <div className="stat-grid">
          <Stat
            label="固件版本"
            value={device?.firmwareVersion ?? "—"}
            note={device ? `CTAP ${device.ctapVersions.at(-1) ?? "—"}` : "未连接"}
            icon={<Fingerprint size={15} />}
            tone="accent"
          />
          <Stat
            label="Resident Keys"
            value={
              device?.residentCredentials == null
                ? "—"
                : `${device.residentCredentials}${device.maxResidentCredentials ? ` / ${device.maxResidentCredentials}` : ""}`
            }
            note={device ? `剩余 ${device.remainingCredentials ?? "—"} 个槽位` : "需要 PIN 解锁"}
            icon={<KeyRound size={15} />}
          />
          <Stat
            label="PIN 重试"
            value={device?.pinRetries ?? "—"}
            note={device?.pinRetries === 0 ? "PIN 已锁定，需要重置" : "剩余尝试次数"}
            icon={<LockKeyhole size={15} />}
            tone={pinTone === "danger" ? "danger" : pinTone === "success" ? "success" : undefined}
          />
          <Stat
            label="安全状态"
            value={!device ? "—" : hardeningKnown ? (hardened ? "已加固" : "未加固") : "未知"}
            note={
              !device
                ? "未连接"
                : hardeningKnown
                  ? hardened
                    ? "Secure Boot + Flash Encryption"
                    : "未启用 Secure Boot / 加密"
                  : "HID 模式不可读，需 DFU 检测"
            }
            icon={hardened ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
            tone={!device || !hardeningKnown ? undefined : hardened ? "success" : "warning"}
          />
        </div>

        <div className="grid-2">
          <Card
            title="快捷操作"
            description="常用动作，不需要离开当前页面。"
            actions={<Badge tone="neutral">v0.1</Badge>}
          >
            <div className="quick-actions">
              <button
                type="button"
                className="quick-action"
                onClick={() => onNavigate("passkeys")}
              >
                <KeyRound size={16} />
                查看 Passkeys
                <ChevronRight size={14} className="quick-action__chevron" />
              </button>
              <button
                type="button"
                className="quick-action"
                onClick={() => onNavigate("firmware")}
              >
                <HardDriveDownload size={16} />
                检查固件更新
                <ChevronRight size={14} className="quick-action__chevron" />
              </button>
              <button
                type="button"
                className="quick-action"
                onClick={() => onNavigate("backups")}
              >
                <Archive size={16} />
                打开备份
                <ChevronRight size={14} className="quick-action__chevron" />
              </button>
              <button
                type="button"
                className="quick-action"
                onClick={() => onNavigate("settings")}
              >
                <Settings size={16} />
                偏好设置
                <ChevronRight size={14} className="quick-action__chevron" />
              </button>
            </div>
          </Card>

          <Card title="设备详情" description="来自 CTAP2 GetInfo 的实时信息。">
            <dl className="ui-kv">
              <dt>产品</dt>
              <dd>{device?.product ?? "—"}</dd>
              <dt>AAGUID</dt>
              <dd className="mono">{device?.aaguid || "—"}</dd>
              <dt>CTAP</dt>
              <dd>{device?.ctapVersions.join(" · ") ?? "—"}</dd>
              <dt>传输</dt>
              <dd>{device?.transports.join(" · ") ?? "—"}</dd>
              <dt>USB 路径</dt>
              <dd className="mono">{device?.path ?? "—"}</dd>
            </dl>
          </Card>
        </div>

        {!device ? (
          <Banner tone="info" title="没有检测到 FIDO HID 设备">
            确认钥匙已插入、系统能看到 <code>/dev/hidraw*</code>，并且当前用户有访问权限。
            Linux 下可以安装仓库里的 udev 规则。
          </Banner>
        ) : !hardeningKnown ? (
          <Banner tone="info" title="安全状态需要在 DFU 模式下读取">
            HID 模式只能读到 CTAP2 信息。Secure Boot / Flash Encryption 状态由 eFuse
            决定，管理端会在固件页进入 DFU 后读取。
          </Banner>
        ) : !hardened ? (
          <Banner tone="warning" title="这把钥匙还没有硬件级保护">
            默认 pico-fido 不会加密 <code>part0</code>。如果要把它当作重要账户的根信任，
            需要启用 ESP32-S3 Secure Boot v2 与 Flash Encryption；否则设备丢失后可能被
            dump。管理端会提示状态，但不会替你烧写 eFuse。
          </Banner>
        ) : (
          <Banner tone="accent" title="安全启动与 Flash Encryption 已启用">
            固件更新必须使用与设备 eFuse 匹配的签名镜像。更新前请确认镜像来源和签名密钥。
          </Banner>
        )}

        <div className="grid-2-even">
          <Card title="连接信息" description="USB 与设备能力。">
            <div className="image-meta">
              <div className="image-meta__row">
                <span className="image-meta__label">HID 路径</span>
                <span className="image-meta__value">{device?.path ?? "—"}</span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">扩展</span>
                <span className="image-meta__value">
                  {device?.extensions.slice(0, 5).join(", ") || "—"}
                </span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">credMgmt</span>
                <span className="image-meta__value">
                  {device?.options.credMgmt ? "supported" : "not advertised"}
                </span>
              </div>
            </div>
          </Card>

          <Card title="当前限制" description="FIDO2 协议决定的边界。">
            <div className="stack">
              <div className="ui-inline">
                <Cpu size={15} className="ui-muted" />
                <span className="ui-muted">只列出 resident / discoverable credentials</span>
              </div>
              <div className="ui-inline">
                <Usb size={15} className="ui-muted" />
                <span className="ui-muted">non-resident passkey 不会出现在设备清单里</span>
              </div>
              <div className="ui-inline">
                <ShieldCheck size={15} className="ui-muted" />
                <span className="ui-muted">私钥永远不离开设备，管理端只读元数据</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
