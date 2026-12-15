# Running the Price Crawler on Apify (Free Tier, Zero Local PC)

> **给 Ruoilin 的中文配置步骤**在文档下半部分，按按钮名称一步步点即可完成。

## Why Apify Free Tier?

- GitHub Actions runs on Microsoft Azure datacenter IPs, which are blocked at the network layer by Imperva (Coles) and Akamai (Target, Toymate, Bunnings, Chemist Warehouse, Repco, Autobarn, Big W).
- GitHub Actions (`crawl-prices.yml`) already handles Kmart (via Constructor.io public API), Toyworld, The Reject Shop, JB Hi-Fi, Supercheap Auto, and generic JSON-LD/Shopify shops for free.
- **Apify's Free plan** ($0/month, no credit card required) includes **$5/month in recurring platform credits** and lets Actors running **inside the Apify platform** use **Apify Residential Proxy (`AU`)** at **$8/GB**.
- Our Actor (`.actor/` + `crawler/apify_runner.py`) reuses `crawler/main.py` directly, crawls **only** the datacenter-blocked shops, skips demo/test accounts by default (`demo-shop,*-test`), deduplicates URLs across accounts, skips links checked within 20 hours, trips a per-shop circuit breaker after 3 consecutive blocks, and blocks images/media/fonts/trackers (`CRAWL_BLOCK_HEAVY_ASSETS=1`) to cut residential bandwidth by ~80–85%.

### Estimated Free-Tier Usage

- ~50–80 unique blocked-shop URLs × 2 runs/week × 4 weeks ≈ 400–640 page loads/month
- With heavy assets blocked: ~0.3–0.5 MB/page ≈ 150–300 MB/month
- Residential proxy (~250 MB × $8/GB ≈ $2.00) + Actor compute (2 GB RAM × ~20 min/month ≈ $0.15) ≈ **~$2.15/month** (well within the **$5/month Free credit**).

---

## Ruoilin 一步步启用指南（中文，约 3–5 分钟）

### 第一步：注册免费账号（免绑卡）
1. 打开 <https://console.apify.com/sign-up> ，用 GitHub 或邮箱注册一个免费账号（Free 计划自带每月 $5 额度，**不需要绑信用卡**）。

### 第二步：从 GitHub 导入本仓库
1. 进入左侧菜单 **Actors** → 点右上角 **Develop new**（或 **Create new**）→ 选择 **Link Git repository**（/ **Import from Git**）。
2. 填入仓库地址：`https://github.com/28CN/PriceTracker`
3. 分支选择：`main`（在 PR #154 合入 `main` 之后；如果想提前测试可先填 `develop` 或 `feat/crawler-opt-and-handoff-workflow`）。
4. Apify 会自动识别根目录的 `.actor/actor.json` 与 `.actor/Dockerfile`。

### 第三步：配置 Supabase 密钥（只填 2 个环境变量）
1. 在刚建好的 Actor 页面，切到 **Source** 标签页 → 下拉找到 **Environment variables**。
2. 点 **+ Add** 添加两条变量（**务必勾选 Secret 隐藏**）：
   - `SUPABASE_URL`：填你 `.env.local` 里的 Supabase 项目 URL
   - `SUPABASE_SERVICE_ROLE_KEY`：填你 `.env.local` 里的 Service Role Key
3. 点右下角 **Save**，然后点 **Build** 等待约 30–60 秒构建完成（出现绿色 **Start** 按钮）。

### 第四步：首次手动试跑（验证各店铺通过率）
1. 切到 **Input** 标签页：
   - **Priority usernames or UUIDs**：填你自己的网站用户名（确保你的商品永远最先抓）。
   - 如果你只想让 Apify 专门抓你自己的号，也可以在 **Only crawl these owners** 填你的用户名。
   - 其他选项保持默认即可（已默认澳洲住宅代理 `AU`、屏蔽图片字体省流、只抓受限店、跳过 `demo-shop,*-test`）。
2. 点绿色 **Start** 试跑一次，在 **Log** 标签页看 `[OK]` 和末尾的 `[SHOP_SUMMARY]`，并在 **Billing / Usage** 里确认单次流量费用（预计约 $0.10–$0.30/次）。

### 第五步：设置每周自动定时跑 + 停掉本机脚本
1. 在左侧菜单点 **Schedules** → 点 **Create new**。
2. 命名如 `PriceTracker AU Blocked Shops`，Cron 设为：`0 7 * * 1,4`（每周一、周四 UTC 07:00 = 珀斯时间 15:00，刚好排在 GitHub Actions 之后补漏），关联刚才的 Actor。
3. 连续观察 1–2 次自动运行稳定后，在自己 Windows 电脑以管理员打开 PowerShell 运行下面一行，即可**彻底卸载本机定时爬虫**：
   ```powershell
   Unregister-ScheduledTask -TaskName "PriceTracker - Weekly" -Confirm:$false
   ```
