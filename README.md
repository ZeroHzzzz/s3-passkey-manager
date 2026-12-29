# S3 Passkey Manager

[![CI](https://github.com/ZeroHzzzz/s3-passkey-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/ZeroHzzzz/s3-passkey-manager/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/ZeroHzzzz/s3-passkey-manager?include_prereleases)](https://github.com/ZeroHzzzz/s3-passkey-manager/releases)
![status: alpha](https://img.shields.io/badge/status-alpha-orange)
![license: MIT](https://img.shields.io/badge/license-MIT-green)

[简体中文](README.md) · [English](README.en.md)

面向 [pico-fido](https://github.com/polhenarejos/pico-fido) 的原生跨平台桌面管理器，
目标硬件为 ESP32-S3 SuperMini（ESP32-S3FH4R2，4 MB flash）。

![S3 Passkey Manager](docs/screenshot.webp)

*截图来自真机验收；设备序列号已打码。*

| 项目 | 说明 |
|---|---|
| 状态 | Alpha |
| 目标硬件 | ESP32-S3 SuperMini，pico-fido 8.4 已验证 |
| 桌面平台 | Linux 已验证；Windows / macOS 构建未签名 |
| 许可 | MIT（宿主应用） |

> **项目状态。** Tauri 应用、Rust core 和 UI 已实现，核心链路已在真机上验收。
>
> - **空板启动**：擦除后的板子以 ROM USB Serial/JTAG（`303a:1001`）枚举；
>   官方 pico-fido 8.4 镜像写入 `0x0` 并校验哈希，随后以 FIDO HID
>   （`2e8a:10fe`）重新枚举。
> - **CTAP**：设备枚举、应用内 PIN 解锁、通过 core 修改 PIN、resident 凭据
>   枚举、应用级会话锁定。
> - **DFU**：part0 备份、官方镜像更新、带写回校验的恢复、序列号不匹配拒绝；
>   resident 凭据在更新和恢复后保持存在。
>
> 写入后设备不会自动复位，应用会提示重新插拔。测试凭据已在验收后删除。
> 当前仍是 alpha，尚未提供签名发布包。

## 特性

- **固件引导与更新**：解析最新官方 pico-fido release，或选择本地 `.bin`；
  检查 ESP32-S3 镜像头和分区表；拒绝覆盖凭据分区 `part0` 的镜像；默认备份
  `part0`；通过 `espflash` 在 `0x0` 写入合并镜像并校验重新枚举。
- **设备概览**：固件版本、CTAP 版本、AAGUID、PIN 状态和连接信息。
- **PIN 管理**：首次使用时设置设备 PIN，之后通过 `authenticatorClientPIN`
  修改；用 PIN 解锁 resident 凭据清单。
- **Resident 凭据清单（只读）**：通过 CTAP2
  `authenticatorCredentialManagement` 枚举可发现凭据，按 relying party 分组；
  解锁状态为应用级，支持可配置的空闲锁定。
- **备份与恢复**：创建、列出、校验并恢复 `part0` 凭据分区；写入前检查 live
  分区布局和设备序列号，写入后读回校验。
- **安全状态**：在 DFU 模式下读取并显示 Secure Boot / Flash Encryption 状态。

## 快速开始

当前为 alpha，发布包未签名，可从
[Releases](https://github.com/ZeroHzzzz/s3-passkey-manager/releases) 下载，也可以
从源码运行。发布构建和签名状态见 [docs/releasing.md](docs/releasing.md)。

前置条件：[mise](https://mise.jdx.dev/)，以及 Tauri 2 所需的平台 WebView
依赖。

```bash
mise install       # Rust stable 和 Node 24
mise run setup     # 安装前端依赖并拉取 Rust crates
mise run check     # fmt、clippy、lint、Rust + 前端测试、前端构建
mise run dev       # 开发模式运行桌面应用
```

第一次使用：

1. 连接设备。空板需要按住 BOOT 插 USB 进入 DFU，然后在应用中刷入官方固件。
2. 固件刷入并重新连接后，如果 `clientPin: false`，应用会引导设置 PIN。
3. 设置 PIN 后，在“通行密钥”页解锁并查看 resident 凭据。

Linux 上 Tauri 2 需要 `webkit2gtk-4.1`、`gtk3`、`libsoup3`、`librsvg`、
`libudev` 和常规构建工具。设备本身不需要厂商驱动；操作系统矩阵见
[docs/platform-support.md](docs/platform-support.md)。

安装设备规则（只需一次）：

```bash
sudo cp udev/99-picokey.rules /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger
```

只跑 UI 预览（演示数据，不访问设备）：

```bash
npm run dev        # http://127.0.0.1:1420
```

## 安全模型

固件更新是风险最高的部分，因此默认值偏保守：

1. 只从 pico-fido 官方 GitHub release 下载，或使用用户选择的本地文件。
2. 解析镜像头和分区表；镜像与 `part0` 重叠时立即中止。
3. 写入前显示 SHA-256，并将确认的哈希绑定到实际写入的字节。
4. 默认备份 `part0`，备份保存在本机，权限为 `0600`；空片跳过不存在的备份。
5. 只有用户明确要求破坏性重装时才执行 `erase_flash`。
6. 在 DFU 中读取 Secure Boot / Flash Encryption 状态；加固目标上拒绝未签名
   镜像。
7. 不持久化设备 PIN。PIN 只在会话解锁期间存在于内存，并在锁定、空闲超时、
   窗口隐藏、设备移除或退出时清除。

> **备份是敏感文件。** `part0` 备份包含 PIN 状态和 resident 凭据，当前未加密。
> 请按敏感文件保管，不要把它当作可移植的密钥导出。

## 明确不做

- 不修改、不 patch、不重新签名 pico-fido 固件。
- 不导入或导出私钥；硬件 passkey 始终留在设备上。
- 不显示非 resident（non-discoverable）凭据：FIDO2 不会在认证器上保存可枚举
  的列表。
- 不向云端同步任何数据。
- 默认不擦除整片 flash。
- 不配置 Secure Boot、Flash Encryption 或 eFuse 密钥。

## 技术栈

| 层 | 选择 |
|---|---|
| 桌面外壳 | Tauri 2 |
| UI | React 19 + TypeScript + Vite |
| Core / USB / 刷写 | Rust |
| CTAP2 | `ctap-hid-fido2` |
| ESP32-S3 DFU | `espflash` |
| Release | GitHub REST API via `reqwest` |

宿主应用使用 MIT 许可。pico-fido 本身是 AGPL-3.0；它作为独立产物下载，不会
链接进本应用。

## 架构与仓库

```text
.
├── crates/passkey-core/     # CTAP、镜像、release、刷写和备份逻辑
├── src-tauri/               # Tauri 命令、任务和桌面二进制
├── src/                     # React UI
├── docs/                    # 架构、固件更新、凭据清单、ADR、发布
├── assets/                  # 品牌源图和署名
└── udev/                    # Linux 设备权限
```

危险决策集中在 `crates/passkey-core` 的纯函数 planner 中：
`plan_update` / `plan_restore` 在没有硬件的情况下进行单元测试。Tauri 命令层
通过 `OperationGate` 保证同一时间只有一个破坏性操作，并在任务进行中阻止关闭
窗口。详见 [docs/architecture.md](docs/architecture.md)。

## 验证状态

| 区域 | 状态 |
|---|---|
| 镜像头 / MD5 / 分区重叠检查 | 单元测试（`cargo test -p passkey-core`） |
| 更新/恢复安全计划和设备不匹配 | 使用合成镜像、分区表和设备信息做单元测试 |
| Tauri 操作互斥、任务生命周期、关窗保护 | 单元测试；UI 构建 + 浏览器 demo 验证 |
| Release 元数据和资产选择 | 单元测试；线上 v8.4 查询验证 |
| 真实 CTAP2 枚举、PIN 解锁/修改、resident 清单、会话锁 | 已在 Pico Key 8.4 验证（2026-12-29） |
| 真实 DFU 备份 / 刷写 / 恢复（core） | 已在 ESP32-S3 SuperMini + pico-fido 8.4 验证（2026-12-29） |
| UI 固件更新/恢复对话框端到端 | 尚未完整真机点测 |

硬件验收使用运行 pico-fido 8.4 的 ESP32-S3 SuperMini。设备报告
`2e8a:10fe`、CTAP 2.0–2.3、`clientPin: true`、`credMgmt: true` 和
`pinRetries: 8`。测试 resident 凭据通过 CTAP 创建、在应用中枚举，然后删除；
没有使用真实账号凭据。

## 已知限制

- 更新或恢复后设备不会自动退出 DFU；需要拔插 USB。应用会显示对应提示。
- 只列出 resident（discoverable）凭据。非 resident 凭据由 relying party
  保存，任何认证器都无法枚举。
- macOS 构建未签名、未 notarize；Windows 安装包未签名。
- Passkey 清单是只读的：可以列出和查看，但不能编辑或删除。
- `part0` 备份包含 PIN 状态和 resident 凭据，文件未加密；请按敏感文件保管。

## 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| 插上没反应，串口日志 `invalid header` | 空板没有固件 | 按住 BOOT 插 USB 进入 DFU，刷官方镜像 |
| 应用无法打开设备 | udev 权限不足或 HID 被占用 | 安装 udev 规则；关闭占用设备的程序 |
| 更新/恢复完成但设备仍在 DFU | 板子不会自动复位 | 拔插 USB，不要按 BOOT |
| 忘记 PIN | PIN 不可找回 | CTAP reset；会清空 resident 凭据 |

## 文档

- [English documentation](docs/en/README.md)
- [产品使用逻辑（PM 视角）](docs/product-logic.md)
- [架构](docs/architecture.md)
- [固件更新](docs/firmware-update.md)
- [凭据清单](docs/passkey-inventory.md)
- [平台支持](docs/platform-support.md)
- [发布流程](docs/releasing.md)
- [真机验收记录（2026-12-29）](docs/verification/2026-12-29.md)

## 参与贡献

请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。提交遵循
[Conventional Commits](https://www.conventionalcommits.org/)，例如：

```text
feat: add firmware release resolver
fix: preserve part0 when flashing an update
docs: document the DFU recovery flow
```

## 安全

发现安全问题请按 [SECURITY.md](SECURITY.md) 私密报告。不要在公开 issue 中提交
漏洞细节、设备凭据或 `part0` 备份。

## 许可

MIT。见 [LICENSE](LICENSE)。`assets/` 中的 Pico Keys 标志按署名使用，不适用
于 MIT 许可；见 [assets/README.md](assets/README.md)。

pico-fido 是 Pol Henarejos 的独立项目，使用 AGPL-3.0。本仓库不重新分发
pico-fido 固件；它只在用户请求时下载官方 release 产物。
