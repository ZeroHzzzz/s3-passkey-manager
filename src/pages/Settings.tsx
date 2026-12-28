import {
  Database,
  ExternalLink,
  FolderCog,
  Info,
  KeyRound,
  Laptop,
  LockKeyhole,
  Palette,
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
import type { DeviceInfo, ThemeMode } from "../lib/types";

interface SettingsProps {
  device: DeviceInfo | null;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  demo: boolean;
}

export function Settings({ device, themeMode, onThemeChange, demo }: SettingsProps) {
  const diagnostics = JSON.stringify(
    {
      app: "s3-passkey-manager",
      version: "0.1.0",
      demo,
      device,
    },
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

      <div className="settings-grid">
        <Card title="外观" description="主题会立即应用，并保存在本机。">
          <div className="stack">
            <div className="setting-row">
              <div className="setting-row__copy">
                <div className="setting-row__title">主题</div>
                <div className="setting-row__description">
                  浅色适合日间，深色适合弱光环境；跟随系统会随桌面设置切换。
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
          </div>
        </Card>

        <Card title="数据与备份" description="当前保存固件缓存和 part0 快照。">
          <div className="stack">
            <div className="ui-inline">
              <Database size={15} className="ui-muted" />
              <span className="ui-muted">应用数据目录由 Tauri 管理</span>
            </div>
            <div className="ui-log ui-log--compact">
              <div>backups/</div>
              <div>firmware/</div>
            </div>
            <div className="ui-hint">
              Linux 默认位于 <code>~/.local/share/passkey-manager</code>；Windows 与 macOS
              使用各自的平台应用数据目录。备份文件权限为 0600。passkey 备注/标签的本地
              元数据缓存计划在后续版本加入。
            </div>
            <Banner tone="warning">
              part0 备份包含 resident credential。即使设备启用了 Flash Encryption，
              也请把备份当作密钥材料保管。
            </Banner>
          </div>
        </Card>

        <Card title="安全边界" description="管理端不会替你做这些事。">
          <div className="stack">
            <div className="ui-inline">
              <LockKeyhole size={15} className="ui-muted" />
              <span className="ui-muted">PIN 只在内存中，不写入磁盘、不写日志</span>
            </div>
            <div className="ui-inline">
              <KeyRound size={15} className="ui-muted" />
              <span className="ui-muted">不导出私钥；resident key 留在设备里</span>
            </div>
            <div className="ui-inline">
              <ShieldCheck size={15} className="ui-muted" />
              <span className="ui-muted">不修改、不重签 pico-fido 官方固件</span>
            </div>
            <div className="ui-inline">
              <Laptop size={15} className="ui-muted" />
              <span className="ui-muted">不把设备状态同步到云端</span>
            </div>
            {device?.secureBoot === false && (
              <Banner tone="warning">
                当前设备未启用 Secure Boot / Flash Encryption。默认 pico-fido 不加密
                part0，设备丢失后可能被 dump。
              </Banner>
            )}
          </div>
        </Card>

        <Card title="诊断信息" description="出问题时复制这段 JSON，并先脱敏。">
          <div className="stack">
            <div className="image-meta">
              <div className="image-meta__row">
                <span className="image-meta__label">设备</span>
                <span className="image-meta__value">{device?.product ?? "未连接"}</span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">固件</span>
                <span className="image-meta__value">{device?.firmwareVersion ?? "—"}</span>
              </div>
              <div className="image-meta__row">
                <span className="image-meta__label">HID 路径</span>
                <span className="image-meta__value">{device?.path ?? "—"}</span>
              </div>
            </div>
            <CopyButton value={diagnostics} display="复制诊断 JSON" />
            <div className="ui-hint">
              不要粘贴 PIN、真实 credential ID 或 part0 备份内容到公开 issue。
            </div>
          </div>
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

        <Card title="项目说明" description="这个管理端刻意保持的范围。">
          <div className="stack">
            <div className="ui-inline">
              <Info size={15} className="ui-muted" />
              <span className="ui-muted">
                兼容官方 pico-fido，不维护固件分支，不增加 vendor 命令。
              </span>
            </div>
            <div className="ui-inline">
              <FolderCog size={15} className="ui-muted" />
              <span className="ui-muted">
                固件更新使用 ESP32-S3 ROM DFU；首次安装与后续更新走同一条路径。
              </span>
            </div>
            <div className="ui-inline">
              <Palette size={15} className="ui-muted" />
              <span className="ui-muted">
                设计系统使用 CSS 变量，后续可以替换主题而不动组件结构。
              </span>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
