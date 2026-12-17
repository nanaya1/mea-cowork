---
name: issue-reporter
description: 只在用户明确要求提交 GitHub Issue、GitHub Bug Report 或 GitHub Feature Request 时使用。用户只说“提交问题”“提交反馈”“上报 bug”“这是个 bug”或描述功能建议但未点名 GitHub 时不得触发，必须改用 meacowork-studio-feedback 准备反馈草稿。
---

# Issue Reporter

## 触发边界

只有用户明确要求提交到 GitHub，才能继续本流程。不得从“提交问题”“反馈”“bug”或“功能建议”推断 GitHub；未明确点名 GitHub 时立即转交 `meacowork-studio-feedback`，不得运行 `gh auth status`、搜索仓库或发起任何 GitHub 操作。

## 选择目标仓库

单条和批量反馈都必须由用户在本次请求中明确指定唯一的 GitHub 仓库（`OWNER/REPO` 或对应的 github.com 仓库链接）。未指定仓库或目标不明确时，仅本地存档，不得运行 `gh auth status`、查重或提交。不得从当前目录、Git remote、历史记录或默认配置推断仓库。

将用户指定的仓库解析为 `OWNER/REPO`，校验所有者和仓库名后作为单个参数传入下方命令。不得直接拼接用户原文。仅在目标明确后运行 `gh auth status`。未登录或无权限时转入本地模式，不得切换到其他仓库。

## GitHub 模式

1. Bug 收集描述、复现步骤、期望、平台和版本。功能建议收集使用场景、需求和期望效果。先脱敏，再提取查重关键词。
2. 使用 `gh search issues "关键词" --repo "OWNER/REPO" --state open --limit 5` 查重。如有相似问题，先向用户展示链接。查重失败时仅本地存档。
3. 如目标仓库有对应的 Issue 模板，按模板整理。预览目标仓库、标题和正文，用户确认后才可执行 `gh issue create --repo "OWNER/REPO" --title "标题" --body-file "脱敏草稿路径"`。仓库变更后重新查重和确认。
4. 成功后告知 Issue 链接，更新对应的本地记录。提交失败时保留待提交状态。

## 本地模式

Bug 存 `.meacowork-assistant/bug-reports.md`，Feature 存 `.meacowork-assistant/feature-requests.md`：
```markdown
### [Bug/Feature]: [标题]
- **日期**: YYYY-MM-DD | **平台**: OS | **版本**: vX.X.X
- **描述**: ... | **复现步骤**: 1... 2... | **期望**: ...
- **状态**: 待提交
---
```

存档后告知用户文件的本地路径，并说明反馈尚未提交。用户可将文件内容提交到自己指定的 GitHub 仓库。

**批量提交**: 仅处理待提交记录。未指定仓库时保持本地待提交状态。指定后按上述流程逐条查重、预览和确认，仅将成功的记录标记为「已提交」并附上完整 Issue 链接。

## 注意

- 提交前必须用户确认
- 脱敏日志中 token/key
- Redux/IndexedDB schema 变更标记 Blocked: v2
