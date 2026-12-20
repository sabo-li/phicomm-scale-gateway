# 脂商秤 · Home Assistant 集成与自定义卡片

> 一秤两测——站上去测体脂，站下来测智商。体脂还能慢慢减，智商税当年一次缴清。

为 Home Assistant 提供完整的 **本地轮询 (`local_polling`) 自定义集成** 与 **零构建「脂商秤」空间玻璃 Lovelace 卡片**，无需云端账号，默认自动跟随 Home Assistant 深浅色模式，直接展示精确 2 位小数体重（全中文 `公斤 / 斤` 切换）、`ideal_weight_kg` 理想体重标准区间、旋转轨道评分环、15 段内脏脂肪条、4 段身体组织构成条与 14 点近期趋势微图。

---

## 0. 先搞清架构与端口（避免连错 404）

Home Assistant 与本项目的 `phicomm-scale-gateway` 是 **两个独立运行的服务**，都需要同时在线且局域网互通：

```text
斐讯 S7 / S7P 体脂秤 (2.4G Wi-Fi)
        │  TCP 30101（同局域网直连）
        ▼
phicomm-scale-gateway（宿主机原生运行，HTTP 默认 :8088）
        ▲  本地轮询 HTTP API（/api/status /api/latest /api/records）
        │
Home Assistant（HAOS 或 HA Core，默认 :8123；若自定义端口如 :80 则按实际端口）
        ▲  Web 浏览器 / 官方 Home Assistant iOS·Android App
        │
手机 / 平板 / 电脑
```

- **官方 Home Assistant App 必须填写 Home Assistant 服务端地址**（如 `http://homeassistant.local:8123` 或 `http://<HA的IP>:8123`，若 HA 改为 80 端口则填 `http://<HA的IP>`）。
- **切勿在官方 App 里直接填写网关的 `:8088` 地址**——`:8088` 是 `phicomm-scale-gateway` 的接口，不是 Home Assistant 服务端，直接填会报 `404 /auth/authorize`。
- 如果你暂时不打算部署 Home Assistant，仅想在手机上使用，可以直接用浏览器访问 `http://<网关IP>:8088/app/` 添加到手机主屏幕，或使用本项目配套微信小程序。

> **局域网原生部署提示**：斐讯 S7 配网（Esptouch UDP 广播与 UDP 7551–7553 握手）要求 `phicomm-scale-gateway` 与体脂秤位于同一可互通局域网网段，请直接以原生二进制 / `systemd` / `launchd` 运行网关，切勿套用隔离桥接容器网络；若 Home Assistant OS 运行在虚拟机中，网络模式请设为**桥接模式**，确保能访问到网关宿主机的局域网 IP。

---

## 目录内容

| 路径 | 说明 |
| :--- | :--- |
| `custom_components/phicomm_scale_gateway/` | 自定义集成（UI 配置流、选项流、23 个指标传感器、2 个状态二元传感器、2 个控制按钮，零额外 Python 依赖） |
| `www/phicomm-scale-card.js` | 零构建原生 Web Component Lovelace 卡片 + 可视化卡片编辑器（`@container` 窄/标准/宽自适应、深浅色自动跟随、滑动 `公斤 / 斤` 切换、理想体重区间、15 段内脏脂肪条、4 段组织构成条、14 点趋势微图、可展开指标说明抽屉） |
| `dashboard.yaml` | 推荐的「脂商秤」Sections 仪表盘完整配置示例（已适配宽屏布局与自动高度） |
| `rest_sensors_example.yaml` | 不安装自定义集成时的内置 `rest:` YAML 轻量备选配置 |
| `hacs.json` | 元数据清单（因集成位于 `homeassistant/` 子目录而非仓库根目录，请直接按下方手动方式复制） |

---

## 1. 准备工作：确认网关局域网可达

1. 启动 `phicomm-scale-gateway`（默认 `--host 0.0.0.0 --http-port 8088`，已监听局域网）。
2. 在局域网另一台设备的浏览器访问：
   ```text
   http://<网关所在机器的局域网IP>:8088/api/status
   ```
   能返回 JSON（包含 `"ok": true`）即表示网络连通且宿主机防火墙已放行 `8088` 端口。

