import { HardDrive, RotateCcw } from "lucide-react";

import {
  displayFirmwareVersion,
  formatBytes,
  formatDate,
  formatOffset,
  shortHex,
} from "../lib/format";
import type { BackupInfo } from "../lib/types";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";

interface BackupTableProps {
  backups: BackupInfo[];
  onRestore: (backup: BackupInfo) => void;
}

export function BackupTable({ backups, onRestore }: BackupTableProps) {
  return (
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
          {backups.map((backup) => (
            <tr key={backup.path}>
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
                  固件 {displayFirmwareVersion(backup.firmwareVersion) ?? "—"}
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
                  <CopyButton value={backup.path} display="路径" label="复制备份路径" />
                  <Button variant="ghost" size="sm" onClick={() => onRestore(backup)}>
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
  );
}
