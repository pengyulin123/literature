/**
 * 统一数据层
 * ------------------------------------------------------------------
 * 两种后端的数据库都是 PostgREST，查询构建器 API 完全一致，
 * 所以这里的业务查询只有一份，切换后端不需要改任何业务代码。
 *
 * 关键约定：
 *  - 客户端永远不发送 owner_id，由数据库的 DEFAULT auth.uid() 与 RLS 决定归属。
 *  - 每次写操作都 .select() 回读；空数组代表被 RLS 拒绝，必须当成失败处理。
 */
(function () {
  'use strict';

  var backend = null;

  function init() {
    backend = window.LIT_ADAPTERS.create();
    return backend;
  }

  function current() {
    if (!backend) throw new Error('数据层尚未初始化');
    return backend;
  }

  function table() {
    return current().table();
  }

  function normalize(p) {
    return {
      kind: p.kind || 'excerpt',
      title: String(p.title || '').trim(),
      content: String(p.content || ''),
      source: String(p.source || ''),
      author: String(p.author || ''),
      category: String(p.category || ''),
      tags: Array.isArray(p.tags) ? p.tags.filter(Boolean) : [],
      rating: (p.rating === '' || p.rating == null) ? null : Number(p.rating),
      status: String(p.status || ''),
      familiarity: Number(p.familiarity || 0),
      review_at: p.review_at || null,
      review_count: Number(p.review_count || 0),
      note: String(p.note || '')
    };
  }

  function buildQuery(filters) {
    var f = filters || {};
    var q = table().select('*').order('created_at', { ascending: false });

    if (f.kind) q = q.eq('kind', f.kind);
    if (f.category) q = q.eq('category', f.category);
    if (f.tag) q = q.contains('tags', [f.tag]);
    if (f.reviewOnly) q = q.not('review_at', 'is', null);
    if (f.status) q = q.eq('status', f.status);

    var s = String(f.search || '').trim()
      .replace(/[%(),\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 80);
    if (s) {
      q = q.or([
        'title.ilike.%' + s + '%',
        'content.ilike.%' + s + '%',
        'source.ilike.%' + s + '%',
        'author.ilike.%' + s + '%',
        'note.ilike.%' + s + '%'
      ].join(','));
    }

    if (f.pageSize) {
      var from = (f.page || 0) * f.pageSize;
      q = q.range(from, from + f.pageSize - 1);
    } else {
      q = q.limit(f.limit || 300);
    }
    return q;
  }

  function explain(error) {
    if (!error) return '未知错误';
    var code = error.code || '';
    if (code === '42P01') return '数据表 entries 不存在，请先执行建表脚本。';
    if (code === '42501') return '没有访问权限，请确认已登录并检查 RLS 策略。';
    if (code === '23505') return '这条内容已经存在了。';
    if (error.status === 401 || error.status === 403) return '登录状态已失效，请重新登录。';
    return error.message || error.msg || '请求失败，请稍后重试。';
  }

  async function list(filters) {
    var r = await buildQuery(filters);
    if (r.error) throw new Error(explain(r.error));
    return r.data || [];
  }

  async function count(filters) {
    var f = Object.assign({}, filters || {});
    var q = table().select('*', { count: 'exact', head: true });
    if (f.kind) q = q.eq('kind', f.kind);
    if (f.reviewOnly) q = q.not('review_at', 'is', null);
    if (f.dueBefore) q = q.not('review_at', 'is', null).lte('review_at', f.dueBefore);
    var r = await q;
    if (r.error) throw new Error(explain(r.error));
    return r.count || 0;
  }

  async function create(payload) {
    var row = normalize(payload);
    if (!row.title && !row.content) throw new Error('请至少填写标题或正文');
    var r = await table().insert(row).select();
    if (r.error) throw new Error(explain(r.error));
    if (!r.data || !r.data.length) throw new Error('写入未生效：可能是未登录或没有权限。');
    return r.data[0];
  }

  async function update(id, patch) {
    var row = normalize(patch);
    row.updated_at = new Date().toISOString();
    var r = await table().update(row).eq('id', id).select();
    if (r.error) throw new Error(explain(r.error));
    if (!r.data || !r.data.length) throw new Error('未找到该条目，或它不是当前账号的数据。');
    return r.data[0];
  }

  async function remove(id) {
    var r = await table().delete().eq('id', id).select();
    if (r.error) throw new Error(explain(r.error));
    if (!r.data || !r.data.length) throw new Error('未找到该条目，或它不是当前账号的数据。');
    return true;
  }

  window.LIT_STORE = {
    init: init,
    current: current,
    list: list,
    count: count,
    create: create,
    update: update,
    remove: remove,
    explain: explain
  };
})();
