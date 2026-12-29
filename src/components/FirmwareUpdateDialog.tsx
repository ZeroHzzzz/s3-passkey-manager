import {
  displayFirmwareVersion,
  formatBytes,
  shortHex,
} from "../lib/format";
import type { FirmwareImageInfo } from "../lib/types";
import { BackupLocation } from "./BackupLocation";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface FirmwareUpdateDialogProps {
  open: boolean;
  image: FirmwareImageInfo | null;
  port: string | null;
  backup: boolean;
  blockedBySecurity: boolean;
  canStart: boolean;
  hasFirmware: boolean;
  backupDir: string | null;
  backupDirError: string | null;
  askBackup: boolean;
  onChangeBackupDir: () => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function FirmwareUpdateDialog({
  open,
  image,
  port,
  backup,
  blockedBySecurity,
  canStart,
  hasFirmware,
  backupDir,
  backupDirError,
  askBackup,
  onChangeBackupDir,
  onClose,
  onConfirm,
}: FirmwareUpdateDialogProps) {
  return (
    <Modal
      open={open}
      title="确认刷写固件"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={onConfirm} disabled={!canStart || !image}>
            {hasFirmware ? "确认更新" : "确认安装"}
          </Button>
        </>
      }
    >
      {image && (
        <div className="stack">
          <p>
            将把 <strong>{image.path.split("/").at(-1)}</strong> 写入{" "}
            <code>{port ?? "未选择的端口"}</code>。
          </p>
          <dl className="ui-kv">
            <dt>目标版本</dt>
            <dd>
              {displayFirmwareVersion(image.releaseTag) ?? "本地镜像"}
            </dd>
            <dt>大小</dt>
            <dd>{formatBytes(image.size)}</dd>
            <dt>SHA-256</dt>
            <dd className="mono">{shortHex(image.sha256, 12, 10)}</dd>
            <dt>part0</dt>
            <dd>
              {backup
                ? askBackup
                  ? "刷写前备份，开始时会询问保存位置"
                  : "刷写前自动备份"
                : hasFirmware
                  ? "不备份（不推荐）"
                  : "空片，没有 part0 可备份"}
            </dd>
          </dl>
          {backup && (
            <>
              <BackupLocation
                path={backupDir}
                error={backupDirError}
                onChange={onChangeBackupDir}
              />
              {askBackup && (
                <p className="ui-hint">开始更新时会弹出保存对话框，默认目录如上。</p>
              )}
            </>
          )}
          {blockedBySecurity && (
            <Banner tone="danger">
              目标设备启用了 Secure Boot / Flash Encryption，更新器拒绝未签名镜像。
            </Banner>
          )}
          <Banner tone="info">正式写入前不会清空整片 flash；更新期间不要拔掉 USB。</Banner>
        </div>
      )}
    </Modal>
  );
}
