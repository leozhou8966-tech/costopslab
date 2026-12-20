# CostOpsLab（costopslab.com）全自动海外创收系统 — 30 分钟上线与运营手册

> **核心定位**：一套 100% 合法、零爬虫风险、基础设施月费 \$0、平时零人工干预、仅在 5 类特殊异常时呼叫你拍板的三合一海外自动化资产。

---

## 一、为什么这套方案在 3 条候选路径中最稳健？

我们横向评估了 3 个海外细分赛道，最终选定 **AI & 自动化成本计算器 + 实时开源工具目录 + 生产级自动化模板包（CostOpsLab）**：

| 候选赛道 | 数据源可全自动更新？ | 变现层级 | 合规与封号风险 | 结论 |
| :--- | :--- | :--- | :--- | :--- |
| **1. AI 与自动化成本工具 + 实时目录 + n8n 模板包（本工程）** | **100% 官方公开 JSON API**（OpenRouter 470+ 模型、npm MCP 仓库、n8n 社区模板） | **三层叠加**：\$19–\$49 数字包 + 22%–35% 持续返佣 SaaS 联盟 + 广告 | 极低（纯数学工具 + 开源官方 API + MoR 合规代税） | **最稳健（已完整落地代码）** |
| 2. 跨境电商平台费率/利润表（Amazon/TikTok/Etsy） | 差（平台政策频变且无统一公开 JSON API，需频繁人工维护） | 模板销售 + 财务工具返佣 | 低 | 维护人工偏重，作二期备选 |
| 3. 海外自由职业发票/税务微工具 | 需人工跟进各国税法变动 | 广告 + Wise/Deel 返佣 | 中（涉税务准确度免责要求高，且 SEO 极度红海） | 淘汰 |

### 达标算账（目标：日均 ≥ ¥100 ≈ \$14/天 ≈ \$420/月）
本系统在**同一个域名下打通 3 条并行收入线**，互为流量杠杆、单一渠道波动不影响大盘：
1. **路径 A（数字产品即时现金流）**：\$29 `n8n 生产部署包` + \$19 `AI 成本熔断包` + \$49 `全家桶` → 仅需每月 **10 单** ≈ **\$290/月**（Creem / Lemon Squeezy 全自动发货）。
2. **路径 B（持续分成 SaaS 联盟返佣）**：Make（35% 连续 12 个月）、ElevenLabs（22% 连续 12 个月）、Hetzner/DigitalOcean VPS → 累计 **12–15 个活跃付费推荐** ≈ **\$150–\$250/月**。
3. **路径 C（长尾自然搜索广告）**：每日自动生成/更新的 60+ 跨模型对比页 + 470 模型库 + MCP 目录起量后，接入 AdSense / EthicalAds ≈ **\$50–\$150/月**。

---

## 二、一次性上线清单（仅需人工操作这 5 步，约 30 分钟）

完成下面 5 步后，系统进入 **7×24 全自动驾驶**：

### 第 1 步：准备域名与代码仓库（费用约 ¥75/年）
1. 在 **Cloudflare Registrar** 或 **Porkbun** 注册 **`costopslab.com`**（配置文件已全部预设就绪）。
2. 修改 [`config/site.json`](./config/site.json) 中的 `domain`、`brandName` 和 `contactEmail`。
3. 将本目录推送到你自己的 GitHub 私有或公开仓库：
   ```bash
   git init && git add . && git commit -m "init: autostack engine"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/autostack-engine.git
   git push -u origin main
   ```

### 第 2 步：接入 Cloudflare Pages（\$0/月，每日自动同步并部署）
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com) → **Workers & Pages** → 创建 Pages 项目（命名 `costopslab`）并绑定 `costopslab.com`。
2. 在 GitHub 仓库 → **Settings → Secrets and variables → Actions** 中添加：
   - **Secrets**: `CLOUDFLARE_API_TOKEN`（需 Pages Edit 权限）、`CLOUDFLARE_ACCOUNT_ID`
   - **Variables**: `CF_PAGES_PROJECT=costopslab`、`SITE_URL=https://costopslab.com`
3. 手动触发一次 `.github/workflows/daily-sync-deploy.yml`：从此每天北京时间 11:00 自动拉取最新模型价格、质检、重编 80+ 页面、发布上线并通知搜索引擎！

