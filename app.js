/**
 * 墨积 · 文学积累 —— 界面与交互
 * 视图：概览 / 好词好句 / 读书与书单 / 写作素材 / 背诵复习
 */
(function () {
  'use strict';

  var A = window.LIT_ADAPTERS;
  var S = window.LIT_STORE;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(s) { return s ? String(s).slice(0, 10) : ''; }

  var CATEGORIES = ['写景', '写人', '叙事', '议论', '抒情', '哲理', '典故', '修辞',
                    '人物', '意象', '场景', '开头', '结尾', '其他'];
  var BOOK_STATUS = ['想读', '在读', '已读', '弃读'];
  var INTERVALS = [1, 2, 4, 7, 15, 30, 60];
  var PAGE_SIZE = 18;

  var KIND_LABEL = { excerpt: '好词好句', book: '书目', material: '写作素材' };
  var KIND_HINT = {
    excerpt: '记下打动你的句子，标好出处与分类，日后自能随手取用。',
    book: '想读、在读、已读，连同读后感一起沉淀下来。',
    material: '人物、意象、场景、开头结尾与一闪而过的灵感。'
  };

  var state = {
    backend: null,
    session: null,
    view: 'overview',
    search: '', category: '', tag: '', status: '',
    page: 0, items: [], hasMore: false,
    allItems: null,
    reviewQueue: [], reviewIndex: 0, flipped: false,
    otp: null, resetStarted: null,
    editing: null
  };

  /* ---------------- 通用反馈 ---------------- */
  var toastTimer = null;
  function toast(msg, isError) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isError ? ' error' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function authError(msg) { var e = $('#auth-error'); e.textContent = msg; e.hidden = false; }
  function clearAuthError() { $('#auth-error').hidden = true; }
  function resetError(msg) { var e = $('#reset-error'); e.textContent = msg; e.hidden = false; }
  function friendly(err) { return S.explain(err); }

  function tomorrow() { return new Date(Date.now() + 86400000).toISOString(); }
  function daysFromNow(n) { return new Date(Date.now() + n * 86400000).toISOString(); }

  /* ---------------- 启动 / 认证 ---------------- */
  function applyBackendUI() {
    var mode = state.backend ? state.backend.mode : null;
    $('#auth-code-row').hidden = mode !== 'workbuddy';
    $('#reset-code-row').hidden = mode !== 'workbuddy';
    $('#btn-reset-confirm').hidden = mode !== 'workbuddy';
    $('#btn-signup').textContent = mode === 'supabase' ? '注册新账号' : '注册（需验证码）';
    $('#auth-hint').textContent = mode === 'supabase'
      ? '当前使用 Supabase 后端，邮箱 + 密码即可登录或注册。'
      : '登录后，你的摘录、书单与素材会在云端同步；新账号注册需要邮箱验证码。';
    $('#auth-note').textContent = '数据来源：' + (state.backend ? state.backend.label : '未配置') + ' · 数据按账号隔离，仅本人可见';
  }

  function showAuth() {
    state.session = null;
    $('#app').hidden = true;
    $('#auth').hidden = false;
    $('#reset-card').hidden = true;
    $('#boot').hidden = true;
    applyBackendUI();
  }

  async function enterApp(session) {
    state.session = session;
    state.allItems = null;
    $('#auth').hidden = true;
    $('#app').hidden = false;
    $('#boot').hidden = true;
    var label = A.userLabel(session);
    $('#user-label').textContent = label;
    $('#user-label').title = label;
    await loadView();
  }

  async function boot() {
    try {
      state.backend = S.init();
    } catch (e) {
      // 配置不完整时不把页面锁死，仍允许用户打开「设置后端」修正
      $('#boot').hidden = true;
      showAuth();
      authError(e.message + ' 请点下方「设置后端」修改配置。');
      return;
    }

    applyBackendUI();
    try {
      state.backend.onAuthChange(function (event) {
        if (event === 'SIGNED_OUT') showAuth();
      });
    } catch (e) { /* 监听失败不阻断启动 */ }

    var r;
    try { r = await state.backend.getSession(); } catch (e) { r = { session: null, error: e }; }
    if (r.session) await enterApp(r.session);
    else showAuth();
    $('#boot').hidden = true;
  }

  async function signIn() {
    clearAuthError();
    if (!state.backend) return authError('请先配置后端');
    var email = $('#auth-email').value.trim();
    var password = $('#auth-password').value;
    if (!email || !password) return authError('请填写邮箱和密码');
    var btn = $('#btn-signin'); btn.disabled = true;
    try {
      var r = await state.backend.signIn({ email: email, password: password });
      if (r.error) return authError(friendly(r.error));
      var s = await state.backend.getSession();
      if (!s.session) return authError('登录未建立会话，请重试');
      await enterApp(s.session);
    } catch (e) { authError(friendly(e)); }
    finally { btn.disabled = false; }
  }

  async function sendCode() {
    clearAuthError();
    if (!state.backend || !state.backend.capabilities.otpSignup) {
      return authError('当前后端无需验证码');
    }
    var email = $('#auth-email').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return authError('请先填写正确的邮箱');
    var btn = $('#btn-send-code'); btn.disabled = true;
    try {
      var r = await state.backend.sendCode(email);
      if (r.error) return authError(friendly(r.error));
      state.otp = {
        email: email,
        verificationId: r.data && r.data.verificationId,
        isExistingUser: !!(r.data && r.data.isExistingUser)
      };
      toast('验证码已发送，请查收邮箱');
    } catch (e) { authError(friendly(e)); }
    finally { btn.disabled = false; }
  }

  async function signUp() {
    clearAuthError();
    if (!state.backend) return authError('请先配置后端');
    var email = $('#auth-email').value.trim();
    var password = $('#auth-password').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return authError('请填写正确的邮箱');
    if (password.length < 6) return authError('密码至少 6 位');

    var btn = $('#btn-signup'); btn.disabled = true;
    try {
      if (state.backend.capabilities.directSignup) {
        var r = await state.backend.signUp({ email: email, password: password });
        if (r.error) return authError(friendly(r.error));
        if (r.data && r.data.session) {
          await enterApp(r.data.session);
        } else {
          toast('注册成功，请查收确认邮件后再登录（也可在 Supabase 关闭 Confirm email）');
        }
        return;
      }

      var code = $('#auth-code').value.trim();
      var p = state.otp;
      if (!p || p.email !== email) return authError('请先点「获取验证码」，且不要修改邮箱');
      if (!code) return authError('请填写邮箱验证码');
      var v = await state.backend.verifyCode({
        email: email, verificationId: p.verificationId,
        isExistingUser: p.isExistingUser, token: code, password: password
      });
      if (v.error) return authError(friendly(v.error));
      state.otp = null;
      var s = await state.backend.getSession();
      if (!s.session) return authError('注册未建立会话，请重新登录');
      await enterApp(s.session);
    } catch (e) { authError(friendly(e)); }
    finally { btn.disabled = false; }
  }

  async function signOut() {
    try { await state.backend.signOut(); } catch (e) { /* 忽略 */ }
    showAuth();
  }

  async function resetSend() {
    $('#reset-error').hidden = true;
    if (!state.backend) return resetError('请先配置后端');
    var email = $('#reset-email').value.trim() || $('#auth-email').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return resetError('请填写正确的邮箱');
    try {
      var r = await state.backend.resetPassword(email);
      if (r.error) return resetError(friendly(r.error));
      state.resetStarted = r.data || null;
      toast(state.backend.capabilities.otpSignup
        ? '验证码已发送，请在下方填写'
        : '重置链接已发送，请到邮箱点击链接后设置新密码');
    } catch (e) { resetError(friendly(e)); }
  }

  async function resetConfirm() {
    $('#reset-error').hidden = true;
    if (!state.backend || !state.backend.capabilities.otpSignup) {
      return resetError('当前后端请在邮件链接里完成密码重设');
    }
    if (!state.resetStarted) return resetError('请先点「发送重置邮件」');
    var nonce = $('#reset-code').value.trim();
    var password = $('#reset-password').value;
    if (!nonce || password.length < 6) return resetError('请填写验证码与至少 6 位的新密码');
    try {
      var r = await state.backend.completeReset({
        started: state.resetStarted, nonce: nonce, password: password
      });
      if (r.error) return resetError(friendly(r.error));
      state.resetStarted = null;
      toast('密码已更新，请用新密码登录');
      $('#reset-card').hidden = true;
    } catch (e) { resetError(friendly(e)); }
  }

  /* ---------------- 设置 ---------------- */
  function openSettings() {
    var cfg = A.effectiveConfig();
    $$('input[name="backend"]').forEach(function (el) { el.checked = el.value === cfg.backend; });
    $('#set-url').value = cfg.supabase.url || '';
    $('#set-key').value = cfg.supabase.anonKey || '';
    $('#settings-error').hidden = true;
    $('#settings').hidden = false;
  }
  function closeSettings() { $('#settings').hidden = true; }
  function saveSettings() {
    var backend = ($('input[name="backend"]:checked') || {}).value || 'workbuddy';
    var url = $('#set-url').value.trim();
    var key = $('#set-key').value.trim();
    if (backend === 'supabase' && (!url || !key)) {
      var e = $('#settings-error');
      e.textContent = '切换到 Supabase 需要填写 Project URL 和 anon key。';
      e.hidden = false;
      return;
    }
    A.saveSettings({ backend: backend, supabaseUrl: url, supabaseAnonKey: key });
    location.reload();
  }

  /* ---------------- 视图切换 ---------------- */
  function setView(v) {
    state.view = v;
    state.page = 0;
    state.category = '';
    state.tag = '';
    state.status = '';
    $$('.nav-item').forEach(function (b) { b.classList.toggle('active', b.dataset.view === v); });
    $$('.view').forEach(function (s) { s.hidden = true; });
    $('#view-' + v).hidden = false;
    loadView();
  }

  function loadView() {
    if (state.view === 'overview') return renderOverview();
    if (state.view === 'review') return renderReview();
    return renderList(state.view);
  }

  async function ensureAllItems() {
    if (state.allItems) return state.allItems;
    state.allItems = await S.list({ limit: 500 });
    return state.allItems;
  }

  function invalidate() { state.allItems = null; }

  /* ---------------- 概览 ---------------- */
  async function renderOverview() {
    var c = $('#view-overview');
    c.innerHTML = '<div class="loading-line">正在翻检书箧…</div>';
    try {
      var all = await ensureAllItems();
      var now = new Date();
      var month = now.toISOString().slice(0, 7);
      var monthly = all.filter(function (x) { return String(x.created_at || '').slice(0, 7) === month; }).length;

      // 服务端条件计数：验证条件查询确实落在数据库上
      var dueCount = await S.count({ dueBefore: now.toISOString() });
      var quoteCount = await S.count({ kind: 'excerpt' });

      var tags = {}, cats = {};
      all.forEach(function (x) {
        (x.tags || []).forEach(function (t) { tags[t] = 1; });
        if (x.category) cats[x.category] = 1;
      });

      var quotes = all.filter(function (x) { return x.kind === 'excerpt' && x.content; });
      var pick = quotes.length ? quotes[Math.floor(Math.random() * quotes.length)] : null;
      var recent = all.slice(0, 5);

      c.innerHTML =
        '<div class="view-head"><div><h1 class="view-title">概览</h1>' +
          '<p class="view-sub">一处安放文字的地方，日积月累，自有回响。</p></div>' +
          '<button class="btn primary" data-act="new" data-kind="excerpt">＋ 记一条摘录</button></div>' +
        '<div class="stat-grid">' +
          stat(all.length, '累计条目') + stat(quoteCount, '好词好句') +
          stat(monthly, '本月新增') + stat(dueCount, '待复习', true) +
          stat(Object.keys(tags).length, '标签数') + stat(Object.keys(cats).length, '分类数') +
        '</div>' +
        '<div class="daily-quote"><span class="label">每 日 一 读</span>' +
          (pick
            ? '<q>' + esc(pick.content) + '</q><div class="from">—— ' + esc(pick.source || pick.author || '未注明出处') + '</div>'
            : '<q>还没有摘录。读到喜欢的句子，就把它留在这里吧。</q><div class="from">—— 墨积</div>') +
        '</div>' +
        '<h2 class="section-title">最近添加</h2>' +
        (recent.length
          ? '<div class="card-grid">' + recent.map(cardHTML).join('') + '</div>'
          : emptyHTML('书箧还空着，从第一条摘录开始吧。'));
    } catch (e) {
      c.innerHTML = errorHTML(e);
    }
  }

  function stat(n, label, accent) {
    return '<div class="stat' + (accent ? ' accent' : '') + '"><b>' + n + '</b><span>' + label + '</span></div>';
  }

  /* ---------------- 列表视图 ---------------- */
  async function renderList(kind) {
    var c = $('#view-' + kind);
    c.innerHTML = '<div class="loading-line">正在翻检书箧…</div>';
    try {
      var all = await ensureAllItems();
      var rows = await S.list({
        kind: kind,
        search: state.search,
        category: state.category,
        tag: state.tag,
        status: state.status,
        page: state.page,
        pageSize: PAGE_SIZE
      });
      state.items = state.page === 0 ? rows : state.items.concat(rows);
      state.hasMore = rows.length === PAGE_SIZE;

      var usedCats = {};
      var usedTags = {};
      all.filter(function (x) { return x.kind === kind; }).forEach(function (x) {
        if (x.category) usedCats[x.category] = 1;
        (x.tags || []).forEach(function (t) { usedTags[t] = 1; });
      });
      var catList = CATEGORIES.slice();
      Object.keys(usedCats).forEach(function (k) { if (catList.indexOf(k) < 0) catList.push(k); });
      var tagList = Object.keys(usedTags).sort();

      var filters = '<div class="filters">';
      if (kind === 'book') {
        filters += chip('全部状态', '', state.status, 'status');
        BOOK_STATUS.forEach(function (s) { filters += chip(s, s, state.status, 'status'); });
      } else {
        filters += chip('全部分类', '', state.category, 'category');
        catList.forEach(function (k) { filters += chip(k, k, state.category, 'category'); });
      }
      filters += '<span class="filter-sep"></span>';
      filters += '<select data-act="tag"><option value="">全部标签</option>' +
        tagList.map(function (t) {
          return '<option value="' + esc(t) + '"' + (state.tag === t ? ' selected' : '') + '>' + esc(t) + '</option>';
        }).join('') + '</select>';
      if (state.search) filters += '<span class="muted">· 搜索「' + esc(state.search) + '」</span>';
      filters += '</div>';

      c.innerHTML =
        '<div class="view-head"><div><h1 class="view-title">' + KIND_LABEL[kind] + '</h1>' +
          '<p class="view-sub">' + KIND_HINT[kind] + '</p></div>' +
          '<button class="btn primary" data-act="new" data-kind="' + kind + '">＋ 新增' + KIND_LABEL[kind] + '</button></div>' +
        filters +
        (state.items.length
          ? '<div class="card-grid">' + state.items.map(cardHTML).join('') + '</div>'
          : emptyHTML(state.search || state.category || state.tag || state.status
              ? '没有符合条件的内容，换个条件试试。'
              : '还没有内容，点右上角新增一条吧。')) +
        (state.hasMore ? '<button class="btn load-more" data-act="more">加载更多</button>' : '');
    } catch (e) {
      c.innerHTML = errorHTML(e);
    }
  }

  function chip(label, val, current, group) {
    return '<button class="chip' + (current === val ? ' active' : '') + '" data-act="filter" data-group="' +
      group + '" data-val="' + esc(val) + '">' + esc(label) + '</button>';
  }

  function emptyHTML(msg) {
    return '<div class="empty"><span class="mark">卷</span>' + esc(msg) + '</div>';
  }
  function errorHTML(e) {
    return '<div class="empty"><span class="mark">!</span>' + esc(friendly(e)) +
      '<br><button class="btn sm" data-act="retry" style="margin-top:14px">重试</button></div>';
  }

  function cardHTML(x) {
    var isBook = x.kind === 'book';
    var main = isBook
      ? '<div class="card-title">' + esc(x.title || '未命名') + '</div>' +
        (x.note ? '<div class="card-note">' + esc(x.note) + '</div>' : '')
      : '<div class="quote">' + esc(x.content || x.title) + '</div>' +
        (x.note ? '<div class="card-note">赏析：' + esc(x.note) + '</div>' : '');

    var meta = '<div class="card-meta">';
    if (x.category) meta += '<span class="cat">' + esc(x.category) + '</span>';
    if (isBook && x.status) {
      var cls = x.status === '在读' ? 'reading' : x.status === '已读' ? 'done' : '';
      meta += '<span class="status-pill ' + cls + '">' + esc(x.status) + '</span>';
    }
    if (isBook && x.rating) meta += '<span class="rating">' + '★'.repeat(Number(x.rating)) + '</span>';
    if (x.source || x.author) meta += '<span class="src">' + esc([x.source, x.author].filter(Boolean).join(' · ')) + '</span>';
    (x.tags || []).forEach(function (t) { meta += '<span class="tag">' + esc(t) + '</span>'; });
    if (x.review_at) meta += '<span class="tag">复习 ' + fmtDate(x.review_at) + '</span>';
    meta += '<span>' + fmtDate(x.created_at) + '</span></div>';

    var actions = '<div class="card-actions">' +
      '<button data-act="edit" data-id="' + x.id + '">编辑</button>' +
      '<button data-act="review" data-id="' + x.id + '">' + (x.review_at ? '移出复习' : '加入复习') + '</button>' +
      '<button data-act="del" data-id="' + x.id + '">删除</button></div>';

    return '<article class="card">' + main + meta + actions + '</article>';
  }

  /* ---------------- 复习 ---------------- */
  async function renderReview() {
    var c = $('#view-review');
    c.innerHTML = '<div class="loading-line">正在整理今日卡片…</div>';
    try {
      var rows = await S.list({ reviewOnly: true, limit: 300 });
      var now = Date.now();
      var due = rows.filter(function (x) { return !x.review_at || new Date(x.review_at).getTime() <= now; });
      state.reviewQueue = due.length ? due : rows;
      state.reviewIndex = 0;
      state.flipped = false;
      drawReview();
    } catch (e) { c.innerHTML = errorHTML(e); }
  }

  function drawReview() {
    var c = $('#view-review');
    var q = state.reviewQueue;
    if (!q.length) {
      c.innerHTML = '<div class="view-head"><div><h1 class="view-title">背诵复习</h1>' +
        '<p class="view-sub">按 1 / 2 / 4 / 7 / 15 / 30 天的间隔，把喜欢的句子记牢。</p></div></div>' +
        emptyHTML('还没有加入复习的卡片。在摘录或素材卡片上点「加入复习」即可。');
      return;
    }
    if (state.reviewIndex >= q.length) {
      c.innerHTML = '<div class="view-head"><div><h1 class="view-title">背诵复习</h1></div></div>' +
        '<div class="empty"><span class="mark">✓</span>今日卡片已过完，共 ' + q.length + ' 张。<br>' +
        '<button class="btn sm" data-act="review-restart" style="margin-top:14px">再过一遍</button></div>';
      return;
    }
    var x = q[state.reviewIndex];
    c.innerHTML =
      '<div class="view-head"><div><h1 class="view-title">背诵复习</h1>' +
        '<p class="view-sub">先回想，再翻面；按熟悉程度安排下次见面。</p></div></div>' +
      '<div class="review-progress">第 ' + (state.reviewIndex + 1) + ' / ' + q.length + ' 张 · 熟悉度 ' +
        (x.familiarity || 0) + ' · 已复习 ' + (x.review_count || 0) + ' 次</div>' +
      '<div class="review-card"><span class="kicker">' + esc(KIND_LABEL[x.kind] || '摘录') +
        (x.category ? ' · ' + esc(x.category) : '') + '</span>' +
        '<div class="front">' + esc(state.flipped ? (x.content || x.title) : (x.title || String(x.content || '').slice(0, 24) + '…')) + '</div>' +
        (state.flipped
          ? '<div class="src">—— ' + esc(x.source || x.author || '未注明出处') + '</div>' +
            (x.note ? '<div class="back">赏析：' + esc(x.note) + '</div>' : '')
          : '<div class="flip"><button class="btn" data-act="flip">显示全文</button></div>') +
        (state.flipped
          ? '<div class="review-buttons">' +
              '<button class="btn" data-act="grade" data-g="again">忘了 · 明天再来</button>' +
              '<button class="btn" data-act="grade" data-g="vague">模糊 · 明天再来</button>' +
              '<button class="btn primary" data-act="grade" data-g="know">记得 · 拉长间隔</button>' +
            '</div>'
          : '') +
      '</div>';
  }

  async function grade(g) {
    var x = state.reviewQueue[state.reviewIndex];
    if (!x) return;
    var f = g === 'again' ? 0
      : g === 'vague' ? (x.familiarity || 0)
      : Math.min((x.familiarity || 0) + 1, INTERVALS.length - 1);
    var next = daysFromNow(INTERVALS[f] || 60);
    try {
      await S.update(x.id, Object.assign({}, x, {
        familiarity: f, review_at: next, review_count: (x.review_count || 0) + 1
      }));
      invalidate();
      state.reviewIndex++;
      state.flipped = false;
      drawReview();
    } catch (e) { toast(friendly(e), true); }
  }

  /* ---------------- 新增 / 编辑 ---------------- */
  function openEditor(item, kind) {
    state.editing = item || null;
    var x = item || {
      kind: kind, title: '', content: '', source: '', author: '', category: '',
      tags: [], note: '', status: '想读', rating: '', review_at: null,
      familiarity: 0, review_count: 0
    };
    var isEdit = !!item;
    var opts = Object.keys(KIND_LABEL).map(function (k) {
      return '<option value="' + k + '"' + (x.kind === k ? ' selected' : '') + '>' + KIND_LABEL[k] + '</option>';
    }).join('');
    var catOpts = CATEGORIES.map(function (k) { return '<option value="' + esc(k) + '"></option>'; }).join('');
    var statusOpts = BOOK_STATUS.map(function (k) {
      return '<option value="' + k + '"' + (x.status === k ? ' selected' : '') + '>' + k + '</option>';
    }).join('');

    $('#modal-card').innerHTML =
      '<div class="modal-head"><h2>' + (isEdit ? '编辑' : '新增') + KIND_LABEL[x.kind || kind] +
        '</h2><button class="close" data-act="close-modal" type="button">×</button></div>' +
      '<div class="form-grid">' +
        '<div class="field"><label>类型</label><select id="f-kind">' + opts + '</select></div>' +
        '<div class="field"><label>分类</label><input id="f-category" list="cat-list" value="' + esc(x.category) +
          '" placeholder="写景 / 哲理 / 意象…"><datalist id="cat-list">' + catOpts + '</datalist></div>' +
        '<div class="field full"><label>标题 <span class="muted">· 书名、篇名或一句话概括</span></label>' +
          '<input id="f-title" value="' + esc(x.title) + '" placeholder="可留空，直接写正文也行"></div>' +
        '<div class="field full"><label>正文 / 原文</label><textarea id="f-content" placeholder="抄下打动你的那一段…">' +
          esc(x.content) + '</textarea></div>' +
        '<div class="field"><label>出处（书名 / 篇名）</label><input id="f-source" value="' + esc(x.source) + '"></div>' +
        '<div class="field"><label>作者</label><input id="f-author" value="' + esc(x.author) + '"></div>' +
        '<div class="field" id="f-book-status"><label>阅读状态</label><select id="f-status">' + statusOpts + '</select></div>' +
        '<div class="field" id="f-book-rating"><label>评分</label><select id="f-rating">' +
          [1, 2, 3, 4, 5].map(function (n) {
            return '<option value="' + n + '"' + (Number(x.rating) === n ? ' selected' : '') + '>' +
              '★'.repeat(n) + '</option>';
          }).join('') + '<option value=""' + (!x.rating ? ' selected' : '') + '>未评分</option></select></div>' +
        '<div class="field full"><label>标签 <span class="muted">· 用逗号分隔</span></label>' +
          '<input id="f-tags" value="' + esc((x.tags || []).join(', ')) + '" placeholder="春天, 离别, 白描"></div>' +
        '<div class="field full"><label>赏析 / 读书笔记</label><textarea id="f-note" placeholder="它好在哪里？让我想到了什么？">' +
          esc(x.note) + '</textarea></div>' +
        '<div class="field full"><label class="radio"><input type="checkbox" id="f-in-review"' +
          (x.review_at ? ' checked' : '') + '> 加入背诵复习卡片</label></div>' +
      '</div>' +
      '<p class="form-error" id="editor-error" hidden></p>' +
      '<div class="modal-actions">' +
        '<button class="btn ghost" data-act="close-modal" type="button">取消</button>' +
        '<button class="btn primary" data-act="save" type="button">保存</button></div>';

    toggleBookFields($('#f-kind').value);
    $('#modal').hidden = false;
  }

  function toggleBookFields(kind) {
    var show = kind === 'book';
    $('#f-book-status').hidden = !show;
    $('#f-book-rating').hidden = !show;
  }

  function closeModal() { $('#modal').hidden = true; state.editing = null; }

  async function saveEditor() {
    var e = $('#editor-error'); e.hidden = true;
    var payload = {
      kind: $('#f-kind').value,
      title: $('#f-title').value.trim(),
      content: $('#f-content').value.trim(),
      source: $('#f-source').value.trim(),
      author: $('#f-author').value.trim(),
      category: $('#f-category').value.trim(),
      tags: $('#f-tags').value.split(/[,，、\s]+/).filter(Boolean),
      note: $('#f-note').value.trim(),
      status: $('#f-status').value,
      rating: $('#f-rating').value,
      familiarity: state.editing ? (state.editing.familiarity || 0) : 0,
      review_count: state.editing ? (state.editing.review_count || 0) : 0,
      review_at: $('#f-in-review').checked
        ? (state.editing && state.editing.review_at ? state.editing.review_at : tomorrow())
        : null
    };
    if (payload.kind !== 'book') { payload.status = ''; payload.rating = null; }
    if (!payload.title && !payload.content) { e.textContent = '请至少填写标题或正文'; e.hidden = false; return; }

    var btn = $('[data-act="save"]'); btn.disabled = true;
    try {
      if (state.editing) await S.update(state.editing.id, payload);
      else await S.create(payload);
      invalidate();
      closeModal();
      toast('已保存到云端');
      await loadView();
    } catch (err) {
      e.textContent = friendly(err); e.hidden = false;
    } finally { btn.disabled = false; }
  }

  function findItem(id) {
    var all = (state.allItems || []).concat(state.items || []);
    return all.find(function (x) { return String(x.id) === String(id); });
  }

  async function handleAction(act, el) {
    switch (act) {
      case 'new': openEditor(null, el.dataset.kind || 'excerpt'); break;
      case 'edit': {
        var item = findItem(el.dataset.id);
        if (item) openEditor(item, item.kind);
        else toast('条目已失效，请刷新', true);
        break;
      }
      case 'del': {
        var d = findItem(el.dataset.id);
        if (!d) return toast('条目已失效，请刷新', true);
        if (!confirm('确定删除「' + (d.title || String(d.content || '').slice(0, 16)) + '」吗？此操作不可撤销。')) return;
        try { await S.remove(d.id); invalidate(); toast('已删除'); await loadView(); }
        catch (e) { toast(friendly(e), true); }
        break;
      }
      case 'review': {
        var r = findItem(el.dataset.id);
        if (!r) return toast('条目已失效，请刷新', true);
        try {
          await S.update(r.id, Object.assign({}, r, { review_at: r.review_at ? null : tomorrow() }));
          invalidate();
          toast(r.review_at ? '已移出复习' : '已加入背诵复习');
          await loadView();
        } catch (e) { toast(friendly(e), true); }
        break;
      }
      case 'filter': {
        var g = el.dataset.group, v = el.dataset.val;
        if (g === 'category') state.category = v;
        if (g === 'status') state.status = v;
        state.page = 0;
        await renderList(state.view);
        break;
      }
      case 'more': state.page++; await renderList(state.view); break;
      case 'retry': await loadView(); break;
      case 'flip': state.flipped = true; drawReview(); break;
      case 'grade': await grade(el.dataset.g); break;
      case 'review-restart': await renderReview(); break;
      case 'close-modal': closeModal(); break;
      case 'save': await saveEditor(); break;
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bindEvents() {
    $('#btn-signin').addEventListener('click', signIn);
    $('#btn-signup').addEventListener('click', signUp);
    $('#btn-send-code').addEventListener('click', sendCode);
    $('#btn-forgot').addEventListener('click', function () {
      $('#reset-card').hidden = false;
      $('#reset-email').value = $('#auth-email').value;
      $('#reset-error').hidden = true;
    });
    $('#btn-reset-back').addEventListener('click', function () { $('#reset-card').hidden = true; });
    $('#btn-reset-send').addEventListener('click', resetSend);
    $('#btn-reset-confirm').addEventListener('click', resetConfirm);
    $('#btn-auth-settings').addEventListener('click', openSettings);
    $('#auth-password').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') signIn();
    });

    $('#btn-signout').addEventListener('click', signOut);
    $('#btn-settings').addEventListener('click', openSettings);
    $('#btn-close-settings').addEventListener('click', closeSettings);
    $('#btn-settings-cancel').addEventListener('click', closeSettings);
    $('#btn-settings-save').addEventListener('click', saveSettings);
    $('#settings').addEventListener('click', function (ev) {
      if (ev.target === $('#settings')) closeSettings();
    });

    $('#nav').addEventListener('click', function (ev) {
      var b = ev.target.closest('.nav-item');
      if (b) setView(b.dataset.view);
    });

    var searchTimer = null;
    $('#global-search').addEventListener('input', function (ev) {
      clearTimeout(searchTimer);
      var val = ev.target.value.trim();
      searchTimer = setTimeout(async function () {
        state.search = val;
        state.page = 0;
        if (state.view === 'overview' && val) setView('excerpt');
        else await loadView();
      }, 320);
    });

    // 所有列表 / 概览 / 复习区域内的按钮统一委托
    ['overview', 'excerpt', 'book', 'material', 'review'].forEach(function (v) {
      $('#view-' + v).addEventListener('click', function (ev) {
        var el = ev.target.closest('[data-act]');
        if (el) handleAction(el.dataset.act, el);
      });
      $('#view-' + v).addEventListener('change', function (ev) {
        var el = ev.target.closest('[data-act="tag"]');
        if (el) { state.tag = el.value; state.page = 0; renderList(state.view); }
      });
    });

    $('#modal').addEventListener('click', function (ev) {
      if (ev.target === $('#modal')) { closeModal(); return; }
      var el = ev.target.closest('[data-act]');
      if (el) handleAction(el.dataset.act, el);
    });
    $('#modal').addEventListener('change', function (ev) {
      if (ev.target.id === 'f-kind') toggleBookFields(ev.target.value);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeModal(); closeSettings(); }
    });
  }

  bindEvents();
  boot();
})();
