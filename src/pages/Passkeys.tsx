import {
  Info,
  KeyRound,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { PasskeyDetailsDialog } from "../components/PasskeyDetailsDialog";
import { PasskeyPresenceNotice } from "../components/PasskeyPresenceNotice";
import { PasskeyTable } from "../components/PasskeyTable";
import { PinGate, type PinGateMode } from "../components/PinGate";
import { Segmented } from "../components/Segmented";
import { api } from "../lib/api";
import { errorMessage, pinErrorMessage } from "../lib/format";
import type { Navigate, PasskeyCredential, PresenceState } from "../lib/types";
import { cx } from "../lib/cx";

interface PasskeysProps {
  presence: PresenceState;
  onNavigate: Navigate;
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
  const pinMinLength = device?.pinMinLength ?? 4;

  const failPin = (reason: unknown, action: "set" | "unlock") => {
    setUnlockError(pinErrorMessage(errorMessage(reason), pinMinLength, action));
    presence.refresh();
  };

  // A PIN/UV auth token is scoped to one CTAP session, so every read reopens the device.
  const loadCredentials = async (value: string) => {
    const result = await api.listCredentials(value);
    setCredentials(result);
    setPin(value);
  };

  const unlock = async (value: string) => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      await loadCredentials(value);
    } catch (reason) {
      failPin(reason, "unlock");
    } finally {
      setUnlocking(false);
    }
  };

  const setupPin = async (value: string) => {
    setUnlocking(true);
    setUnlockError(null);
    try {
      await api.setPin(value);
      await loadCredentials(value);
      presence.refresh();
    } catch (reason) {
      failPin(reason, "set");
    } finally {
      setUnlocking(false);
    }
  };

  const refresh = async () => {
    if (!pin) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      await loadCredentials(pin);
    } catch (reason) {
      failPin(reason, "unlock");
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
    return <PasskeyPresenceNotice presence={presence} onNavigate={onNavigate} />;
  }

  if (!pin) {
    const pinMode: PinGateMode =
      device.pinRetries === 0 ? "locked" : device.clientPin ? "set" : "unset";
    return (
      <>
        <PageHeader
          eyebrow="Resident credentials"
          title="Passkeys"
          description={
            pinMode === "unset"
              ? "设置设备 PIN 后读取 resident passkey。"
              : pinMode === "locked"
                ? "PIN 已锁定，需要重置安全密钥。"
                : "输入设备 PIN，读取设备上的 resident passkey。"
          }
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
          mode={pinMode}
          minLength={pinMinLength}
          retries={device.pinRetries}
          loading={unlocking}
          error={unlockError}
          demo={api.isDemo}
          onUnlock={unlock}
          onSetPin={setupPin}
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
          <Segmented
            items={filters}
            value={filter}
            onChange={setFilter}
            ariaLabel="筛选"
          />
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
          <PasskeyTable credentials={filtered} onSelect={setSelected} />
        )}
      </Card>

      <PasskeyDetailsDialog credential={selected} onClose={() => setSelected(null)} />
    </>
  );
}
