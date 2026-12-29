import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "./api";
import { errorCode, errorMessage } from "./format";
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

/**
 * Loads async data under a stable key. The loader is refreshed on every render
 * through a ref, so changing over a state value requires putting it in `key`;
 * there is no dependency-array length trick.
 */
export function useAsyncData<T>(loader: () => Promise<T>, key: string) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.resolve()
      .then(() => loaderRef.current())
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
  }, [key, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  return { data, loading, error, reload };
}

export function usePresence(poll = true): PresenceState {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [lastDevice, setLastDevice] = useState<DeviceInfo | null>(null);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const deviceRef = useRef<DeviceInfo | null>(null);
  const inFlight = useRef(false);
  const sequence = useRef(0);
  const lastInfoAt = useRef(0);

  const applyDevice = useCallback((next: DeviceInfo | null) => {
    deviceRef.current = next;
    setDevice(next);
    if (next) {
      setLastDevice(next);
    }
  }, []);

  const tick = useCallback(
    async (force = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      const current = ++sequence.current;
      try {
        const [devicesResult, portsResult] = await Promise.allSettled([
          api.listFidoDevices(),
          api.listPorts(),
        ]);
        if (current !== sequence.current) return;

        if (portsResult.status === "fulfilled") {
          setPorts(portsResult.value);
        } else if (!deviceRef.current) {
          setError(errorMessage(portsResult.reason));
        }
        if (devicesResult.status === "rejected") {
          setError(errorMessage(devicesResult.reason));
          if (!deviceRef.current) applyDevice(null);
          return;
        }
        const devices = devicesResult.value;
        if (devices.length === 0) {
          applyDevice(null);
          setError(null);
          return;
        }

        const path = devices[0].path;
        const infoStale = Date.now() - lastInfoAt.current > 30_000;
        if (
          force ||
          deviceRef.current === null ||
          deviceRef.current.path !== path ||
          infoStale
        ) {
          try {
            const info = await api.deviceInfo();
            if (current !== sequence.current) return;
            lastInfoAt.current = Date.now();
            applyDevice(info);
            setError(null);
          } catch (reason) {
            if (current !== sequence.current) return;
            setError(errorMessage(reason));
            // Keep the previous identity on a transient CTAP failure; only a
            // confirmed absence (empty device list) clears the session device.
            if (!deviceRef.current) applyDevice(null);
          }
        } else {
          setError(null);
        }
      } finally {
        inFlight.current = false;
        if (current === sequence.current) setLoading(false);
      }
    },
    [applyDevice],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    await tick(true);
    setLoading(false);
  }, [tick]);

  useEffect(() => {
    void tick(true);
  }, [tick]);

  useEffect(() => {
    if (!poll) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void tick(false);
    }, 3000);
    const onVisible = () => {
      if (!document.hidden) void tick(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [poll, tick]);

  const dfuPort = ports.find((port) => port.isDfu) ?? null;
  const serialPort =
    ports.find((port) => {
      if (port.isDfu) return false;
      return port.vid === 0x303a;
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
    lastDevice,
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
  const directory = useAsyncData(() => api.backupDir(), "backup-dir");
  const [actionError, setActionError] = useState<string | null>(null);
  const reloadDirectory = directory.reload;

  const choose = useCallback(async () => {
    setActionError(null);
    try {
      const selected = await api.pickDirectory();
      if (!selected) return;
      await api.setBackupDir(selected);
      reloadDirectory();
    } catch (reason) {
      setActionError(errorMessage(reason));
    }
  }, [reloadDirectory]);

  const reset = useCallback(async () => {
    setActionError(null);
    try {
      await api.setBackupDir(null);
      reloadDirectory();
    } catch (reason) {
      setActionError(errorMessage(reason));
    }
  }, [reloadDirectory]);

  return {
    path: directory.data,
    loading: directory.loading,
    error: actionError ?? directory.error,
    choose,
    reset,
  };
}

/**
 * A selection never auto-moves to a different physical board. With several DFU
 * ports connected, a disconnect clears the choice instead of silently
 * retargeting a flash.
 */
export function useDfuPort(ports: SerialPortInfo[]) {
  const [port, setPort] = useState<string | null>(null);

  useEffect(() => {
    const dfuPorts = ports.filter((item) => item.isDfu);
    setPort((current) => {
      if (current && dfuPorts.some((item) => item.device === current)) return current;
      // Never move an existing selection to another board. Only pick a port
      // when there was no selection at all.
      if (!current && dfuPorts.length === 1) return dfuPorts[0].device;
      return null;
    });
  }, [ports]);

  return [port, setPort] as const;
}

export function useJob(id: string | null) {
  const [job, setJob] = useState<JobInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    setJob(null);
    setError(null);
    setCode(null);
    if (!id) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const next = await api.jobStatus(id);
        if (cancelled) return;
        setJob(next);
        setError(null);
        setCode(null);
        if (next.state === "queued" || next.state === "running") {
          timer = window.setTimeout(poll, 700);
        }
      } catch (reason) {
        if (cancelled) return;
        setError(errorMessage(reason));
        setCode(errorCode(reason));
        // A transient status failure must not make the UI look idle while the
        // backend may still be flashing.
        timer = window.setTimeout(poll, 1500);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [id]);

  return { job, error, errorCode: code };
}
