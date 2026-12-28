import {
  Archive,
  HardDriveDownload,
  KeyRound,
  LayoutDashboard,
  Settings,
} from "lucide-react";

import { cx } from "../lib/cx";
import type { DeviceInfo, PageId, ThemeMode } from "../lib/types";
import { ThemeCycleButton } from "./ThemeSwitch";

interface SidebarProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
  device: DeviceInfo | null;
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
  device,
  themeMode,
  onThemeChange,
}: SidebarProps) {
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
          <span className={cx("status-dot", device && "is-online")} />
          {device ? "已连接" : "未连接"}
        </div>
        <div className="device-chip-meta">
          {device ? (
            <>
              <div>{device.product ?? "pico-fido"}</div>
              <div>固件 {device.firmwareVersion}</div>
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