> 如果你还没有 Home Assistant 服务端：
> - **推荐**：直接安装 **Home Assistant OS（HAOS）**（物理机 / 树莓派 / 虚拟机桥接），配置目录固定为 `/config`。
> - **或本机 `uv` 运行 HA Core**（HA 2026.3+ 要求 Python 3.14）：建议用持久虚拟环境 `uv venv --seed --python 3.14 ~/ha-venv && source ~/ha-venv/bin/activate && uv pip install homeassistant && hass`（配置目录默认在 `~/.homeassistant`）；不建议用一次性 `uvx` 长期运行，以免 HA 启动时动态安装运行依赖失败或重启丢环境。

---

## 2. 复制集成与卡片文件到 Home Assistant

将本项目里的两个文件/目录放到 Home Assistant 配置目录中（HAOS 下为 `/config`，原生 HA Core 下为 `~/.homeassistant`），最终目录结构如下：

```text
<HA配置目录>/
├── custom_components/
│   └── phicomm_scale_gateway/   ← 来自本项目的 homeassistant/custom_components/phicomm_scale_gateway/
└── www/
    └── phicomm-scale-card.js    ← 来自本项目的 homeassistant/www/phicomm-scale-card.js
```

> 注：由于本项目把集成放在 `homeassistant/` 子目录（非仓库根目录），直接把本仓库地址填进 HACS 自定义存储库会无法识别，**请直接采用以下手动复制方式**。

### 方式 A：HAOS 通过「Samba share」直接拖拽（最省事）

1. 打开 Home Assistant 后台，进入 **设置 → 加载项**（新版界面叫 **应用 / Apps**）→ 商店，安装 **Samba share**。
2. 在 Samba share 的 **配置** 页设置用户名与密码后点 **启动**。
3. 在电脑连接共享目录（macOS 访达 `Cmd+K` → `smb://<HAOS的IP>`；Windows 文件资源管理器 `\\<HAOS的IP>`），打开 **`config`** 目录：
   - 将 `homeassistant/custom_components/phicomm_scale_gateway` 整个文件夹复制到 `config/custom_components/phicomm_scale_gateway`（无 `custom_components` 目录时新建）。
   - 将 `homeassistant/www/phicomm-scale-card.js` 复制到 `config/www/phicomm-scale-card.js`（无 `www` 目录时新建）。

### 方式 B：HAOS 通过「Terminal & SSH」命令行复制

1. 在商店安装并启动 **Terminal & SSH**，打开 Web 终端或从开发机 SSH 连接：
   ```bash
   mkdir -p /config/custom_components /config/www
   ```
2. 在存放本仓库代码的电脑上执行 `scp` 上传（或直接在 HAOS 终端里 `git clone` 到 `/tmp` 复制后再清理）：
   ```bash
   scp -r homeassistant/custom_components/phicomm_scale_gateway root@<HAOS的IP>:/config/custom_components/
   scp homeassistant/www/phicomm-scale-card.js root@<HAOS的IP>:/config/www/
   ```

### 重启 Home Assistant（必做）

首次新增 `custom_components/` 与 `www/` 目录后，**必须完整重启一次 HA Core**（仅重载 YAML 不生效）：

- 入口：**设置 → 系统 → 右上角电源图标 → 重新启动 Home Assistant**（无需重启整个操作系统）。

---

## 3. 添加「Phicomm Scale Gateway」集成并查看实体 ID

1. 重启完成后，前往 **设置 → 设备与服务 → 右下角「添加集成」**。
2. 搜索 **`Phicomm Scale Gateway`** 并点击。
3. 填写配置项：
   - **网关地址**：`http://<网关所在机器的局域网IP>:8088`（**不要填 `127.0.0.1` 或 `localhost`**，除非 HA Core 与网关运行在同一宿主系统内）。
   - **API 访问令牌（可选）**：仅网关启动时传入了 `--api-token`（或 `PHICOMM_API_TOKEN`）时填写，否则留空。
   - **轮询间隔（秒）**：10–3600 秒，默认 `30`（希望称重后更快同步可设为 `10`）。
