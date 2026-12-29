export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(digits)} ${units[unit]}`;
}

export function formatOffset(offset: number): string {
  return `0x${offset.toString(16).toUpperCase().padStart(6, "0")}`;
}

export function shortHex(value: string, head = 8, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function shortCredential(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 7)}…${value.slice(-5)}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.round(hours / 24);
  return `${days} 天前`;
}

export function initialOf(value: string | null | undefined): string {
  const text = (value ?? "?").trim();
  return text ? text[0]?.toUpperCase() ?? "?" : "?";
}

export function credProtectLabel(value: number | null): string {
  switch (value) {
    case 1:
      return "UV 可选";
    case 2:
      return "UV 可选 + 清单";
    case 3:
      return "UV 必需";
    default:
      return "默认";
  }
}

export function credProtectTone(value: number | null): "neutral" | "info" | "success" {
  if (value === 3) return "success";
  if (value === 2) return "info";
  return "neutral";
}

export function backupFileName(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
  return `part0-${stamp}.bin`;
}

export function compareFirmwareVersions(left: string, right: string): number {
  const a = left.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = right.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function firmwareVersionNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.trim().replace(/^v/i, "").split("-")[0];
  return normalized || null;
}

export function displayFirmwareVersion(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  return value.trim().replace(/^v(?=\d)/i, "") || null;
}

export function ctapVersionLabel(version: string): string {
  const normalized = version.trim();
  if (normalized === "U2F_V2") return "U2F";
  const match = /^FIDO_(\d+)_(\d+)$/.exec(normalized);
  return match ? `CTAP ${match[1]}.${match[2]}` : normalized;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "发生未知错误";
}

export function pinErrorMessage(
  message: string,
  minLength: number,
  action: "set" | "unlock" | "change",
): string {
  if (message.includes("PIN length must be between")) {
    return "PIN 长度需为 4–63 位。";
  }
  if (message.includes("PIN_POLICY_VIOLATION")) {
    return `PIN 长度不满足设备要求（至少 ${minLength} 位）。`;
  }
  if (message.includes("PIN_AUTH_BLOCKED")) {
    return "PIN 验证已暂时锁定，重新插拔安全密钥后再试。";
  }
  if (message.includes("PIN_BLOCKED")) {
    return "PIN 已锁定，需要重置安全密钥。";
  }
  if (message.includes("PIN_AUTH_INVALID")) {
    return action === "set" ? "设备已设置 PIN，无法再次设置。" : "PIN 认证失败，请重试。";
  }
  if (message.includes("PIN_INVALID")) {
    return action === "change" ? "当前 PIN 错误。" : "PIN 错误。";
  }
  if (message.includes("PIN_NOT_SET")) {
    return "设备尚未设置 PIN。";
  }
  if (message.includes("NO_CREDENTIALS")) {
    return "设备上没有 resident passkey。";
  }
  return message;
}
