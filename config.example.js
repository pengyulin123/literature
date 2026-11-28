/**
 * GitHub Pages 模式的配置模板（可选）
 *
 * 方式 A（推荐，不改代码）：
 *   网站打开后点「设置后端」，选择 Supabase 并填入 URL / anon key。
 *   配置存在浏览器本地，代码与仓库都不用动。
 *
 * 方式 B（改代码）：
 *   把本文件复制为 js/config.js，填好下面两个值，并把 backend 改成 'supabase'。
 *   URL 与 anon key 都是公开值，真正的权限由 supabase/schema.sql 里的 RLS 控制。
 *
 * 注意：WorkBuddy 云服务会校验请求来源域名，因此 GitHub Pages（xxx.github.io）
 * 不能直连该后端；Pages 上请使用 Supabase。本站发布链接则使用默认的云服务。
 */
window.LIT_CONFIG = {
  backend: 'supabase',

  workbuddy: {
    endpoint: '',
    oauthRelayBaseUrl: '',
    publishableKey: ''
  },

  supabase: {
    url: 'https://your-project.supabase.co',
    anonKey: 'your-anon-key'
  }
};
