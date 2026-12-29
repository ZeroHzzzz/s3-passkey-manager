# 产品使用逻辑（PM 视角）

状态：草案。目标是先把"设备处于什么状态、用户此刻能做什么、下一步是什么"定义
清楚，再回头改 UI 文案和按钮。当前实现与本文的差异集中在第 8 节。

## 1. 一句话定位

把一块裸 ESP32-S3 变成可用的 FIDO2 安全密钥，并在这块密钥上做固件、备份和
resident passkey 的只读管理。

## 2. 用户与任务（按优先级）

| 用户 | 任务 | 频率 |
|---|---|---|
| 新板用户 | 空板 → 能当 passkey 用 | 一次 |
| 日常用户 | 确认钥匙在线、看看里面存了什么 | 每次插拔 |
| 维护用户 | 升级/回滚固件、备份/恢复 part0 | 低 |
| 排障用户 | 板子不亮、不识别、PIN 忘了 | 异常时 |

产品的主线只有一条：**空板 → 固件 → PIN → passkey**。任何页面都应该能回答
"我现在在链路的哪一步"。

## 3. 核心概念与不变量

设备有三种互斥的 USB 身份，它们决定了应用能做什么：

| 身份 | VID:PID | 能力 |
|---|---|---|
| pico-fido 运行中 | `2e8a:10fe` FIDO HID | 读设备信息、枚举 resident passkey、正常当密钥用 |
| ROM 下载模式 | `303a:1001` USB Serial/JTAG | 刷固件、读写 part0、读安全状态 |
| 其它串口 | 任意 | 不是目标设备，只能提示 |

不变量：

- PIN 只存在于设备上，应用不保存、不记录。
- resident passkey 只能枚举，不能导出私钥。
- 备份是 `part0` 的设备绑定快照，不是可移植的密钥导出。
- 固件写入必须经 DFU；固件运行时没有软件入口进 DFU（见 `firmware-update.md`）。
- 空片（flash 全 `0xFF`）会以 ROM 身份无限重启，串口日志是
  `invalid header: 0xffffffff`。这是"插上没反应"的常见真相。

## 4. 设备状态机

```mermaid
stateDiagram-v2
    [*] --> NoDevice
    NoDevice --> ForeignSerial: 插入非目标串口
    NoDevice --> Dfu: 插入时 BOOT 按下
    NoDevice --> FidoNoPin: 插入已刷固件的板
    NoDevice --> FidoReady: 插入已设 PIN 的板
    ForeignSerial --> NoDevice: 拔掉
    Dfu --> FidoNoPin: 刷入固件并复位
    FidoNoPin --> FidoReady: 设置 PIN
    FidoReady --> FidoLocked: 连续输错 PIN 至 0 次
    FidoLocked --> FidoNoPin: CTAP reset（清空凭据）
    FidoReady --> Dfu: 物理 BOOT + RESET
    FidoNoPin --> Dfu: 物理 BOOT + RESET
    FidoReady --> NoDevice: 拔掉
```

关键点：`FidoNoPin` 是**正常且常见**的状态。新刷的板一定从这里开始。它不等于
"设备坏了"，也不等于"设备没准备好"——只是还差一次 PIN 初始化。当前 UI 没有
这个状态（见 8.1）。

`Error`（权限不足、被占用、多个 FIDO 设备）与上表正交，是访问失败而不是设备
状态；它不应该吞掉"设备其实在 DFU 模式"这类信息。

## 5. PIN 生命周期

```mermaid
stateDiagram-v2
    [*] --> Unset
    Unset --> Set: setPIN（一次性，4–63 字符）
    Set --> Set: 正确 PIN 解锁本次会话
    Set --> Set: changePIN（当前 PIN + 新 PIN）
    Set --> Set: 输错，retries 递减
    Set --> Locked: retries = 0
    Locked --> Unset: CTAP reset（凭据被清空）
```

产品决策（建议）：

- PIN 初始化属于首次使用链路，管理端必须承担，否则 `Passkeys` 页对一块新板永远
  无法自洽。
- `setPIN` 是有副作用的写操作，需要显式确认和强度提示（至少 4 位，建议 6 位以上）。
- PIN 状态要成为一等状态，来自 `authenticatorGetInfo` 的 `clientPin` 选项，而不是
  靠用户输入后才报错。

### 5.1 解锁会话

PIN 正确后建立应用级会话，而不是页面级状态：

- 解锁一次，切换页面（概览 / 设备 / 设置）不重新输入。
- 无操作超时自动锁定，默认 5 分钟；设置页可选 1 / 5 / 15 / 30 分钟或关闭空闲锁定。
- 最小化或窗口被隐藏时立即锁定；关闭窗口/进程退出后 PIN 随内存消失。
- 手动“锁定”立即清除会话。
- 设备断开、PIN 被设置或更改、同步返回 PIN 无效时立即锁定。
- PIN 只保存在应用内存；锁定、超时或退出后清除，不落盘、不写日志。

## 6. 首次使用流程（空板 → 第一个 passkey）

