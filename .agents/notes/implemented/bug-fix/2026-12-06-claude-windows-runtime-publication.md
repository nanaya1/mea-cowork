# Agent Note: Complete Claude runtime installation when Windows refuses the directory rename

Status: implemented

English | [中文](2026-12-06-claude-windows-runtime-publication.zh.md)

## Problem

The native Claude package downloads and passes its pinned integrity check, but Windows can reject renaming its extracted directory with `EPERM`. The installation stays unavailable and task creation fails. Because runtimes belong to individual account profiles, manually restoring one account does not repair installation for another account after sign-out and sign-in.

## Decision

Keep directory rename as the normal publication path. Only on Windows, recover from `EPERM`, `EACCES`, or `EBUSY` by copying the already verified extracted files with Node's built-in `cp`. Exclude `installed.json` from that copy and publish it last, after checking cancellation. Failed or cancelled copies have no valid installation marker and cannot be executed. Preserve package verification, account isolation, explicit retry, and reuse of successful installations after restart.

## Alternatives considered

- Manually copy the executable into one profile — repairs that profile but leaves new accounts exposed to the same installation failure.
- Share executable storage across accounts — changes storage ownership and is unnecessary for repairing publication.
- Use `fs-extra.move` — its Windows rename retry may wait up to a minute and its copy fallback only handles `EXDEV`; this repair uses the existing verified files without a long rename retry.

## Consequences

The Windows fallback temporarily needs space for both the extracted and copied executable. Other rename errors still fail normally. Installation cleanup remains best effort. This repair does not identify which Windows process caused the rename refusal and does not bypass access control or disable security software.

## Verification

- Regression — `pnpm test:main src/main/ai/runtime/claudeCode/__tests__/ClaudeCodeBinaryService.test.ts`: Windows publication failures recover, partial copies remain unavailable, cancellation prevents publication, and separate account roots and offline re-entry retain the correct executable.
- Electron — the previously failing account installs the real pinned package automatically, reports `ready`, and its `hi` task receives a model response. A subsequent application restart reuses the installation with zero download bytes. Credentials and profile data remain in their existing account scope.
