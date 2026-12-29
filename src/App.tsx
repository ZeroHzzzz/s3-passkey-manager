import { Banner } from "./components/Banner";
import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Device } from "./pages/Device";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useEffect, useState } from "react";

import { useHashRoute, usePresence, useTheme } from "./lib/hooks";
import { useAutoLockMinutes, usePasskeySession } from "./lib/session";

function App() {
  const { mode, setMode } = useTheme();
  const { page, tab, navigate } = useHashRoute();
  const [autoLockMinutes, setAutoLockMinutes] = useAutoLockMinutes();
  const presence = usePresence();
  const session = usePasskeySession(presence, autoLockMinutes);
  const [closeBlocked, setCloseBlocked] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let timer: number | undefined;
    void api
      .onCloseBlocked(() => {
        setCloseBlocked(true);
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => setCloseBlocked(false), 6000);
      })
      .then((off) => {
        unlisten = off;
      })
      .catch(() => undefined);
    return () => {
      unlisten?.();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return (
    <AppShell
      page={page}
      onNavigate={navigate}
      presence={presence}
      themeMode={mode}
      onThemeChange={setMode}
      demo={api.isDemo}
    >
      {closeBlocked && (
        <div className="mb-16">
          <Banner tone="warning" title="更新正在进行">
            写入完成或任务结束后才能关闭窗口。请保持 USB 连接。
          </Banner>
        </div>
      )}
      {page === "dashboard" && (
        <Dashboard presence={presence} onNavigate={navigate} />
      )}
      {page === "passkeys" && (
        <Passkeys presence={presence} onNavigate={navigate} session={session} />
      )}
      {page === "device" && (
        <Device
          presence={presence}
          tab={tab}
          onNavigate={navigate}
          onPinChanged={() => {
            session.lock();
            void presence.refresh();
          }}
        />
      )}
      {page === "settings" && (
        <Settings
          device={presence.device}
          themeMode={mode}
          onThemeChange={setMode}
          demo={api.isDemo}
          autoLockMinutes={autoLockMinutes}
          onAutoLockChange={setAutoLockMinutes}
        />
      )}
    </AppShell>
  );
}

export default App;
