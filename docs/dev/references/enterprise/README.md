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
The connector catalog tracks installed resources even when their local display
names change. Users can enable or disable connectors from the installed list.

See the [enterprise handover](../../../references/enterprise/README.md) for the original integration scope.