| 步 | 用户动作 | 系统判定 | 失败时说什么 |
|---|---|---|---|
| 1 | 插上板子 | 看到 `303a:1001` 且反复重启 / 串口 `invalid header` | 板子无固件，是正常的空片 |
| 2 | 选固件 | 官方 release 或本地文件，校验通过 | 校验失败原因 + 改用本地文件 |
| 3 | 确认影响面 | `part0` 为空或已备份 | 有凭据必须先备份 |
| 4 | 进入 DFU | 物理 BOOT，端口稳定不复位 | 按住 BOOT 再插 USB |
| 5 | 刷写 | 写入 + 校验 + 以 `2e8a:10fe` 重新枚举 | 失败时保持 DFU 可重试 |
| 6 | 设 PIN | `clientPin: false` → 引导设置 | PIN 规则与不可找回 |
| 7 | 创建第一个 passkey | 交给浏览器/系统 WebAuthn | 应用不参与创建，只负责让设备可用 |

第 6 步之后，`Passkeys` 页才有意义。

## 7. 页面职责与进入条件

页面按用户任务划分，不按实现模块划分：

| 页面 | 职责 | 无设备 | DFU | FIDO 无 PIN | FIDO 有 PIN |
|---|---|---|---|---|---|
| 概览 | 状态与唯一主行动 | 插入引导 | 刷固件 CTA | 设 PIN CTA | 打开通行密钥 |
| 通行密钥 | 枚举 resident 凭据 | 解释原因 | 解释原因 | 内联设置 PIN | 解锁后列表 |
| 设备 | PIN 管理、固件、备份（标签页） | PIN 不可用，固件/备份可浏览 | 固件标签可写 | PIN 可设置 | PIN 可更改 |
| 设置 | 主题、数据目录、关于、诊断 | 全部可用 | 全部可用 | 全部可用 | 全部可用 |

规则：**每个页面在每种状态下只能有一个主行动（primary CTA）**，其余按钮禁用时
必须就地说明"为什么禁用、怎么解锁"。

## 8. 当前实现与本文的差距

本次改动已处理 8.1、8.2、8.3、8.5、8.6；8.4 和 8.7 仍开放。以下保留原始差距
描述，作为后续回归检查的清单。

### 8.1 P0 — `FidoNoPin` 状态不存在

证据：`authenticatorGetInfo` 返回 `clientPin: false`（本次实测），但
`Passkeys` 页只渲染 `PinGate`，要求输入 PIN；管理端没有 setPIN 命令
（`crates/passkey-core` 与 `src-tauri/src/commands.rs` 均无 `set_pin`）。

后果：新板用户在这一页无论输什么都失败，且文案暗示"PIN 应该已经存在"。

### 8.2 P0 — 首次使用链路断裂

从刷完固件到能创建 passkey，中间缺"设置 PIN"这一步；用户没有任何入口，只能去
第三方工具。产品承诺的"bootstrap"在第 6 步断了。

### 8.3 P1 — 概览不表达 PIN 状态

`Dashboard` 只在 `pinRetries != null` 时显示重试次数，没有"PIN 未设置"的语义，
也不给设 PIN 的 CTA。

### 8.4 P1 — 禁用按钮不解释

固件页和备份页依赖 DFU 端口；没有端口时按钮禁用，但页面没有系统性说明"插上
BOOT+USB 才能用"。

### 8.5 P2 — 轮询周期与文案不一致

已实现：presence 每 3 秒做廉价 HID/串口枚举，CTAP GetInfo 只在本机设备变化、显式刷新、30 秒间隔或操作后读取，概览文案写"每 3 秒自动检测"。

### 8.6 P2 — 错误态吞掉设备态

`usePresence` 里一旦 `deviceInfo()` 失败就置 `kind = "error"`，即使同时存在 DFU
或串口。权限错误会掩盖"其实可以刷固件"的事实。

### 8.7 开放问题 — PIN 锁定后的恢复

`part0` 备份是否包含 PIN 状态、能否在锁定后恢复凭据，文档未定义。在定义之前，
默认文案应为"PIN 无法找回，reset 会清空凭据"。

## 9. 文案规范

1. 任何空状态 = 当前状态 + 原因 + 一个下一步动作，三件套缺一不可。
2. 主标题用人话，技术名词放次要位置（`credentialManagement` 不进标题）。
3. 禁用控件旁必须说明："为什么现在不能点 / 怎样让它能点"。
4. 不承诺应用做不到的事：不导出私钥、不云同步、不跨设备恢复。
5. "没反应"必须能区分：没供电 / 枚举失败 / 空片重启 / 权限不足 / 被占用。

## 10. 页面改造顺序（建议）

1. `Passkeys`：把 `PinGate` 拆成三分支——未设 PIN（引导设置）、已设 PIN（解锁）、
   已锁定（说明 reset 后果）。已实现。
2. `Dashboard`：按状态机给唯一 CTA，`FidoNoPin` 显示"设置 PIN"。已实现。
3. 核心与命令层：新增 `set_pin`、`change_pin`，`DeviceInfo` 暴露 `clientPin` 与 `pinMinLength`。已实现。
4. 固件/备份并入"设备"页标签，禁用态就地解释 DFU 前置条件。已实现。
5. 统一轮询周期与文案。已实现。
