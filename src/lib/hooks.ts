import { useCallback, useEffect, useState } from "react";

import { api } from "./api";
import { errorMessage } from "./format";
import type {
  DeviceInfo,
  JobInfo,
  PageId,
  SerialPortInfo,
  ThemeMode,
} from "./types";

const THEME_KEY = "s3pm.theme";
const PAGES: PageId[] = ["dashboard", "passkeys", "firmware", "backups", "settings"];

function pageFromHash(): PageId {
  const id = window.location.hash.replace(/^#\/?/, "");
  return PAGES.includes(id as PageId) ? (id as PageId) : "dashboard";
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
  const [page, setPage] = useState<PageId>(pageFromHash);

  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigate = (next: PageId) => {
    if (pageFromHash() === next) return;
    window.location.hash = `#/${next}`;
  };

  return { page, navigate };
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

export function useDevice(poll = true) {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const tick = useCallback(async () => {
    try {
      setDevice(await api.deviceInfo());
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await tick();
    } finally {
      setLoading(false);
    }
  }, [tick]);

  useEffect(() => {
    void tick();
  }, [tick]);

  useEffect(() => {
    if (!poll) return;
    const timer = window.setInterval(tick, 4000);
    return () => window.clearInterval(timer);
  }, [poll, tick]);

  return { device, loading, error, refresh };
}

export function usePorts(intervalMs = 2500) {
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const next = await api.listPorts();
        if (active) setPorts(next);
      } catch {
        // Port polling is best-effort; the action itself reports real errors.
      }
    };
    void load();
    const timer = window.setInterval(load, intervalMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [intervalMs]);

  return ports;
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
