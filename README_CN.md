<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/wordmark-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/wordmark-light.svg">
  <img alt="Perks Reminder" src="docs/assets/wordmark-light.svg" width="304">
</picture>

**让你的 AI 记住每一项信用卡报销与福利——无需绑定任何银行账号。**

[![npm](https://img.shields.io/npm/v/perks-reminder?style=flat-square&label=npm&labelColor=0F172A&color=0F766E)](https://www.npmjs.com/package/perks-reminder)
[![catalog](https://img.shields.io/badge/catalog-120%20cards%20%C2%B7%20381%20credits-0F766E?style=flat-square&labelColor=0F172A)](packages/core/README.md)
[![license](https://img.shields.io/badge/license-AGPL--3.0%20%2F%20MIT%20skill-0F766E?style=flat-square&labelColor=0F172A)](LICENSE)

[English](README.md) · [官方网站](https://www.perks-reminder.com/) · [Remote MCP](https://www.perks-reminder.com/mcp) · [Agent Skill](skills/perks-reminder/SKILL.md) · [llms.txt](llms.txt)

[里程与积分](https://www.perks-reminder.com/loyalty) 按计划记录可用余额、共享池和到期批次。可手填，也可用 [Skill](skills/perks-reminder/SKILL.md) 配合远程 OAuth 权限 `loyalty:read` 和可选的 `loyalty:write`。助手只提交草稿，由你确认。数据独立于本地卡片账本。

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/perk-recall-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/perk-recall-light.svg">
  <img alt="Perks Reminder 示例 3 卡钱包福利到期追踪演示" src="docs/assets/perk-recall-light.svg" width="100%">
</picture>

<details>
<summary>查看本地 CLI 与云端 Agent 录屏演示</summary>

![Perks Reminder 本地 CLI 演示——添加卡片、对账报销、检查安全入账截止日并一键撤销](docs/media/local-cli-demo.gif)

![ChatGPT Dot 免登录运行 Perks Reminder CLI 示例钱包](docs/media/chatgpt-dot-demo.gif)

[查看 10 秒 CLI 演示](https://raw.githubusercontent.com/lifan-builds/perks-reminder/main/docs/media/perks-reminder-demo-10s.gif)
</details>

## 为什么选择 Perks Reminder

- **原生 AI 记忆，而非又一张需要手动维护的表格。** 用简写告诉 AI 你持有哪些卡，粘贴 CSV/PDF 账单自动对账，或随时询问本月即将过期的报销额度。每次写入均幂等并保留快照，支持一键撤销（`undo_audit_entry`）。
- **零银行登录。** 无需 Plaid，无需银行账号密码。默认完全离线写入本地 `~/.perks-reminder/ledger.json`，也可按需通过 OAuth 2.1 PKCE 同步至 [Perks Reminder Web](https://www.perks-reminder.com)。
- **内置 120 张美卡、381 项报销福利与 44 份实操指南。** 精确计算自然年、开卡周年、半年、季度、月度及 48 个月周期，自动计算安全刷卡截止日（默认提前 4 天、慢入账商户提前 7 天），并支持导出 `.ics` 日历提醒。

## 10 秒快速接入

在本地编程与桌面 Agent 中直接接入离线 stdio MCP 服务（npm 包名 `perks-reminder`）：

```bash
claude mcp add perks-reminder -- npx -y perks-reminder mcp                  # Claude Code
codex mcp add perks-reminder -- npx -y perks-reminder mcp                   # OpenAI Codex CLI
gemini mcp add -s user perks-reminder npx -- -y perks-reminder mcp          # Gemini CLI（本地离线）
gemini mcp add --transport http -s user perks-reminder https://www.perks-reminder.com/mcp # Gemini CLI（云端同步）
```

或者将以下单条提示词粘贴到 **Meta Muse、ChatGPT、Claude、Codex、Gemini、Cursor、Antigravity 或 OpenClaw**（完整指南见 [`/onboarding.md`](https://www.perks-reminder.com/onboarding.md)）：

```text
请按照 https://www.perks-reminder.com/onboarding.md 为我配置 Perks Reminder。优先通过 OAuth 2.1 连接 https://www.perks-reminder.com/mcp（或在本地终端使用 `npx -y perks-reminder`，切勿索要银行登录密码）。连接后先调用 get_wallet_summary；如果钱包为空，请询问我的持卡与报销进度，并用一次 ingest_benefit_status 批量录入。
```

<details>
<summary>通用 <code>mcpServers</code> JSON、云端 Agent（Remote MCP / OpenAPI）与本地 ↔ 云端同步</summary>

```json
{
  "mcpServers": {
    "perks-reminder": {
      "command": "npx",
      "args": ["-y", "perks-reminder", "mcp"],
      "env": { "PERKS_REMINDER_LEDGER": "~/.perks-reminder/ledger.json" }
    }
  }
}
```

**云端个人 Agent：** 在 **Meta Muse**、**ChatGPT Web / Claude.ai**（*设置 → Connectors*）或 **Gemini Web**（*Settings → Connected Apps → Custom apps*）中添加 `https://www.perks-reminder.com/mcp`（Streamable HTTP MCP，自动发现 OAuth 2.1 PKCE）。仅支持 REST 的连接器（如 ChatGPT Actions）可使用 [`https://www.perks-reminder.com/openapi.json`](https://www.perks-reminder.com/openapi.json) 搭配 OAuth 2.1 或 [`/settings/agents`](https://www.perks-reminder.com/settings/agents) 中的 PAT。

**可选本地 ↔ 云端同步：** 运行 `npx -y perks-reminder auth login`，随后用 `pull` / `push` 无损合并 `ledger.json` v2.0。搭配 [skills/perks-reminder/SKILL.md](skills/perks-reminder/SKILL.md) 可获得单次调用最佳实践与周期到期巡检流程。
</details>

## 系统架构

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/architecture-light.svg">
  <img alt="Perks Reminder 架构图：AI Agents、@perks-reminder/core 核心引擎、本地 stdio MCP 与 Web 界面" src="docs/assets/architecture-light.svg" width="100%">
</picture>

## 16 个确定性 MCP 工具与 CLI

**本地 MCP**（`npx -y perks-reminder mcp`）与**云端 Remote MCP**（`https://www.perks-reminder.com/mcp`）共用 [`@perks-reminder/core`](https://www.npmjs.com/package/@perks-reminder/core) 定义的同一套 16 工具契约（完整 Schema 与结构化错误码见 [tool-cheatsheet.md](skills/perks-reminder/references/tool-cheatsheet.md)）：

- **查询类：** `list_catalog`、`get_benefit_guide`、`get_wallet_summary`、`recommend_best_card`、`export_expiring_ics`
- **写入类：** `add_cards`、`update_card`、`delete_card`、`set_benefit_usage`、`batch_set_benefit_usage`、`set_tracking_mode`、`manage_custom_benefit`、`ingest_benefit_status`、`reconcile_statement_lines`、`undo_audit_entry`
- **反馈类：** `report_issue`（经用户确认、零 PII 的缺陷或发卡行变动反馈）

<details>
<summary>完整 CLI 命令、<code>@perks-reminder/core</code> SDK 与本地开发</summary>

```bash
npx -y perks-reminder status [--expiring-days N] [--player P] [--json]       # 查看钱包年费 ROI 与到期福利
npx -y perks-reminder add "plat x2, csr, aspire" [--player P] [--last4 1234] # 用简写批量加卡
npx -y perks-reminder use <card> <benefit> --amount 50 | --complete          # 登记福利使用进度
npx -y perks-reminder reconcile statement.pdf [--preview] [--player P]       # 解析并核对 CSV/TSV/PDF 账单
npx -y perks-reminder ics [--days 45] [--out perks.ics]                      # 导出带安全缓冲期的 .ics 日历
npx -y perks-reminder undo [<auditId> | --list [N]]                          # 查看审计记录或撤销写入
npx -y perks-reminder auth login | pull | push | export | import | catalog refresh | config | update
```

**直接嵌入核心引擎：** `npm install @perks-reminder/core`，详见 [packages/core/README.md](packages/core/README.md)。
**本地开发与校验：** `npm install && npm run build && npm run typecheck && npm test && npm run catalog:freshness && npm run check:legal`。
</details>

## 许可证与商标

- **核心引擎、本地 MCP/CLI 与卡库（`packages/`、`scripts/`）：** 采用 [AGPL-3.0-only](LICENSE) 许可，附带 [ATTRIBUTION.md](ATTRIBUTION.md) 与 [NOTICE](NOTICE) 中的第 7 条署名与非背书条款。个人本地运行无开源传染义务；面向他人提供网络托管服务将触发 AGPL-3.0 第 13 条。
- **Agent Skill（`skills/perks-reminder/`）：** 采用 [MIT License](skills/perks-reminder/LICENSE)。托管 Web 服务（`www.perks-reminder.com`）与品牌标识归 `lifan-builds` 专有，详见 [TRADEMARKS.md](TRADEMARKS.md)。
- **署名与贡献：** Fork 与再分发须保留 `Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)`。欢迎按照 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CLA.md](CLA.md) 提交卡库更新 PR。
