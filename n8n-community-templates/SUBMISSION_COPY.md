# n8n Creator Portal 模板提交文案（直接复制粘贴）

- **上传文件**：`n8n-community-templates/openrouter-daily-ai-budget-guard.json`
- **Template Title**：
  `Monitor OpenRouter AI API Credits & Alert Automatically on Low Balance`
- **Categories**：`AI`, `IT Ops`, `DevOps`
- **Description（直接复制）**：
  ```markdown
  Prevent silent AI workflow outages and unexpected API overspend. This lightweight workflow checks your live OpenRouter credit balance every 6 hours, stays 100% silent when healthy, and fires a webhook alert (Slack, Discord, Telegram, or Feishu) only when your remaining balance drops below your configured USD threshold.

  ### How it works
  1. **Schedule Trigger** runs every 6 hours.
  2. **HTTP Request** queries the official OpenRouter `/api/v1/credits` endpoint.
  3. **Code Node** calculates `remainingUsd = total_credits - total_usage` and evaluates against `MIN_CREDIT_USD`.
  4. **IF Node** suppresses noise when healthy and triggers an instant webhook alert when low.

  ### Setup Steps
  1. Add environment variables `OPENROUTER_API_KEY`, `ALERT_WEBHOOK_URL`, and optionally `MIN_CREDIT_USD` (defaults to `5`).
  2. Run a manual test to verify your balance readout, then activate the workflow.

  ### Related Free Tools
  - Compare live per-token pricing across 470+ models and simulate monthly API bills at [CostOpsLab](https://costopslab.com/).
  - Calculate Zapier vs Make vs Self-Hosted n8n savings at [CostOpsLab Automation TCO Calculator](https://costopslab.com/calculators/automation-cost/).
  ```
