/**
 * 后端适配层
 * ------------------------------------------------------------------
 * 两种后端共用同一套 PostgREST 查询构建器（.from('entries').select() ...），
 * 因此 store.js 里的业务查询只需要写一次。
 *
 *   WorkBuddy 云服务 : createWorkBuddyCloud(...).database / .auth
 *   Supabase         : createClient(...).from() / .auth
 *
 * 两套认证的方法名不同，这里统一包装成 Backend 接口。
 */
(function () {
  'use strict';

  var SETTINGS_KEY = 'lit.collection.settings.v1';

  function readSettings() {
    try {
      return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function saveSettings(patch) {
    var next = Object.assign({}, readSettings(), patch);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  function effectiveConfig() {
    var base = window.LIT_CONFIG || {};
    var saved = readSettings();
    return {
      backend: saved.backend || base.backend || 'workbuddy',
      workbuddy: base.workbuddy || {},
      supabase: {
        url: saved.supabaseUrl || (base.supabase && base.supabase.url) || '',
        anonKey: saved.supabaseAnonKey || (base.supabase && base.supabase.anonKey) || ''
      }
    };
  }

  function userOf(session) {
    if (!session) return null;
    if (session.user) return session.user;
    return session;
  }

  function userLabel(session) {
    var u = userOf(session);
    if (!u) return '';
    return u.email || u.phone || u.id || '已登录';
  }

  /* ------------------------------------------------------------------ */
  /* WorkBuddy 云服务                                                     */
  /* ------------------------------------------------------------------ */
  function workbuddyAdapter(cfg) {
    var g = window.WorkBuddyCloud;
    if (!g || !g.createWorkBuddyCloud) {
      throw new Error('云服务 SDK 未加载，请检查网络后刷新页面。');
    }

    // endpoint / publishableKey / oauthRelayBaseUrl 全部来自 publicConfig，
    // 不从 location、环境变量或任何其他地方推导。
    var cloud = g.createWorkBuddyCloud({
      endpoint: cfg.workbuddy.endpoint,
      oauthRelayBaseUrl: cfg.workbuddy.oauthRelayBaseUrl,
      publishableKey: cfg.workbuddy.publishableKey
    });

    return {
      mode: 'workbuddy',
      label: 'WorkBuddy 云服务',
      table: function () { return cloud.database.from('entries'); },

      getSession: async function () {
        var r = await cloud.auth.getSession();
        return { session: r.data || null, error: r.error || null };
      },

      signIn: function (args) {
        return cloud.auth.signInWithPassword({ email: args.email, password: args.password });
      },

      // 云服务的新用户注册必须经过邮箱验证码，因此暴露发码 / 校验两步。
      sendCode: function (email) {
        return cloud.auth.sendOtp({ email: email });
      },

      verifyCode: function (args) {
        return cloud.auth.verifyOtp({
          email: args.email,
          verificationId: args.verificationId,
          isExistingUser: args.isExistingUser,
          token: args.token,
          password: args.isExistingUser ? undefined : args.password
        });
      },

      signOut: function () { return cloud.auth.signOut(); },

      onAuthChange: function (cb) {
        var r = cloud.auth.onAuthStateChange(function (event, session) { cb(event, session); });
        return typeof r === 'function' ? r : function () {};
      },

      resetPassword: function (email) {
        return cloud.auth.resetPasswordForEmail(email);
      },

      completeReset: function (args) {
        return args.started.data.updateUser({ nonce: args.nonce, password: args.password });
      },

      capabilities: { otpSignup: true, directSignup: false }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Supabase（GitHub Pages 用）                                          */
  /* ------------------------------------------------------------------ */
  function supabaseAdapter(cfg) {
    if (!cfg.supabase.url || !cfg.supabase.anonKey) {
      throw new Error('还未配置 Supabase：请在「设置」里填写 Project URL 和 anon key。');
    }
    var g = window.supabase;
    if (!g || !g.createClient) {
      throw new Error('Supabase SDK 未加载，请检查网络后刷新页面。');
    }

    var client = g.createClient(cfg.supabase.url, cfg.supabase.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    return {
      mode: 'supabase',
      label: 'Supabase',
      table: function () { return client.from('entries'); },

      getSession: async function () {
        var r = await client.auth.getSession();
        return { session: (r.data && r.data.session) || null, error: r.error || null };
      },

      signIn: function (args) {
        return client.auth.signInWithPassword({ email: args.email, password: args.password });
      },

      // Supabase 直接邮箱+密码注册（需在项目中关闭 Confirm email，见 README）。
      signUp: function (args) {
        return client.auth.signUp({ email: args.email, password: args.password });
      },

      signOut: function () { return client.auth.signOut(); },

      onAuthChange: function (cb) {
        var r = client.auth.onAuthStateChange(function (event, session) { cb(event, session); });
        var sub = r && r.data && r.data.subscription;
        return sub && sub.unsubscribe ? function () { sub.unsubscribe(); } : function () {};
      },

      resetPassword: function (email) {
        return client.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      },

      capabilities: { otpSignup: false, directSignup: true }
    };
  }

  function create() {
    var cfg = effectiveConfig();
    if (cfg.backend === 'supabase') return supabaseAdapter(cfg);
    return workbuddyAdapter(cfg);
  }

  window.LIT_ADAPTERS = {
    create: create,
    effectiveConfig: effectiveConfig,
    readSettings: readSettings,
    saveSettings: saveSettings,
    userOf: userOf,
    userLabel: userLabel
  };
})();
