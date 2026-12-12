# imyemail 系统架构

本文描述当前代码与部署的真实边界。生产环境默认使用 all-in-one 镜像；拆分式 Compose 主要用于开发、调试和预发布验证。面向用户和管理员的功能入口见 [功能说明](FEATURES.md)，版本变化见 [更新日志](../CHANGELOG.md)。

## 总体结构

```mermaid
flowchart LR
  Browser[浏览器 / Webmail] -->|HTTPS 443| Gateway[Nginx]
  Client[邮件客户端] -->|SMTP 465/587| API[Go API]
  Client -->|IMAPS 993 / POP3S 995| Dovecot[Dovecot]
  MTA[外部邮件服务器] -->|SMTP 25| Postfix[Postfix]
  Gateway -->|/api/*| API
  Gateway -->|静态资源| Web[React Web]
  API --> DB[(SQLite)]
  API --> Maildir[(Maildir)]
  API -->|提交外发| Postfix
  Postfix -->|LMTP| Dovecot
  Postfix <-->|Milter| Rspamd[Rspamd]
  Dovecot --> DB
  Dovecot --> Maildir
  Rspamd --> DB
  Rspamd --> DKIM[(DKIM 私钥目录)]
  API -->|带令牌的更新/回滚请求| Operator[Operator]
  Operator -->|保存回滚点 / Docker Socket| Docker[Docker Engine]
  Operator -->|异步触发更新| Watchtower[Watchtower]
```

## 组件职责

| 组件 | 目录 | 职责 |
| --- | --- | --- |
| Web | `apps/web` | React 管理后台与 Webmail；只通过 HTTP API 访问后端 |
| Go API | `apps/api` | 身份认证、权限、业务 API、SQLite、发送队列、Maildir 索引、证书和 Webhook |
| Rust API | `apps/api-rs` | 渐进迁移代理入口；当前不替代 Go API，不作为生产权威数据源 |
| Manager | `apps/manager` | 安装、更新、备份、回滚、诊断与卸载；内嵌 Compose 和环境变量模板 |
| Operator | `apps/manager` / `deploy/operator` | Manager 的内网 HTTP 运行模式；串行执行备份、创建回滚点、更新与回滚 |
| Gateway | `deploy/nginx` | TLS 入口、静态资源与 API 反向代理 |
| Postfix | `deploy/postfix` | SMTP 接收、路由、外发以及 Rspamd Milter 接入 |
| Dovecot | `deploy/dovecot` | IMAP、POP3、LMTP 和邮箱认证 |
| Rspamd | `deploy/rspamd` | 垃圾邮件检查和 DKIM 签名 |

v1.3.31 的 all-in-one 运行在 Debian 13。Postfix 3.11.8 使用 Debian 打包规则在 trixie 环境编译，仅安装邮件服务和 SQLite 映射包。构建同时验证 Debian 源包描述的 SHA-256、上游归档和发布者签名。Dovecot 2.4.5 沿用签名源码构建及低权限自测，Rspamd 4.3.2 和 Nginx 1.30.9 取自各自的签名稳定仓库。独立 Web 和 Gateway 镜像也使用 Nginx 1.30.9。[Postfix 构建脚本](../deploy/postfix/build-source.sh) · [Dovecot 构建说明](../deploy/dovecot/README.md)

独立 Go API 和 Rust 代理使用 Alpine 3.25.0 运行镜像。拆分部署为 Postfix、Dovecot 和 Rspamd 分别传递所需配置。DKIM 同步进程使用私有临时文件，解码成功且内容非空后以 `root` 和签名服务组、`0640` 权限原子替换。Dovecot 随机值文件和包含该值的配置使用 `0600`。默认部署中各服务共享同一容器，仍须保护整个部署目录。

发布工作流在检出前验证标签格式，按解析出的提交 SHA 运行后续任务。仅镜像任务可以写入 GHCR，仅发布任务可以写入仓库内容。正式 Operator 使用各架构已校验的静态 Manager 二进制，本地源码构建仍可独立执行。

构建链固定 Go 1.27.5、Rust 1.100.1、Node.js 26.15.0 LTS 和 pnpm 12.29.0。Operator 使用 Alpine 3.25.0，自动更新服务使用 Watchtower 1.25.0。SQLite 和 Maildir 沿用原格式，队列与回滚操作见[运维说明](OPERATIONS.md)。

