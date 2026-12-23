# 脂商秤 · Phicomm Scale Gateway

> 给「社会大学·金融防骗系」交了全款学费附赠的实体教具——**一秤两测：站上去测体脂，站下来测智商。体脂还能慢慢减，智商税当年一次缴清。**

斐讯 S7 / S7P 体脂秤的本地复活网关与多端健康客户端（**Web 响应式网页版 · 微信小程序 · Home Assistant 集成与自定义卡片**）。彻底摆脱已停服的斐讯云与任何第三方云服务，数据完全留在自己的局域网。

> 非官方开源项目，仅用于自有硬件设备的本地互操作性。Phicomm 是其权利人的商标，本项目与斐讯无关。

## 核心能力

- **原厂协议本地网关**：TCP 30101 扮演原厂云，支持登录、心跳、实时上报、历史记录与原子化 JSONL 存储；
- **临床体成分引擎**：芯海（Chipsea）50kHz 双脚 BIA 公式，推算体脂率、水分、肌肉量、骨骼肌、骨量、基础代谢、内脏脂肪、代谢年龄、身体评分，以及基于身高与性别自动推算的**理想体重（`ideal_weight_kg`）**；
- **多端空间玻璃统一设计**：默认**跟随系统深浅色**（支持手动切换浅色/深色），详见 [DESIGN.md](DESIGN.md)；全中文统一单位（`公斤 / 斤` 切换，肌肉量·骨量等固定按公斤精确展示）、WCAG AA ≥ 4.5:1 对比度、60fps 旋转轨道评分环、15 段内脏脂肪指示条、4 段身体组织构成条与方向化弹簧动效：
  - **Web 响应式网页版（`web/`，托管于 `/app/`）**：零构建 Vanilla HTML/CSS/ES6，4 页面完整架构（测量总览 / 趋势分析 / 历史记录 / 设备与档案，含七段数码管交替配网图示），一套代码自适应手机、平板与桌面三栏详情布局；
  - **内置轻量仪表盘（`/`）**：网关根路径即开即用，单文件集成玻璃面板、60fps Canvas 评分环、`公斤 / 斤` 滑动切换与理想体重区间；
  - **微信小程序（`miniprogram/`）**：默认跟随微信/系统深浅色（支持手动切换）、悬浮磨砂玻璃胶囊 Tab Bar、Canvas 2D 评分环与股票级缩放趋势图（单轴体重显示理想体重参考线 + 独立 BMI）、内置 2.4G Esptouch 配网向导；
  - **Home Assistant 集成与卡片（`homeassistant/`）**：本地轮询 (`local_polling`) 自定义集成（23 个健康与诊断传感器 + 2 个状态二元传感器 + 2 个控制按钮）与零构建 `@container` 自适应「脂商秤」Lovelace 卡片（`v2.1.0`）；
- **跨平台配网工具**：`phicomm-scale-setup` 替代官方安卓 App 完成 Esptouch 配网与 UDP 7551–7553 握手；
- **开发演示工具**：`examples/seed.rs` 快速生成多日演示数据，方便本地调试各端界面。

## 项目结构

```text
phicomm-scale-gateway/
  src/
    main.rs                    TCP 30101 + HTTP 服务 + 静态网页托管
    proto.rs                   S7 协议编解码、ACK、测量帧解析
    bodycomp.rs                芯海 50kHz 体成分与理想体重公式
    store.rs                   JSONL 原子存储与档案管理
    http_api.rs                HTTP JSON API + /app 静态托管
    dashboard.html             内置轻量仪表盘（/）
    esptouch.rs                Esptouch v0.3 报文编码
    bin/phicomm-scale-setup.rs 命令行 Esptouch 配网工具
  examples/seed.rs             开发用演示数据生成器（不随 release 构建）
  web/                         零构建响应式 Web 应用（手机 / 平板 / 桌面，「脂商秤」4 页全套）
  miniprogram/                 微信小程序（「脂商秤」深浅双主题 + Esptouch 配网）
  homeassistant/               Home Assistant 自定义集成 + 「脂商秤」Lovelace 卡片
  DESIGN.md                    跨端统一设计系统规范
  SECURITY.md                  安全边界与部署建议
  phicomm-scale-gateway.service
  Cargo.toml
  README.md
```

