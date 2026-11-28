# 墨积 · 文学积累

一个用于文学积累的私人知识库网站：摘录好词好句、管理读书笔记与书单、收集写作素材，并用间隔复习把喜欢的句子记牢。带真实后端（账号登录 + 云端数据库），代码按标准 GitHub 仓库组织，可直接开源托管。

前端是**无构建步骤的静态站**（原生 HTML / CSS / JS），因此既能用发布链接访问，也能直接放到 GitHub Pages。

## 功能

| 模块 | 说明 |
| --- | --- |
| 概览 | 累计条目、本月新增、待复习数、标签/分类数、每日一读、最近添加 |
| 好词好句 | 原文、出处、作者、赏析、分类、多标签、全文检索、分页加载 |
| 读书与书单 | 想读 / 在读 / 已读 / 弃读、五星评分、读书笔记 |
| 写作素材 | 人物、意象、场景、开头结尾、灵感随笔 |
| 背诵复习 | 卡片翻面，按「忘了 / 模糊 / 记得」以 1/2/4/7/15/30/60 天间隔安排下次复习 |
| 账号 | 邮箱登录、注册、密码找回；数据按账号隔离，换设备继续积累 |

## 两种部署方式

一套代码，两种后端，切换不需要改业务代码 —— 两种后端的数据库都走 PostgREST，查询构建器完全一致。

### A. 发布链接（默认，开箱即用）

`js/config.js` 默认使用 WorkBuddy 免运维云服务，已配好 `publicConfig`。直接把整个目录发布为静态站即可：登录后数据真实写入云端数据库，刷新、换设备都还在。

> `publicConfig` 中的 `endpoint` / `publishableKey` / `oauthRelayBaseUrl` 都是**公开值**，可以随代码提交到 GitHub；服务端还会校验请求来源域名，不是密钥。

### B. GitHub Pages（需要接一个 Supabase 项目）

GitHub Pages 的域名是 `xxx.github.io`，而 A 方案的云服务会校验来源域名，两边直连登录会被拒绝。所以 Pages 上请切换到 Supabase：

1. 按 [docs/GITHUB-PAGES.md](docs/GITHUB-PAGES.md) 建好免费 Supabase 项目并执行 `supabase/schema.sql`。
2. 把仓库 push 到 GitHub，在 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**（仓库已带 `.github/workflows/pages.yml`），push `main` 即自动部署。
3. 打开 `https://<用户名>.github.io/<仓库名>/`，点右下角 **设置后端 → Supabase**，填入 Project URL 与 anon key，保存后自动重载。
4. 注册账号，开始积累。配置保存在浏览器本地，不写进代码，也不进仓库。

也可以不改界面：把 `config.example.js` 复制成 `js/config.js` 并填入两个值（见文件内注释）。

## 目录结构

```
.
├── index.html                  单页应用入口
├── styles.css                  书卷气样式（响应式）
├── js/
│   ├── config.js               运行配置（publicConfig / 可选 Supabase）
│   ├── adapters.js             两种后端的认证与查询适配层
│   ├── store.js                统一数据层（CRUD / 条件查询 / 分页 / 计数）
│   └── app.js                  界面与交互
├── supabase/schema.sql         Pages 模式建表 + RLS 策略
├── docs/GITHUB-PAGES.md        Pages 部署图文步骤
├── config.example.js           Pages 模式配置模板
├── .github/workflows/pages.yml GitHub Actions 自动部署
└── .gitignore
```

## 数据表

只有一张 `entries`，用 `kind` 区分内容类型，避免频繁改表：

| 字段 | 用途 |
| --- | --- |
| `id` / `owner_id` / `created_at` / `updated_at` | 主键、归属、时间戳；`owner_id` 由数据库 `DEFAULT auth.uid()` 填充，前端**永不发送** |
| `kind` | `excerpt` 摘录 / `book` 书目 / `material` 素材 |
| `title` / `content` / `note` | 标题、正文或原文、赏析或读书笔记 |
| `source` / `author` | 出处（书名、篇名）、作者 |
| `category` / `tags` | 分类、标签数组 |
| `status` / `rating` | 阅读状态、评分（书目） |
| `review_at` / `familiarity` / `review_count` | 下次复习时间、熟悉度、累计复习次数 |

两类后端都开启了 **RLS（行级安全）**：`SELECT / INSERT / UPDATE / DELETE` 均限定 `owner_id = auth.uid()`，前端拿不到别人的数据。所有写操作都会回读，返回空数组时按「被拒绝」提示，不会静默当成成功。

## 内容维护规范

知识库不是一次性上传文档，建议按下面的约定持续维护：

- **分类**（单选）：写景 / 写人 / 叙事 / 议论 / 抒情 / 哲理 / 典故 / 修辞 / 人物 / 意象 / 场景 / 开头 / 结尾 / 其他；不够用时可自定义，自定义值会自动进入筛选栏。
- **标签**（多个）：短词、小写、避免同义重复，例如 `春天`、`离别`、`白描`。
- **出处**：尽量写全「书名 · 篇名 · 作者」，便于日后引用；摘录务必填出处，否则价值会打折。
- **更新时间**：每次编辑自动写入 `updated_at`；超过半年未复看的条目，建议重新核对原文并标注状态（有效 / 待更新 / 仅供参考）。
- **负责人**：个人库默认是本人；若团队共用，可在赏析字段里补上整理人与复核人。
- **适用范围**：在赏析里写一句「这段话适合用在什么场景」，检索时比标签更好用。
- 重复内容建议合并到同一条并补齐标签；过期或不再适用的内容及时删除或标注。

## 说明

- 云服务的新用户注册需要邮箱验证码（平台约束），Supabase 模式则是邮箱 + 密码直接注册。
- Supabase 项目请关闭 **Confirm email**，否则注册后需要去邮箱点确认链接才能登录。
- 本项目不依赖任何构建工具、不依赖 `node_modules`，`python3 -m http.server` 即可本地预览。

## License

MIT
