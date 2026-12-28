import {
  AlertTriangle,
  Fingerprint,
  HardDriveDownload,
  Info,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
  Usb,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CopyButton } from "../components/CopyButton";
import { EmptyState } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { PinGate } from "../components/PinGate";
import { api } from "../lib/api";
import {
  credProtectLabel,
  credProtectTone,
  errorMessage,
  formatDate,
  formatRelative,
  initialOf,
  shortCredential,
} from "../lib/format";
import type { PageId, PasskeyCredential, PresenceState } from "../lib/types";
import { cx } from "../lib/cx";

interface PasskeysProps {
  presence: PresenceState;
  onNavigate: (page: PageId) => void;
}

type Filter = "all" | "noted" | "imported";

const filters: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "全部" },
  { id: "noted", label: "有备注" },
  { id: "imported", label: "已导入" },
];

export function Passkeys({ presence, onNavigate }: PasskeysProps) {
  const device = presence.device;
  const [pin, setPin] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<PasskeyCredential[]>([]);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<PasskeyCredential | null>(null);

  const unlock = async (value: string) => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      const result = await api.listCredentials(value);
      setCredentials(result);
      setPin(value);
    } catch (reason) {
      setUnlockError(errorMessage(reason));
    } finally {
      setUnlocking(false);
    }
  };

  const refresh = async () => {
    if (!pin) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      setCredentials(await api.listCredentials(pin));
    } catch (reason) {
      setUnlockError(errorMessage(reason));
    } finally {
      setUnlocking(false);
    }
  };

  const lock = () => {
    setPin(null);
    setCredentials([]);
    setUnlockError(null);
    setQuery("");
    setFilter("all");
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return credentials.filter((credential) => {
      if (filter === "noted" && !credential.note) return false;
      if (filter === "imported" && !credential.imported) return false;
      if (!needle) return true;
      return [
        credential.rpId,
        credential.rpName,
        credential.userName,
        credential.userDisplayName,
        credential.note,
        credential.tags.join(" "),
      ]
        .filter(Boolean)
        .some((value) => value?.toLowerCase().includes(needle));
    });
  }, [credentials, filter, query]);

  if (!device) {
    const empty =
      presence.kind === "dfu"
        ? {
            icon: <HardDriveDownload size={20} />,
            title: "设备处于下载模式",
            description:
              "先到固件页安装 pico-fido；安装完成并重新连接后，才能读取 resident passkey。",
            action: (
              <Button variant="primary" onClick={() => onNavigate("firmware")}>
                打开固件页
              </Button>
            ),
          }
        : presence.kind === "serial"
          ? {
              icon: <Usb size={20} />,
              title: "设备不是 FIDO key",
              description:
                "检测到 ESP32-S3 串口，但还没有运行 pico-fido。按住 BOOT 插 USB 进入下载模式，再安装固件。",
              action: (
                <Button variant="primary" onClick={() => onNavigate("firmware")}>
                  打开固件页
                </Button>
              ),
            }
          : presence.kind === "error"
            ? {
                icon: <AlertTriangle size={20} />,
                title: "无法访问设备",
                description:
                  presence.error ??
                  "检测到设备但无法打开。请检查 udev 权限，或关闭正在占用它的程序。",
                action: (
                  <Button variant="primary" onClick={presence.refresh}>
                    重试
                  </Button>
                ),
              }
            : {
                icon: <Usb size={20} />,
                title: "先连接你的安全密钥",
                description:
                  "Passkey 清单需要直接访问 USB HID 设备。插上 ESP32-S3 SuperMini 后会自动检测。",
                action: null,
              };

    return (
      <>
        <PageHeader
          eyebrow="Resident credentials"
          title="Passkeys"
          description="从设备读取 resident / discoverable credentials。"
        />
        <Card>
          <EmptyState
            icon={empty.icon}
            title={empty.title}
            description={empty.description}
            action={empty.action}
          />
        </Card>
      </>
    );
  }

  if (!pin) {
    return (
      <>
        <PageHeader
          eyebrow="Resident credentials"
          title="Passkeys"
          description="输入设备 PIN，读取这把钥匙里保存的 resident passkey。"
          actions={<Badge tone="neutral">只读</Badge>}
        />
        {!device.options.credMgmt && (
          <div className="mb-16">
            <Banner tone="warning">
              当前固件没有在 GetInfo 中声明 <code>credMgmt</code>，无法枚举 resident
              credentials。请确认 pico-fido 版本和构建选项。
            </Banner>
          </div>
        )}
        <PinGate
          loading={unlocking}
          error={unlockError}
          demo={api.isDemo}
          onUnlock={unlock}
        />
        <div className="notice-strip mt-24">
          <Info size={15} />
          <span>
            CTAP2 只能枚举 <strong>resident / discoverable</strong> credentials。为 2FA
            创建的非 resident passkey 不会出现在这里，这是协议本身的限制。
          </span>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Resident credentials"
        title="Passkeys"
        description="按网站分组的 resident passkey 清单。凭证私钥始终留在设备里。"
        actions={
          <>
            <Badge tone="success">
              <ShieldCheck size={11} />
              已解锁
            </Badge>
            <Button variant="ghost" onClick={lock}>
              <LockKeyhole size={15} />
              锁定
            </Button>
            <Button variant="primary" onClick={refresh} disabled={unlocking}>
              <RefreshCw size={15} className={cx(unlocking && "ui-spin")} />
              同步
            </Button>
          </>
        }
      />

      {unlockError && (
        <div className="mb-16">
          <Banner tone="danger">{unlockError}</Banner>
        </div>
      )}

      <div className="notice-strip">
        <Info size={15} />
        <span>
          只显示 resident / discoverable credentials。non-resident passkey 由网站保存
          credential ID，设备里没有可枚举的记录。
        </span>
      </div>

      <Card flush>
        <div className="passkeys-toolbar">
          <div className="passkeys-search">
            <Search size={14} />
            <input
              className="ui-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索网站、账号或备注"
              aria-label="搜索 passkey"
            />
          </div>
          <div className="ui-segmented" role="group" aria-label="筛选">
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                className={cx("ui-segmented__item", filter === item.id && "is-active")}
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="passkeys-toolbar__meta">
            {filtered.length} / {credentials.length}
          </span>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<KeyRound size={20} />}
            title={credentials.length === 0 ? "还没有 resident passkey" : "没有匹配的 passkey"}
            description={
              credentials.length === 0
                ? "在网站上创建 passkey 时选择“使用安全密钥”，并确保网站要求 discoverable credential。"
                : "换一个关键词，或把筛选切回“全部”。"
            }
          />
        ) : (
          <div className="ui-table-wrap">
            <table className="ui-table">
              <thead>
                <tr>
                  <th>网站</th>
                  <th>账号</th>
                  <th>凭证</th>
                  <th>保护</th>
                  <th>最近</th>
                  <th aria-label="操作" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((credential) => (
                  <tr key={credential.credentialId}>
                    <td>
                      <div className="passkey-rp">
                        <div className="ui-avatar">{initialOf(credential.rpName ?? credential.rpId)}</div>
                        <div className="passkey-rp__copy">
                          <div className="passkey-rp__name">
                            {credential.rpName ?? credential.rpId}
                          </div>
                          <div className="passkey-rp__id">{credential.rpId}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="passkey-user">{credential.userName ?? "未提供"}</div>
                      <div className="passkey-user__display">
                        {credential.userDisplayName ?? "—"}
                      </div>
                    </td>
                    <td>
                      <CopyButton
                        value={credential.credentialId}
                        display={shortCredential(credential.credentialId)}
                        label="复制 credential ID"
                      />
                      <div className="ui-table__muted">{credential.algorithm ?? "—"}</div>
                    </td>
                    <td>
                      <div className="passkey-badges">
                        <Badge tone={credProtectTone(credential.credProtect)}>
                          {credProtectLabel(credential.credProtect)}
                        </Badge>
                        {credential.imported && <Badge tone="info">imported</Badge>}
                      </div>
                    </td>
                    <td>
                      <span className="ui-table__muted">
                        {formatRelative(credential.lastSeen)}
                      </span>
                    </td>
                    <td>
                      <div className="passkey-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelected(credential)}
                        >
                          详情
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={selected !== null}
        title="Passkey 详情"
        onClose={() => setSelected(null)}
        footer={<Button onClick={() => setSelected(null)}>关闭</Button>}
      >
        {selected && (
          <div className="stack">
            <div className="ui-inline">
              <div className="ui-avatar ui-avatar--lg">
                {initialOf(selected.rpName ?? selected.rpId)}
              </div>
              <div>
                <div className="ui-card__title">{selected.rpName ?? selected.rpId}</div>
                <div className="passkey-rp__id">{selected.rpId}</div>
              </div>
            </div>
            <dl className="ui-kv">
              <dt>用户名</dt>
              <dd>{selected.userName ?? "—"}</dd>
              <dt>显示名</dt>
              <dd>{selected.userDisplayName ?? "—"}</dd>
              <dt>算法</dt>
              <dd>{selected.algorithm ?? "—"}</dd>
              <dt>credProtect</dt>
              <dd>{credProtectLabel(selected.credProtect)}</dd>
              <dt>首次看到</dt>
              <dd>{formatDate(selected.firstSeen)}</dd>
              <dt>最近看到</dt>
              <dd>{formatDate(selected.lastSeen)}</dd>
              <dt>备注</dt>
              <dd>{selected.note ?? "—"}</dd>
              <dt>标签</dt>
              <dd>{selected.tags.length ? selected.tags.join(" · ") : "—"}</dd>
              <dt>Credential ID</dt>
              <dd>
                <CopyButton value={selected.credentialId} display={selected.credentialId} />
              </dd>
            </dl>
            <div className="ui-inline">
              <Fingerprint size={14} className="ui-muted" />
              <span className="ui-muted">
                {selected.imported ? "从其他设备导入的凭证" : "原生 resident credential"}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
