import { FlaskConical } from "lucide-react";
import type { ReactNode } from "react";

import type { PageId, PresenceState, ThemeMode } from "../lib/types";
import { Sidebar } from "./Sidebar";

interface AppShellProps {
  page: PageId;
  onNavigate: (page: PageId) => void;
  presence: PresenceState;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  demo: boolean;
  children: ReactNode;
}

export function AppShell({
  page,
  onNavigate,
  presence,
  themeMode,
  onThemeChange,
  demo,
  children,
}: AppShellProps) {
  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        onNavigate={onNavigate}
        presence={presence}
        themeMode={themeMode}
        onThemeChange={onThemeChange}
      />
      <main className="main">
        <div className="main-inner">
          {demo && (
            <div className="demo-banner">
              <FlaskConical size={14} />
              <span>
                <strong>演示模式</strong> · 当前展示示例数据。连接真实设备后，这里会显示
                pico-fido 的实时状态。
              </span>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
