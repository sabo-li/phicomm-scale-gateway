# Security Policy

## 支持版本

目前仅对 `main` 分支及最新 `1.x` 版本提供安全修复。

## 部署安全边界

使用本项目时请务必遵守以下安全建议：

1. **TCP `30101` 仅限局域网内开放**：斐讯 S7 / S7P 体脂秤与网关之间的 TCP `30101` 协议为明文私有协议，**切勿将 `30101` 端口映射到公网**。
2. **公网反代必开 `--api-token` 与 HTTPS**：如果为了微信小程序正式版或远程访问而通过 Nginx / Caddy / Cloudflare 等暴露 HTTP 接口，必须启用 HTTPS 并配置强随机口令 `--api-token`（或环境变量 `PHICOMM_API_TOKEN`）。
3. **保护本地数据与密钥**：切勿把本地运行目录 `data/`（含个人体重、出生日期与硬件 MAC）、微信上传密钥 `*.key` 或微信开发者工具本地配置 `project.private.config.json` 提交到公开仓库。
4. **原生局域网运行**：网关配网依赖 2.4G Esptouch 广播与 UDP `7551–7553` 同网段通信，建议仅在可信家庭局域网内以最小权限用户（如 `systemd` 示例中的 `s7` 系统用户）运行。

## 报告安全漏洞

如发现安全隐患或隐私泄露问题，请勿直接发布公开 Issue，建议通过 GitHub 的 [Private Vulnerability Reporting / Security Advisories](https://github.com/sabo-li/phicomm-scale-gateway/security/advisories/new) 私密提交，我会尽快确认并修复。
