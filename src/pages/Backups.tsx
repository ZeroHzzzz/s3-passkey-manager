import { Archive, Loader2, Plus, RefreshCw, ShieldAlert, Usb } from "lucide-react";
import { useState } from "react";

import { BackupLocation } from "../components/BackupLocation";
import { BackupTable } from "../components/BackupTable";
import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { EmptyState } from "../components/EmptyState";
import { RestoreBackupDialog } from "../components/RestoreBackupDialog";
import { api } from "../lib/api";
import {
  useAskBackupPath,
  useAsyncData,
  useBackupDirectory,
  useDfuPort,
} from "../lib/hooks";
import { backupFileName, errorMessage } from "../lib/format";
import type { BackupInfo, DeviceInfo, SerialPortInfo } from "../lib/types";

interface BackupsProps {
  device: DeviceInfo | null;
  ports: SerialPortInfo[];
}

export function Backups({ device, ports }: BackupsProps) {
  const backups = useAsyncData(() => api.listBackups(), "backups");
  const backupDir = useBackupDirectory();
  const [askBackupPath] = useAskBackupPath();
  const [selectedPort, setSelectedPort] = useDfuPort(ports);
  const dfuPorts = ports.filter((port) => port.isDfu);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupInfo | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!selectedPort) throw new Error("请先把设备进入 DFU 模式，再创建 part0 备份。");
      let target: string | null = null;
      if (askBackupPath) {
        target = await api.pickBackupFile(backupFileName());
        if (!target) {
          setBusy(false);
          return;
        }
      }
      const backup = await api.createBackup(selectedPort, target, device);
      setNotice(`备份已创建：${backup.path}`);
      backups.reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!selectedPort) throw new Error("请先把设备进入 DFU 模式，再恢复 part0。");
      await api.restoreBackup(pendingRestore.path, selectedPort, device);
      setNotice("part0 已写回设备。设备重启后请重新读取版本与通行密钥清单。");
      setPendingRestore(null);
      backups.reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const headerActions = (
    <Button variant="ghost" onClick={backups.reload} disabled={backups.loading}>
      <RefreshCw size={15} className={backups.loading ? "ui-spin" : undefined} />
      刷新
    </Button>
  );

  return (
    <>
      <div className="ui-inline mb-16">{headerActions}</div>

      {error && (
        <div className="mb-16">
          <Banner tone="danger">{error}</Banner>
        </div>
      )}
      {notice && (
        <div className="mb-16">
          <Banner tone="accent">{notice}</Banner>
        </div>
      )}

      <div className="stack-lg">
        <Card title="创建备份" description="通过 ROM DFU 读取 part0，不需要刷写固件。">
          <div className="stack">
            <Banner tone="warning" title="备份仍然是敏感数据" icon={<ShieldAlert size={15} />}>
              part0 里是常驻凭据记录。即使设备启用了 Flash Encryption，
              备份也应按密钥材料对待；不要上传、不要放到公共目录。
            </Banner>
            <label className="ui-field">
              <span className="ui-label">DFU 端口</span>
              <select
                className="ui-input"
                value={selectedPort ?? ""}
                onChange={(event) => setSelectedPort(event.target.value || null)}
                disabled={busy}
              >
                <option value="">未检测到下载端口</option>
                {dfuPorts.map((port) => (
                  <option key={port.device} value={port.device}>
                    {port.device}（{port.description ?? "ESP32-S3"}）
                  </option>
                ))}
              </select>
              <span className="ui-hint">
                按住 BOOT，插拔 USB（或按 RESET），松开 BOOT，端口出现后即可备份。
              </span>
            </label>
            <BackupLocation
              path={backupDir.path}
              error={backupDir.error}
              onChange={async () => {
                await backupDir.choose();
                backups.reload();
              }}
              disabled={busy}
            />
            <span className="ui-hint">
              {askBackupPath ? "创建前会弹出保存对话框。" : "直接保存到默认备份目录。"}
            </span>
            <div className="ui-inline">
              <Button variant="primary" onClick={create} disabled={busy || !selectedPort}>
                {busy ? <Loader2 size={15} className="ui-spin" /> : <Plus size={15} />}
                创建 part0 备份
              </Button>
              {device?.serial && (
                <span className="ui-hint">
                  <Usb size={12} /> {device.serial}
                </span>
              )}
            </div>
          </div>
        </Card>

        <Card
          title="备份历史"
          description="按创建时间倒序，保存在本机应用数据目录。"
          actions={<Badge tone="neutral">{backups.data?.length ?? 0}</Badge>}
          flush
        >
          {backups.error ? (
            <div className="ui-empty">
              <div className="ui-empty__description">{backups.error}</div>
              <Button onClick={backups.reload}>重试</Button>
            </div>
          ) : backups.loading ? (
            <div className="ui-empty">
              <Loader2 size={18} className="ui-spin ui-muted" />
              <div className="ui-empty__description">正在读取备份记录…</div>
            </div>
          ) : !backups.data?.length ? (
            <EmptyState
              icon={<Archive size={20} />}
              title="还没有备份"
              description="在更新固件之前创建一次 part0 备份，可以在出现问题时恢复常驻通行密钥。"
            />
          ) : (
            <BackupTable backups={backups.data} onRestore={setPendingRestore} />
          )}
        </Card>
      </div>

      <RestoreBackupDialog
        backup={pendingRestore}
        hasPort={Boolean(selectedPort)}
        busy={busy}
        onClose={() => setPendingRestore(null)}
        onConfirm={restore}
      />
    </>
  );
}
