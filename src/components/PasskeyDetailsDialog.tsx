import { Fingerprint } from "lucide-react";

import { credProtectLabel, formatDate, initialOf } from "../lib/format";
import type { PasskeyCredential } from "../lib/types";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { Modal } from "./Modal";

interface PasskeyDetailsDialogProps {
  credential: PasskeyCredential | null;
  onClose: () => void;
}

export function PasskeyDetailsDialog({ credential, onClose }: PasskeyDetailsDialogProps) {
  return (
    <Modal
      open={credential !== null}
      title="Passkey 详情"
      onClose={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      {credential && (
        <div className="stack">
          <div className="ui-inline">
            <div className="ui-avatar ui-avatar--lg">
              {initialOf(credential.rpName ?? credential.rpId)}
            </div>
            <div>
              <div className="ui-card__title">{credential.rpName ?? credential.rpId}</div>
              <div className="passkey-rp__id">{credential.rpId}</div>
            </div>
          </div>
          <dl className="ui-kv">
            <dt>用户名</dt>
            <dd>{credential.userName ?? "—"}</dd>
            <dt>显示名</dt>
            <dd>{credential.userDisplayName ?? "—"}</dd>
            <dt>算法</dt>
            <dd>{credential.algorithm ?? "—"}</dd>
            <dt>credProtect</dt>
            <dd>{credProtectLabel(credential.credProtect)}</dd>
            <dt>首次看到</dt>
            <dd>{formatDate(credential.firstSeen)}</dd>
            <dt>最近看到</dt>
            <dd>{formatDate(credential.lastSeen)}</dd>
            <dt>备注</dt>
            <dd>{credential.note ?? "—"}</dd>
            <dt>标签</dt>
            <dd>{credential.tags.length ? credential.tags.join("、") : "—"}</dd>
            <dt>Credential ID</dt>
            <dd>
              <CopyButton value={credential.credentialId} display={credential.credentialId} />
            </dd>
          </dl>
          <div className="ui-inline">
            <Fingerprint size={14} className="ui-muted" />
            <span className="ui-muted">
              {credential.imported ? "从其他设备导入的凭证" : "原生 resident credential"}
            </span>
          </div>
        </div>
      )}
    </Modal>
  );
}
