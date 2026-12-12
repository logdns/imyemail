# imyemail 安装与运维

本文覆盖安装、更新、备份、回滚、诊断和卸载。部署拓扑与组件边界见 [架构说明](ARCHITECTURE.md)，页面与协议功能见 [功能说明](FEATURES.md)，逐版本变化见 [更新日志](../CHANGELOG.md)。

仓库根目录的 `install.sh` 只负责下载并校验 Rust 管理器；安装、更新、备份、健康检查、回滚和卸载均由 `imyemail` 二进制实现。支持 Debian/Ubuntu Linux 的 amd64 与 arm64。

## 一键安装

```bash
curl -fsSL https://raw.githubusercontent.com/logdns/imyemail/main/install.sh | sudo bash
```

安装器从 GitHub Release 下载与当前架构匹配的管理器和同名 `.sha256`，校验后原子安装到 `/usr/local/bin/imyemail`。Docker 缺失时仅通过 Debian/Ubuntu 系统软件源安装，不执行远程 Docker 安装脚本。

如需先审阅 bootstrap：

```bash
curl -fsSLo imyemail-install.sh https://raw.githubusercontent.com/logdns/imyemail/main/install.sh
less imyemail-install.sh
sudo bash imyemail-install.sh
```

可以固定管理器 Release 版本：

```bash
curl -fsSL https://raw.githubusercontent.com/logdns/imyemail/main/install.sh \
  | sudo env IMYEMAIL_VERSION=v1.3.25 bash
```

SHA-256 用于检测下载损坏或附件不一致；管理器与校验文件来自同一个 GitHub Release，目前不提供独立代码签名。

交互安装会询问邮件服务器域名、Webmail 地址、管理员用户名和密码；管理员用户名默认为 `admin`。密码留空时会生成随机密码。非交互安装必须提供 `IMYEMAIL_PUBLIC_HOSTNAME`，`IMYEMAIL_PUBLIC_BASE_URL` 默认使用该主机名的 HTTPS 地址，管理员用户名默认仍为 `admin`。未提供 `IMYEMAIL_ADMIN_PASSWORD` 时，随机密码以 `0600` 权限写入 `/opt/imyemail/.initial-admin-password`。

### 安装完成输出

服务通过健康检查后，安装器会在最后统一输出：

```text
[完成] 安装完成。以下信息请妥善保存：
[imyemail] Webmail 与管理后台：https://mail.example.com
[imyemail] 初始管理员用户名：admin
[imyemail] 初始管理员密码：执行 sudo cat /opt/imyemail/.initial-admin-password 查看；首次登录并安全保存后请删除该文件。
[imyemail] 持久化数据目录：/opt/imyemail
```

如果安装时自行输入或通过环境变量提供密码，最后一行密码提示会改为“使用安装时设置的密码”，不会再次回显明文。管理员密码也不会写入普通日志。初始管理员只用于登录，不会自动创建同名邮箱或邮件域名；登录后仍需添加域名、配置 DNS，再创建实际邮箱。

自动生成密码时按提示运行 `sudo cat /opt/imyemail/.initial-admin-password`，安全保存后删除该文件。若安装在自定义 `IMYEMAIL_INSTALL_DIR`，摘要会显示对应路径。不要把 `.initial-admin-password`、`.env` 或终端中的密码复制到工单、聊天或公开日志。

首次启动会在 `/opt/imyemail/data/certificates` 生成仅用于引导的 30 天自签证书。登录后台“系统设置 → SSL 证书”，选择 Let's Encrypt、ZeroSSL 或 Google Trust Services，填写联系邮箱并启用自动签发。ZeroSSL/GTS 还需对应平台提供的 EAB KID 与 HMAC Key。HTTP-01 要求公网 DNS 已指向服务器且 TCP 80 可达；成功后 Web、SMTP、IMAP 和 POP3 会在约 15 秒内重载新证书。

## 管理命令

```bash
sudo imyemail install
sudo imyemail self-update
sudo imyemail update
sudo imyemail update --skip-manager-update
sudo imyemail backup
sudo imyemail doctor
sudo imyemail status
sudo imyemail logs
sudo imyemail logs --tail 500 --no-follow
sudo imyemail start
sudo imyemail stop
sudo imyemail restart
sudo imyemail rollback
```

