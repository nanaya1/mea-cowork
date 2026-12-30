# 雪浪工匠客户端统计前后端支持对照表

一期目标是客户端向 cowork-server 发送装机、使用时长和登录失败原始事件。本文按当前两个代码仓库的实际状态整理，不代表客户端已经完成接入。

## 1. 总体结论

| 能力 | 服务端当前状态 | 客户端当前状态 | 结论 |
| --- | --- | --- | --- |
| 统一上报接口 | 已实现 `POST /api/v1/client/event/report` | 尚未调用 | 需要客户端接入 |
| 原始事件表 | 已有 `tb_client_event` | — | 服务端已具备 |
| `APP_STARTED` | 协议、校验、入库和查询已实现 | 尚未生成和发送 | 需要客户端接入 |
| `APP_USAGE_SUMMARY` | 协议、校验、入库和聚合已实现 | 尚未生成和发送 | 需要客户端接入 |
| `AUTH_PROCESSING_FAILED` | 协议、匿名校验、入库和查询已实现 | 尚未生成和发送 | 需要客户端接入 |
| 启动环境快照 | 仅允许 `APP_STARTED` 携带 `clientInfo`、`systemInfo` | 尚未采集 | 需要客户端接入 |
| `runId` 关联 | 已按 `installationId + runId` 关联启动环境 | 尚未生成 | 需要客户端接入 |
| OAuth `AUTH_CONTEXT` | 已解析请求，但当前返回 `bound=false`，不落库 | 尚未发送 | 需要服务端接通关联逻辑和客户端接入 |
| 登录成功、注册结果 | 继续使用现有认证、登录日志和审计 | 不重复上报成功事件 | 已有服务端能力 |
| 管理端查询 | overview、page、detail 已实现 | — | 已超出“只采集”范围，可暂不开放 |
| 采集开关 | 已实现，默认关闭 | 尚未读取或适配 | 需要部署配置和客户端策略配合 |

## 2. 服务端已支持的内容

| 服务端内容 | 代码或配置位置 | 当前行为 |
| --- | --- | --- |
| 接收接口 | `src/main/java/com/xuelangyun/cowork/client/event/ClientEventController.java` | 接收批量事件，最大 64 KiB，部署限流 |
| 协议校验 | `src/main/java/com/xuelangyun/cowork/client/event/ClientEventProtocol.java` | 校验 UUID、时间、事件枚举、环境字段和事件属性 |
| 业务写入 | `src/main/java/com/xuelangyun/cowork/client/event/ClientEventService.java` | 匿名或实名写入，登录失败事件强制匿名 |
| 幂等写入 | `src/main/java/com/xuelangyun/cowork/client/event/ClientEventStore.java` | 按 `eventId` 去重，检测冲突和重复 |
| 原始表 | `sql/init/init.sql`、`sql/upgrade/init_update.sql` | 创建 `tb_client_event` 及索引 |
| 协议事件 | `ClientEventProtocol.java` | `APP_STARTED`、`APP_USAGE_SUMMARY`、`AUTH_PROCESSING_FAILED` |
| 启动环境关联 | `ClientEventStore.java` | 其他事件通过 `installation_id + run_id` 关联启动事件 |
| 统计查询 | `ClientEventAdminController.java`、`ClientEventService.java` | 已提供概览、分页和详情接口 |
| 采集开关 | `DesktopProperties`、`ClientEventController.java` | `cowork.desktop.event-report-enabled` 或环境变量开启，默认关闭 |
| 服务端接口说明 | `docs/client-event-api.md` | 已记录字段、事件、响应和部署要求 |
| 集成测试 | `src/test/java/com/xuelangyun/cowork/client/event/ClientEventIntegrationTest.java` | 已覆盖协议、匿名、实名、去重和查询场景 |

## 3. 服务端仍需开发或确认的内容

| 内容 | 当前状态 | 需要完成 |
| --- | --- | --- |
| 数据库迁移 | SQL 已存在 | 在目标环境执行增量 SQL，核对表和索引 |
| 采集开关 | 代码已支持，默认关闭 | 确认部署环境变量和采集地址 |
| OAuth `AUTH_CONTEXT` 绑定 | 当前 `bound=false`，不落库 | 将 `clientId + codeChallenge` 与 OAuth 授权事务建立短期关联 |
| 个人版 OAuth 关联 | 未接通 | 对接 `/oauth2/authorize`、`/oauth2/token` 流程 |
| 企业版 SSO 关联 | 未接通 | 确认 `/authorize`、`/api/token` 对应认证服务是否支持同样关联 |
| 注册行为关联 | 未接通 | 确认浏览器注册完成后是否能回传授权事务关联 |
| IP 地域和运营商 | 登录日志已有 IP、User-Agent | 如需地域分析，补充可信代理和 IP 解析配置 |
| 管理查询范围 | 已实现 | 若一期只做采集，可暂不开放页面和查询权限 |

## 4. 客户端需要修改的具体文件

### 4.1 必须新增的文件