## 部署模式

### All-in-one（生产默认）

`deploy/all-in-one/Dockerfile` 将 Go API、Web、Nginx、Postfix、Dovecot、Rspamd 和 Rsyslog 打包到 `ghcr.io/logdns/imyemail`。Supervisor 管理容器内进程，数据通过四个宿主机目录持久化：

```text
/opt/imyemail/data/   SQLite、附件、证书与备份
/opt/imyemail/mail/   Maildir 邮件原文
/opt/imyemail/dkim/   Rspamd DKIM 私钥
/opt/imyemail/rspamd-cache/ Rspamd 规则编译缓存
```

该模式由 `deploy/docker-compose.yml` 和 Rust Manager 使用，是安装器、在线更新与回滚的唯一生产默认路径。

### Split stack（开发与诊断）

`deploy/docker-compose.stack.yml` 将 API、Web、Gateway、Postfix、Dovecot 和 Rspamd 拆分。它便于观察单个服务日志和替换组件，但需要维护更多共享卷、证书与服务依赖。

`deploy/docker-compose.stack.rust.yml` 只用于验证 Rust 代理迁移路径；Go API 仍然负责权威业务逻辑和数据写入。

## 数据与一致性

- SQLite 默认路径是 `/data/imyemail.db`，启用 WAL、外键约束和单写连接。
- API 会把 SQLite 主文件及 WAL/SHM 设为仅 root 与 Postfix 共享组可读写（`0660`），避免 Postfix 地址查询因 WAL 权限不足而阻塞 SMTP。
- Maildir 是邮件原文存储，Go API 定期同步索引；SQLite 不是邮件原文的唯一备份。
- Go API 在 SQLite 中用单条更新为目标文件夹分配 IMAP UID 和变更序号。并发移入同一文件夹的邮件各自取得唯一 UID；跨文件夹移动同时推进源文件夹的变更序号。
- MIME 文本在传输编码解码后按声明的 charset 转换为 UTF-8；兼容 GB18030、GBK、GB2312 等常见中文邮件，并可在 Maildir 重扫时修复旧索引中的替换字符。
- 邮箱可覆盖账号权限组的单附件上限；值为 `0` 时继承账号限制，默认普通账号为 25 MB。立即发送、草稿和定时发送使用同一后端校验。
- SMTP Submission 同时支持 `AUTH PLAIN` 和兼容旧客户端的 `AUTH LOGIN`。SMTP 鉴权由 Go API 处理；IMAP/POP3 鉴权由 Dovecot SQL passdb 处理。
- Dovecot auth-policy report 与 Go Submission 将三种协议的成功/失败鉴权写入 `client_access_events`。Dovecot 策略端点兼容其自动附加的 `tls` 等字段；拆分部署通过 `IMYEMAIL_AUTH_POLICY_URL=http://api:8080/auth-policy` 访问 API。记录按用户和邮箱隔离、保留 90 天，前台单次最多读取和删除 100 条；批量删除在 SQL 层再次限定当前用户，不存储密码或认证载荷。
- 管理后台概览直接聚合 `users`、`mailboxes`、`messages`、`send_queue`、`attachments` 与 `client_access_events`，展示收发趋势、队列状态、账户安全状态和邮箱存储排行。该接口受 `admin.overview.view` 权限保护，不向普通前台会话暴露全站统计。
- 反馈工单和双向消息保存在 SQLite 的 `feedback_tickets` 与 `feedback_messages`；用户接口始终以会话账号约束资源归属，后台读取要求 `admin.feedback.view`，写操作同时要求查看与 `admin.feedback.manage` 权限。删除工单依赖外键级联且不触及账号、邮箱或邮件；独立的 `feedback_rate_events` 保留限流事实，避免删除工单后绕过频率限制。
- 当前界面模板以 `uiTemplate` 保存到 `system_settings`，只允许 `imyemaildefault`、`imyemailcloud`、`imyemail-cloud-sy`、`imyemail-vbena`、`imyemail-cloud-byte` 与 `cf-cloud`。公开设置接口仅下发这个白名单值，React 在根节点设置对应的 `data-ui-template`，由模板样式统一覆盖登录、注册、Webmail、个人中心和后台；切换不复制业务页面，也不改变权限或数据接口。五套扩展模板均使用流式宽度。`cf-cloud` 将搜索和账户工具放入顶栏，在同一内容区切换收件箱与阅读页；模板契约检查会验证桌面、宽屏、移动端、浅深色和减少动态效果规则仍然存在。Arco 风格使用现有组件、图标与本地 CSS，不加载外部组件运行时、字体、插画或统计脚本。
- 默认语言以 `defaultLanguage` 保存到 `system_settings`，服务端只接受 `zh-CN`、`zh-TW` 和 `en`，并通过公开设置下发。前端语言同步层覆盖登录、Webmail、个人中心与管理后台；浏览器本地保存的用户主动选择优先于系统默认值。同步层区分控件属性与用户内容：textarea placeholder 可以翻译但其值不参与翻译，富文本正文由编辑器保护且由编辑器按当前语言生成 placeholder。构建期翻译检查扫描全部前端源码并验证该控件契约，阻止未登记文案或残留中文提示进入发布版本。
- “我的图库”由浏览器直连 `https://tu.my/api/v1/upload` 或用户明确配置的 HTTPS 兼容接口。Bearer Token、相册和存储策略偏好只保存在当前浏览器 Local Storage，不进入 imyemail 后端、数据库或日志；S3 长期 Access Key / Secret 不允许作为浏览器配置，S3 接入应使用短期预签名上传。

