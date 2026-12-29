import { Cpu, HardDriveDownload, KeyRound, RefreshCw } from "lucide-react";

import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { PageHeader } from "../components/PageHeader";
import { api } from "../lib/api";
import { ctapVersionLabel, displayFirmwareVersion } from "../lib/format";
import { useAsyncData } from "../lib/hooks";
import type { Navigate, PresenceState } from "../lib/types";
import { cx } from "../lib/cx";

interface DashboardProps {
  presence: PresenceState;
  onNavigate: Navigate;
}

export function Dashboard({ presence, onNavigate }: DashboardProps) {
  const { device, kind, dfuPort, serialPort, error, loading, refresh } = presence;
  const isFido = kind === "fido" && device != null;
  const pinUnset = isFido && !device.clientPin;
  const pinLocked = isFido && device.pinRetries === 0;
  const ctapVersions = device?.ctapVersions.map(ctapVersionLabel) ?? [];
  const flashVersion = useAsyncData(
    () =>
      kind === "dfu" && dfuPort
        ? api.flashVersion(dfuPort.device)
        : Promise.resolve(null),
    `flash-version:${kind}:${dfuPort?.device ?? ""}`,
  );
  const flashLabel = flashVersion.loading
    ? "读取中…"
    : flashVersion.error
      ? "读取失败"
      : (displayFirmwareVersion(flashVersion.data) ?? "空");

  const status = isFido
    ? {
        dot: "is-online",
        label: "已连接",
        title: device.product ?? "pico-fido",
        description: `固件 ${displayFirmwareVersion(device.firmwareVersion) ?? "—"}、${ctapVersions.at(-1) ?? "—"}`,
      }
    : kind === "dfu"
      ? {
          dot: "is-dfu",
          label: "下载模式",
          title: "ESP32-S3 处于下载模式",
          description: `端口 ${dfuPort?.device ?? "—"}，Flash 固件 ${flashLabel}。安装前会备份 part0（空片跳过）。`,
        }
      : kind === "serial"
        ? {
            dot: "is-warning",
            label: "USB 串口",
            title: "检测到串口设备",
            description: `端口 ${serialPort?.device ?? "—"} 不是 FIDO 设备。按住 BOOT 插 USB 可进入下载模式。`,
          }
        : kind === "error"
          ? {
              dot: "is-error",
              label: "访问失败",
              title: "无法访问设备",
              description: error ?? "请检查权限，或关闭正在占用设备的程序。",
            }
          : {
              dot: undefined,
              label: "未连接",
              title: "未连接安全密钥",
              description: "插上 ESP32-S3 SuperMini，应用每 3 秒自动检测。",
            };

  const actions = isFido ? (
    <>
      <Button
        variant="primary"
        onClick={() =>
          pinUnset || pinLocked
            ? onNavigate("device", "pin")
            : onNavigate("passkeys")
        }
      >
        <KeyRound size={15} />
        {pinUnset ? "设置 PIN" : pinLocked ? "查看 PIN 状态" : "打开通行密钥"}
      </Button>
      <Button onClick={() => onNavigate("device")}>
        <Cpu size={15} />
        设备
      </Button>
    </>
  ) : kind === "error" ? (
    <>
      <Button variant="primary" onClick={refresh} disabled={loading}>
        <RefreshCw size={15} className={cx(loading && "ui-spin")} />
        重试
      </Button>
      <Button onClick={() => onNavigate("device")}>
        <Cpu size={15} />
        设备
      </Button>
    </>
  ) : (
    <>
      <Button variant="primary" onClick={() => onNavigate("device", "firmware")}>
        <HardDriveDownload size={15} />
        安装固件
      </Button>
      <Button onClick={() => onNavigate("device")}>
        <Cpu size={15} />
        设备
      </Button>
    </>
  );

  return (
    <>
      <PageHeader
        title="概览"
        description="设备状态与下一步操作。"
        actions={
          <Button variant="ghost" onClick={refresh} disabled={loading}>
            <RefreshCw size={15} className={cx(loading && "ui-spin")} />
            刷新
          </Button>
        }
      />

      <div className="stack-lg">
        <Card title={status.title} description={status.description}>
          <div className="ui-inline ui-inline--between">
            <div className="ui-inline">
              <span className={cx("status-dot", status.dot)} />
              <span>{status.label}</span>
            </div>
            <div className="ui-inline">{actions}</div>
          </div>
        </Card>

        {isFido && (
          <Card title="设备信息">
            <dl className="ui-kv">
              <dt>产品</dt>
              <dd>{device.product ?? "—"}</dd>
              <dt>固件</dt>
              <dd>{displayFirmwareVersion(device.firmwareVersion) ?? "—"}</dd>
              <dt>CTAP</dt>
              <dd>{ctapVersions.join("、") || "未知"}</dd>
              <dt>PIN</dt>
              <dd>
                {pinUnset ? "未设置" : device.pinRetries === 0 ? "已锁定" : "已设置"}
              </dd>
              <dt>AAGUID</dt>
              <dd className="mono">{device.aaguid || "—"}</dd>
              <dt>序列号</dt>
              <dd className="mono">{device.serial ?? "—"}</dd>
            </dl>
          </Card>
        )}
      </div>
    </>
  );
}
