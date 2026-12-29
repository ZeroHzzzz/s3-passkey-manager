import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "./api";
import { errorCode, pinErrorMessage } from "./format";
import type { PasskeyCredential, PresenceState } from "./types";

const AUTO_LOCK_KEY = "s3pm.autoLockMinutes";
const AUTO_LOCK_OPTIONS = [0, 1, 5, 15, 30];

export function parseAutoLockMinutes(stored: string | null): number {
  if (stored === null || stored.trim() === "") return 5;
  const raw = Number(stored);
  return AUTO_LOCK_OPTIONS.includes(raw) ? raw : 5;
}

export function autoLockExpired(
  lastActivity: number,
  now: number,
  minutes: number,
): boolean {
  return minutes > 0 && now - lastActivity >= minutes * 60_000;
}

export function useAutoLockMinutes() {
  const [minutes, setMinutes] = useState(() =>
    parseAutoLockMinutes(localStorage.getItem(AUTO_LOCK_KEY)),
  );

  useEffect(() => {
    localStorage.setItem(AUTO_LOCK_KEY, String(minutes));
  }, [minutes]);

  return [minutes, setMinutes] as const;
}

export interface PasskeySession {
  unlocked: boolean;
  credentials: PasskeyCredential[];
  loading: boolean;
  error: string | null;
  unlockError: string | null;
  autoLockMinutes: number;
  unlock: (pin: string) => Promise<void>;
  setup: (pin: string) => Promise<void>;
  refresh: () => Promise<void>;
  lock: () => void;
}

export function usePasskeySession(
  presence: PresenceState,
  autoLockMinutes: number,
): PasskeySession {
  const [pin, setPin] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<PasskeyCredential[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const lastActivity = useRef(Date.now());
  const generation = useRef(0);
  const minLength = presence.device?.pinMinLength ?? 4;
  const refreshPresence = presence.refresh;

  const lock = useCallback(() => {
    generation.current += 1;
    setPin(null);
    setCredentials([]);
    setError(null);
    setUnlockError(null);
  }, []);

  const load = useCallback(async (value: string) => {
    const current = generation.current;
    const result = await api.listCredentials(value);
    if (current !== generation.current) return;
    setCredentials(result);
    setPin(value);
    setUnlockError(null);
    lastActivity.current = Date.now();
  }, []);

  const fail = useCallback(
    (reason: unknown, action: "set" | "unlock") => {
      setUnlockError(pinErrorMessage(reason, minLength, action));
      refreshPresence();
    },
    [minLength, refreshPresence],
  );

  const unlock = useCallback(
    async (value: string) => {
      setLoading(true);
      setUnlockError(null);
      setError(null);
      try {
        await load(value);
      } catch (reason) {
        fail(reason, "unlock");
      } finally {
        setLoading(false);
      }
    },
    [fail, load],
  );

  const setup = useCallback(
    async (value: string) => {
      setLoading(true);
      setUnlockError(null);
      setError(null);
      const current = generation.current;
      try {
        await api.setPin(value);
      } catch (reason) {
        fail(reason, "set");
        setLoading(false);
        return;
      }
      if (current !== generation.current) {
        refreshPresence();
        setLoading(false);
        return;
      }
      try {
        await load(value);
        refreshPresence();
      } catch (reason) {
        fail(reason, "unlock");
      } finally {
        setLoading(false);
      }
    },
    [fail, load, refreshPresence],
  );

  const refresh = useCallback(async () => {
    if (!pin) return;
    setLoading(true);
    setError(null);
    const current = generation.current;
    try {
      const result = await api.listCredentials(pin);
      if (current !== generation.current) return;
      setCredentials(result);
      lastActivity.current = Date.now();
    } catch (reason) {
      const code = errorCode(reason);
      if (
        code === "pin_invalid" ||
        code === "pin_auth_invalid" ||
        code === "pin_blocked" ||
        code === "pin_auth_blocked" ||
        code === "pin_not_set"
      ) {
        lock();
        setUnlockError(pinErrorMessage(reason, minLength, "unlock"));
      } else {
        setError(pinErrorMessage(reason, minLength, "unlock"));
      }
    } finally {
      setLoading(false);
    }
  }, [pin, minLength, lock]);

  useEffect(() => {
    if (presence.kind !== "fido" && pin) lock();
  }, [presence.kind, pin, lock]);

  useEffect(() => {
    if (!pin) return;
    const onVisibilityChange = () => {
      if (document.hidden) lock();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [pin, lock]);

  useEffect(() => {
    if (!pin) return;
    const touch = () => {
      lastActivity.current = Date.now();
    };
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    events.forEach((event) => window.addEventListener(event, touch, { passive: true }));
    return () => events.forEach((event) => window.removeEventListener(event, touch));
  }, [pin]);

  useEffect(() => {
    if (pin) lastActivity.current = Date.now();
  }, [autoLockMinutes, pin]);

  useEffect(() => {
    if (!pin || autoLockMinutes <= 0) return;
    const check = () => {
      if (autoLockExpired(lastActivity.current, Date.now(), autoLockMinutes)) lock();
    };
    const timer = window.setInterval(check, 5_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pin, autoLockMinutes, lock]);

  return {
    unlocked: pin !== null,
    credentials,
    loading,
    error,
    unlockError,
    autoLockMinutes,
    unlock,
    setup,
    refresh,
    lock,
  };
}
