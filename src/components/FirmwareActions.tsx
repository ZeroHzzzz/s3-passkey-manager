import { ArrowRight, Download, Loader2, Play, ShieldAlert, Usb } from "lucide-react";

import type { FirmwareImageInfo, SerialPortInfo } from "../lib/types";
import { Button } from "./Button";

interface FirmwareActionsProps {
  image: FirmwareImageInfo | null;
  ports: SerialPortInfo[];
  port: string | null;
  hasFirmware: boolean;
  running: boolean;
  imageBusy: boolean;
  blockedBySecurity: boolean;
  canStart: boolean;
  canDownload: boolean;
  upToDate: boolean;
  newer: boolean;
  backup: boolean;
  backupRequired: boolean;
  onStart: () => void;
  onDownload: () => void;
  onBackupChange: (checked: boolean) => void;
  onPortChange: (port: string) => void;
}

export function FirmwareActions({
  image,
  ports,
  port,
  hasFirmware,
  running,
  imageBusy,
  blockedBySecurity,
  canStart,
  canDownload,
  upToDate,
  newer,
  backup,
  backupRequired,
  onStart,
  onDownload,
  onBackupChange,
  onPortChange,
}: FirmwareActionsProps) {
  const dfuPorts = ports.filter((item) => item.isDfu);

  return (
    <>
      <div className="firmware-actions">
        {image ? (
          <Button variant="primary" size="lg" onClick={onStart} disabled={!canStart}>
            {running ? (
              <Loader2 size={16} className="ui-spin" />
            ) : blockedBySecurity ? (
              <ShieldAlert size={16} />
            ) : (
              <Play size={16} />
            )}
            {running
              ? "更新中…"
              : blockedBySecurity
                ? "安全状态不允许"
                : port
                  ? upToDate
                    ? "重新安装"
                    : newer
                      ? "覆盖安装"
                      : hasFirmware
                        ? "开始更新"
                        : "开始首次安装"
                  : "等待进入 DFU"}
          </Button>
        ) : (
          <Button variant="primary" size="lg" onClick={onDownload} disabled={!canDownload}>
            {imageBusy ? (
              <Loader2 size={16} className="ui-spin" />
            ) : (
              <Download size={16} />
            )}
            {imageBusy
              ? "正在下载"
              : upToDate
                ? "下载并重新安装"
                : "下载最新固件"}
          </Button>
        )}

        {image && (
          <label className="ui-check firmware-backup">
            <input
              type="checkbox"
              checked={backupRequired || (backup && hasFirmware)}
              onChange={(event) => onBackupChange(event.target.checked)}
              disabled={running || !hasFirmware || backupRequired}
            />
            {backupRequired
              ? "版本读取失败，已强制备份 part0"
              : hasFirmware
                ? "刷写前备份 part0"
                : "空片，没有 part0 可备份"}
          </label>
        )}
      </div>

      {image && !port && dfuPorts.length > 0 && (
        <div className="firmware-port">
          <Usb size={13} />
          检测到 {dfuPorts.length} 个 DFU 端口，请选择目标设备
          <select
            className="ui-input firmware-port__select"
            value=""
            onChange={(event) => onPortChange(event.target.value)}
            disabled={running}
          >
            <option value="" disabled>
              选择端口
            </option>
            {dfuPorts.map((item) => (
              <option key={item.device} value={item.device}>
                {item.device}
              </option>
            ))}
          </select>
        </div>
      )}

      {image && !port && dfuPorts.length === 0 && (
        <div className="dfu-inline">
          <span className="dfu-inline__title">进入 DFU</span>
          <span>
            <b>1</b> 按住 <span className="ui-key">BOOT</span>
          </span>
          <ArrowRight size={12} />
          <span>
            <b>2</b> 插拔 USB
          </span>
          <ArrowRight size={12} />
          <span>
            <b>3</b> 松开 <span className="ui-key">BOOT</span>
          </span>
          <span className="dfu-inline__detect">
            <Loader2 size={12} className="ui-spin" />
            正在检测
          </span>
        </div>
      )}

      {image && port && (
        <div className="firmware-port">
          <Usb size={13} />
          DFU 端口 <code>{port}</code>
          {dfuPorts.length > 1 && (
            <select
              className="ui-input firmware-port__select"
              value={port}
              onChange={(event) => onPortChange(event.target.value)}
              disabled={running}
            >
              {dfuPorts.map((item) => (
                <option key={item.device} value={item.device}>
                  {item.device}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </>
  );
}
