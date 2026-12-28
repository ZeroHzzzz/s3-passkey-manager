import { AlertTriangle, HardDriveDownload, Usb } from "lucide-react";

import { Button } from "./Button";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";
import type { Navigate, PresenceState } from "../lib/types";

interface PasskeyPresenceNoticeProps {
  presence: PresenceState;
  onNavigate: Navigate;
}

export function PasskeyPresenceNotice({
  presence,
  onNavigate,
}: PasskeyPresenceNoticeProps) {
  const empty =
    presence.kind === "dfu"
      ? {
          icon: <HardDriveDownload size={20} />,
          title: "设备处于下载模式",
          description:
            "先到设备页安装 pico-fido；安装完成并重新连接后，才能读取 resident passkey。",
          action: (
            <Button variant="primary" onClick={() => onNavigate("device", "firmware")}>
              打开固件页
            </Button>
          ),
        }
      : presence.kind === "serial"
        ? {
            icon: <Usb size={20} />,
            title: "设备不是 FIDO key",
            description:
              "检测到 ESP32-S3 串口，但还没有运行 pico-fido。按住 BOOT 插 USB 进入下载模式，再安装固件。",
            action: (
              <Button variant="primary" onClick={() => onNavigate("device", "firmware")}>
                打开固件页
              </Button>
            ),
          }
        : presence.kind === "error"
          ? {
              icon: <AlertTriangle size={20} />,
              title: "无法访问设备",
              description:
                presence.error ??
                "检测到设备但无法打开。请检查 udev 权限，或关闭正在占用它的程序。",
              action: (
                <Button variant="primary" onClick={presence.refresh}>
                  重试
                </Button>
              ),
            }
          : {
              icon: <Usb size={20} />,
              title: "先连接你的安全密钥",
              description:
                "Passkey 清单需要直接访问 USB HID 设备。插上 ESP32-S3 SuperMini 后会自动检测。",
              action: null,
            };

  return (
    <>
      <PageHeader
        eyebrow="Resident credentials"
        title="通行密钥"
        description="从设备读取 resident / discoverable credentials。"
      />
      <Card>
        <EmptyState
          icon={empty.icon}
          title={empty.title}
          description={empty.description}
          action={empty.action}
        />
      </Card>
    </>
  );
}
