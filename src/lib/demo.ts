import type {
  BackupInfo,
  DeviceInfo,
  FirmwareImageInfo,
  JobInfo,
  PasskeyCredential,
  ReleaseInfo,
  SecurityReport,
  SerialPortInfo,
} from "./types";

const scenario =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("demo")
    : null;

const now = new Date();
const iso = (daysAgo = 0) =>
  new Date(now.getTime() - daysAgo * 86_400_000).toISOString();

const device: DeviceInfo = {
  path: "/dev/hidraw3",
  product: "pico-fido",
  serial: "S3-F4R2-7A1C",
  firmwareVersion: "8.0",
  firmwareVersionRaw: 0x0800,
  ctapVersions: ["U2F_V2", "FIDO_2_0", "FIDO_2_1", "FIDO_2_3"],
  extensions: ["credProtect", "hmac-secret", "largeBlobKey", "credBlob", "minPinLength"],
  aaguid: "d8522d9f-575b-4866-88a9-ba99fa02f35b",
  options: {
    rk: true,
    up: true,
    uv: true,
    clientPin: true,
    credMgmt: true,
    pinUvAuthToken: true,
    alwaysUv: false,
  },
  transports: ["usb"],
  clientPin: true,
  pinMinLength: 4,
  pinRetries: 8,
  lastSeen: iso(0),
};

const credentials: PasskeyCredential[] = [
  {
    credentialId: "8f3a91c2d4e6b7081a2c3d4e5f60718293a4b5c6d7e8f901",
    rpId: "github.com",
    rpName: "GitHub",
    userId: "dXNlci1hbGljZQ",
    userName: "alice",
    userDisplayName: "Alice Chen",
    algorithm: "ES256",
    credProtect: 3,
  },
  {
    credentialId: "c1d29a7e4b3f5061728394a5b6c7d8e9f0a1b2c3d4e5f607",
    rpId: "accounts.google.com",
    rpName: "Google",
    userId: "YWxpY2VAZ21haWwuY29t",
    userName: "alice@gmail.com",
    userDisplayName: "Alice Chen",
    algorithm: "ES256",
    credProtect: 1,
  },
  {
    credentialId: "4b7e0d1a9c8f2e3d4a5b6c7d8e9f0a1b2c3d4e5f60718293",
    rpId: "aws.amazon.com",
    rpName: "Amazon Web Services",
    userId: "cm9vdA",
    userName: "root",
    userDisplayName: "Root account",
    algorithm: "EdDSA",
    credProtect: 3,
  },
  {
    credentialId: "9a01f2e3d4c5b6a708192a3b4c5d6e7f8091a2b3c4d5e6f7",
    rpId: "console.cloudflare.com",
    rpName: "Cloudflare",
    userId: "b3BzQGFjbWUuZGV2",
    userName: "ops@acme.dev",
    userDisplayName: "Acme Ops",
    algorithm: "ES256",
    credProtect: 2,
  },
  {
    credentialId: "e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5",
    rpId: "login.microsoft.com",
    rpName: "Microsoft",
    userId: "YWxpY2VAb3V0bG9vay5jb20",
    userName: "alice@outlook.com",
    userDisplayName: "Alice Chen",
    algorithm: "ES256",
    credProtect: 1,
  },
  {
    credentialId: "0a1b2c3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708",
    rpId: "vault.example.net",
    rpName: null,
    userId: "dXNlci03ZjJh",
    userName: null,
    userDisplayName: null,
    algorithm: "ES256",
    credProtect: null,
  },
];

const release: ReleaseInfo = {
  tag: "v8.0",
  name: "Pico FIDO 8",
  htmlUrl: "https://github.com/polhenarejos/pico-fido/releases/tag/v8.0",
  publishedAt: iso(40),
  body: "Portable passkeys, stronger guarantees, and a much more capable authenticator.",
  asset: {
    name: "pico_fido_esp32-s3_8.0.bin",
    url: "https://example.invalid/pico_fido_esp32-s3_8.0.bin",
    size: 751_344,
    digest: null,
  },
};

