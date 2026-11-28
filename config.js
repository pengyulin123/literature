/**
 * 墨积 · 文学积累 —— 运行配置
 *
 * 这个文件里的 WorkBuddy 配置是「公开值」(publicConfig)，可以安全地放在前端、
 * 提交到 GitHub 仓库。它不是密钥，服务端还会校验请求来源域名。
 *
 * 部署到 GitHub Pages 时有两种改法（二选一）：
 *   A. 不改代码：打开网站左下角「设置」，把后端切换为 Supabase，填入 URL 与 anon key。
 *      配置会保存在浏览器本地，之后每次打开都生效。
 *   B. 改代码：把下面 backend 改成 'supabase'，并填上 supabase.url / supabase.anonKey。
 */
window.LIT_CONFIG = {
  // 'workbuddy' —— 免运维云服务（默认，本站发布链接使用）
  // 'supabase'  —— 自建 Supabase 项目（GitHub Pages 使用）
  backend: 'workbuddy',

  workbuddy: {
    endpoint: 'https://literary-collection.app.workbuddy.host',
    oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
    publishableKey: 'wbpk_YnHGPmSQvawttC0cb7EKCR_bV25Ytc6YOw7L4VRw4M12BhcdF7pWg4O'
  },

  // Supabase 的 URL 与 anon key 都是公开值（权限由 RLS 控制），可填在前端。
  supabase: {
    url: '',
    anonKey: ''
  }
};