4. 添加成功后，进入 **设置 → 设备与服务 → Phicomm Scale Gateway → 点击你的设备**：
   - 如需把设备改名为 **`脂商秤`**，可点右上角铅笔修改名称（若勾选重新生成实体 ID，后续实体前缀会变为 `zhi_shang_cheng`）。
   - **记下你的「体重」实体 ID**：点开「传感器」列表里的 **体重** → 点弹窗右上角 **齿轮（设置）图标** → 复制 **实体 ID**，格式为 `sensor.<设备前缀>_weight`（例如 `sensor.zhi_shang_cheng_weight` 或 `sensor.fei_xun_s7_ti_zhi_cheng_weight`）。

---

## 4. 注册「脂商秤」自定义卡片并放到仪表盘

### 第 1 步：注册前端卡片资源

1. 前往 **设置 → 仪表盘 → 右上角 `⋮` 菜单 → 资源 → 添加资源**。
   > 如果右上角看不到「资源」，先点左下角你的头像，把 **高级模式** 开关打开。
2. 填写：
   - **URL**：`/local/phicomm-scale-card.js`（`/local/` 会自动映射到 `<HA配置目录>/www/`）
   - **资源类型**：`JavaScript 模块`
3. 点击 **创建** 后，在浏览器中**强制刷新**一次（macOS `Cmd+Shift+R` / Windows `Ctrl+F5`）。

### 第 2 步：新建仪表盘（避开默认「概览」限制）

> **重要提示**：新版 Home Assistant（HAOS 18+ / HA 2025–2026）的默认 **「主页 / 概览」** 由系统自动托管，点右上角铅笔只能管理区域与可见性，**不会出现「添加卡片」按钮**。推荐新建一个专属空白仪表盘：

1. 进入 **设置 → 仪表盘 → 右下角「+ 添加仪表盘」**。
2. 选择 **新建空白仪表盘（从头开始）**。
3. 标题填 **`脂商秤`**，图标填 `mdi:scale-bathroom`，URL 路径建议手动改为英文/拼音（如 `zhi-shang-cheng`，避免中文标题生成 `dashboard-unknown`），勾选 **在侧边栏中显示**，点 **创建**。
4. 点左侧边栏刚新建的 **脂商秤**，再点页面右上角的 **铅笔图标（编辑）**。

### 第 3 步：添加卡片（二选一）

#### 方式 1：可视化点选，只放 1 张「脂商秤」主卡片

1. 在空白编辑区里点击带 **`+` 号的虚线方框**（如提示先建分区，先点「创建分区」再点分区内的 `+` 框）。
2. 搜索 **`脂商秤`**（或拉到最底部选 **`自定义：脂商秤 (Phicomm S7/S7P)`**）。
3. 在 **体重传感器实体 (entity)** 中填入第 3 节复制的体重实体 ID（如 `sensor.zhi_shang_cheng_weight`，**不是** `sensor.phicomm_scale_gateway`），点一下框外即可预览。
4. 点击 **保存** → 再点页面右上角 **完成**。

如需手动写 YAML，推荐附带 `grid_options` 让卡片在宽屏 Sections 布局下完整展开双栏 Bento 且展开指标抽屉不被裁切：

```yaml
type: custom:phicomm-scale-card
entity: sensor.zhi_shang_cheng_weight
refresh_entity: button.zhi_shang_cheng_refresh_now
title: 脂商秤
unit: kg
theme: auto
show_sparkline: true
show_secondary: true
grid_options:
  columns: full
  rows: auto
```

#### 方式 2：一键粘贴「整套页面」（大卡片 + 90 天趋势 + 身体成分明细 + 设备控制）

1. 在新仪表盘点击右上角 **铅笔图标** 进入编辑后，点右上角 **`⋮`（三个点）→ 原始配置编辑器**。
2. 复制本项目 [dashboard.yaml](dashboard.yaml) 的全部内容，**全选替换**编辑器中的原有内容。
3. 将其中的示例前缀 `fei_xun_s7_ti_zhi_cheng` 批量替换为你实际的设备前缀（例如改名为「脂商秤」后为 `zhi_shang_cheng`）。
4. 点右上角 **保存** → 点左上角 **`×`** 退出 → 点右上角 **完成**。