## 前端静态资源 CDN

正式版本的 CSS、JavaScript 分块通过版本固定的 `cdn.jsdelivr.net/gh/logdns/imyemail@vX.Y.Z/apps/web/dist/` 地址加载，并在 Git Tag 中保存与镜像完全一致的静态快照。入口 HTML、API、邮件内容和账号数据仍只由自建服务器提供；CDN 不承载任何用户数据。CDN 入口加载失败时会自动回退到容器内 `/assets/`，Nginx 同时启用 gzip 和长期不可变缓存。

- 附件、证书、邮件、DKIM 私钥和 `.env` 不包含在单独的 SQLite 在线备份中，灾难恢复必须整体备份持久化目录。
- Manager/Operator 更新前保存 SQLite 在线备份、当前镜像引用和 Compose 回滚点；镜像回滚前再备份数据库，但不会回滚数据库内容。超级管理员可经二次确认删除旧镜像及 Compose 回滚文件；API 与 Operator 双重校验权限/令牌并通过系统排他锁串行执行，持久化业务数据不在删除范围内。

## 安全边界

- 浏览器会话、API Token 和管理员权限均由 Go API 强制校验，前端隐藏按钮不构成授权边界。
- TOTP 使用标准 `otpauth://` URI，可由常见验证器扫码；登录挑战最多允许 5 次验证码尝试。有限时间漂移、一次性恢复码和管理员重置用于避免设备或时间故障造成永久锁定。
- 2FA 启用后，Dovecot 与 SMTP Submission 只接受按邮箱生成的 bcrypt 应用密码；网页登录仍要求账号密码与第二因素。关闭或重置 2FA 会撤销应用密码。
- 全域公告由管理员权限保护，数据库只允许一个当前活动公告；前台按纯文本展示，用户关闭状态只保存在本地浏览器。
- 工单标题与消息按纯文本渲染，请求体、字符数和创建/回复频率均受服务端限制；普通用户对其他账号的工单统一得到不存在响应，避免泄露资源是否存在。
- Operator 与 Watchtower 只在 Compose 内部网络开放，不发布宿主机端口，并使用独立随机令牌。Docker Socket 仅挂载给这两个运维容器；API 和 Web 容器无法直接访问 Docker。
- SMTP、IMAP、POP3 与 Web 共用托管证书；首次启动的自签证书只用于引导。
- 客户端连接记录只保存协议、来源 IP、有限长度客户端标识、鉴权机制、结果和时间；API 按当前登录用户与邮箱归属再次校验。
- 外部 IMAP、状态 Webhook、DNS/SMTP 检测默认拒绝不安全的私网目标，降低 SSRF 风险。
- `.env`、SQLite、证书私钥、DKIM 私钥和备份均不得提交到仓库或写入公开日志。

## 镜像与发布

