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
    device?.pinRetries == null
      ? undefined
      : device.pinRetries <= 3
        ? "danger"
        : "success";

  return (
    <>
      <PageHeader
        eyebrow="Device overview"
        title="概览"
        description="设备状态、固件版本与 resident passkey 清单。"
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
                  ? "通过 USB HID 连接。可以管理 resident passkey、备份凭证分区，或检查官方固件更新。"
                  : "插上 ESP32-S3 SuperMini。应用每 4 秒自动检测，不需要手动刷新。"}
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
            note={device ? "在 Passkeys 页输入 PIN 后读取" : "未连接"}
            icon={<KeyRound size={15} />}
          />
          <Stat
            label="PIN 重试"
            value={device?.pinRetries ?? "—"}
            note={device?.pinRetries === 0 ? "PIN 已锁定，需要重置" : "剩余尝试次数"}
            icon={<LockKeyhole size={15} />}
            tone={pinTone}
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
                  : "HID 模式不可读"
            }
            icon={hardened ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
            tone={!device || !hardeningKnown ? undefined : hardened ? "success" : "warning"}
          />
        </div>

        <div className="grid-2">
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

          <Card title="安全与边界" description="设备状态，以及 FIDO2 本身的限制。">
            <div className="image-meta">
              <div className="image-meta__row">
                <span className="image-meta__label">Secure Boot</span>
                <span className="image-meta__value">
                  {device?.secureBoot == null ? "未知" : device.secureBoot ? "已启用" : "未启用"}
                </span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">Flash Encryption</span>
                <span className="image-meta__value">
                  {device?.flashEncryption == null
                    ? "未知"
                    : device.flashEncryption
                      ? "已启用"
                      : "未启用"}
                </span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">Passkey 清单</span>
                <span className="image-meta__value">仅 resident key</span>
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

            {!device ? (
              <Banner tone="info" title="没有检测到 FIDO HID 设备">
                插上钥匙后会自动检测；如果没有权限，请安装仓库里的 udev 规则。
              </Banner>
            ) : !hardeningKnown ? (
              <Banner tone="info">
                Secure Boot / Flash Encryption 状态需要在固件页进入 DFU 后读取。
              </Banner>
            ) : !hardened ? (
              <Banner tone="warning" title="这把钥匙还没有硬件级保护">
                默认 pico-fido 不加密 <code>part0</code>。设备丢失后可能被 dump；启用 Secure
                Boot v2 与 Flash Encryption 需要自行烧写 eFuse。
              </Banner>
            ) : (
              <Banner tone="accent">
                安全启动与 Flash Encryption 已启用。固件更新必须使用匹配的签名镜像。
              </Banner>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