> 可选：如果想一打开 Home Assistant（网页或官方手机 App）就直达自己配置的仪表盘，可在 **设置 → 仪表盘** 中将该仪表盘设为默认，或在左下角个人资料里切换 **默认仪表盘**。

### 卡片配置项说明

| 字段 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `entity` | 是 | — | 体重传感器实体 ID（如 `sensor.zhi_shang_cheng_weight`，携带全部体脂与 14 点趋势属性） |
| `refresh_entity` | 否 | 自动推断 | 立即同步按钮实体（点击卡片右上角刷新图标时触发 `button.press`） |
| `title` | 否 | 实体友好名 / `脂商秤` | 卡片左上角标题 |
| `unit` | 否 | `kg` | 初始展示单位（`kg` 显示为公斤，`jin` 显示为斤；可在卡片右上角随时滑动切换，自动记忆） |
| `theme` | 否 | `auto` | `auto`（自动跟随 HA 深浅色主题）/ `light` / `dark` |
| `show_sparkline` | 否 | `true` | 是否显示近期 14 次趋势微图与理想体重虚线 |
| `show_secondary` | 否 | `true` | 是否显示底部辅助代谢胶囊（水分、蛋白质、骨量、基础代谢、体年龄） |
| `grid_options` | 否 | — | Sections 仪表盘中推荐设为 `columns: full` 与 `rows: auto`，以启用宽屏双栏并防止内容裁切 |

---

## 5. 连接官方手机 App 与称重推送自动化

### 连接 Home Assistant 官方 App（iOS / Android）

1. 打开官方 **Home Assistant** App，输入 **Home Assistant 服务端地址**（如 `http://<HA的IP>:8123` 或 `http://<HA的IP>`），登录你的 HA 账号。
2. 登录后即可在侧边栏（或默认首页）看到「脂商秤」卡片；如果 App 缓存了旧前端，可在 App 内进入 **设置 → 伴侣应用 → 调试 → 重置前端缓存**。

### 可选自动化：每次称重后推送体脂报告到手机

先在手机系统设置里允许 Home Assistant App 发送通知，并在 HA 的 **开发者工具 → 动作** 中确认你的通知服务名（例如 `notify.mobile_app_iphone` 或 `notify.mobile_app_piu`），再新建自动化（把实体 ID 与通知服务名替换为你的实际值）：

```yaml
alias: 称重完成推送体脂报告
trigger:
  - platform: state
    entity_id: sensor.zhi_shang_cheng_weight
    attribute: measured_at
condition:
  - condition: template
    value_template: "{{ trigger.to_state.state not in ['unknown', 'unavailable'] }}"
action:
  - service: notify.mobile_app_iphone
    data:
      title: "新称重记录 · {{ states('sensor.zhi_shang_cheng_weight') }} 公斤"
      message: >-
        理想体重 {{ state_attr('sensor.zhi_shang_cheng_weight', 'ideal_weight_kg') }} 公斤 ·
        体脂率 {{ state_attr('sensor.zhi_shang_cheng_weight', 'body_fat_percent') }}% ·
        BMI {{ state_attr('sensor.zhi_shang_cheng_weight', 'bmi') }} ·
        评分 {{ state_attr('sensor.zhi_shang_cheng_weight', 'body_score') }} 分
```

---

## 6. 提供的实体清单与后缀对照

Home Assistant 会按英文翻译键自动生成实体 ID，格式为 `<域>.<设备前缀>_<英文后缀>`（例如设备命名为 `脂商秤` 时，前缀为 `zhi_shang_cheng`）：

- **健康传感器（21 个核心指标 + 2 个诊断传感器）**：
  - 体重与标准：`weight`（2 位小数 kg，同时携带完整体脂与 14 点趋势属性）、`ideal_weight`（自动计算理想体重）、`bmi`、`obesity_degree`（肥胖度）
  - 体脂与肌肉：`body_fat`（体脂率）、`fat_mass`（脂肪量）、`muscle_mass`（肌肉量）、`muscle_rate`（肌肉率）、`skeletal_muscle`（骨骼肌量）、`lean_body_mass`（去脂体重）
  - 成分与代谢：`body_water`（水分率）、`water_mass`（水分重量）、`protein`（蛋白质率）、`protein_mass`（蛋白质重量）、`bone_mass`（骨量）、`visceral_fat_level`（内脏脂肪等级）、`basal_metabolic_rate`（基础代谢）、`metabolic_age`（体年龄）
  - 评估结果：`body_score`（健康评分）、`body_type`（体型判定）、`fat_grade`（体脂分级）
  - 诊断：`record_count`（历史记录数）、`impedance`（原始测量诊断，默认不在主卡片展示）
