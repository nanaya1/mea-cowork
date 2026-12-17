# Agent Note: MCP OAuth 令牌端点支持 HTTP

Status: implemented

[English](2026-12-15-mcp-oauth-http-token-endpoints.md) | 中文

## 问题

`@modelcontextprotocol/client@2.3.0` 会在发送令牌请求前拒绝非本机回环地址的 HTTP OAuth 令牌端点。这会阻止私有网络或旧部署中的 MCP 服务完成 OAuth，即使 MCP 服务端点本身可以访问。

## 决策

项目通过 pnpm patch 修改 `@modelcontextprotocol/client@2.3.0`。补丁允许共用的授权码兑换和令牌刷新请求使用 HTTP 令牌地址。HTTP 令牌请求设置 `redirect: 'error'`，避免凭据随重定向请求转发。请保持 `pnpm-workspace.yaml` 中的补丁声明与 `pnpm-lock.yaml` 中的补丁哈希同步。

升级 MCP 客户端，或合并涉及 OAuth 令牌请求的上游改动时，应检查上游实现，并明确决定重新应用或移除此补丁。不要假定上游版本会保留此行为。

## 考虑过的方案

- 保留上游 HTTPS 限制：不采用，因为它会阻断本次修复所针对的部署。
- 允许 HTTP 请求跟随重定向：不采用，因为 OAuth 请求体可能包含授权码或刷新令牌。
- 维护独立 fork：不采用，因为范围明确的 pnpm patch 更容易审查和更新。

## 影响

OAuth 令牌可能通过未加密的 HTTP 发送，包括发送到内网地址。使用方需要明确选择 HTTP 端点。HTTP 令牌请求若发生重定向会失败，应直接配置最终令牌地址。

## 验证

- 回归 — 用户确认 HTTP MCP OAuth 部署的客户端验证成功。
- 已运行 `pnpm install` 应用 SDK 补丁，锁文件记录了新的补丁哈希。
- 已尝试自动化回归测试，但测试未能在 Agent 执行环境中完成。
