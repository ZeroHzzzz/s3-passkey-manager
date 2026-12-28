import { Loader2, RotateCcw } from "lucide-react";

import { formatBytes, formatOffset } from "../lib/format";
import type { BackupInfo } from "../lib/types";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface RestoreBackupDialogProps {
  backup: BackupInfo | null;
  hasPort: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function RestoreBackupDialog({
  backup,
  hasPort,
  busy,
  onClose,
  onConfirm,
}: RestoreBackupDialogProps) {
  return (
    <Modal
      open={backup !== null}
      title="恢复 part0"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy || !hasPort}>
            {busy ? <Loader2 size={15} className="ui-spin" /> : <RotateCcw size={15} />}
            确认恢复
          </Button>
        </>
      }
    >
      {backup && (
        <div className="stack">
          <Banner tone="danger" title="这会覆盖设备当前的 part0">
            恢复前，管理端会先自动把设备当前的 part0 备份到本地，然后再写入选中的文件。
            恢复完成后，设备会重启；请重新读取 passkey 清单确认。
          </Banner>
          <dl className="ui-kv">
            <dt>备份文件</dt>
            <dd>{backup.id}</dd>
            <dt>偏移</dt>
            <dd className="mono">{formatOffset(backup.offset)}</dd>
            <dt>大小</dt>
            <dd>{formatBytes(backup.size)}</dd>
            <dt>来源设备</dt>
            <dd>{backup.deviceSerial ?? "—"}</dd>
          </dl>
          {!hasPort && (
            <Banner tone="warning">
              当前没有 DFU 端口。请先让设备进入下载模式，再确认恢复。
            </Banner>
          )}
        </div>
      )}
    </Modal>
  );
}