const image: FirmwareImageInfo = {
  path: "/demo/pico_fido_esp32-s3_8.0.bin",
  size: 751_344,
  sha256: "4c1f8a2d9e7b3c5a6d8e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e",
  flashSize: 4 * 1024 * 1024,
  flashSizeText: "4 MB",
  flashMode: "dio",
  flashFreq: "80 MHz",
  partitions: [
    { name: "nvs", type: 1, subtype: 2, offset: 0x11000, size: 0x6000, flags: 0 },
    { name: "phy_init", type: 1, subtype: 1, offset: 0x17000, size: 0x1000, flags: 0 },
    { name: "factory", type: 0, subtype: 0, offset: 0x20000, size: 0x100000, flags: 0 },
    { name: "part0", type: 0x40, subtype: 1, offset: 0x200000, size: 0x100000, flags: 0 },
  ],
  credentialPartition: {
    name: "part0",
    type: 0x40,
    subtype: 1,
    offset: 0x200000,
    size: 0x100000,
    flags: 0,
  },
  appPartition: {
    name: "factory",
    type: 0,
    subtype: 0,
    offset: 0x20000,
    size: 0x100000,
    flags: 0,
  },
  warnings: [],
  releaseTag: "v8.0",
};

const demoPort: SerialPortInfo = {
  device: "/dev/ttyACM0",
  vid: 0x303a,
  pid: 0x1001,
  description: "USB JTAG/serial debug unit (ESP32-S3)",
  isDfu: true,
};

const backups: BackupInfo[] = [
  {
    id: "part0-20261220-101500-4c1f8a2d",
    path: "/home/demo/.local/share/passkey-manager/backups/part0-20261220-101500-4c1f8a2d.bin",
    offset: 0x200000,
    size: 0x100000,
    sha256: "4c1f8a2d9e7b3c5a6d8e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e",
    createdAt: iso(9),
    deviceSerial: device.serial,
    firmwareVersion: "8.0",
  },
];

const jobs = new Map<string, JobInfo & { startedAt: number; phase: string }>();

const sleep = (ms: number) => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};

function demoJobSnapshot(job: JobInfo & { startedAt: number; phase: string }): JobInfo {
  const elapsed = Date.now() - job.startedAt;
  const phases: Array<[number, string, string]> = [
    [0, "准备", "准备更新任务"],
    [800, "校验", "校验镜像头与分区表"],
    [2200, "等待 DFU", "等待 ESP32-S3 进入下载模式"],
    [4200, "备份", "读取 part0 并写入本地备份"],
    [6200, "刷写", "写入合并镜像到 0x0"],
    [9000, "验证", "等待设备重新枚举并读取固件版本"],
  ];
  let phaseIndex = 0;
  for (let index = 0; index < phases.length; index += 1) {
    if (elapsed >= phases[index][0]) phaseIndex = index;
  }
  const phase = phases[phaseIndex][1];
  const totalMs = 11_000;
  const progress = Math.min(100, Math.floor((elapsed / totalMs) * 100));
  if (job.phase !== phase) {
    job.phase = phase;
    job.log = [...job.log, `${phase}: ${phases[phaseIndex][2]}`];
  }
  job.progress = progress;
  job.message = phases[phaseIndex][2];
  if (elapsed >= totalMs) {
    job.state = "done";
    job.progress = 100;
    job.message = "更新完成，设备已重新连接";
    job.result = {
      backup: backups[0],
      before: device,
      after: { ...device, firmwareVersion: "8.0", firmwareVersionRaw: 0x0800 },
    };
  }
  return {
    id: job.id,
    kind: job.kind,
    state: job.state,
    progress: job.progress,
    message: job.message,
    log: job.log,
    result: job.result,
    error: job.error,
    errorCode: job.errorCode,
  };
}

