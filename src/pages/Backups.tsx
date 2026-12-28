import {
  Archive,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Usb,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "../components/Badge";
import { Banner } from "../components/Banner";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { CopyButton } from "../components/CopyButton";
import { EmptyState } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { PageHeader } from "../components/PageHeader";
import { api } from "../lib/api";
import { useAsyncData } from "../lib/hooks";
import {
  errorMessage,
  formatBytes,
  formatDate,
  formatOffset,
  shortHex,
} from "../lib/format";
import type { BackupInfo, DeviceInfo, SerialPortInfo } from "../lib/types";

interface BackupsProps {
  device: DeviceInfo | null;
  ports: SerialPortInfo[];
}

export function Backups({ device, ports }: BackupsProps) {
  const backups = useAsyncData(() => api.listBackups(), []);
  const [selectedPort, setSelectedPort] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<BackupInfo | null>(null);

  useEffect(() => {
    setSelectedPort((current) => {
      if (current && ports.some((port) => port.device === current)) return current;
      return ports.find((port) => port.isDfu)?.device ?? null;
    });
  }, [ports]);

  const create = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!selectedPort) throw new Error("请先把设备进入 DFU 模式，再创建 part0 备份。");
      const backup = await api.createBackup(selectedPort);
      setNotice(`备份已创建：${backup.path.split("/").at(-1)}`);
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
      await api.restoreBackup(pendingRestore.id, selectedPort);
      setNotice("part0 已写回设备。设备重启后请重新读取版本与 passkey 清单。");
      setPendingRestore(null);
      backups.reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Credential partition"
        title="备份"
        description="备份和恢复 ESP32-S3 的 part0 凭证分区。备份文件包含 resident key，务必妥善保管。"
        actions={
          <Button variant="ghost" onClick={backups.reload} disabled={backups.loading}>
            <RefreshCw size={15} className={backups.loading ? "ui-spin" : undefined} />
            刷新
          </Button>
        }
      />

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
              part0 里是 resident credential 记录。即使设备启用了 Flash Encryption，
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
                {ports.map((port) => (
                  <option key={port.device} value={port.device}>
                    {port.device} · {port.description ?? "ESP32-S3"}
                  </option>
                ))}
              </select>
              <span className="ui-hint">
                按住 BOOT，插拔 USB（或按 RESET），松开 BOOT，端口出现后即可备份。
              </span>
            </label>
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
          {backups.loading ? (
            <div className="ui-empty">
              <Loader2 size={18} className="ui-spin ui-muted" />
              <div className="ui-empty__description">正在读取备份记录…</div>
            </div>
          ) : !backups.data?.length ? (
            <EmptyState
              icon={<Archive size={20} />}
              title="还没有备份"
              description="在更新固件之前创建一次 part0 备份，可以在出现问题时恢复 resident keys。"
            />
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>文件</th>
                    <th>大小 / 偏移</th>
                    <th>设备</th>
                    <th>创建时间</th>
                    <th>SHA-256</th>
                    <th aria-label="操作" />
                  </tr>
                </thead>
                <tbody>
                  {backups.data.map((backup) => (
                    <tr key={backup.id}>
                      <td>
                        <div className="backup-name">
                          <div className="backup-icon">
                            <HardDrive size={15} />
                          </div>
                          <div>
                            <div className="ui-table__primary">{backup.id}</div>
                            <div className="ui-table__muted">
                              {backup.path.split("/").slice(-2).join("/")}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>{formatBytes(backup.size)}</div>
                        <div className="ui-table__muted">{formatOffset(backup.offset)}</div>
                      </td>
                      <td>
                        <div>{backup.deviceSerial ?? "—"}</div>
                        <div className="ui-table__muted">
                          固件 {backup.firmwareVersion ?? "—"}
                        </div>
                      </td>
                      <td>
                        <span className="ui-table__muted">{formatDate(backup.createdAt)}</span>
                      </td>
                      <td>
                        <CopyButton
                          value={backup.sha256}
                          display={shortHex(backup.sha256, 8, 6)}
                          label="复制 SHA-256"
                        />
                      </td>
                      <td>
                        <div className="passkey-actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPendingRestore(backup)}
                          >
                            <RotateCcw size={13} />
                            恢复
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={pendingRestore !== null}
        title="恢复 part0"
        onClose={() => setPendingRestore(null)}
        footer={
          <>
            <Button onClick={() => setPendingRestore(null)} disabled={busy}>
              取消
            </Button>
            <Button variant="danger" onClick={restore} disabled={busy || !selectedPort}>
              {busy ? <Loader2 size={15} className="ui-spin" /> : <RotateCcw size={15} />}
              确认恢复
            </Button>
          </>
        }
      >
        {pendingRestore && (
          <div className="stack">
            <Banner tone="danger" title="这会覆盖设备当前的 part0">
              恢复前，管理端会先自动把设备当前的 part0 备份到本地，然后再写入选中的文件。
              恢复完成后，设备会重启；请重新读取 passkey 清单确认。
            </Banner>
            <dl className="ui-kv">
              <dt>备份文件</dt>
              <dd>{pendingRestore.id}</dd>
              <dt>偏移</dt>
              <dd className="mono">{formatOffset(pendingRestore.offset)}</dd>
              <dt>大小</dt>
              <dd>{formatBytes(pendingRestore.size)}</dd>
              <dt>来源设备</dt>
              <dd>{pendingRestore.deviceSerial ?? "—"}</dd>
            </dl>
            {!selectedPort && (
              <Banner tone="warning">
                当前没有 DFU 端口。请先让设备进入下载模式，再确认恢复。
              </Banner>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
