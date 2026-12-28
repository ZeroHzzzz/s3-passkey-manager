import { useCallback, useEffect, useState } from "react";

import { api } from "./api";
import { errorMessage } from "./format";
import type {
  DeviceInfo,
  DevicePresence,
  DeviceTab,
  JobInfo,
  PageId,
  PresenceState,
  SerialPortInfo,
  ThemeMode,
} from "./types";

const THEME_KEY = "s3pm.theme";
const PAGES: PageId[] = ["dashboard", "passkeys", "device", "settings"];
const DEVICE_TABS: DeviceTab[] = ["pin", "firmware", "backups"];

interface Route {
  page: PageId;
  tab: DeviceTab | null;
}

function routeFromHash(): Route {
  const [id, sub] = window.location.hash.replace(/^#\/?/, "").split("/");
  const page = PAGES.includes(id as PageId) ? (id as PageId) : "dashboard";
  const tab =
    page === "device" && DEVICE_TABS.includes(sub as DeviceTab)
      ? (sub as DeviceTab)
      : null;
  return { page, tab };
}

function resolveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode !== "system") return mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY) as ThemeMode | null;
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(mode);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode]);

  useEffect(() => {
    localStorage.setItem(THEME_KEY, mode);
  }, [mode]);

  return { mode, setMode };
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(routeFromHash);

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (page: PageId, tab?: DeviceTab) => {
    const hash = tab ? `#/${page}/${tab}` : `#/${page}`;
    if (window.location.hash !== hash) window.location.hash = hash;
  };

  return { page: route.page, tab: route.tab, navigate };
}

export function useAsyncData<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loader()
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(errorMessage(reason));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  return { data, loading, error, reload };
}

export function usePresence(poll = true): PresenceState {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const tick = useCallback(async () => {
    const [deviceResult, portsResult] = await Promise.allSettled([
      api.deviceInfo(),
      api.listPorts(),
    ]);
    if (deviceResult.status === "fulfilled") {
      setDevice(deviceResult.value);
      setError(null);
    } else {
      setDevice(null);
      setError(errorMessage(deviceResult.reason));
    }
    if (portsResult.status === "fulfilled") setPorts(portsResult.value);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    await tick();
    setLoading(false);
  }, [tick]);

  useEffect(() => {
    void tick();
  }, [tick]);

  useEffect(() => {
    if (!poll) return;
    const timer = window.setInterval(tick, 3000);
    return () => window.clearInterval(timer);
  }, [poll, tick]);

  const dfuPort = ports.find((port) => port.isDfu) ?? null;
  const serialPort =
    ports.find((port) => {
      const description = port.description?.toLowerCase() ?? "";
      return port.vid === 0x303a || description.includes("esp32") || description.includes("jtag");
    }) ?? null;
  const kind: DevicePresence = device
    ? "fido"
    : dfuPort
      ? "dfu"
      : serialPort
        ? "serial"
        : error
          ? "error"
          : "none";

  return {
    kind,
    device,
    ports,
    dfuPort,
    serialPort,
    error,
    loading,
    refresh,
  };
}

export function useAskBackupPath() {
  const [ask, setAsk] = useState(
    () => localStorage.getItem("s3pm.askBackupPath") !== "false",
  );

  useEffect(() => {
    localStorage.setItem("s3pm.askBackupPath", String(ask));
  }, [ask]);

  return [ask, setAsk] as const;
}

export function useBackupDirectory() {
  const directory = useAsyncData(() => api.backupDir(), []);
  const [error, setError] = useState<string | null>(null);

  const choose = useCallback(async () => {
    setError(null);
    try {
      const selected = await api.pickDirectory();
      if (!selected) return;
      await api.setBackupDir(selected);
      directory.reload();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [directory.reload]);

  const reset = useCallback(async () => {
    setError(null);
    try {
      await api.setBackupDir(null);
      directory.reload();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [directory.reload]);

  return {
    path: directory.data,
    loading: directory.loading,
    error,
    choose,
    reset,
    reload: directory.reload,
  };
}

export function useDfuPort(ports: SerialPortInfo[]) {
  const [port, setPort] = useState<string | null>(null);

  useEffect(() => {
    setPort((current) =>
      current && ports.some((item) => item.device === current)
        ? current
        : (ports.find((item) => item.isDfu)?.device ?? null),
    );
  }, [ports]);

  return [port, setPort] as const;
}

export function useJob(id: string | null) {
  const [job, setJob] = useState<JobInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setJob(null);
      setError(null);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const next = await api.jobStatus(id);
        if (cancelled) return;
        setJob(next);
        if (next.state === "queued" || next.state === "running") {
          timer = window.setTimeout(poll, 700);
        }
      } catch (reason) {
        if (cancelled) return;
        setError(errorMessage(reason));
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [id]);

  return { job, error, reset: () => setJob(null) };
}