`update` 的顺序是：在线备份 SQLite、保存当前镜像与 Compose、刷新内嵌部署文件、拉取和启动新版本、健康检查；启动或健康检查失败时会自动恢复上一次镜像与 Compose。`rollback` 只回滚最近一次更新保存的镜像，不回滚数据库内容。

### v1.3.31 安全更新

1. 暂停接收新投递，在部署目录用 `docker compose exec imyemail postqueue -p` 确认队列已排空。拆分部署将服务名换为 `postfix`。按下文做停机完整备份，另行保存自定义 Compose 和证书。容器重建会丢失容器内的待发队列。
2. 默认安装执行 `sudo imyemail update`，同步更新 Manager、Compose 和服务镜像。仅通过后台换镜像时，旧 Compose 中的 Watchtower 版本会保留。拆分部署同时更新编排和各服务镜像，升级前核对自定义变量的传递范围。[拆分配置](../deploy/README.md#邮件服务环境变量)
3. 运行 `sudo imyemail doctor`，检查网页登录、附件、SMTP 提交、IMAPS、POP3S 和收件端的 DKIM 校验结果。确认签名服务账号可读取私钥。自定义密钥目录需要支持设置属组、文件权限和同目录重命名。
4. 需要回滚时先排空队列，再执行 `sudo imyemail rollback`。拆分部署恢复原编排和对应版本镜像。回滚到 v1.3.30 会恢复旧依赖和旧权限行为。SQLite、Maildir、证书与密钥继续使用现有数据，应用回滚不会还原这些文件。详见[发布验证](RELEASE-1.3.31.md)。

### cf-cloud 界面模板

首次部署可设置 `IMYEMAIL_UI_TEMPLATE=cf-cloud`。已有站点在“系统设置 → 界面模板”选择并保存，数据库中的设置优先。回滚到 v1.3.28 或更早版本前，先保存该版本支持的模板。切换模板无需迁移 SQLite 或 Maildir。从 v1.3.30 回滚到 v1.3.29 可保留 cf-cloud 和现有 AI 配置，界面会恢复到旧版，短名遇到冲突时可使用完整邮箱地址。回滚前按上文保留备份并处理待投递队列。详见 [v1.3.30 发布验证](RELEASE-1.3.30.md)。

### v1.3.28 邮件服务升级、回收站与回滚

Postfix 3.11.8 包含上游 11 月 22 日的出站 SMTP 和 Milter 修复，Rspamd 更新至 4.3.1，Nginx 更新至 1.30.8。回滚到 v1.3.27 会重新引入旧版邮件服务。[Postfix 公告](https://www.postfix.org/announcements/postfix-3.11.8.html) · [Nginx 变更](https://nginx.org/en/CHANGES-1.30) · [Rspamd 变更](https://docs.rspamd.com/changelog/)

升级或回滚前暂停接受新投递，在部署目录运行 `docker compose exec imyemail postqueue -p`（拆分部署使用服务名 `postfix`）。默认 Compose 将待投递队列放在容器内，重建容器前应确认队列为空，或先停机保全整个 /var/spool/postfix 并验证可恢复。SQLite 备份只覆盖应用数据库。另行备份 Maildir、附件、证书、DKIM 和配置。更新后运行 `sudo imyemail doctor` 并验证收发及客户端登录。

拆分部署的 API 需要读写共享 Maildir。更新时同时应用新版 Compose，并重新创建 API 容器。运行镜像固定 Postfix 组为 103，与示例配置和拆分 API 共享的 SQLite 文件权限一致。以前手工设置过 IMYEMAIL_DB_SHARED_GID 的部署应核对该值。若返回删除失败，请检查 Maildir 与附件目录的挂载和写权限，然后重试。

本次镜像审计的剩余公告、影响条件及测试范围见[发布验证记录](RELEASE-1.3.28.md)。此版本沿用现有数据库结构。回滚应用版本后，旧版的列表垃圾桶会再次尝试将邮件移入“已删除”，并发移动也可能再次遇到 UID 冲突。恢复已彻底删除的邮件和附件需要删除前的 SQLite、Maildir 和附件备份。

### v1.3.25 模板与邮件栈更新说明

2026-09-11 发布审计发现，Debian 13 的 Dovecot `1:2.4.1+dfsg1-6+deb13u6` 仍受 [CVE-2026-27852](https://security-tracker.debian.org/tracker/CVE-2026-27852)（恶意邮件头导致读取时资源耗尽）与 [CVE-2026-42391](https://security-tracker.debian.org/tracker/CVE-2026-42391)（登录前 IMAP ID 参数导致资源耗尽）影响。依据官方 [OXDC-ADV-2026-0003](https://documentation.open-xchange.com/dovecot/security/advisories/csaf/2026/oxdc-adv-2026-0003.json)，本版本改为在镜像构建阶段编译社区版 2.4.5，并固定源码 SHA-256、GPG 签名及主密钥指纹；运行库仍来自 Debian 13，不加入 testing/sid。来源、许可证与验证命令见 [Dovecot 构建说明](../deploy/dovecot/README.md)。

已有 v1.3.24 部署应升级到修复版本；升级前监控 IMAP 异常、资源使用和进程重启，结合实际客户端限制网络访问。连接限制只能缓解部分风险，不能代替修复；不能把 `--ignore-unfixed` 的零结果当作安全通过。不要在生产容器内覆盖二进制。镜像软件包层使用 `APP_VERSION` 刷新缓存，并升级 Debian/Alpine 安全包；OpenSSL CVE-2026-14456 对应 Debian 修复包为 `3.5.7-1~deb13u2`。

Dovecot 配置默认值继续使用 2.4.0 兼容模式，存储版本提升为 2.4.5，以启用 CVE-2026-40017 的线程索引修复。线程索引会按需重建，首次查询可能增加 CPU/IO；部分含 `~` 的层级文件夹转义也有上游兼容修正。升级前必须备份完整 Maildir，不能只做 SQLite 快照。不要为清理索引删除邮件原文。回滚到 v1.3.24 后须检查实际文件夹和邮件，并尽快重新升级，旧版漏洞不会因回滚消失。

`v1.3.25` 新增 `imyemail-cloud-byte`（Arco Design 风格）模板，并修补编辑器和构建依赖公告。模板本身不会自动更改现有选择，也不改变数据库结构、邮件协议或持久化目录；Dovecot 的存储版本变化见上文。管理员可在“系统设置 → 界面模板”选择并保存；环境变量 `IMYEMAIL_UI_TEMPLATE=imyemail-cloud-byte` 只提供首次启动默认值，数据库中已保存的设置优先。

更新前保留完整备份，更新后检查登录、Webmail、个人中心、管理后台、三语言与移动端，并运行 `sudo imyemail doctor`。需要回滚到 `v1.3.24` 时，先切回旧版支持的模板（例如 `imyemaildefault`），同时检查 `.env` 中是否设置了新模板，再按现有流程恢复镜像与 Compose；SQLite、Maildir、附件、证书和 DKIM 不随镜像回退。详细设计来源和验证范围见 [界面模板](UI-TEMPLATES.md)。

### 容器安全复核边界（2026-09-11）

全量 Trivy 扫描仍报告 Debian 尚未提供修复的 High/Critical 条目：本地 arm64 all-in-one 为 96 条包记录、43 个不同公告，独立 Dovecot 为 53 条包记录、18 个公告；不能称为“零漏洞”。Web、Gateway 和 Operator 的相同严重级别记录为零。已核验 OpenSSL 修复版本，并单独依据 Dovecot 上游公告核验 2.4.5，因为自建包未必被扫描器正确映射。

以下结论只适用于仓库默认配置和已审阅的组件源码，不能推广到自定义 Lua、Nginx、Supervisor 或容器权限。发行版出现补丁后仍须刷新镜像并重新扫描：

| 未修复公告类别 | 当前默认路径的核对结果与约束 |
| --- | --- |
| SQLite FTS5：CVE-2026-11822、11824 | Postfix/Dovecot 使用固定普通 SQL；Rspamd 的 SQLite 后端未创建 FTS5 表，不接收用户数据库。禁止将不可信数据库替换到持久化目录。 |
| Nginx：CVE-2026-42533、60005 | all-in-one 的 Debian Nginx 为 1.26.3，独立 Web/Gateway 为 1.30；默认配置没有公告要求的正则 map/capture 组合、slice 指令或后台缓存更新。仅有编译选项不等于已启用易受攻击的配置。 |
| GLib：CVE-2026-58010 至 58016 | 核对 Rspamd 4.1.5 调用点，未使用公告涉及的 GVariant、GDateTime、GRegex 替换、GIOChannel、GKeyFile 或 D-Bus 路径；没有 D-Bus 服务暴露。 |
| libxml2：CVE-2026-6653、74860、86140 | Rspamd 通过 libarchive 间接链接该库；默认邮件解析只在 7z 分支调用 libarchive，不启用 XAR/XML 解析或 Lua 通用归档接口；未安装 Python libxml2 绑定。新增自定义归档插件必须重新审计。 |
| Python/Expat：CVE-2026-11940、15308、23949、7210、76956、76957 | Python 用于 Supervisor；未用其解析邮件 HTML 或解压用户归档。Supervisor XML-RPC 仅监听容器内 `0700` Unix Socket，不开放 TCP；不能将该 Socket 挂载给不可信容器。 |
| curl/libssh2：CVE-2026-12064、58050、8286、8458、8927 | curl 用于固定 HTTPS 构建下载和本机 HTTP 健康检查，无不可信无协议 URL、SSH 公钥属性、代理凭据或跨租户连接池复用；Rspamd 默认构建未链接 libcurl。 |
| rsyslog：CVE-2026-19654、78002 | 默认未加载 imptcp，也未配置 RainerScript `replace()`，不发布远程 syslog 端口。 |
| Perl、gzip、ncurses、ACL、systemd、util-linux | 剩余公告需要本地不可信脚本、终端数据库、归档提取、ACL 路径或特权 mount/nsenter/systemd-homed 操作；默认邮件链路不调用这些功能，不授予容器 `privileged` 或宿主挂载权限。 |

这些是可达性与配置限制，不是组件漏洞已修复的声明。变更插件、开放管理端口、导入不可信数据库或提升容器权限前必须重新评估，后续版本继续跟踪发行版安全更新。

### v1.3.24 组件升级说明

`v1.3.24` 将容器系统基线升级到 Debian 13，并使用 Postfix 3.10.13、Dovecot 2.4.1、Rspamd 4.1.5、Nginx 1.30、Alpine 3.24 和 Watchtower 1.21.0。Dovecot 配置已迁移到 2.4 语法；更新不改变 SQLite 表、Maildir、附件、证书、DKIM 或 Rspamd 缓存目录。

更新前必须执行完整备份，更新后运行 `sudo imyemail doctor`，并实际验证 Web 登录、SMTP 25/465/587、IMAPS 993 与 POP3S 995。若协议或健康检查异常，可按现有回滚流程切回 `v1.3.23` 镜像；数据库不会随镜像回退，持久化目录应继续保留并独立备份。

v1.3.24 的 Postfix 与 Dovecot 使用 Debian 13 安全维护包；v1.3.25 起 Dovecot 改为上文的经校验源码构建。v1.3.28 起 Postfix 改用上文的源码重建流程；不要在生产容器内手工覆盖二进制，否则会绕过镜像复现、架构和回滚验证。

超级管理员也可在后台“系统版本”弹窗执行在线更新和回滚。API 在容器重启前先返回 `202 Accepted`，随后由独立 `operator` 容器创建备份和回滚点并调用 Watchtower，避免浏览器连接被重启提前切断。回滚按钮仅在 Docker 中仍存在上一镜像时显示可用，操作前要求二次确认并再次创建 SQLite 备份。

确认新版本稳定且不再需要页面回滚时，可在同一弹窗选择“删除回滚版本”并再次确认。该操作只删除 `.rollback-image` 指向的旧 Docker 镜像和 `.rollback-compose.yml`；不会删除当前运行镜像、SQLite、Maildir、附件、证书、DKIM 私钥或备份。若旧镜像正被容器使用，Docker 会拒绝删除，回滚元数据继续保留。删除后不能通过页面恢复该回滚点，应先确认当前版本健康且外部备份可用。

从不包含 `operator` 的旧 Compose 升级后，需要在服务器执行一次 `sudo imyemail update`，让 Manager 刷新 Compose 并启动运维容器；否则页面会提示后台回滚服务不可用。`operator` 与 Watchtower 均不发布宿主机端口，令牌来自 `.env` 的 `IMYEMAIL_UPDATE_TOKEN`，Docker Socket 只挂载给这两个内部运维容器。

安装、更新、备份、回滚和卸载等写操作共用系统级排他锁；另一个管理操作正在运行时，新命令会直接报错，避免并发更新和重复备份互相覆盖。

`backup` 创建一致性的 SQLite 在线备份，文件位于 `/opt/imyemail/data/backups`：

```bash
sudo imyemail backup
sudo ls -lh /opt/imyemail/data/backups
```

它只适合数据库级快速恢复，不包含 Maildir、附件、DKIM 私钥和环境配置。完整灾难恢复备份必须同时保存以下内容，并把副本放到安装目录之外：

SQLite 数据库及其备份权限会设置为 `0600`，但其中仍包含系统设置、ACME EAB HMAC、OAuth/SMTP 等服务端凭据。复制到外部存储时必须继续加密并限制访问。

```text
/opt/imyemail/.env
/opt/imyemail/data/
/opt/imyemail/mail/
/opt/imyemail/dkim/
/opt/imyemail/data/certificates/
```

`data/certificates` 已包含在 `data` 中，此处单列是为了强调 TLS 私钥不可遗漏。建议在独立加密存储中保留至少一份异机副本，并定期实际演练恢复。

### 停机完整备份

以下示例会短暂停止服务，避免数据库、Maildir 和附件处于不同时间点。将 `/srv/imyemail-backups` 换成独立磁盘或已挂载的备份存储：

```bash
sudo install -d -m 0700 /srv/imyemail-backups
sudo imyemail stop
sudo tar --numeric-owner --acls --xattrs -C /opt -czf \
  "/srv/imyemail-backups/imyemail-full-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" \
  imyemail/.env imyemail/.imyemail-managed imyemail/docker-compose.yml \
  imyemail/data imyemail/mail imyemail/dkim
sudo imyemail start
sudo imyemail doctor
```

如果不能停机，先运行 `imyemail backup` 获得 SQLite 一致性副本，再快照 `mail`、`dkim` 和 `.env`。普通文件复制无法保证所有目录属于同一时间点，因此生产环境更推荐 LVM/ZFS/云盘快照。

### 同机完整恢复

恢复会替换当前数据。先确认归档路径和内容，再为当前状态额外制作一份可回退备份：

```bash
sudo tar -tzf /srv/imyemail-backups/imyemail-full-YYYYMMDDTHHMMSSZ.tar.gz | less
sudo imyemail stop
sudo mv /opt/imyemail "/opt/imyemail.before-restore-$(date -u +%Y%m%dT%H%M%SZ)"
sudo tar --numeric-owner --acls --xattrs -C /opt -xzf \
  /srv/imyemail-backups/imyemail-full-YYYYMMDDTHHMMSSZ.tar.gz
sudo chmod 0600 /opt/imyemail/.env
sudo chown -R 5000:5000 /opt/imyemail/mail
sudo imyemail start
sudo imyemail doctor
sudo imyemail status
```

保留的 `/opt/imyemail.before-restore-*` 是恢复失败时的回退点，确认邮件、附件、账号和客户端协议均正常后再删除。不要在两个副本上同时启动同一域名的邮件服务。

### 仅恢复 SQLite

仅在 Maildir、附件、DKIM 和 `.env` 都完好，且明确只需要回退账号或索引数据时使用。先停止服务，备份当前数据库，然后把在线备份复制为 `/opt/imyemail/data/imyemail.db`；同时删除同名 `-wal` 和 `-shm` 边车文件，最后启动并检查同步状态。SQLite 回退到早于 Maildir 的时间点后，Maildir 同步会重新索引仍存在的邮件，但无法找回已经从磁盘删除的原文或附件。

### 迁移到新服务器

1. 在旧服务器降低 MX/A 记录 TTL，运行 `imyemail backup`，然后按“停机完整备份”制作最终归档。最终切换时停止旧服务，避免新旧服务器同时接收或发出邮件。
2. 在新服务器安装相同或更高版本的 `imyemail` 管理器，停止服务，并把完整归档安全传输到新服务器。
3. 将归档恢复到 `/opt/imyemail`，保持 `.env`、`data`、`mail` 和 `dkim` 成套迁移；执行 `chmod 0600 /opt/imyemail/.env` 和 `chown -R 5000:5000 /opt/imyemail/mail`。
4. 如主机名改变，更新 `.env` 中的公网地址，重新签发证书，并同步修改 A/AAAA、MX、SPF、DKIM、DMARC 和 PTR/rDNS。域名不变时也要确认新 IP 的 PTR 与出站 25 端口。
5. 启动后运行 `imyemail doctor`、`imyemail status`，验证 Web 登录、收信、外发、IMAPS 993、Submission 587/465、POP3S 995、附件下载和 DKIM 签名。
6. DNS 完全收敛并观察队列无异常后，再下线旧服务器；至少保留旧机最终备份一个完整保留周期。

### 双因素认证与服务器时间

TOTP 依赖准确时间。Manager 在安装和更新时会尝试开启系统 NTP；异常时执行：

```bash
timedatectl status
sudo timedatectl set-ntp true
```

如果服务器使用 chrony，可再执行 `sudo chronyc makestep`。应用允许有限的时间漂移，并在绑定页面比较浏览器与服务器时间。启用 2FA 时会生成 8 个一次性恢复码，必须离线保存；验证器丢失或时间异常时可用恢复码登录。管理员也可在用户管理中重置 2FA，重置会同时撤销该账号的应用密码。

启用 2FA 后，第三方 IMAP/POP3/SMTP 客户端不能继续使用网页登录密码。用户需在“个人设置 → 安全 → 第三方客户端应用密码”按邮箱生成密码，生成前必须再次输入当前 TOTP 或恢复码；明文只显示一次，重新生成或撤销会立即使旧密码失效。

### 第三方邮件客户端

客户端用户名必须填写完整邮箱地址，收件与发件服务器都使用同一用户名和密码：

| 协议 | 服务器 | 端口 | 加密 | 鉴权 |
| --- | --- | --- | --- | --- |
| IMAP | 邮件公网主机名 | 993 | SSL/TLS | 邮箱密码或应用密码 |
| POP3 | 邮件公网主机名 | 995 | SSL/TLS | 邮箱密码或应用密码 |
| SMTP | 邮件公网主机名 | 465 | SSL/TLS | PLAIN 或 LOGIN |
| SMTP Submission | 邮件公网主机名 | 587 | STARTTLS（必须启用） | PLAIN 或 LOGIN |

“个人设置 → 通知与客户端”会显示选中邮箱最近 90 天、最多 100 条 IMAP/POP3/SMTP 鉴权结果，包括时间、来源 IP、协议、成功状态和客户端标识。记录只对邮箱所属用户开放；页面每 30 秒自动刷新。升级前的连接不会补录。

该页面同时以桌面表格或移动端卡片显示 IMAP 993、POP3 995、SMTP 465 和 Submission 587 参数；服务器、端口和完整邮箱用户名可分别复制，避免复制到多余标签或空格。

### 反馈工单数据

用户反馈、管理员回复、状态和独立限流记录保存在同一个 SQLite 数据库中，因此包含在 `imyemail backup` 和完整 `data` 目录备份中。删除工单会永久删除该工单及全部对话，但不删除用户账号、邮箱、Maildir 或附件；关闭只禁止双方继续回复，可由具备管理权限的管理员重新标记为处理中。

镜像回滚不会回退 SQLite。若从 `v1.3.22` 回滚到更早版本，新表会保留但旧程序不会读取；再次升级后工单仍可使用。若业务要求连同工单数据回到旧时间点，必须按“仅恢复 SQLite”流程整体恢复数据库，并接受其他数据库业务数据也会一并回退。

排错时先在该页面判断是收件协议还是 SMTP 鉴权失败，再检查容器日志和 TLS 能力：

```bash
sudo imyemail logs --tail 300 --no-follow
openssl s_client -connect mail.example.com:465 -crlf -quiet
# 连接后输入 EHLO test.example；响应应包含 AUTH PLAIN LOGIN
openssl s_client -connect mail.example.com:587 -starttls smtp -crlf -quiet
openssl s_client -connect mail.example.com:993 -crlf -quiet
openssl s_client -connect mail.example.com:995 -crlf -quiet
```

不要把密码放进命令行参数或公开日志。若 2FA 已启用，网页登录密码被协议服务拒绝是预期行为，必须使用当前邮箱的应用密码。

### 全域公告

具备系统设置修改权限的管理员可在“管理后台 → 系统设置 → 全域公告”发布普通、重要或紧急公告。新公告会自动替换当前公告；下线后前台不再展示。公告按纯文本渲染，不支持 HTML，以避免脚本注入。

建议在每次更新后运行：

```bash
sudo imyemail doctor
sudo imyemail status
```

`doctor` 检查 Docker、Compose、目录、健康端点、`.env` 权限、默认管理员密码和内部更新令牌。若 Web TLS 由可信反向代理终止，HTTP 公网 URL 提示可结合实际拓扑判断。

## 卸载与永久清除

默认卸载只移除容器和管理命令，保留 `/opt/imyemail` 中的配置、数据库、邮件、附件、DKIM 私钥和备份：

```bash
sudo imyemail uninstall
```

需要保留管理命令时：

```bash
sudo imyemail uninstall --keep-command
```

永久清除会删除整个安装目录，且不可恢复：

```bash
sudo imyemail uninstall --purge
```

交互确认必须输入 `DELETE`。自动化可使用 `--purge --yes`，但仅应在已核对 `IMYEMAIL_INSTALL_DIR` 且备份已复制到该目录之外时使用。管理器会校验绝对路径、拒绝宽泛路径和符号链接，并要求安装目录内存在有效的 `.imyemail-managed` 标记。

## 源码构建管理器

```bash
cd apps/manager
cargo +1.100.1 fmt --check
cargo +1.100.1 clippy --locked --all-targets --all-features -- -D warnings
cargo +1.100.1 test --locked
cargo +1.100.1 build --release --locked
```

本地构建产物位于 `apps/manager/target/release/imyemail`。正式 Release 由 GitHub Actions 分别生成 `imyemail-linux-amd64` 和 `imyemail-linux-arm64` 静态二进制。

## AI 邮件助手

`v1.3.26` 新增此可选功能。进入「后台 → 系统设置 → AI 邮件助手」，选择服务商预设或自定义服务商，填写 API 协议、包含版本路径的公网 HTTPS Base URL、API KEY 和账户可用模型。支持 OpenAI Chat Completions / Responses、Anthropic Messages、Gemini GenerateContent；系统按协议追加操作路径。完整预设、兼容范围与真实测试命令见 [AI 服务商接入](AI-PROVIDERS.md)。v1.3.27 可直接获取模型并测试当前表单，无需先保存：列表可选，也可手动填写模型。测试成功后保存并启用，再验证写信、总结和回复。支持根地址、版本路径和完整协议接口地址；错误提示区分网络、KEY、余额/配额、路径/协议。测试可能产生少量费用，不读取邮件。

`cf-cloud` 也可从右上角「扩展 → AI 助手设置」打开同一份站点配置。拥有设置查看权限时可以查看，测试、获取模型及保存需要设置修改权限。使用预设时，可在「连接选项」中调整协议和地址。清除密钥时，保存会同时停用站点 AI 服务。

KEY 留空表示保留旧值；更换 URL 或协议时需重新填写或清除 KEY。要删除凭据，关闭功能并勾选「清除已保存的 KEY」后保存。关闭后新的生成请求立即被拒绝，已开始的调用可能继续完成；取消弹窗会中止浏览器请求及服务端上下文，但不能保证服务商取消计费。服务商错误和超时不会自动重试。

启用前确认服务商计费、区域、数据保留与训练政策。用户主动生成时会提交写作指令、当前草稿正文，或正在阅读的主题/正文。附件和独立收件人字段不提交，但正文、签名与引用可能已经含有私人信息。不要用真实私人邮件测试未经确认的服务商。

配置写入 SQLite `system_settings` 中的 `aiSettings`，不新增环境变量、端口或数据表；KEY 和现有 SMTP 凭据一样是数据库中的明文机密。整体备份与 SQLite 备份会包含 KEY，应限制访问并按现有机密备份流程保护，禁止直接打印该记录排错。若备份泄露，应在服务商处撤销 KEY 并重新配置。

权限：配置读取/修改使用现有 `admin.settings.view` / `admin.settings.update`；连接测试需要 `admin.settings.update`（可能计费），写信与回复需要发送权限，阅读辅助需要读取权限及邮件归属。限流是每 Go API 进程内存状态，每账号每分钟 10 次、每进程并发 4 次，重启会重置；多实例部署需在网关增加共享限流和服务商费用额度。

回滚：先关闭 AI 并按需清除 KEY，再切回原镜像。旧版忽略新增设置键，无表迁移及邮件数据回滚需求；用户已采用的正文属于普通草稿，仍可编辑发送。再次升级时若未清除配置，原设置会恢复。正式发布前仍需核验版本固定前端资源和完整发布矩阵。

AI 设置修复回滚（v1.3.27 → v1.3.26）：无数据库迁移，邮件与凭据记录保持兼容。旧版只支持包含版本路径的 Base URL，回滚前应把根地址或完整接口地址改回对应版本路径，并重新填写 KEY 保存；回滚后模型获取按钮不可用，连接测试恢复只测试已保存配置。SQLite 和 Maildir 仍需独立备份。
