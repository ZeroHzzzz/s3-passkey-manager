import { PageHeader } from "../components/PageHeader";
import { PinManager } from "../components/PinManager";
import { Segmented } from "../components/Segmented";
import type { DeviceTab, Navigate, PresenceState } from "../lib/types";
import { Backups } from "./Backups";
import { Firmware } from "./Firmware";

const tabs: ReadonlyArray<{ id: DeviceTab; label: string }> = [
  { id: "pin", label: "PIN" },
  { id: "firmware", label: "固件" },
  { id: "backups", label: "备份" },
];

interface DeviceProps {
  presence: PresenceState;
  tab: DeviceTab | null;
  onNavigate: Navigate;
  onPinChanged: () => void;
}

export function Device({ presence, tab, onNavigate, onPinChanged }: DeviceProps) {
  const fallback: DeviceTab =
    presence.kind === "dfu" || presence.kind === "serial" ? "firmware" : "pin";
  const active =
    tab && tabs.some((item) => item.id === tab) ? tab : fallback;

  return (
    <>
      <PageHeader
        eyebrow="Device"
        title="设备"
        description="PIN 管理、固件更新与 part0 备份。"
      />
      <Segmented
        items={tabs}
        value={active}
        onChange={(next) => onNavigate("device", next)}
        ariaLabel="设备功能"
      />
      <div className="mt-24">
        {active === "pin" && (
          <PinManager device={presence.device} onChanged={onPinChanged} />
        )}
        {active === "firmware" && (
          <Firmware
            embedded
            device={presence.device}
            ports={presence.ports}
            onDeviceRefresh={presence.refresh}
          />
        )}
        {active === "backups" && (
          <Backups embedded device={presence.device} ports={presence.ports} />
        )}
      </div>
    </>
  );
}
