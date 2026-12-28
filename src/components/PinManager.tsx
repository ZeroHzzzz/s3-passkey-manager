import { Loader2, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";

import { api } from "../lib/api";
import { errorMessage, pinErrorMessage, pinRetriesText } from "../lib/format";
import type { DeviceInfo } from "../lib/types";
import { Badge } from "./Badge";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { Modal } from "./Modal";
import { PinInput } from "./PinInput";

interface PinManagerProps {
  device: DeviceInfo | null;
}

type PinTone = "neutral" | "warning" | "success" | "danger";

export function PinManager({ device }: PinManagerProps) {
  const [open, setOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const minLength = device?.pinMinLength ?? 4;
  const locked = device?.pinRetries === 0;
  const changing = Boolean(device?.clientPin);
  const canEdit = Boolean(device) && !locked;
  const mismatch = confirmPin.length > 0 && newPin !== confirmPin;
  const submitDisabled =
    busy ||
    newPin.length < minLength ||
    newPin !== confirmPin ||
    (changing && currentPin.length < 4);

  const state = !device
    ? "未连接"
    : locked
      ? "已锁定"
      : device.clientPin
        ? "已设置"
        : "未设置";
  const tone: PinTone = !device
    ? "neutral"
    : locked
      ? "danger"
      : device.clientPin
        ? "success"
        : "warning";
  const openDialog = () => {
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setError(null);
    setNotice(null);
    setOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (changing) {
        await api.changePin(currentPin, newPin);
      } else {
        await api.setPin(newPin);
      }
      setOpen(false);
      setNotice(changing ? "PIN 已更改。" : "PIN 已设置。");
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
    } catch (reason) {
      setError(pinErrorMessage(errorMessage(reason), minLength, changing ? "change" : "set"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card title="设备 PIN" description="通过 CTAP2 管理设备 PIN。">
        <div className="setting-row">
          <div className="setting-row__copy">
            <div className="setting-row__title">PIN 状态</div>
            <div className="setting-row__description">
              {device ? "设备 PIN 用于解锁通行密钥清单。" : "未连接安全密钥。"}
            </div>
          </div>
          <Badge tone={tone}>{state}</Badge>
        </div>
        <div className="setting-row">
          <div className="setting-row__copy">
            <div className="setting-row__title">尝试次数</div>
            <div className="setting-row__description">
              {!device
                ? "—"
                : device.clientPin
                  ? pinRetriesText(device.pinRetries)
                  : "设置 PIN 后开始计数。"}
            </div>
          </div>
          <Button size="sm" onClick={openDialog} disabled={!canEdit}>
            <LockKeyhole size={13} />
            {changing ? "更改 PIN" : "设置 PIN"}
          </Button>
        </div>
        {notice && <Banner tone="accent">{notice}</Banner>}
      </Card>

      <Modal
        open={open}
        title={changing ? "更改 PIN" : "设置 PIN"}
        onClose={() => setOpen(false)}
      >
        <form className="stack" onSubmit={submit}>
          {changing && (
            <PinInput
              label="当前 PIN"
              value={currentPin}
              onChange={setCurrentPin}
              autoFocus
              disabled={busy}
            />
          )}
          <PinInput
            label="新 PIN"
            value={newPin}
            onChange={setNewPin}
            hint={`至少 ${minLength} 位。`}
            autoFocus={!changing}
            disabled={busy}
          />
          <PinInput
            label="确认新 PIN"
            value={confirmPin}
            onChange={setConfirmPin}
            disabled={busy}
          />
          {mismatch && <p className="ui-hint">两次输入的新 PIN 不一致。</p>}
          {error && <Banner tone="danger">{error}</Banner>}
          <p className="ui-hint">
            PIN 无法找回；尝试次数用尽后需要重置，重置会清空所有通行密钥。
          </p>
          <div className="ui-inline">
            <Button type="submit" variant="primary" disabled={submitDisabled}>
              {busy ? <Loader2 size={15} className="ui-spin" /> : <LockKeyhole size={15} />}
              {changing ? "更改 PIN" : "设置 PIN"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              取消
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
