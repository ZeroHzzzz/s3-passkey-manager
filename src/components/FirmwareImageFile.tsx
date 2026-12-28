import { FileCheck2, X } from "lucide-react";

import { formatBytes, shortHex } from "../lib/format";
import type { FirmwareImageInfo } from "../lib/types";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";

interface FirmwareImageFileProps {
  image: FirmwareImageInfo;
  running: boolean;
  onClear: () => void;
}

export function FirmwareImageFile({ image, running, onClear }: FirmwareImageFileProps) {
  return (
    <div className="firmware-file">
      <div className="firmware-file__icon">
        <FileCheck2 size={18} />
      </div>
      <div className="firmware-file__copy">
        <strong>{image.path.split("/").at(-1)}</strong>
        <span>
          {formatBytes(image.size)}、{image.flashSizeText}、part0 保留
        </span>
      </div>
      <CopyButton
        value={image.sha256}
        display={shortHex(image.sha256, 8, 6)}
        label="复制 SHA-256"
      />
      <Button variant="ghost" size="sm" onClick={onClear} disabled={running}>
        <X size={13} />
        更换
      </Button>
    </div>
  );
}
