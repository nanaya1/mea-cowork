# Agent Note: Allow HTTP OAuth token endpoints for MCP

Status: implemented

English | [中文](2026-12-15-mcp-oauth-http-token-endpoints.zh.md)

## Problem

`@modelcontextprotocol/client@2.3.0` rejects non-loopback HTTP OAuth token endpoints before sending token requests. This prevents MCP servers on private networks or legacy deployments from completing OAuth, even when their MCP endpoint is otherwise reachable.

## Decision

The project carries a pnpm patch for `@modelcontextprotocol/client@2.3.0`. It allows HTTP token URLs in the shared authorization-code and refresh request path. HTTP token requests use `redirect: 'error'` so credentials are not forwarded through redirects. Keep the patch entry in `pnpm-workspace.yaml` and its hash in `pnpm-lock.yaml synchronized.

When upgrading the MCP client or merging upstream changes that touch OAuth token requests, inspect the upstream implementation and reapply or retire this patch deliberately. Do not assume the upstream package retains this behavior.

## Alternatives considered

- Keep the upstream HTTPS guard: rejected because it blocks the supported deployment that motivated this change.
- Permit HTTP redirects: rejected because OAuth request bodies may contain authorization codes or refresh tokens.
- Maintain a fork: rejected because the focused pnpm patch is smaller to review and update.

## Consequences

OAuth token requests may be sent over unencrypted HTTP, including to private-network endpoints. Operators must choose HTTP endpoints knowingly. Redirects from HTTP token requests fail and require configuring the final token URL directly.

## Verification

- Regression — The user confirmed successful client validation against the HTTP MCP OAuth deployment.
- The patch was applied to the installed SDK by `pnpm install`; the lockfile records the patch hash.
- Automated regression tests were attempted but did not complete in the agent execution environment.
