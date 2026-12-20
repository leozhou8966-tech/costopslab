# CostOpsLab 一次性冷启动首发文案与提交清单

> 严格合规原则：**每个平台只发 1 篇真实、客观、以免费开源工具为核心的干货分享**，绝不刷屏、绝不用自动化外挂发帖。

---

## 1. Hacker News (`Show HN`) — 开发者精准爆发流量最高
- **提交入口**：https://news.ycombinator.com/submit
- **Title**：
  `Show HN: CostOpsLab – Daily-synced LLM API (470+ models) and Zapier/Make/n8n TCO calculators`
- **URL**：`https://costopslab.com/`
- **首条补充评论（发完立刻自己留 1 条诚恳的技术说明）**：
  ```text
  Hi HN! I built CostOpsLab because static "LLM pricing" and "Zapier vs Make vs n8n" blog posts go stale every few weeks whenever model rates drop or automation platforms rename billing units (like Make switching operations to credits).

  How it works under the hood:
  - Runs a zero-server-cost static pipeline on GitHub Actions + Cloudflare Pages.
  - Syncs live token pricing (input, output, prompt cache read) daily from the public OpenRouter API (470+ models) and active MCP packages from the npm registry.
  - Includes a multi-step TCO calculator comparing Zapier tasks, Make credits, n8n Cloud executions, and $6/mo self-hosted n8n VPS bills: https://costopslab.com/calculators/automation-cost/
  - Also open-sourced a clean MIT n8n + Postgres 16 + Caddy auto-HTTPS Docker Compose starter here: https://github.com/leozhou8966-tech/n8n-docker-caddy-starter

  Everything runs client-side with zero tracking cookies. Would love feedback on missing workflow platforms or edge cases in prompt-caching math!
  ```

---

## 2. Product Hunt — 顶级 DR 90 外链 + 首波开发者与独立黑客流量
- **提交入口**：https://www.producthunt.com/posts/new
- **Name**：`CostOpsLab`
- **Tagline (≤60 chars)**：`Live 470+ LLM API & Zapier/Make/n8n cost calculators`
- **URL**：`https://costopslab.com`
- **Topics**：`Developer Tools`, `Artificial Intelligence`, `No-Code`, `SaaS`, `Productivity`
- **Description**：
  `Stop guessing AI API and workflow automation bills. CostOpsLab auto-syncs live token rates across 470+ LLMs (with prompt-caching sliders), benchmarks Zapier vs Make vs Self-Hosted n8n multi-step TCO, tracks 50 top open-source MCP servers, and offers production-ready self-hosting starter kits.`
- **Maker First Comment**：
  `Hey Product Hunt! Every time Anthropic, OpenAI, Google, or DeepSeek drops a new model or cuts API prices, static comparison blogs become outdated overnight. CostOpsLab rebuilds 95+ interactive pricing & TCO pages automatically every day from official public APIs—100% free, fast, and client-side. Try the Zapier vs Make vs n8n break-even calculator to see how much multi-step workflows really cost at scale!`

---

## 3. Reddit (`r/n8n` 或 `r/selfhosted`) — 极高转化，严格遵守社区非硬广规则
- **发帖入口**：https://www.reddit.com/r/n8n/submit
- **Title**：
  `I built a free Zapier vs Make vs Self-Hosted n8n cost calculator + open-sourced a clean Postgres 16 + Caddy Docker starter`
- **Body**：
  ```text
  A lot of people ask when self-hosting n8n actually beats Zapier or Make.com once you account for multi-step workflows (since Zapier charges per task and Make charges per credit/module, whereas n8n bills per execution or flat VPS cost).

  I put together two free resources that might help:
  1. Interactive multi-step TCO calculator (adjust monthly runs + steps per workflow): https://costopslab.com/calculators/automation-cost/
  2. Clean MIT-licensed Docker Compose starter (n8n + PostgreSQL 16 + Caddy auto-HTTPS, no SQLite): https://github.com/leozhou8966-tech/n8n-docker-caddy-starter

  Hope it saves someone a few hours of spreadsheet math and reverse-proxy debugging. Happy to add more platforms or self-hosting tiers if helpful!
  ```

---

## 4. 高权重免费收录目录（一次性提交，换 DR 70–85 永久外链）
1. **AlternativeTo**：https://alternativeto.net/manage-item/add/ （添加 `CostOpsLab`，标为 `Helicone` / `Artificial Analysis` / `CostGoat` 的免费替代工具）
2. **SaaSHub**：https://www.saashub.com/submit （提交 `https://costopslab.com`）
3. **There's An AI For That**：https://theresanaiforthat.com/submit/ （分类：AI Cost Calculator / Developer Tools）
4. **Toolify / Futurepedia**：https://www.futurepedia.io/submit-tool