## 环境要求

### 构建环境

- Rust stable（`rustup` 安装）；
- macOS：Xcode Command Line Tools（提供 `clang` 链接器）；
- Linux：`build-essential`（或等价的 `gcc`/`binutils`）；
- 能访问 crates.io 拉取依赖。

### 运行环境

- macOS 12+ 或 Linux，架构与构建产物一致；
- 2.4G Wi-Fi，**网关必须与体脂秤在同一可互通局域网网段**；
- TCP `30101`、HTTP `8088` 端口可用；
- `data/` 目录可写；
- 客户端：浏览器（手机 / 平板 / 电脑）、微信小程序、Home Assistant。

运行只需要编译好的二进制文件；Rust 工具链仅在构建时需要。

> **为什么不提供容器（桥接网络）部署方案？**
> 斐讯 S7 配网依赖局域网 2.4G 广播（Esptouch）与同网段 UDP `7551–7553` / TCP `30101` 直连。容器桥接网络极易导致广播丢包、网关返回错误内网 IP 或配网超时；因此本项目仅推荐**宿主机原生二进制**（Linux `systemd` / macOS `caffeinate` 或 `launchd`）部署，避免网络隔离引发的配置错误。

## 下载预编译包或源码构建

> 如果不想安装 Rust 工具链，可直接前往 [GitHub Releases](https://github.com/sabo-li/phicomm-scale-gateway/releases) 下载对应平台（Linux `x86_64` / `aarch64`、macOS Apple Silicon / Intel）的预编译压缩包，解压后直接运行即可。

### macOS 源码构建

```bash
xcode-select --install

# 如果还没装 Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

cargo build --release
```

### Linux 源码构建

```bash
sudo apt install build-essential
cargo build --release
```

产物：

```text
target/release/phicomm-scale-gateway
target/release/phicomm-scale-setup
```

## 运行网关

在项目根目录：

```bash
./target/release/phicomm-scale-gateway --data-dir ./data --web-dir web --http-port 8088
```

| 参数 | 环境变量 | 默认 | 说明 |
| :--- | :--- | :--- | :--- |
| `--host` | `PHICOMM_HOST` | `0.0.0.0` | 监听地址 |
| `--tcp-port` | `PHICOMM_TCP_PORT` | `30101` | 体脂秤 TCP 上传端口 |
| `--http-port` | `PHICOMM_HTTP_PORT` | `8088` | HTTP API / 仪表盘 / `/app/` 端口 |
| `--data-dir` | `PHICOMM_DATA_DIR` | `data` | JSONL 记录、档案与设备目录（原子写入防损坏） |
| `--web-dir` | `PHICOMM_WEB_DIR` | `web` | Web 应用目录；不存在则仅开放 API 与内置仪表盘 |
| `--ack-style` | `PHICOMM_ACK_STYLE` | `py` | ACK 字段顺序；真机不上报时切换为 `go` |
| `--api-token` | `PHICOMM_API_TOKEN` | 关闭 | 可选 Bearer Token / `?token=` 鉴权（开启后除 `/api/health` 外均校验） |
| `--verbose` | `PHICOMM_VERBOSE` | `off` | 调试日志（打印原始帧 HEX） |

启动后访问：

- 内置轻量仪表盘：`http://<本机局域网IP>:8088/`
- Web 响应式网页版：`http://<本机局域网IP>:8088/app/`
- JSON API：`http://<本机局域网IP>:8088/api/latest`

### macOS 原生运行注意

- 首次运行会弹出防火墙提示，选择允许传入连接；
- macOS 15+ 需在「系统设置 → 隐私与安全性 → 本地网络」中允许终端访问；
- 防止 Mac 休眠断连：

```bash
caffeinate -dimsu ./target/release/phicomm-scale-gateway --data-dir ./data --web-dir web
```

### Linux systemd 原生常驻部署

```bash
sudo useradd --system --home /var/lib/phicomm-scale-gateway --shell /usr/sbin/nologin s7
sudo mkdir -p /opt/phicomm-scale-gateway /var/lib/phicomm-scale-gateway
sudo cp target/release/phicomm-scale-gateway /opt/phicomm-scale-gateway/
sudo cp -r web /opt/phicomm-scale-gateway/
sudo cp phicomm-scale-gateway.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now phicomm-scale-gateway
```

## 客户端一览

### 1. Web 响应式网页版（`web/`）

访问 `http://<网关IP>:8088/app/`（直接托管在网关内，修改 HTML/CSS/JS 刷新即生效，无需重编 Rust），详见 [web/README.md](web/README.md)：

- **三端自适应布局**：手机端（`<768px`）悬浮磨砂玻璃胶囊 Tab Bar；平板端（`768–1199px`）可折叠侧栏 + 双列 Bento；桌面端（`>=1200px`）三栏视图 + 右侧详情面板与键盘快捷键（`←`/`→`/`Esc`）；
- **清晰直观的健康展示**：默认跟随系统深浅色（支持手动切换）、真实 2 位小数 `公斤` / 1 位小数 `斤` 滑动切换、60fps 评分环、15 段内脏脂肪指示条、4 段身体组织构成条、`ideal_weight_kg` 理想体重标准区间（`-10% ~ +10%`）、按需加载 1+1 屏体重趋势图（带理想体重参考线与独立 BMI 曲线）及七段数码管配网图示。

### 2. 微信小程序（`miniprogram/`）

配套原生微信小程序「脂商秤」，默认跟随微信/系统深浅色模式（可在「我的」手动切换），配备悬浮磨砂玻璃 Tab Bar、Canvas 2D 评分环、股票级双指缩放趋势图（默认 1 屏 + 1 屏缓冲按需加载，体重页显示理想体重参考线）、理想体重标准区间、前后记录切换动效与 2.4G Esptouch 配网向导，详见 [miniprogram/README.md](miniprogram/README.md) 与 [miniprogram/DESIGN.md](miniprogram/DESIGN.md)。

### 3. Home Assistant 集成与自定义卡片（`homeassistant/`）

提供 `local_polling` 自定义集成（UI 配置流 + 23 个健康与诊断传感器 + 在线/手柄接触二元传感器 + 同步/重算按钮）、零构建 `@container` 自适应「脂商秤」Lovelace 自定义卡片 `phicomm-scale-card.js`（`v2.1.0`，含深浅主题自动跟随、`公斤 / 斤` 切换、4 段身体组织构成条、15 段内脏脂肪条与 14 点趋势微图）、Sections 仪表盘 YAML 示例与内置 `rest:` 备选方案。需与局域网内的 Home Assistant 服务端（HAOS / HA Core）配合使用，官方手机 App 连接的是 Home Assistant 服务端端口而非网关 `8088` 端口，完整分步安装与排错指南详见 [homeassistant/README.md](homeassistant/README.md)。

## 配网（`phicomm-scale-setup`）

### SSID 和 BSSID 是什么

| 名称 | 含义 | 例子 |
| :--- | :--- | :--- |
| SSID | Wi-Fi 名称 | `MyHome_2.4G` |
| BSSID | 该 Wi-Fi 热点（某个频段）的 MAC 地址 | `AA:BB:CC:DD:EE:FF` |
| 客户端 MAC | 电脑/手机网卡的 MAC | `11:22:33:44:55:66` |

- 同一个 SSID 在 2.4G 和 5G 上各有独立 BSSID；S7 仅支持 2.4G，请务必使用 2.4G 的 BSSID；
- 客户端 MAC 不是 BSSID，路由器的 WAN/LAN MAC 也不一定是 BSSID；
- 手机从 5G 切到 2.4G 或关闭双频合一后，先开关一次手机 Wi-Fi 再读取 BSSID，避免读到缓存旧值。

### 基本用法

先让电脑连接 2.4G Wi-Fi 并关闭 VPN/代理。轻压秤体开机；若秤显示 `0.00`，轻按 **RESET**（不是长按）。配网状态下屏幕会同时出现：

- Wi-Fi 图标闪烁；
- 两个 8 字七段数码管的「左上 + 右下」与「右上 + 左下」两组对角线交替闪烁。

确认看到该状态后运行：

```bash
./target/release/phicomm-scale-setup --ssid "MyHome_2.4G" --server-ip 192.168.1.10
```

| 参数 | 默认 | 说明 |
| :--- | :--- | :--- |
| `--ssid` | 自动识别 | 2.4G Wi-Fi 名称 |
| `--password` | 交互输入 | Wi-Fi 密码（不回显） |
| `--bssid` | 自动识别 | 2.4G AP 的 BSSID（`AA:BB:CC:DD:EE:FF`） |
| `--local-ip` | 自动识别 | 配网电脑的 Wi-Fi 局域网 IP |
| `--server-ip` | 同 `local-ip` | 网关局域网 IP；网关在另一台机器时指定 |
| `--server-port` | `30101` | 网关 TCP 上传端口 |
| `--http-port` | `8088` | 网关 HTTP 端口（握手成功时自动调用 `/api/devices` 绑定 MAC） |
| `--api-token` | 无 | 若网关启用了 `--api-token`，传入以便自动绑定 MAC |
| `--timeout` | `120` | 等待握手超时秒数 |

### macOS 12.7.6（及 14.3 以前）

```bash
# 1. 确认 Wi-Fi 网卡名（通常 en0 或 en1）
networksetup -listallhardwareports

# 2. 查看当前 SSID 与 IP
networksetup -getairportnetwork en0
ipconfig getifaddr en0

# 3. 查看当前网络与周边 2.4G BSSID（Channel 1–13）
AIRPORT=/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport
$AIRPORT -I
$AIRPORT -s | grep MyHome_2.4G
```

### macOS 14.4 及以后

```bash
system_profiler SPAirPortDataType | grep -E "SSID|BSSID|Channel|Security"
sudo wdutil info | grep -iE "SSID|BSSID|Channel"
```

新版 macOS 可能隐藏 BSSID；若均拿不到，请到路由器管理页查看 2.4G Wi-Fi MAC，再通过 `--bssid` 手动传入：

```bash
./target/release/phicomm-scale-setup \
  --ssid "MyHome_2.4G" \
  --bssid AA:BB:CC:DD:EE:FF \
  --local-ip 192.168.1.10 \
  --server-ip 192.168.1.10
```

注意：2.4G 加密建议 `WPA2-PSK (AES)`（关闭 WPA3/SAE 混合模式）；防火墙放行 UDP `7551–7553` 与 TCP `30101`；路由器关闭 AP 隔离与访客网络。

## HTTP JSON API

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | 健康检查（返回版本与 `auth_required`；始终放行） |
| `GET` | `/api/status` | 版本、设备在线状态、身体档案、设备列表 |
| `GET` | `/api/latest` | 最新一条 + 上一条（含 `ideal_weight_kg` 等完整指标）+ 档案 + 设备状态 |
| `GET` | `/api/records` | 历史分页，支持 `limit`/`offset`/`from`/`to`；仅返回已绑定设备 |
| `POST` | `/api/records/recompute` | 用当前身体档案重算历史体成分（可选传 `{"id": 123}` 重算单条） |
| `GET` | `/api/devices` | 设备列表 |
| `POST` | `/api/devices` | 绑定 / 重命名 / 重新激活设备，JSON：`mac`、可选 `name` |
| `DELETE` | `/api/devices/<mac>` | 解绑设备（支持 URL 编码 MAC），历史数据隐藏 |
| `GET` | `/api/profile` | 身体档案（含 `name`、`height_cm`、`birth_date`、实时 `age`、`sex`） |
| `POST` | `/api/profile` | 更新档案（支持 `name`/`height_cm`/`birth_date`/`age`/`sex`；静默兼容忽略旧版多余字段） |
| `DELETE` | `/api/records/<id>` | 删除单条记录 |
| `GET` | `/api/export.csv` | 接口级 CSV 备份（带 UTF-8 BOM，支持 `?token=` 鉴权） |

示例：

```bash
curl http://localhost:8088/api/latest
curl "http://localhost:8088/api/records?limit=20"
curl -X POST http://localhost:8088/api/profile \
  -H "Content-Type: application/json" \
  -d '{"name":"我","height_cm":175,"birth_date":"1990-01-01","sex":"male"}'
```

## 数据与备份

- `data/records.jsonl`：每次测量一行 JSON（附原始帧 `raw_hex`）；
- `data/profile.json`：称呼、身高、出生日期/年龄、性别（自动兼容读取旧版文件）；
- `data/devices.json`：已绑定设备 MAC、名称、启用状态；
- 备份：停止网关后复制整个 `data/` 目录；或通过 `/api/export.csv` 接口导出。

## 开发演示与实验工具

```bash
# 灌入 14 天演示数据（不随 release 构建）
cargo run --example seed -- --weight 72.5 --days 14

# 分段阻抗实验回算（基于 records.jsonl 的 raw_hex）
cargo run --release --example segmental -- data/records.jsonl
```

## 测试

```bash
cargo test
```

包含 CRC16/MODBUS 向量、登录 ACK 往返、身体档案与 `ideal_weight_kg` 重算边界、以及 Esptouch 报文与乐鑫官方 Java 实现的 SHA-256 逐字节比对。若真机登录后不上报，可尝试使用 `--ack-style go` 重启网关。

## 安全与兼容性

- **安全**：TCP `30101` 是明文私有协议，仅在局域网开放，切勿映射至公网；若通过 HTTPS 反向代理对外提供 API（如正式上线微信小程序），务必启用 `--api-token`（或 `PHICOMM_API_TOKEN`）校验，更多安全边界详见 [SECURITY.md](SECURITY.md)；
- **兼容型号**：支持斐讯 **S7 / S7P**（Wi-Fi Esptouch）；不适用于 S7PE（FlyLink UDP 28888）与 S9（蓝牙 GATT）。

## 参考项目与致谢

本项目在协议逆向、体成分算法、配网编码、多端视觉规范与智能家居集成方面参考了以下开源项目与行业标准，特此致谢：

| 项目 / 标准 | 参考内容与对应模块 |
| :--- | :--- |
| [Elliont/feixun_s7_web](https://github.com/Elliont/feixun_s7_web)（MIT） | S7 TCP 30101 协议帧结构（XOR `0x55`、CRC16/MODBUS）与芯海（Chipsea）50kHz 双脚 BIA 体成分计算公式（`src/proto.rs`、`src/bodycomp.rs`） |
| [custard-pi/phicomm-s7d](https://github.com/custard-pi/phicomm-s7d) | S7 指令号定义与 `--ack-style go` 登录 ACK 兼容顺序（`src/proto.rs`） |
| [Elliont/feixun_s7_wifi_setup](https://github.com/Elliont/feixun_s7_wifi_setup) & [Espressif Esptouch (`com.espressif.iot.esptouch`)](https://github.com/EspressifApp/EsptouchForAndroid) | Esptouch v0.3 CRC8 + DataCode UDP 广播分包编码（已做 SHA-256 逐字节单元测试对齐）与 UDP 7551–7553 握手流程（`src/esptouch.rs`、`src/bin/phicomm-scale-setup.rs`、`miniprogram/utils/esptouch.js`） |
| **脂商秤视觉规范** & **Google Stitch** | 跟随系统深浅主题空间玻璃材质、WCAG AA ≥ 4.5:1 对比度、60fps 轨道评分环、15 段内脏脂肪指示条与三端响应式动效体系（`DESIGN.md`、`web/`、`miniprogram/`、`src/dashboard.html`、`homeassistant/www/`） |
| 《成人体重判定》（WS/T 428-2013） | 中国成人 BMI 判定阈值（18.5–23.9 正常 / 24.0–27.9 超重 / ≥ 28.0 肥胖）与身高性别理想体重参考区间 |
| [Home Assistant Developer Docs](https://developers.home-assistant.io/) & [HACS](https://hacs.xyz/) | `DataUpdateCoordinator`、ConfigFlow/OptionsFlow、`SensorDeviceClass`/`SensorStateClass` 与自定义 Lovelace Web Component 规范（`homeassistant/`） |
| 核心 Rust 生态依赖 | [`tiny_http`](https://crates.io/crates/tiny_http)、[`serde_json`](https://crates.io/crates/serde_json)、[`chrono`](https://crates.io/crates/chrono)、[`rpassword`](https://crates.io/crates/rpassword)、[`sha2`](https://crates.io/crates/sha2) |

## 许可

本项目采用 [MIT + NO CLAUDE License (`MITNC-1.0`)](https://github.com/the-shop/mitnc)（`LicenseRef-MITNC-1.0`）授权，详见 [`LICENSE`](LICENSE)。
