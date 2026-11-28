# 部署到 GitHub Pages

GitHub Pages 只能托管静态文件，跑不了后端；因此 Pages 版本接入一个免费的 Supabase 项目作为后端（数据库 + 登录）。整套流程约 10 分钟，不需要信用卡，也不需要自己维护服务器。

## 1. 创建 Supabase 项目

1. 打开 <https://supabase.com> → **Start your project**，用 GitHub 账号登录即可。
2. **New project**：填项目名（如 `literary-collection`）、设置一个数据库密码、选离你近的区域，创建后等约 1 分钟初始化完成。

> 免费额度对个人文学积累绰绰有余；`anon key` 是公开值，真正的权限由下面第 2 步的 RLS 策略控制，不会泄露你的数据。

## 2. 建表与权限

1. 左侧 **SQL Editor** → **New query**。
2. 把仓库里 [`supabase/schema.sql`](../supabase/schema.sql) 的全部内容粘贴进去 → **Run**。
3. 看到 `Success. No rows returned` 即成功。左侧 **Table Editor** 应能看到 `entries` 表。

脚本做的事：建 `entries` 表、建索引、开启 RLS，并添加 4 条策略（增删改查都要求 `owner_id = auth.uid()`）。也就是说，即使有人拿到你的 anon key，也只能看到自己账号的数据。

## 3. 调整认证设置

1. 左侧 **Authentication** → **Providers** → **Email**：把 **Confirm email** 关闭。
   - 不关闭的话，注册后必须去邮箱点确认链接才能登录；本站的注册表单没有额外的确认页。
2. **Authentication** → **URL Configuration**：把 **Site URL** 填成你的 Pages 地址，例如
   `https://your-name.github.io/literary-collection/`，并在 **Redirect URLs** 里加同一地址。
   - 这一步只影响「忘记密码」的重定向，填错不影响登录与读写。

## 4. 拿到两个配置值

左侧 **Project Settings**（齿轮）→ **API**：

| 值 | 位置 | 示例 |
| --- | --- | --- |
| Project URL | API 区块顶部 | `https://abcdefgh.supabase.co` |
| anon / public key | Project API keys → `anon` `public` | `eyJhbGciOi…` |

> 复制 `anon public`，**不要**复制 `service_role`。`service_role` 会绕过 RLS，绝不能放进前端代码或仓库。

## 5. 把代码推到 GitHub

```bash
cd literary-collection
git init
git add .
git commit -m "feat: 墨积 · 文学积累"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

仓库里已经带了 `.github/workflows/pages.yml`，push 到 `main` 会自动触发部署。

## 6. 开启 GitHub Pages

仓库 **Settings** → **Pages** → **Build and deployment** → **Source** 选 **GitHub Actions**。

回到 **Actions** 标签页，等 `Deploy to GitHub Pages` 工作流变绿，页面地址就是：

```
https://<用户名>.github.io/<仓库名>/
```

> 如果仓库名正好是 `<用户名>.github.io`，地址就是 `https://<用户名>.github.io/`。
>
> 也可以不用 Actions：在 Pages 里选 **Deploy from a branch**、分支 `main`、目录 `/ (root)`，同样能打开，二选一即可。

## 7. 在网站里切换后端

1. 打开 Pages 地址，此时登录页会显示「数据来源：WorkBuddy 云服务」—— 别急着登录，先点 **设置后端**。
2. 选择 **Supabase（GitHub Pages）**，填入第 4 步拿到的 Project URL 与 anon key。
3. 点 **保存并重载**。配置存在当前浏览器本地（`localStorage`），不会写进代码、也不会进仓库。
4. 用邮箱 + 密码 **注册新账号**，然后新增一条摘录，刷新页面确认数据还在 —— 说明读写都落到云端了。

> 想让所有访客默认就用 Supabase、免去这一步：把根目录 `config.example.js` 复制为 `js/config.js`，填入两个值后重新 push。

## 8. 验证清单

- [ ] 注册后能看到主界面；退出再登录，数据还在
- [ ] 新增一条摘录，刷新页面仍存在
- [ ] 搜索、分类筛选、标签筛选、「加载更多」都正常
- [ ] 在 A 设备新增、B 设备登录同一账号能看到（多设备同步）
- [ ] Supabase **Table Editor** 里 `entries` 有对应行，且 `owner_id` 自动填好了

## 常见问题

**为什么 Pages 上不能用默认的云服务？**
云服务的 `publishableKey` 由服务端做**精确来源域名校验**，只允许应用自己的发布域名。`xxx.github.io` 与它不匹配，登录请求会被拒。这不是配置错误，换用 Supabase 即可。反过来，本站发布链接用默认配置就是对的，不要改成 Supabase。

**登录报 `Invalid login credentials`**
确认密码 ≥ 6 位、账号已注册。若注册时没关 **Confirm email**，去邮箱点确认链接后再登录。

**新增时报 `new row violates row-level security policy`**
说明第 2 步的 SQL 没跑完整。重新执行 `supabase/schema.sql`（脚本是幂等的，可以反复跑）。

**报 `relation "entries" does not exist`**
同样是没有建表，执行 SQL 脚本即可。

**忘记密码**
Pages（Supabase）模式点「发送重置邮件」，到邮箱点链接后设置新密码；请确认第 3 步的 Site URL 与 Redirect URLs 已填对。

**本地预览**
仓库是纯静态的，在项目目录执行 `python3 -m http.server 8000`，浏览器打开 `http://localhost:8000` 即可。注意：本地 `localhost` 不在 Supabase 的允许域名内时，邮件类操作可能受限；增删改查本身不受影响。
