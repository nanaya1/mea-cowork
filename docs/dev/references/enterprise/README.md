---
description: Enterprise account and organization catalog integration
sources:
  - src/main/enterprise/EnterprisePlugin.ts
  - src/main/enterprise/OrgAuthManager.ts
  - src/main/enterprise/OrgSkillCatalog.ts
  - src/main/enterprise/OrgMcpCatalog.ts
  - src/renderer/components/resourceCatalog/catalog/OrgSkillCatalogView.tsx
  - src/renderer/pages/settings/McpSettings/OrgConnectorList.tsx
---

# Enterprise resources

The main process registers `EnterprisePlugin` at the `WhenReady` lifecycle phase.
It coordinates the organization account, skill catalog and MCP connector catalog.
`OrgAuthManager` owns the organization session.

The skills view displays installation status and lets users open installed skills.
Loaded organization skill and connector catalogs survive workspace tab switches:
switching away keeps the data, returning refreshes silently without a blocking
reload, the manual refresh button bypasses the main-process catalog TTL cache,
and signing out or switching accounts clears the catalog.
The connector catalog tracks installed resources even when their local display
names change. Skills and featured connectors share a detail dialog. Users can
connect from the featured card or its dialog and follow browser authorization
when required. Confirming disconnection removes the local connector. The custom
list excludes featured configurations from editing and export.

See the [enterprise handover](../../../references/enterprise/README.md) for the original integration scope.
