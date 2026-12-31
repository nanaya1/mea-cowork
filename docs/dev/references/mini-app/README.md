---
description: Entry point for building a MEA Cowork mini app — what a package is, the host API, and where each rule lives
sources:
  - src/main/features/miniApp
  - src/preload/miniAppBridge.ts
  - src/shared/types/miniAppManifest.ts
---

# Mini App Reference

A **mini app** is a static web app shipped as a `.miniapp` package (a zip with a `manifest.json` at its root). MEA Cowork installs it locally, serves it from `meacowork-miniapp://<appId>/` inside a sandboxed `<webview>`, and exposes host capabilities through `window.meacowork`.

Existing apps can keep using `window.cherry`. Both names share permissions, quotas and event handling.

The desktop app translates legacy installed entry URLs when reading the installation record. The app ID, storage partition, and SDK remain unchanged. Use relative paths for resources within a package.

This is the author-facing contract. It describes what you can call, what is enforced, and what will not work — not how the host implements it.

## Documents

| Document | Read it when |
|---|---|
| [Sandbox](./sandbox.md) | **First.** Your code works in a browser and fails here — `localStorage`, `fetch`, iframes, popups, navigation |
| [Manifest](./manifest.md) | Writing `manifest.json`: every field, id rules, permission declarations, network hosts |
| [Capabilities](./capabilities.md) | Calling `meacowork.*`: signatures, return shapes, errors, quotas and rate limits per method |
| [Lifecycle](./lifecycle.md) | Saving state: the app can be killed at any moment; visibility and locale events; quiesce |
| [Theming](./theming.md) | MEA Cowork theme: `/__meacowork/theme.css`, the CSS variable contract, dark mode, Tailwind |
| [Packaging](./packaging.md) | Shipping: building the archive, install consent, updates, rollback, uninstall |
| [Activity log](./activity-log.md) | Knowing what the user sees: which of your calls are recorded, with what metadata, and for how long |
| [`meacowork.d.ts`](./meacowork.d.ts) | TypeScript declarations for `window.meacowork` — copy into your project |
| [Runtime probes](./probes.md) | Maintaining the host: the measurements behind the sandbox layers and how to rebuild each probe when Electron moves |
| [`examples/capability-tests/`](./examples/capability-tests/manifest.json) | A runnable app that checks every `meacowork.*` method against this reference, permission by permission — zip the directory to install it |

## Minimal app

```
mygame.miniapp (zip)
├── manifest.json
├── index.html
└── icon.png
```

```json
{
  "id": "com.example.mygame",
  "name": { "en": "My Game", "zh": "我的游戏" },
  "description": "A tiny sample game.",
  "version": "1.0.0",
  "entry": "index.html",
  "permissions": ["storage.*"]
}
```

```html
<!doctype html>
<link rel="stylesheet" href="/__meacowork/theme.css" />
<body>
  <script>
    meacowork.storage.get('save').then(({ value }) => {
      const state = value ? JSON.parse(value) : { score: 0 }
      state.score += 1
      return meacowork.storage.set('save', JSON.stringify(state))
    })
  </script>
</body>
```

## Three things to know before writing code

| Rule | Consequence |
|---|---|
| The page is sandboxed with an opaque origin and no network | Web Storage, IndexedDB, cookies and every outbound request are blocked. Persist through `meacowork.storage` / `meacowork.file`; reach the network through `meacowork.network.fetch` |
| Every capability that reaches your data, the network or the user is gated by a manifest declaration | Undeclared methods reject with `PermissionDenied`, and optional permissions can be revoked at any time. Environment reads (`app.*`) and `ai.cancel` are ungated and cannot be declared; `*.usage` and `ai.getCapabilities` ride on their namespace's grant. See [capabilities.md](./capabilities.md) |
| The host never warns before destroying the app | Write state as soon as it changes. `meacowork.storage.set` and `meacowork.file.save` are committed when they resolve |

## Where the truth lives

| Fact | Source |
|---|---|
| Method names and how each is gated | `MINI_APP_METHODS` in `src/shared/types/miniAppManifest.ts` — the manifest schema, the consent card and the runtime gate all read this table |
| The seven error names | `CherryErrorName` in `src/shared/ipc/schemas/miniAppBridge.ts` |
| `meacowork.d.ts` does not drift from the bridge | `src/main/features/miniApp/runtime/__tests__/apiSurface.test.ts` asserts the `.d.ts`, `MINI_APP_METHODS` and the preload expose the same method set and the same error names |

Parameter and return **shapes** are hand-written in `meacowork.d.ts` and `capabilities.md`; only the method set and error set are machine-checked.