export const demo = {
  async deviceInfo(): Promise<DeviceInfo | null> {
    await sleep(240);
    if (scenario === "dfu" || scenario === "serial" || scenario === "none") return null;
    return device;
  },

  async listCredentials(pin: string): Promise<PasskeyCredential[]> {
    await sleep(420);
    if (pin.trim().length < 4) {
      throw new Error("PIN 至少需要 4 位。演示模式可以输入任意 4 位以上内容。");
    }
    return credentials;
  },

  async latestRelease(): Promise<ReleaseInfo> {
    await sleep(380);
    return release;
  },

  async downloadLatest(): Promise<FirmwareImageInfo> {
    await sleep(700);
    return image;
  },

  async inspectFirmware(path: string): Promise<FirmwareImageInfo> {
    await sleep(260);
    return { ...image, path };
  },

  async listPorts(): Promise<SerialPortInfo[]> {
    await sleep(180);
    if (scenario === "none") return [];
    if (scenario === "serial") {
      return [
        {
          device: "/dev/ttyACM0",
          vid: 0x303a,
          pid: 0x4001,
          description: "ESP32-S3 USB CDC",
          isDfu: false,
        },
      ];
    }
    return [demoPort];
  },

  async dataDir(): Promise<string> {
    await sleep(120);
    return "/home/demo/.local/share/passkey-manager";
  },

  async securityReport(_port: string): Promise<SecurityReport> {
    await sleep(500);
    return { secureBoot: false, flashEncryption: false, flags: 0, flashCryptCnt: 0 };
  },

  async listBackups(): Promise<BackupInfo[]> {
    await sleep(200);
    return [...backups];
  },

  async createBackup(): Promise<BackupInfo> {
    await sleep(900);
    const backup: BackupInfo = {
      id: `part0-${Date.now()}`,
      path: `/home/demo/.local/share/passkey-manager/backups/part0-${Date.now()}.bin`,
      offset: 0x200000,
      size: 0x100000,
      sha256: image.sha256,
      createdAt: new Date().toISOString(),
      deviceSerial: device.serial,
      firmwareVersion: device.firmwareVersion,
    };
    backups.unshift(backup);
    return backup;
  },

  async setPin(_pin: string): Promise<void> {
    await sleep(200);
  },

  async changePin(_currentPin: string, _newPin: string): Promise<void> {
    await sleep(200);
  },

  async listFidoDevices() {
    await sleep(120);
    if (scenario === "dfu" || scenario === "serial" || scenario === "none") return [];
    return [
      {
        path: device.path,
        product: device.product,
        serial: device.serial,
        vid: 0x2e8a,
        pid: 0x10fe,
      },
    ];
  },

  async version(): Promise<string> {
    return "0.1.0";
  },

  async backupDir(): Promise<string> {
    return "/home/demo/.local/share/passkey-manager/backups";
  },

  async setBackupDir(_path: string | null): Promise<string> {
    return "/home/demo/.local/share/passkey-manager/backups";
  },

  async flashVersion(_port: string): Promise<string | null> {
    await sleep(220);
    return "v8.0";
  },

  async restoreBackup(_id: string): Promise<BackupInfo | null> {
    await sleep(800);
    return null;
  },

  async startUpdate(): Promise<JobInfo> {
    await sleep(200);
    const job: JobInfo & { startedAt: number; phase: string } = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `demo-${Date.now()}`,
      kind: "firmware-update",
      state: "running",
      progress: 0,
      message: "准备更新任务",
      log: ["$ pico-fido update --image pico_fido_esp32-s3_8.0.bin"],
      result: null,
      error: null,
      errorCode: null,
      startedAt: Date.now(),
      phase: "",
    };
    jobs.set(job.id, job);
    return demoJobSnapshot(job);
  },

  async jobStatus(id: string): Promise<JobInfo> {
    const job = jobs.get(id);
    if (!job) throw new Error("任务不存在");
    return demoJobSnapshot(job);
  },

};

export type DemoApi = typeof demo;