正式发布由 `vX.Y.Z` 标签触发 `.github/workflows/docker.yml`：

1. 运行 Web、Go、Rust 和脚本检查。
2. 为 amd64/arm64 构建静态 Manager，并生成 SHA-256 文件。
3. 构建并推送 all-in-one、Operator 及拆分组件镜像到 GHCR。
4. 校验远端镜像清单，再创建 GitHub Release 并上传 Manager 附件。

主镜像支持 `linux/amd64` 与 `linux/arm64`。拆分式 Postfix、Dovecot 和 Rspamd 镜像当前仅发布 `linux/amd64`；这不影响默认 all-in-one 的双架构支持。

## 请求与邮件流

### Web 请求

```text
Browser -> Nginx -> /api/* -> Go API -> SQLite / Maildir
                 -> /*     -> React static files
```

### 入站邮件

```text
Remote MTA -> Postfix -> Rspamd -> Dovecot LMTP -> Maildir -> Go API index
```

### 外发邮件

```text
Web/API/SMTP Submission -> Go API queue -> Postfix or configured relay -> Remote MTA
```

Postfix 连接 Rspamd 使用短超时并以 `accept` 方式降级：过滤器重启或首次编译规则时，邮件不会长期卡死；Rspamd 恢复后继续进行垃圾邮件检查和 DKIM 签名。

## 代码变更边界

- 修改数据库表、身份认证、权限或发送队列时，应同时更新 Go 测试与 API 文档。
- 修改容器端口、卷或环境变量时，应同步更新 `.env.example`、Compose、Manager 内嵌资产和部署文档。
- 修改正式镜像集合或架构时，应同步更新 Docker Release 工作流和 Release Notes 表格。
- Rust 迁移只有在行为、鉴权、持久化和回滚能力与 Go API 对齐后，才能进入默认生产路径。

## AI 邮件辅助

浏览器通过已认证的 Go API 发起生成；管理员单独配置的 `system_settings.aiSettings` JSON 保存开关、协议、Base URL、模型和 KEY，无表结构迁移。KEY 与现有 SMTP 密码一样保存在服务端 SQLite 中，不另作应用层加密，数据库文件权限和备份访问控制是其存储边界。配置查询只返回 `apiKeySet`，普通前台仅取得启用状态；公开站点配置不包含 AI 配置。

Go API 对总结、提问及起草回复请求重新校验本地邮件或外部 IMAP 账号归属，再提取当前单封邮件的主题与纯文本正文。附件、独立的发件人和收件人字段不加入 AI 请求。请求仅在用户点击生成后发出，不扫描整箱，不记录正文、指令、KEY 或服务商原始错误。用户先在前端预览结果，采用草稿后才进入现有编辑器，沿用原来的发信权限、队列和确认操作。

独立 HTTP transport 不使用环境代理，强制 HTTPS、禁止跳转，并在每次连接时校验全部 DNS 解析结果，拒绝私网/本地/共享/保留和常见 IPv6 转换地址后直接连接已验证 IP，TLS 仍验证原域名。即使管理员开启其他功能的私网访问，AI 也不受影响。管理员更换 URL 或协议时不能自动沿用旧 KEY。请求总上下文 45 秒，AI HTTP 超时 40 秒，响应最大 256 KiB；每进程并发 4 次、每账号每分钟 10 次，无自动重试。模型无工具权限，系统提示将邮件标记为不可信内容，输出在 UI 和编辑器按纯文本处理，用户必须自行核对结果。

AI 协议适配由 `ai_provider.go` 统一处理四种原生请求/响应格式，兼容网关复用相应适配。缺少协议的旧设置按 Chat Completions 解释；Responses 显式设置 `store:false`。只输出完整的可见纯文本，拒绝工具调用、拒绝/截断结果并过滤思考内容。管理员连接测试复用同一 transport、限流和解析路径，只发送固定合成文本且只返回成功状态。

模型发现由 `ai_models.go` 在同一权限、限流和安全 transport 边界内读取对应协议的模型列表。测试与发现可使用不落库的表单草稿，服务端重新检查凭据与目标绑定；模型列表最多 1 MiB，截取首批最多 1000 个 ID。网络与 HTTP 诊断仅使用预定义安全消息，禁止透传原始上游错误。
