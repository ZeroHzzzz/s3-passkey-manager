import { Dashboard } from "./pages/Dashboard";
import { Passkeys } from "./pages/Passkeys";
import { Device } from "./pages/Device";
import { Settings } from "./pages/Settings";
import { AppShell } from "./components/AppShell";
import { api } from "./lib/api";
import { useHashRoute, usePresence, useTheme } from "./lib/hooks";

function App() {
  const { mode, setMode } = useTheme();
  const { page, tab, navigate } = useHashRoute();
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
      {page === "device" && (
        <Device presence={presence} tab={tab} onNavigate={navigate} />
      )}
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
