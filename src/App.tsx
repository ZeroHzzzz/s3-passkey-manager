import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Firmware } from "./pages/Firmware";
import { Backups } from "./pages/Backups";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useAsyncData, useHashRoute, useTheme } from "./lib/hooks";

function App() {
  const { mode, setMode } = useTheme();
  const { page, navigate } = useHashRoute();
  const deviceState = useAsyncData(() => api.deviceInfo(), []);

  return (
    <AppShell
      page={page}
      onNavigate={navigate}
      device={deviceState.data}
      themeMode={mode}
      onThemeChange={setMode}
      demo={api.isDemo}
    >
      {page === "dashboard" && (
        <Dashboard
          device={deviceState.data}
          loading={deviceState.loading}
          error={deviceState.error}
          onRefresh={deviceState.reload}
          onNavigate={navigate}
        />
      )}
      {page === "passkeys" && <Passkeys device={deviceState.data} />}
      {page === "firmware" && (
        <Firmware device={deviceState.data} onDeviceRefresh={deviceState.reload} />
      )}
      {page === "backups" && <Backups device={deviceState.data} />}
      {page === "settings" && (
        <Settings
          device={deviceState.data}
          themeMode={mode}
          onThemeChange={setMode}
          demo={api.isDemo}
        />
      )}
    </AppShell>
  );
}

export default App;
