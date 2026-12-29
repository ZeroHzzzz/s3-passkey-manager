import { KeyRound, Loader2, LockKeyhole, ShieldAlert } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Banner } from "./Banner";
import { Button } from "./Button";
import { Card } from "./Card";
import { PinInput } from "./PinInput";
import { pinByteLength } from "../lib/format";

export type PinGateMode = "unset" | "set" | "locked";

interface PinGateProps {
  mode: PinGateMode;
  minLength: number;
  retries: number | null;
  loading: boolean;
  error: string | null;
  demo: boolean;
  onUnlock: (pin: string) => void;
  onSetPin: (pin: string) => void;
}

export function PinGate({
  mode,
  minLength,
  retries,
  loading,
  error,
  demo,
  onUnlock,
  onSetPin,
}: PinGateProps) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");

  const settingUp = mode === "unset";
  const short = pin.length > 0 && pin.length < minLength;
  const tooLong = pinByteLength(pin) > 63;
  const mismatch = settingUp && confirm.length > 0 && pin !== confirm;
  const disabled =
    loading ||
    pin.length < minLength ||
    tooLong ||
    (settingUp && pin !== confirm);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabled) return;
    if (settingUp) {
      onSetPin(pin);
      setConfirm("");
    } else {
      onUnlock(pin);
    }
    // Do not leave the submitted PIN in the DOM while the request runs.
    setPin("");
  };

  if (mode === "locked") {
    return (
      <div className="pin-gate">
        <Card>
          <div className="ui-card__body pin-gate__body">
            <div className="pin-gate__icon">
              <ShieldAlert size={22} />
            </div>
            <h2 className="pin-gate__title">PIN 已锁定</h2>
            <p className="pin-gate__description">
              PIN 尝试次数已用尽。需要重置安全密钥后才能重新设置 PIN。
            </p>
            <Banner tone="warning">
              重置会清空设备上的所有通行密钥，且无法撤销。PIN 本身无法找回。
            </Banner>
            <div className="pin-gate__footer">
              <LockKeyhole size={13} />
              使用 FIDO2 工具或浏览器对设备执行重置，然后重新插拔。
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="pin-gate">
      <Card>
        <div className="ui-card__body pin-gate__body">
          <div className="pin-gate__icon">
            <KeyRound size={22} />
          </div>
          <h2 className="pin-gate__title">{settingUp ? "设置 PIN" : "输入 PIN"}</h2>
          <p className="pin-gate__description">
            {settingUp
              ? "设备尚未设置 PIN。设置后才能读取通行密钥。"
              : "读取通行密钥需要设备 PIN。"}
          </p>

          <form className="pin-gate__form" onSubmit={submit}>
            <PinInput
              label="设备 PIN"
              value={pin}
              onChange={setPin}
              placeholder={settingUp ? `至少 ${minLength} 位` : "输入 PIN"}
              autoFocus
            />
            {settingUp && (
              <PinInput
                label="确认 PIN"
                value={confirm}
                onChange={setConfirm}
                placeholder="再次输入"
              />
            )}
            <Button type="submit" variant="primary" size="lg" disabled={disabled}>
              {loading ? <Loader2 size={16} className="ui-spin" /> : <LockKeyhole size={16} />}
              {loading ? "请稍候" : settingUp ? "设置 PIN" : "解锁并读取"}
            </Button>
          </form>

          {short && <p className="ui-hint">PIN 至少 {minLength} 位。</p>}
          {tooLong && <p className="ui-hint">PIN 最多 63 字节（多字节字符按 UTF-8 计算）。</p>}
          {mismatch && <p className="ui-hint">两次输入的 PIN 不一致。</p>}
          {!settingUp && retries !== null && retries > 0 && retries <= 3 && (
            <p className="ui-hint">仅剩 {retries} 次尝试，用尽后需要重置安全密钥。</p>
          )}

          {(demo || error) && (
            <div className="pin-gate__notices">
              {demo && (
                <Banner tone="info">演示模式：输入任意 4 位以上内容即可查看示例清单。</Banner>
              )}
              {error && <Banner tone="danger">{error}</Banner>}
            </div>
          )}

          {settingUp ? (
            <div className="pin-gate__footer">
              <LockKeyhole size={13} />
              设置后无法找回。尝试次数用尽后需要重置，重置会清空所有通行密钥。
            </div>
          ) : (
            <div className="pin-gate__footer">
              <LockKeyhole size={13} />
              PIN 仅保存在应用内存中，锁定或退出后清除；错误次数由设备固件管理，用尽后需要重置。
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