### 第 3 步：开通合规海外收款（MoR 自动代缴全球税）并上架 3 个现成 ZIP 包
运行 `npm run package-products` 后，[`releases/`](./releases/) 目录已自动打好 3 个带 SHA-256 校验码的可售成品包：
- `n8n-production-starter-pack.zip`（建议定价 \$29）
- `ai-cost-guard-kit.zip`（建议定价 \$19）
- `solo-ops-automation-bundle.zip`（建议定价 \$49）

**中国大陆个人收款推荐优先级**：
1. **首选 Creem.io**（MoR 模式，文档明确支持中国大陆个人通过 **支付宝 Alipay** 提现，费率低）；
2. **备选 Lemon Squeezy / Gumroad**（MoR 模式，支持个人通过认证 **PayPal** 提现）。

上架后，将生成的 3 个结账链接填入 [`config/monetization.json`](./config/monetization.json) 的 `checkoutUrl` 字段并提交推送即可。

### 第 4 步：部署全自动发货与退款告警 Worker（\$0/月）
1. 进入 [`worker/`](./worker/) 目录：
   ```bash
   npx wrangler login
   npx wrangler kv namespace create ORDERS_KV
   ```
2. 把 KV ID 填回 `worker/wrangler.toml`，设置密钥后一键部署：
   ```bash
   npx wrangler secret put CREEM_WEBHOOK_SECRET
   npx wrangler secret put LICENSE_SIGNING_SECRET
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put FEISHU_WEBHOOK_URL   # 或 TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID
   npx wrangler deploy
   ```
3. 在 Creem（或 Lemon Squeezy）后台将 Webhook 指向 `https://<你的worker>/webhooks/creem`（或 `/webhooks/lemonsqueezy`）。
   - 正常成交 → 自动签发 License Key + Resend 自动发下载邮件 + KV 幂等去重（**不打扰你**）；
   - 退款/争议/发信失败 → **秒级推送飞书/Telegram 让你人工判断**。

### 第 5 步：申请 3 个高持续返佣联盟 + 提交搜索引擎（一次性）
1. 申请官方联盟并将专属链接填入 [`config/monetization.json`](./config/monetization.json)：
   - **Make.com Partner Program**（35% 持续 12 个月）
   - **ElevenLabs（通过 PartnerStack）**（22% 持续 12 个月）
   - **Hetzner / DigitalOcean / Hostinger**（VPS 推荐返佣）
2. 在 **Google Search Console** 与 **Bing Webmaster Tools** 提交 `https://你的域名/sitemap.xml`；并在 `config/site.json` 填入随机生成的 `indexNowKey` 实现每日更新自动推送索引。
3. 在 GitHub Secrets 填入 `FEISHU_WEBHOOK_URL`（或 Telegram）启用 [`sentinel-monitor.yml`](./.github/workflows/sentinel-monitor.yml)：**平时 100% 静默，仅每周日上午发 1 条 5 行简报，遇异常才弹窗提醒**。

---

## 三、冷启动提速（可选，第 1–2 周仅做一次真实合规曝光）

不刷屏、不用外挂脚本，在上线首周人工做 3 件完全合规的事，可把爬坡周期从 3 个月缩短到 3–4 周：
1. 提交到 **Product Hunt**、**AlternativeTo**、**There's An AI For That** 等正规目录站；
2. 在 **r/n8n**、**r/selfhosted** 或 **Hacker News (Show HN)** 发 1 篇客观数据实测帖（如分享 *"I benchmarked Zapier vs Make vs Self-Hosted n8n across 15,000 runs — here is the open calculator"*），严格遵守社区规则不硬广；
3. 开源 1 个精简版 `docker-compose.yml` 到 GitHub 指向你的计算器站，获取高权重自然外链。

---

## 四、常用本地验证命令

```bash
npm run pipeline   # 一键拉取实时官方数据 + 质量门禁 + 生成全站静态页 + 打包3个可售ZIP
npm test           # 运行完整自动化验收测试（计费公式/门禁/页面/ZIP/HMAC发货/哨兵）
npm run preview    # 本地 http://127.0.0.1:4173/ 预览完整网站效果
node scripts/sentinel.mjs --weekly   # 模拟查看周日 5 行简报输出
```
