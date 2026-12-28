import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Device } from "./pages/Device";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useHashRoute, usePresence, useTheme } from "./lib/hooks";
import { useAutoLockMinutes, usePasskeySession } from "./lib/session";

function App() {
  const { mode, setMode } = useTheme();
  const { page, tab, navigate } = useHashRoute();
  const [autoLockMinutes, setAutoLockMinutes] = useAutoLockMinutes();
  const presence = usePresence();
  const session = usePasskeySession(presence, autoLockMinutes);

  return (
    <AppShell
      page={page}
      onNavigate={navigate}
      presence={presence}
      themeMode={mode}
      onThemeChange={setMode}
      demo={api.isDemo}
    >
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
          onPinChanged={session.lock}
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
