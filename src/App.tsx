import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Firmware } from "./pages/Firmware";
import { Backups } from "./pages/Backups";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useHashRoute, usePresence, useTheme } from "./lib/hooks";

function App() {
  const { mode, setMode } = useTheme();
  const { page, navigate } = useHashRoute();
  const presence = usePresence(page !== "passkeys");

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
      {page === "passkeys" && <Passkeys presence={presence} onNavigate={navigate} />}
      {page === "firmware" && (
        <Firmware device={presence.device} ports={presence.ports} onDeviceRefresh={presence.refresh} />
      )}
      {page === "backups" && <Backups device={presence.device} ports={presence.ports} />}
      {page === "settings" && (
        <Settings
          device={presence.device}
          themeMode={mode}
          onThemeChange={setMode}
          demo={api.isDemo}
        />
      )}
    </AppShell>
  );
}

export default App;
