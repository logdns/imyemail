# v1.3.31 安全更新与发布验证

2026-12-12 在隔离环境以 v1.3.30 为升级基线。升级前排空 Postfix 队列并完整备份，使用 `sudo imyemail update` 更新默认部署。拆分部署需同步应用新版编排，核对自定义环境变量。SQLite 和 Maildir 无需迁移。[升级和回滚步骤](OPERATIONS.md#v1331-安全更新)

## 修复与复核

- Go 1.27.5 与 `golang.org/x/net` 0.65.0 覆盖旧版 govulncheck 报告的 GO-2026-7037、7038、7039、7049、7051、7052。更新后的调用路径检查未报告漏洞。[Go 更新说明](https://go.dev/doc/devel/release#go1.27.5)
- Manager 和 Rust 代理均将 `serde_json` 最低版本提高到 1.0.157，修补 JSON 验证、嵌套值解析及错误处理相关公告。两份锁文件复扫均无漏洞或警告。[RUSTSEC-2026-0649](https://rustsec.org/advisories/RUSTSEC-2026-0649.html) · [0650](https://rustsec.org/advisories/RUSTSEC-2026-0650.html) · [0659](https://rustsec.org/advisories/RUSTSEC-2026-0659.html)
- 更新 DOMPurify、Tiptap、Radix UI、Vite 等依赖。使用 pnpm 12.29.0 默认发布等待期，冻结安装和 pnpm audit 通过。邮件正文继续由现有净化和隔离流程展示。
- Web、Gateway 和一体化镜像采用 Nginx 1.30.9。更新 Rspamd 至 4.3.2，Postfix 使用 Debian 3.11.8-2 打包规则和原上游签名源码，Dovecot 继续使用 2.4.5。[Nginx 安全修复](https://nginx.org/en/CHANGES-1.30) · [Rspamd 变更](https://docs.rspamd.com/changelog/)
- 默认镜像实装 `libssl3t64 3.5.10-1~deb13u1` 和 `libc6 2.41-12+deb13u6`。相同漏洞库复扫 v1.3.30 和候选版，分别有 47 和 44 个不同的高危或严重公告。消除 CVE-2026-107494、CVE-2026-124709、CVE-2026-136270。协议测试增加了最低安全包版本和密钥访问权限检查。
- 核对了邮件和 AI 路由的认证、权限及数据归属，拆分服务的环境与挂载，DKIM 私钥导出和鉴权随机值权限。发布工作流先验证标签，按提交 SHA 构建，按任务分配写权限。AI 评审密钥仅交给评审步骤。

## 镜像审计

本机 linux/arm64，Trivy 0.77.0，数据库更新于 2026-12-12 01:13 UTC，包含尚无修复版本的 High 和 Critical。按单个镜像分别统计。

| 镜像 | 包记录 | 不同公告 | 列有修复版本的记录 |
| --- | ---: | ---: | ---: |
| All-in-one | 105 | 44 | 0 |
| Postfix | 60 | 23 | 0 |
| Dovecot | 46 | 11 | 0 |
| Rspamd | 60 | 20 | 0 |
| Go API、Rust API、Web、Gateway、Operator、Watchtower 各自 | 0 | 0 | 0 |

默认镜像仍有 4 个 Critical 和 40 个 High 公告。3 个 Critical 涉及 LMDB 数据文件，另 1 个涉及 libxml2。默认配置使用本站生成的缓存和 SQLite 数据，不向用户提供 LMDB 文件导入。默认邮件处理路径未发现调用相关 XML 接口。只恢复可信备份，启用自定义 Lua、归档或 XML 处理前重新评估。

其余公告涉及本地系统工具、Python 和 Expat、SQLite FTS5 与变更集、curl 和 rsyslog 等。默认路径使用固定 SQL 和本机健康检查，Supervisor 管理接口限本机 Unix Socket，未开启远程 DTLS 日志输入。自定义配置与插件可能改变可达性。发行版发布补丁后应重新构建和扫描。[既有逐类核对](RELEASE-1.3.28.md#依赖和容器审计) · [日志配置](RELEASE-1.3.29.md#安全审计)

## 本机回归

- Web 组件、模板、三语、编辑器安全和 TypeScript 检查通过。固定版本的两次构建及 Linux Web 镜像中 11 个发布文件逐字节一致。Vite 本版已合并原独立的 `select.js` 分块。
- Chromium 与 WebKit 在 375、390、768、1440 和 2560 像素下检查六套模板，轮换浅深色与三种语言，使用减少动态效果模式。用临时 Go API 登录、导入测试邮件，验证列表、cf-cloud 邮箱切换及阅读页。AI 可用状态使用本地模拟。
- Go 全量测试、vet、模块校验、构建和针对认证、邮件、AI 等的竞态测试通过。两个 Rust 项目通过 fmt、Clippy 和锁定依赖测试，代理 7 项、Manager 21 项。管理器版本为 `1.3.31`。
- 验证 9 份 Dockerfile、5 组 Compose、脚本、Actions 和三语官网。构建 9 个候选镜像，核验 Operator 打包目标和二进制一致性。Go 和 Rust 代理两组拆分部署均通过登录、SMTP、IMAPS、附件读取及彻底删除回归。
- 默认镜像通过 Dovecot 上游自测、SMTP TLS 25/465/587、IMAPS、POP3S、本地投递、错误凭据拒绝和 AI 设置脱敏检查。使用同一组隔离卷完成升级、回滚和再升级，核对邮件内容与线程索引。
