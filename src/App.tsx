import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Firmware } from "./pages/Firmware";
import { Backups } from "./pages/Backups";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useDevice, useHashRoute, useTheme } from "./lib/hooks";

function App() {
  const { mode, setMode } = useTheme();
  const { page, navigate } = useHashRoute();
  const deviceState = useDevice(page !== "passkeys");

  return (
    <AppShell
      page={page}
      onNavigate={navigate}
      device={deviceState.device}
      themeMode={mode}
      onThemeChange={setMode}
      demo={api.isDemo}
    >
      {page === "dashboard" && (
        <Dashboard
          device={deviceState.device}
          loading={deviceState.loading}
          error={deviceState.error}
          onRefresh={deviceState.refresh}
          onNavigate={navigate}
        />
      )}
      {page === "passkeys" && <Passkeys device={deviceState.device} />}
      {page === "firmware" && (
        <Firmware device={deviceState.device} onDeviceRefresh={deviceState.refresh} />
      )}
      {page === "backups" && <Backups device={deviceState.device} />}
      {page === "settings" && (
        <Settings
          device={deviceState.device}
          themeMode={mode}
          onThemeChange={setMode}
          demo={api.isDemo}
        />
      )}
    </AppShell>
  );
}

export default App;
