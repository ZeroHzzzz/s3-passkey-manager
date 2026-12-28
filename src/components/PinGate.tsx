import { KeyRound, Loader2, LockKeyhole } from "lucide-react";
import { useState } from "react";

import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";

interface PinGateProps {
  loading: boolean;
  error: string | null;
  demo: boolean;
  onUnlock: (pin: string) => void;
}

export function PinGate({ loading, error, demo, onUnlock }: PinGateProps) {
  const [pin, setPin] = useState("");

  return (
    <div className="pin-gate">
      <Card>
        <div className="ui-card__body pin-gate__body">
          <div className="pin-gate__icon">
            <KeyRound size={22} />
          </div>
          <h2 className="pin-gate__title">解锁 Passkey 清单</h2>
          <p className="pin-gate__description">
            读取 resident credential 需要 CTAP2 的 <code>credentialManagement</code> 权限。
            输入设备 PIN 后，管理端会请求一个只用于本次会话的 PIN/UV token。
          </p>

          <form
            className="pin-gate__form"
            onSubmit={(event) => {
              event.preventDefault();
              if (pin.length >= 4) onUnlock(pin);
            }}
          >
            <label className="ui-field">
              <span className="ui-label">设备 PIN</span>
              <input
                className="ui-input ui-input--mono"
                type="password"
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                placeholder="输入 pico-fido PIN"
                autoComplete="off"
                autoFocus
                inputMode="numeric"
              />
            </label>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={loading || pin.length < 4}
            >
              {loading ? <Loader2 size={16} className="ui-spin" /> : <LockKeyhole size={16} />}
              {loading ? "正在解锁" : "解锁并读取"}
            </Button>
          </form>

          {(demo || error) && (
            <div className="pin-gate__notices">
              {demo && (
                <Banner tone="info">
                  演示模式：输入任意 4 位以上内容即可查看示例清单。
                </Banner>
              )}
              {error && <Banner tone="danger">{error}</Banner>}
            </div>
          )}

          <div className="pin-gate__footer">
            <LockKeyhole size={13} />
            PIN 只保存在当前页面内存中，不会写入磁盘或日志。
          </div>
        </div>
      </Card>
    </div>
  );
}