- **二元传感器（2 个）**：`scale_online`（体脂秤近期在线）、`handle_contact_issue`（仅称重或手柄未握紧提醒）。
- **控制按钮（2 个）**：`refresh_now`（立即从网关拉取最新数据）、`recompute_history`（调用 `POST /api/records/recompute` 按当前身体档案重算历史体脂）。

> 如果不想安装自定义集成，也可直接把 [rest_sensors_example.yaml](rest_sensors_example.yaml) 合并到 `configuration.yaml` 中使用 Home Assistant 内置 `rest:` 平台。

---

## 7. 常见问题排查

| 现象 | 原因与解决方法 |
| :--- | :--- |
| 官方 App 填入地址后提示 `404`（`/auth/authorize`） | 填成了网关的 `:8088` 端口。请改为填写 **Home Assistant 服务端地址**（默认 `:8123`），并在 HA 内部通过本集成连接 `:8088`。 |
| 添加集成时提示「无法连接到网关」 | 1）确认没填 `127.0.0.1` / `localhost`；2）确认网关宿主机防火墙放行 `8088`；3）若 HAOS 跑在虚拟机中，把虚拟网卡改为**桥接模式**，确保能访问网关所在局域网 IP。 |
| 默认「概览 / 主页」点右上角铅笔找不到「添加卡片」 | 新版 HA 默认主页是系统自动托管视图，不能直接加自定义卡片。请按第 4 节在 **设置 → 仪表盘** 中新建一个空白仪表盘再编辑。 |
| 卡片提示「未找到实体」或列表显示「实体不可用」 | 实体 ID 前缀随设备名称变化（例如改名为 `脂商秤` 后前缀为 `zhi_shang_cheng`，且体重实体以 `_weight` 结尾，不是 `sensor.phicomm_scale_gateway`）。按第 3 节复制实际实体 ID 并替换即可。 |
| 提示 `Custom element doesn't exist: phicomm-scale-card` | 核对文件在 `<HA配置目录>/www/phicomm-scale-card.js`、资源 URL 为 `/local/phicomm-scale-card.js` 且类型为 `JavaScript 模块`；重启一次 HA Core 后强刷浏览器（iOS App 可在 **设置 → 伴侣应用 → 调试 → 重置前端缓存**）。 |
| 更新了 `phicomm-scale-card.js` 但页面还是旧样式 | 在 **设置 → 仪表盘 → 资源** 中给 URL 加上版本参数（如 `/local/phicomm-scale-card.js?v=2`），保存后强刷页面或重置 App 前端缓存。 |
| Sections 仪表盘里卡片只占半宽，或展开指标抽屉被裁切 | 给 `custom:phicomm-scale-card` 配置加上 `grid_options: { columns: full, rows: auto }`（参见 [dashboard.yaml](dashboard.yaml)）。 |

---

## 8. 参考项目与致谢

- [Home Assistant Developer Docs](https://developers.home-assistant.io/) & [HACS Integration Spec](https://hacs.xyz/) — `DataUpdateCoordinator`、ConfigFlow、实体分类与 Lovelace Web Component 卡片规范。
- [Elliont/feixun_s7_web](https://github.com/Elliont/feixun_s7_web)（MIT）— S7 TCP 30101 协议帧格式与体成分推算算法参考。
- [custard-pi/phicomm-s7d](https://github.com/custard-pi/phicomm-s7d) — S7 指令号与 ACK 兼容参考。
- **脂商秤视觉规范 & Google Stitch** — 深浅双主题空间玻璃色系、容器自适应 Bento 布局、WCAG AA ≥ 4.5:1 对比度与动效设计。
- 《成人体重判定》（WS/T 428-2013）— 中国成人 BMI 分级（18.5–23.9 正常 / 24.0–27.9 超重 / ≥ 28.0 肥胖）与理想体重参考公式。
