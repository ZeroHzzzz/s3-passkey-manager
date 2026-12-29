import { Database, ExternalLink, FolderOpen } from "lucide-react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CopyButton } from "../components/CopyButton";
import { PageHeader } from "../components/PageHeader";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { api } from "../lib/api";
import { useAskBackupPath, useAsyncData, useBackupDirectory } from "../lib/hooks";
import type { DeviceInfo, ThemeMode } from "../lib/types";

interface SettingsProps {
  device: DeviceInfo | null;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  demo: boolean;
  autoLockMinutes: number;
  onAutoLockChange: (minutes: number) => void;
}

export function Settings({
  device,
  themeMode,
  onThemeChange,
  demo,
  autoLockMinutes,
  onAutoLockChange,
}: SettingsProps) {
  const dataDir = useAsyncData(() => api.dataDir(), "data-dir");
  const appVersion = useAsyncData(() => api.version(), "app-version");
  const backupDir = useBackupDirectory();
  const [askBackupPath, setAskBackupPath] = useAskBackupPath();
  const diagnostics = JSON.stringify(
    {
      app: "s3-passkey-manager",
      version: appVersion.data,
      demo,
      device,
    },
    null,
    2,
  );

  return (
    <>
      <PageHeader
        title="设置"
        description="外观、数据目录与版本信息。"
        actions={demo ? <Badge tone="neutral">演示模式</Badge> : undefined}
      />

      <div className="settings-page">
        <Card title="外观">
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">主题</div>
              <div className="setting-row__description">浅色、深色，或跟随系统。</div>
            </div>
            <ThemeSwitch mode={themeMode} onChange={onThemeChange} />
          </div>
        </Card>

        <Card title="数据">
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">备份时询问保存位置</div>
              <div className="setting-row__description">
                开启后每次备份弹出保存对话框；关闭后保存到备份目录，文件名自动去重。
              </div>
            </div>
            <label className="ui-check">
              <input
                type="checkbox"
                checked={askBackupPath}
                onChange={(event) => setAskBackupPath(event.target.checked)}
              />
              询问
            </label>
          </div>
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">默认备份目录</div>
              <div className="setting-row__description">对话框的起始位置，也是关闭询问后的保存位置。</div>
            </div>
            <div className="settings-path-group">
              <code className="settings-path">{backupDir.path ?? "读取中…"}</code>
              <Button size="sm" variant="ghost" onClick={backupDir.choose}>
                更改
              </Button>
              <Button size="sm" variant="ghost" onClick={backupDir.reset}>
                默认
              </Button>
            </div>
          </div>
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">应用数据目录</div>
              <div className="setting-row__description">固件缓存与配置位于这里。</div>
            </div>
            <div className="settings-path-group">
              <code className="settings-path">
                {dataDir.error ? "读取失败" : (dataDir.data ?? "读取中…")}
              </code>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => dataDir.data && void api.openPath(dataDir.data)}
                disabled={!dataDir.data}
              >
                <FolderOpen size={13} />
                打开
              </Button>
            </div>
          </div>
          {backupDir.error && <Banner tone="danger">{backupDir.error}</Banner>}
          <p className="ui-hint">
            备份文件包含常驻凭据，权限为 0600，应按密钥材料保管。
          </p>
        </Card>

        <Card title="安全">
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">通行密钥自动锁定</div>
              <div className="setting-row__description">
                无操作超时后清除内存中的 PIN，需要重新解锁。
              </div>
            </div>
            <select
              className="ui-input"
              value={autoLockMinutes}
              onChange={(event) => onAutoLockChange(Number(event.target.value))}
              aria-label="自动锁定时间"
            >
              <option value={1}>1 分钟</option>
              <option value={5}>5 分钟</option>
              <option value={15}>15 分钟</option>
              <option value={30}>30 分钟</option>
              <option value={0}>不自动锁定</option>
            </select>
          </div>
          <p className="ui-hint">
            PIN 只保存在应用内存中，锁定或退出后清除。空闲超时之外，最小化或切到后台也会立即锁定；
            “不自动锁定”只表示不因空闲超时锁定。
          </p>
        </Card>

        <Card title="关于">
          <div className="about-list">
            <div className="about-row">
              <span className="about-row__label">版本</span>
              <span className="mono">{appVersion.data ?? "读取中…"}</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">技术栈</span>
              <span>Tauri 2、React 19、Rust</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">许可</span>
              <span>MIT</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">pico-fido</span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void api.openUrl("https://github.com/polhenarejos/pico-fido")
                }
              >
                项目主页
                <ExternalLink size={13} />
              </Button>
            </div>
          </div>
          <p className="ui-hint">
            PIN 只保存在当前操作的内存中；管理端不导出私钥，也不修改官方固件。
          </p>
        </Card>

        <details className="advanced">
          <summary>诊断信息</summary>
          <div className="advanced__body">
            <div className="ui-inline">
              <Database size={14} className="ui-muted" />
              <span className="ui-hint">出问题时复制这段 JSON；粘贴前先脱敏。</span>
            </div>
            <CopyButton value={diagnostics} display="复制诊断 JSON" />
          </div>
        </details>
      </div>
    </>
  );
}
