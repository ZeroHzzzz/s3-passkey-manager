import {
  Archive,
  HardDriveDownload,
  KeyRound,
  LayoutDashboard,
  Settings,
} from "lucide-react";

import { cx } from "../lib/cx";
import type { PageId, PresenceState, ThemeMode } from "../lib/types";
import { ThemeCycleButton } from "./ThemeSwitch";

interface SidebarProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
  presence: PresenceState;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
}

const navItems: Array<{ id: PageId; label: string; icon: typeof KeyRound }> = [
  { id: "dashboard", label: "概览", icon: LayoutDashboard },
  { id: "passkeys", label: "Passkeys", icon: KeyRound },
  { id: "firmware", label: "固件", icon: HardDriveDownload },
  { id: "backups", label: "备份", icon: Archive },
  { id: "settings", label: "设置", icon: Settings },
];

export function Sidebar({
  page,
  onNavigate,
  presence,
  themeMode,
  onThemeChange,
}: SidebarProps) {
  const { device, kind } = presence;
  const statusLabel =
    kind === "fido"
      ? "已连接"
      : kind === "dfu"
        ? "下载模式"
        : kind === "serial"
          ? "USB 串口"
          : kind === "error"
            ? "访问失败"
            : "未连接";
  const dotClass =
    kind === "fido"
      ? "is-online"
      : kind === "dfu"
        ? "is-dfu"
        : kind === "error"
          ? "is-error"
          : kind === "serial"
            ? "is-warning"
            : undefined;

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">
          <KeyRound size={18} />
        </div>
        <div className="brand-copy">
          <span className="brand-name">S3 Passkey</span>
          <span className="brand-sub">Manager</span>
        </div>
      </div>

      <nav className="nav" aria-label="主导航">
        <div className="nav-label">工作区</div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={cx("nav-item", page === item.id && "is-active")}
              aria-current={page === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <Icon size={17} />
              <span>{item.label}</span>
              {item.id === "passkeys" && device?.residentCredentials != null && (
                <span className="nav-count">{device.residentCredentials}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-spacer" />

      <button
        type="button"
        className="device-chip"
        onClick={() => onNavigate("dashboard")}
        aria-label="查看设备状态"
      >
        <div className="device-chip-top">
          <span className={cx("status-dot", dotClass)} />
          {statusLabel}
        </div>
        <div className="device-chip-meta">
          {kind === "fido" && device ? (
            <>
              <div>{device.product ?? "pico-fido"}</div>
              <div>固件 {device.firmwareVersion}</div>
            </>
          ) : kind === "dfu" ? (
            <>
              <div>ESP32-S3</div>
              <div>未运行 pico-fido</div>
            </>
          ) : kind === "serial" ? (
            <>
              <div>不是 FIDO 设备</div>
              <div>可尝试进入 DFU</div>
            </>
          ) : kind === "error" ? (
            <>
              <div>无法打开设备</div>
              <div>检查权限或占用</div>
            </>
          ) : (
            <>
              <div>未检测到安全密钥</div>
              <div>插上 USB 后自动检测</div>
            </>
          )}
        </div>
      </button>

      <div className="sidebar-footer">
        <span className="sidebar-version">v0.1.0</span>
        <ThemeCycleButton mode={themeMode} onChange={onThemeChange} />
      </div>
    </aside>
  );
}
