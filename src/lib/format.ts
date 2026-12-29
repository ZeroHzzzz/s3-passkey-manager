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

export function pinByteLength(pin: string): number {
  return new TextEncoder().encode(pin).length;
}


const CODE_MESSAGES: Record<string, string> = {
  device_busy: "另一个设备操作正在进行，请完成后再试。",
  job_not_found: "任务不存在或应用已重启。",
  image_not_found: "找不到固件文件。",
  image_hash_mismatch: "固件文件在确认后发生变化，已拒绝写入。",
  image_no_app_partition: "镜像缺少 app 分区，已拒绝。",
  image_no_part0: "镜像缺少 part0，已拒绝。",
  image_part0_moved: "新镜像的 part0 位置与设备不一致，已拒绝。",
  image_overlaps_part0: "镜像会覆盖 part0，已拒绝。",
  image_outside_app: "镜像超出 app 分区，已拒绝。",
  image_too_large: "镜像大于目标 Flash。",
  image_flash_too_large: "镜像声明的 Flash 容量大于目标设备。",
  partition_table_invalid: "分区表无效。",
  secure_boot_enabled: "目标启用了 Secure Boot，拒绝未签名镜像。",
  flash_encryption_enabled: "目标启用了 Flash Encryption，拒绝明文镜像。",
  restore_partition_mismatch: "备份的 part0 布局与当前设备不一致，已拒绝。",
  restore_size_mismatch: "备份文件大小与记录不一致，已拒绝。",
  restore_hash_mismatch: "备份 SHA-256 不匹配，已拒绝。",
  restore_serial_mismatch: "备份属于另一台设备，已拒绝。",
  restore_readback_mismatch: "写回后读出的数据与备份不一致。",
  no_dfu_port: "没有选择 DFU 端口。",
  no_fido_device: "没有找到 FIDO HID 设备。",
  multiple_fido_devices: "检测到多个 FIDO 设备，请只连接一个。",
  pin_length: "PIN 长度需为 4–63 字节。",
  pin_policy: "PIN 长度不满足设备要求。",
  pin_auth_blocked: "PIN 验证已暂时锁定，请重新插拔。",
  pin_blocked: "PIN 已锁定，需要重置安全密钥。",
  pin_auth_invalid: "PIN 认证失败。",
  pin_invalid: "PIN 错误。",
  pin_not_set: "设备尚未设置 PIN。",
  no_credentials: "设备上没有 resident passkey。",
  release_network: "无法访问 GitHub release。",
  release_forbidden: "GitHub 拒绝访问或触发限流。",
  release_invalid: "官方 release 中没有可用的 ESP32-S3 固件。",
  preferences_invalid: "配置文件损坏，已保留副本并停止加载。",
};

const JOB_MESSAGES: Record<string, string> = {
  queued: "排队中",
  "starting update": "准备更新",
  "image validated": "镜像校验通过",
  "reading part0": "读取 part0",
  "blank flash; part0 backup skipped": "空片，跳过 part0 备份",
  "part0 backup complete": "part0 备份完成",
  "writing image": "写入镜像",
  "waiting for the device to re-appear": "等待设备重新连接",
  "update complete": "更新完成",
  "update complete; device reconnected": "更新完成，设备已重新连接",
  "write complete; device did not reconnect, replug USB or press RESET":
    "写入完成，设备未重新连接；请拔插 USB 或按 RESET",
  failed: "任务失败",
};

export function errorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : null;
  }
  return null;
}

export function errorMessage(error: unknown): string {
  let message = "发生未知错误";
  if (error instanceof Error) message = error.message;
  else if (typeof error === "string") message = error;
  else if (typeof error === "object" && error !== null && "message" in error) {
    const raw = (error as { message?: unknown }).message;
    if (typeof raw === "string") message = raw;
  }
  const code = errorCode(error);
  return (code && CODE_MESSAGES[code]) || message;
}

export function jobMessage(message: string): string {
  return JOB_MESSAGES[message] ?? message;
}

export function pinErrorMessage(
  error: unknown,
  minLength: number,
  action: "set" | "unlock" | "change",
): string {
  switch (errorCode(error)) {
    case "pin_length":
      return "PIN 长度需为 4–63 字节（多字节字符按 UTF-8 计算）。";
    case "pin_policy":
      return `PIN 长度不满足设备要求（至少 ${minLength} 位）。`;
    case "pin_auth_blocked":
      return "PIN 验证已暂时锁定，重新插拔安全密钥后再试。";
    case "pin_blocked":
      return "PIN 已锁定，需要重置安全密钥。";
    case "pin_auth_invalid":
      return action === "set" ? "设备已设置 PIN，无法再次设置。" : "PIN 认证失败，请重试。";
    case "pin_invalid":
      return action === "change" ? "当前 PIN 错误。" : "PIN 错误。";
    case "pin_not_set":
      return "设备尚未设置 PIN。";
    case "no_credentials":
      return "设备上没有 resident passkey。";
    default:
      return errorMessage(error);
  }
}
