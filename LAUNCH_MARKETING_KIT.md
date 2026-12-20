# CostOpsLab「去人机味」真实推广参考库与 30/45 天复盘止损表

> 核心原则：**像一个解决过同类账单坑的独立工程师一样说话**。
> - 绝不使用 AI 营销腔（禁用 *Stop guessing / Battle-tested / Zero-fluff / Game-changer / Everything you need*）；
> - 遵守 **80/20 铁律**：前 80% 先帮对方把问题或账单算清楚，后 20% 顺手给免费开源仓或免费计算器，**评论区绝不提 \$19/\$29/\$49 付费包**；
> - 主动说清边界与局限（例如：“只算公开标价，没含企业折扣；如果每月不到 1,000 次直接用 Make 免费版更省事”），真诚克制比硬推转化高得多。

---

## 一、高杠杆真实互动场景（每周最多顺手回 1–2 条，不做也不影响全自动运转）

### 场景 1：Reddit (`r/n8n`、`r/selfhosted`) 有人问「每月 N 万次自动化，从 Zapier/Make 迁自建 n8n 值不值？」
> **做法**：先按对方帖子里的真实次数与步数帮他口算一遍，顺带提醒 SQLite 换 Postgres + execution pruning 坑，末尾轻提带参数的计算器链接。

```text
Depends mostly on your average steps per workflow. At [X]k runs/month with ~[Y] steps, Zapier bills per action task so you're looking at roughly $[Z]/mo, whereas Make bills per credit/module.

If you're comfortable managing a small $6/mo 2vCPU VPS, self-hosted n8n handles that volume fine — just swap the default SQLite for PostgreSQL and turn on execution data pruning so the disk doesn't fill up over a few months. (If you're under ~1,000 runs/mo though, Make's starter plan is honestly simpler than maintaining a server.)

I threw the Zapier/Make/n8n tier math into a static page when I was sizing my own setup, pre-filled with your numbers here if you want to tweak step count:
https://costopslab.com/calculators/automation-cost/?runs=[X000]&steps=[Y]
(Runs client-side, no login. Let me know if any Zapier/Make tier looks outdated.)
```

### 场景 2：有人在 `r/n8n` / n8n 社区问「Docker Compose + Caddy 自动 HTTPS 怎么配不踩坑？」
> **做法**：先直接指出最常踩的 2 个配置点（`WEBHOOK_URL` 必须带 `https://`、`N8N_PROXY_HOPS=1`），再顺带给 MIT 免费仓库。

```text
The two gotchas that usually trip people up with n8n behind Caddy are forgetting `WEBHOOK_URL=https://your-domain` and leaving out `N8N_PROXY_HOPS=1` (which breaks OAuth callbacks and webhook signatures).

If you want a clean starting point without SQLite, I put a minimal MIT-licensed `docker-compose.yml` (n8n + Postgres 16 + Caddy 2 auto-TLS) on GitHub here:
https://github.com/leozhou8966-tech/n8n-docker-caddy-starter

Happy to take a PR if any Caddy header or Postgres flag needs tweaking.
```

### 场景 3：OpenAI / Anthropic / Google / DeepSeek 突然发新模型或大降价当天
> **阵地**：`r/LocalLLaMA`、`r/OpenAI`、`r/ClaudeAI`、Hacker News（如有账号）。
> **做法**：跑完当天 `llm-api-pricing-live` 的 `CHANGELOG.md` 后，直接给一段实测工作负载结论 + 原始 CSV 直链。

```text
Ran the new [Model Name] list pricing against a typical 5k reqs/day workload (2k input, 600 output, 40% prompt cache hit): input dropped noticeably, though output tokens still drive most of the monthly bill (~$[X]/mo vs ~$[Y]/mo before).

I maintain a plain daily-synced CSV/JSON table from OpenRouter's public API on GitHub if anyone needs to diff rates in a script or spreadsheet:
https://github.com/leozhou8966-tech/llm-api-pricing-live

Caveat: tracks public API list prices only (no enterprise committed-use discounts). Ping me if any rate looks stale.
```

### 场景 4：Product Hunt（一次性提交，可留到有空时再发）
- **Tagline**：`Live LLM API (470+ models) & Zapier/Make/n8n cost calculators`
- **Maker First Comment（真实克制版）**：
  ```text
  Hey PH — I built CostOpsLab because every "LLM pricing" and "Zapier vs Make vs n8n" blog post I bookmarked went out of date within a month.

  It's a small static site rebuilt daily via GitHub Actions from OpenRouter's public API and npm's MCP registry. You can drag sliders, copy a shareable link with your exact workload numbers, or export a CSV for a team budget doc. Zero login walls, zero tracking cookies.

  The raw daily CSV/JSON and a lite n8n Docker + Caddy starter are open-sourced under MIT on GitHub. Would appreciate any feedback on missing billing quirks or models that look off!
  ```

---

## 二、反封号与养号 3 条铁律
1. **Reddit 1:5 比例**：每发 1 条带自己链接的回复，平时至少参与 4–5 条完全不带链接的纯讨论/点赞；
2. **绝不跨版群发同一链接**：不同社区只发与该社区直接相关的免费资源；
3. **禁止自买自退刷单**：绝不用自己的信用卡/PayPal 去 Creem 或 Gumroad 刷单测提现（MoR 和 PayPal 对自买自卖零容忍）。

---

## 三、30 天复盘 & 45 天止损决策表（严格执行封板纪律）

> **即日起至第 30 天（2027-01-20）：严禁盲目堆新页面或重开发，专心让自动化跑满真实周期。**

| 节点 | 复盘要看哪 4 个数据 | 决策动作 |
| :--- | :--- | :--- |
| **第 7 天** | ① Cloudflare Web Analytics 访问量；② GSC & Bing 收录页数；③ n8n 模板 #1 审核状态（过审立刻交 #2、#3）；④ `llm-api-pricing-live` GitHub 流量/Star | 只补传 n8n 模板 #2/#3，**不改站内代码** |
| **第 30 天** | ① GSC 展示最高但点击率低的 Top 10 词；② Cloudflare 流量最高的 3 个页面；③ Creem/Gumroad/Hostinger/ElevenLabs 真实成交与点击；④ 飞书哨兵运行是否 0 故障 | **只优化已有曝光的 Top 10 页面**，合并/清理 0 曝光低质页，给转化最好的计算器补接 1–2 个高客单联盟（如 DigitalOcean / Vapi） |
| **第 45 天（止损阀门）** | 累计自然流量与真实成交额 | **若已自然出单或稳定接近 ¥50–¥100/天**：进入阶段 C，考虑接 B2B 赞助位或轻订阅告警；<br>**若仍为 0 自然流量且 0 单**：直接**降为纯挂机维护（\$0/月继续放着吃长尾）**，不再投入额外开发精力，转向国内人民币副线或新方向。 |