| 文件 | 作用 |
| --- | --- |
| `src/main/services/clientAnalytics/ClientAnalyticsService.ts` | 统一生命周期入口，生成并发送三类事件 |
| `src/main/services/clientAnalytics/ClientContext.ts` | 采集版本、系统、CPU、内存、屏幕和语言 |
| `src/main/services/clientAnalytics/InstallationIdentity.ts` | 生成并持久化 `installationId` |
| `src/main/services/clientAnalytics/RunState.ts` | 生成 `runId`，保存运行和时长快照 |
| `src/main/services/clientAnalytics/EventQueue.ts` | 本地持久化、身份隔离、异常恢复 |
| `src/main/services/clientAnalytics/EventReporter.ts` | 批量请求、重试、离线补报和响应确认 |
| `src/main/services/clientAnalytics/types.ts` | 请求、事件、枚举和属性类型 |
| `src/main/services/clientAnalytics/__tests__/...` | 协议校验、计时、重试和身份隔离测试 |

### 4.2 需要修改的现有文件

| 文件 | 修改内容 |
| --- | --- |
| `src/main/core/application/serviceRegistry.ts` | 注册 `ClientAnalyticsService` |
| `src/main/main.ts` | 初始化统计服务，记录每次主进程启动 |
| `src/main/services/AnalyticsService.ts` | 保持原有上游统计关闭，不复用其 Token 统计接口 |
| `src/main/enterprise/personalAccountOAuth.ts` | 接入 `AUTH_CONTEXT`，并在授权失败分支发送失败事件 |
| `src/main/enterprise/OrgAuthManager.ts` | 接入企业 SSO 的 `AUTH_CONTEXT` 和失败阶段映射 |
| `src/main/enterprise/personalAccountRuntime.ts` | 账号登录、退出和会话切换时结算使用时长 |
| `src/main/ipc/handlers/enterprise.ts` | 如需接收渲染层交互信号，增加受控 IPC |
| `src/main/services/MainWindowService.ts` 或 `WindowManager` 所属生命周期文件 | 监听窗口创建、销毁、前台和后台状态 |
| `src/main/utils/systemInfo.ts` | 复用版本、平台、架构和语言能力 |
| `src/main/utils/system.ts` | 复用 CPU 信息，增加 `os.totalmem()` 的 MiB 采集 |
| `src/main/services/screenshot/ScreenshotOverlayService.ts` 或统一屏幕工具 | 复用 `screen` API 获取分辨率和缩放比例 |
| `src/main/services/VersionService.ts` | 复用版本历史判断升级前版本 |
| `src/shared/ipc/schemas/...` | 需要渲染进程通知主动交互时增加白名单 IPC schema |

## 5. 客户端事件与接入文件对照

| 事件 | 触发逻辑 | 客户端接入文件 | 服务端处理 |
| --- | --- | --- | --- |
| `APP_STARTED` | 主进程每次启动一次，携带完整环境快照 | `main.ts`、`ClientAnalyticsService.ts`、`ClientContext.ts`、`VersionService.ts` | 校验并写入启动环境 |
| `APP_USAGE_SUMMARY` | 正常退出、登录切换、退出账号、跨日时按本次运行分段结算 | `ClientAnalyticsService.ts`、`RunState.ts`、`MainWindowService.ts`、`personalAccountRuntime.ts` | 写入时长和 `hasInteraction` |
| `AUTH_PROCESSING_FAILED` | 每次主动 OAuth 客户端流程失败独立上报 | `personalAccountOAuth.ts`、`OrgAuthManager.ts` | 仅接受匿名批次，写入失败阶段和错误码 |
| `AUTH_CONTEXT` | OAuth 打开浏览器前发送，必要时补充启动环境 | `personalAccountOAuth.ts`、`OrgAuthManager.ts`、`EventReporter.ts` | 当前只返回 `bound=false`，接通后关联 OAuth 事务 |

## 6. 重要约束

- 只发送三个事件，`APP_ACTIVE` 和 `CORE_ACTION_SUCCEEDED` 已取消。
- 完整 `clientInfo` 和 `systemInfo` 只随 `APP_STARTED` 发送。
- 其他事件通过 `installationId + runId` 关联启动快照。
- 同一运行可以产生多条 `APP_USAGE_SUMMARY`，不能只按 `runId` 去重。
- `AUTH_PROCESSING_FAILED` 每次失败独立生成 `eventId`，重试复用原 ID。
- 失败事件不携带认证凭证，服务端不关联用户。
- `installationId` 读取或保存失败时不能临时生成新 ID。
- 采集关闭时停止计时、清理待发队列和未结算快照。
- 客户端不发送密码、Token、授权码、对话内容、文件内容、MAC 地址或硬件序列号。

## 7. 联调顺序

1. 服务端执行 `tb_client_event` 迁移并确认采集开关。
2. 客户端先接入匿名 `APP_STARTED`。
3. 联调 `APP_USAGE_SUMMARY`、异常恢复和按次去重。
4. 联调匿名 `AUTH_PROCESSING_FAILED`。
5. 联调带认证凭证的实名事件。
6. 最后联调 `AUTH_CONTEXT` 与个人版、企业版 OAuth 授权事务关联。
7. 用服务端现有集成测试和客户端出站请求测试核对事件数量、字段和身份归属。

## 8. 当前阻塞项

服务端主体事件协议已可联调，但 `AUTH_CONTEXT` 尚未真正绑定 OAuth 授权事务。个人版和企业版 OAuth 认证服务是否都能接收并保存客户端上下文，需要认证服务端确认后才能完成登录注册关联。
