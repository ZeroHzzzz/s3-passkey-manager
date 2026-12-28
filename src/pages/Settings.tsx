import {
  Database,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Laptop,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CopyButton } from "../components/CopyButton";
import { PageHeader } from "../components/PageHeader";
import { ThemeSwitch } from "../components/ThemeSwitch";
import { api } from "../lib/api";
import { useAsyncData } from "../lib/hooks";
import type { DeviceInfo, ThemeMode } from "../lib/types";

interface SettingsProps {
  device: DeviceInfo | null;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  demo: boolean;
}

export function Settings({ device, themeMode, onThemeChange, demo }: SettingsProps) {
  const dataDir = useAsyncData(() => api.dataDir(), []);
  const diagnostics = JSON.stringify(
    { app: "s3-passkey-manager", version: "0.1.0", demo, device },
    null,
    2,
  );

  return (
    <>
      <PageHeader
        eyebrow="Preferences"
        title="设置"
        description="外观、数据目录与安全边界。所有设置都保存在本机。"
        actions={demo ? <Badge tone="neutral">演示模式</Badge> : undefined}
      />

      <div className="settings-page">
        <Card title="外观" description="主题会立即应用，并保存在本机。">
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">主题</div>
              <div className="setting-row__description">
                浅色、深色，或跟随系统。
              </div>
            </div>
            <ThemeSwitch mode={themeMode} onChange={onThemeChange} />
          </div>
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">界面语言</div>
              <div className="setting-row__description">当前为简体中文。</div>
            </div>
            <Badge tone="neutral">zh-CN</Badge>
          </div>
        </Card>

        <Card title="数据" description="固件缓存和 part0 快照保存在本机。">
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">应用数据目录</div>
              <div className="setting-row__description">
                备份与固件缓存位于这里。
              </div>
            </div>
            <div className="settings-path-group">
              <code className="settings-path">{dataDir.data ?? "读取中…"}</code>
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
          <div className="setting-row">
            <div className="setting-row__copy">
              <div className="setting-row__title">备份权限</div>
              <div className="setting-row__description">
                part0 快照包含 resident credential，文件权限为 0600。
              </div>
            </div>
            <Badge tone="neutral">0600</Badge>
          </div>
          <Banner tone="warning">
            备份应按密钥材料保管。即使设备启用了 Flash Encryption，也不要把备份上传到公共位置。
          </Banner>
        </Card>

        <Card title="安全" description="管理端刻意保持的边界。">
          <div className="settings-list">
            <div className="settings-list__row">
              <div className="settings-list__icon">
                <LockKeyhole size={15} />
              </div>
              <div>
                <strong>PIN 不落盘</strong>
                <span>只保存在当前操作的内存里，不写日志，也不会同步。</span>
              </div>
            </div>
            <div className="settings-list__row">
              <div className="settings-list__icon">
                <KeyRound size={15} />
              </div>
              <div>
                <strong>不导出私钥</strong>
                <span>resident key 留在设备里，管理端只读取元数据。</span>
              </div>
            </div>
            <div className="settings-list__row">
              <div className="settings-list__icon">
                <ShieldCheck size={15} />
              </div>
              <div>
                <strong>不修改官方固件</strong>
                <span>兼容 pico-fido，不维护固件分支，不写入 vendor 命令。</span>
              </div>
            </div>
            <div className="settings-list__row">
              <div className="settings-list__icon">
                <Laptop size={15} />
              </div>
              <div>
                <strong>不联网同步</strong>
                <span>只有检查 release 和下载固件会访问 GitHub。</span>
              </div>
            </div>
          </div>
          {device?.secureBoot === false && (
            <Banner tone="warning">
              当前设备未启用 Secure Boot / Flash Encryption。默认 pico-fido 不加密 part0，
              设备丢失后可能被 dump。
            </Banner>
          )}
        </Card>

        <Card title="关于" description="版本与依赖。">
          <div className="about-list">
            <div className="about-row">
              <span className="about-row__label">版本</span>
              <span className="mono">0.1.0</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">桌面壳</span>
              <span>Tauri 2</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">前端</span>
              <span>React 19 · TypeScript</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">核心</span>
              <span>Rust · ctap-hid-fido2 · espflash</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">许可</span>
              <span>MIT（本应用）</span>
            </div>
            <div className="about-row">
              <span className="about-row__label">pico-fido</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void api.openUrl("https://github.com/polhenarejos/pico-fido")
                }
              >
                项目主页
                <ExternalLink size={13} />
              </Button>
            </div>
          </div>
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
