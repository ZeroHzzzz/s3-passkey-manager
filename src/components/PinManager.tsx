import { Loader2, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";

import { api } from "../lib/api";
import { cx } from "../lib/cx";
import { pinByteLength, pinErrorMessage } from "../lib/format";
import type { DeviceInfo } from "../lib/types";
import { Badge } from "./Badge";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { Modal } from "./Modal";
import { PinInput } from "./PinInput";

interface PinManagerProps {
  device: DeviceInfo | null;
  onChanged?: () => void;
}

type PinTone = "neutral" | "warning" | "success" | "danger";

export function PinManager({ device, onChanged }: PinManagerProps) {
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
  const tooLong = pinByteLength(newPin) > 63;
  const mismatch = confirmPin.length > 0 && newPin !== confirmPin;
  const submitDisabled =
    busy ||
    newPin.length < minLength ||
    tooLong ||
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
      onChanged?.();
    } catch (reason) {
      if (changing) setCurrentPin("");
      setError(pinErrorMessage(reason, minLength, changing ? "change" : "set"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card>
        <div className="pin-panel">
          <div className="pin-panel__main">
            <div className={cx("pin-panel__icon", `is-${tone}`)}>
              <LockKeyhole size={20} />
            </div>
            <div className="pin-panel__copy">
              <div className="pin-panel__title-row">
                <h3>设备 PIN</h3>
                <Badge tone={tone}>{state}</Badge>
              </div>
              <p>
                {!device
                  ? "连接安全密钥后可管理 PIN。"
                  : locked
                    ? "尝试次数已用尽。重置安全密钥后才能重新设置。"
                    : device.clientPin
                      ? "PIN 用于读取通行密钥清单。"
                      : "设置 PIN 后才能读取通行密钥清单。"}
              </p>
            </div>
            <Button variant="primary" onClick={openDialog} disabled={!canEdit}>
              <LockKeyhole size={14} />
              {!device ? "管理 PIN" : locked ? "PIN 已锁定" : changing ? "更改 PIN" : "设置 PIN"}
            </Button>
          </div>
          {!locked &&
            device?.clientPin &&
            device.pinRetries !== null &&
            device.pinRetries > 0 &&
            device.pinRetries <= 3 && (
              <Banner tone="warning">
                PIN 仅剩 {device.pinRetries} 次尝试，用尽后需要重置安全密钥。
              </Banner>
            )}
          {locked && (
            <Banner tone="warning">
              重置会清空设备上的所有通行密钥，且无法撤销。PIN 本身无法找回。
            </Banner>
          )}
          {notice && <Banner tone="accent">{notice}</Banner>}
        </div>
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
          {tooLong && <p className="ui-hint">新 PIN 最多 63 字节（多字节字符按 UTF-8 计算）。</p>}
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
