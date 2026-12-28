export type PageId = "dashboard" | "passkeys" | "device" | "settings";
export type DeviceTab = "pin" | "firmware" | "backups";
export type Navigate = (page: PageId, tab?: DeviceTab) => void;

export type ThemeMode = "light" | "dark" | "system";

export interface DeviceInfo {
  path: string;
  product: string | null;
  serial: string | null;
  firmwareVersion: string;
  firmwareVersionRaw: number;
  ctapVersions: string[];
  extensions: string[];
  aaguid: string;
  options: Record<string, boolean>;
  transports: string[];
  clientPin: boolean;
  pinMinLength: number | null;
  pinRetries: number | null;
  residentCredentials: number | null;
  remainingCredentials: number | null;
  maxResidentCredentials: number | null;
  secureBoot: boolean | null;
  flashEncryption: boolean | null;
  isPicokey: boolean;
  lastSeen: string | null;
}

export interface PasskeyCredential {
  credentialId: string;
  rpId: string;
  rpName: string | null;
  userId: string;
  userName: string | null;
  userDisplayName: string | null;
  algorithm: string | null;
  credProtect: number | null;
  resident: boolean;
  imported: boolean;
  firstSeen: string | null;
  lastSeen: string | null;
  note: string | null;
  tags: string[];
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface ReleaseInfo {
  tag: string;
  name: string;
  htmlUrl: string;
  body: string;
  publishedAt: string;
  asset: ReleaseAsset;
}

export interface PartitionInfo {
  name: string;
  type: number;
  subtype: number;
  offset: number;
  size: number;
  flags: number;
}

export interface FirmwareImageInfo {
  path: string;
  size: number;
  sha256: string;
  flashSize: number;
  flashSizeText: string;
  flashMode: string;
  flashFreq: string;
  partitions: PartitionInfo[];
  credentialPartition: PartitionInfo | null;
  appPartition: PartitionInfo | null;
  warnings: string[];
  releaseTag: string | null;
}

export type DevicePresence = "fido" | "dfu" | "serial" | "none" | "error";

export interface PresenceState {
  kind: DevicePresence;
  device: DeviceInfo | null;
  ports: SerialPortInfo[];
  dfuPort: SerialPortInfo | null;
  serialPort: SerialPortInfo | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
}

export interface SecurityReport {
  secureBoot: boolean;
  flashEncryption: boolean;
  flags: number;
  flashCryptCnt: number;
}

export interface SerialPortInfo {
  device: string;
  vid: number | null;
  pid: number | null;
  description: string | null;
  isDfu: boolean;
}

export interface UpdateOutcome {
  image: FirmwareImageInfo;
  port: string;
  backup: BackupInfo | null;
  before: DeviceInfo | null;
  after: DeviceInfo | null;
}

export interface BackupInfo {
  id: string;
  path: string;
  offset: number;
  size: number;
  sha256: string;
  createdAt: string;
  deviceSerial: string | null;
  firmwareVersion: string | null;
}

export type JobState = "queued" | "running" | "done" | "error";

export interface JobInfo {
  id: string;
  kind: string;
  state: JobState;
  progress: number;
  message: string;
  log: string[];
  result: unknown;
  error: string | null;
}
