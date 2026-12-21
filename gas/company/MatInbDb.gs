/**
 * ============================================================
 * BOM 자재 입고 — Supabase 원본(SQL m140_mat_inb) · 회사용만 (공통 길은 MatInb.js)
 * ------------------------------------------------------------
 *  · 화면은 세션 표로 rb_mat_save / rb_mat_get 을 바로 부른다(세션 'mi'). 서버 길(apiMatInbSave · apiMatInbGet)도 같은 함수(rb_mat_save_srv · rb_mat_get_srv).
 *  · 켜기(1분 작업 matDbTick_): SQL m140 뒤 자체 시험(matDbSelfTest_ — 서버 길 더하기 · 고치기 · 판 확인 · 지우기 · 연결 막기 · 공개 키로 표 안 읽힘 · 없는 세션)
 *    → 스크립트 잠금 안에서 시트 탭(켜기 전 서버 길로 적은 것)을 rb_mat_import 로 옮기고 rb_conf 'miConf' 켬 → rb.matDb = ok.
 *    (잠금 안이라 그사이 시트 길 저장이 끼지 않는다 — 시트 길도 같은 스크립트 잠금.)
 *  · 시트 사본: rb_tab_job(tab='mi')이 있으면 matDbDrainIn_ 이 두 탭을 Supabase 값 전체로 다시 쓴다(줄 수가 적다 — 칸 맞추기보다 단순 · 틀릴 일 없음).
 *  · 끄기: 스크립트 속성 rb.matDb 를 지우면 서버 길은 시트로 — 단 그동안 Supabase 에만 있는 줄은 시트 사본에 이미 있다(1분 작업). 화면 직접은 rb_conf miConf on≠1 이면 RB_FALLBACK.
 * ============================================================
 */
function matDbMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m140_mat_inb'); }
function matDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.matDb'))) && !!sbKey_() && matDbMig_(); } catch (e) { return false; } }

/** 서비스 키로 부르기 — 오류는 함수가 낸 문구 그대로 */
function matDbRpc_(fn, args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify(args || {}), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('자재 입고 저장 실패(Supabase ' + code + ')')); }
  return txt ? JSON.parse(txt) : null;
}
function matDbGet_(oid) { return matDbRpc_('rb_mat_get_srv', { p_oid: oid }); }
function matDbSave_(op, args) {
  var r = matDbRpc_('rb_mat_save_srv', { p_email: str_(me_()).toLowerCase(), p_op: str_(op), p_args: args || {} });
  try { journalTriggerEnsure_(true); } catch (e) { /* 1분 작업이 곧 맞춘다 */ }
  return r;
}

/** Supabase 전체(1000줄씩) */
function matDbAll_(path) {
  var out = [], off = 0;
  while (true) {
    var L = sbFetch_('get', path + (path.indexOf('?') > -1 ? '&' : '?') + 'limit=1000&offset=' + off) || [];
    out = out.concat(L);
    if (L.length < 1000) break;
    off += 1000;
    if (off > 200000) throw new Error('자재 입고 줄이 너무 많습니다');
  }
  return out;
}
/** 시트 사본 맞추기: 남은 'mi' 일이 있으면 두 탭을 Supabase 값으로 다시 쓴다. force = 일이 없어도(첫 켜기 뒤 · 손으로) */
function matDbDrainIn_(force) {
  if (!matDbOn_()) return 0;
  var J = sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.mi&done_at=is.null&order=id&limit=500') || [];
  if (!J.length && !force) return 0;
  var A = matDbAll_('/rest/v1/rb_mat_inb?select=id,oid,code,d,qty,memo,by_email,at,upd_by,upd_at,ver&order=oid,code,d,at,id');
  var B = matDbAll_('/rest/v1/rb_mat_link?select=oid,code,link,by_email,at&order=oid,code');
  var put = function (sh, head, rows) {
    var lr = sh.getLastRow();
    if (rows.length + 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows.length + 1 - sh.getMaxRows());
    if (rows.length) { var rg = sh.getRange(2, 1, rows.length, head.length); rg.setNumberFormat('@'); rg.setValues(rows); }
    if (lr > rows.length + 1) sh.getRange(rows.length + 2, 1, lr - rows.length - 1, head.length).clearContent();
  };
  put(tab_(RB_MAT_TAB, RB_MAT_HEAD), RB_MAT_HEAD, A.map(function (x) {
    return [str_(x.id), str_(x.oid), str_(x.code), str_(x.d), String(x.qty == null ? '' : x.qty), str_(x.memo), str_(x.by_email), str_(x.at), str_(x.upd_by), str_(x.upd_at), String(x.ver || 1)];
  }));
  put(tab_(RB_MATL_TAB, RB_MATL_HEAD), RB_MATL_HEAD, B.map(function (x) { return [str_(x.oid), str_(x.code), str_(x.link), str_(x.by_email), str_(x.at)]; }));
  SpreadsheetApp.flush();
  if (J.length) sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + J.map(function (x) { return x.id; }).join(',') + ')', { done_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
  if (J.length) { try { apRefreshSoon_(); } catch (eA) { /* 20시에 */ } }      // f504: 화면이 바로 저장한(rb_mat_save) 자재 입고도 AP 탭에
  try { PropertiesService.getScriptProperties().setProperty('rb.matSync', new Date().toISOString() + ' 줄 ' + A.length + ' · 연결 ' + B.length + ' · 일 ' + J.length); } catch (eP) { /* 넘어간다 */ }
  return J.length;
}

/** 자체 시험 → 시트에 있던 것 옮기기 → 켬 */
function matDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (!sbKey_() || !matDbMig_() || /^ok/.test(str_(P.getProperty('rb.matDb')))) return;
  var c = CacheService.getScriptCache(); if (c.get('sb:matTest')) return; c.put('sb:matTest', '1', 240);      // 실패하면 4분 뒤 다시
  var T = 'selftest@rb.local', O = '__rbtest_mat__', id = 'mi_selftest_' + Date.now().toString(36);
  try {
    var ex = function (f, want) { var e0 = null; try { f(); } catch (e) { e0 = e; } if (!e0 || !new RegExp(want).test(String(e0.message))) throw new Error(want + ' 가 안 남: ' + (e0 ? e0.message : '통과함')); };
    var a = matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'add', p_args: { oid: O, id: id, code: 'HP9999AA1', d: '2026-01-02', qty: '1,500', memo: '시험' } });
    if (!a || !a.lines || a.lines.length !== 1 || Number(a.lines[0].qty) !== 1500 || a.lines[0].d !== '2026-01-02') throw new Error('더하기 결과가 다름: ' + JSON.stringify(a).slice(0, 160));
    var a2 = matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'add', p_args: { oid: O, id: id, code: 'HP9999AA1', d: '2026-01-02', qty: '1500', memo: '시험' } });
    if (!a2 || !a2.again || a2.lines.length !== 1) throw new Error('같은 요청 다시가 두 줄이 됨');
    var s = matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'set', p_args: { oid: O, id: id, d: '2026-01-03', qty: '7', memo: '', ver: 1 } });
    if (!s || s.lines[0].ver !== 2 || Number(s.lines[0].qty) !== 7) throw new Error('고치기 결과가 다름');
    ex(function () { matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'set', p_args: { oid: O, id: id, d: '2026-01-03', qty: '8', ver: 1 } }); }, 'RB_MAT_CHANGED');
    ex(function () { matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'add', p_args: { oid: O, id: id + 'x', code: 'HP9999AA1', d: '2026-02-30', qty: '1' } }); }, 'RB_MAT_BAD');
    ex(function () { matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'link', p_args: { oid: O, code: 'HP9999AA1', link: 'S1' } }); }, 'RB_MAT_HAS_LINES');
    var dl = matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'del', p_args: { oid: O, id: id, ver: 2 } });
    if (!dl || dl.lines.length) throw new Error('지우기 결과가 다름');
    matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'link', p_args: { oid: O, code: 'HP9999AA1', link: 'S1' } });
    ex(function () { matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'add', p_args: { oid: O, id: id + 'y', code: 'HP9999AA1', d: '2026-01-02', qty: '1' } }); }, 'RB_MAT_LINKED');
    matDbRpc_('rb_mat_save_srv', { p_email: T, p_op: 'link', p_args: { oid: O, code: 'HP9999AA1', link: '' } });
    ex(function () { sbRpcAnon_('rb_mat_save', { p_token: 'not-a-session', p_op: 'add', p_args: {} }); }, 'RB_SESSION');
    ex(function () { sbRpcAnon_('rb_mat_save_srv', { p_email: T, p_op: 'add', p_args: {} }); }, '40[13]|permission');
    var k = sbAnon_(), rr = sbHttp_(sbUrl_() + '/rest/v1/rb_mat_inb?select=id&limit=1', { headers: { apikey: k, Authorization: 'Bearer ' + k }, muteHttpExceptions: true });
    if (rr.getResponseCode() === 200 && (JSON.parse(rr.getContentText() || '[]') || []).length) throw new Error('공개 키로 자재 입고 표가 읽힘(RLS 확인)');
    // 시험 흔적 지우기(기록 · 시트 일)
    sbFetch_('delete', '/rest/v1/rb_mat_log?oid=eq.' + O, undefined, { Prefer: 'return=minimal' });
    sbFetch_('delete', '/rest/v1/rb_tab_job?tab=eq.mi&' + encodeURIComponent('job->>oid') + '=eq.' + O, undefined, { Prefer: 'return=minimal' });
    // 켜기 — 시트 길 저장과 겹치지 않게 같은 스크립트 잠금 안에서 옮기고 켠다
    var lock = LockService.getScriptLock();
    if (!bgTryLock_(lock, 20000)) throw new Error('잠금을 못 잡아 다음에 켭니다');
    var n;
    try {
      var S = matSheetRead_();
      n = matDbRpc_('rb_mat_import', { p_rows: S.lines.map(function (x) { return { id: x.id, oid: x.oid, code: x.code, d: x.d, qty: String(x.qty), memo: x.memo, by: x.by, at: x.at, updBy: x.updBy, updAt: x.updAt || '', ver: String(x.ver) }; }),
        p_links: S.links.map(function (x) { return { oid: x.oid, code: x.code, link: x.link, by: x.by, at: x.at }; }), p_on: false });
      if (n && n.bad) throw new Error('시트 줄 ' + n.bad + '개를 옮기지 못해 켜지 않습니다(입고일 · 수량 모양 확인 — ' + RB_MAT_TAB + ')');      // 켜면 사본 맞추기가 시트를 Supabase 값으로 다시 써 그 줄이 사라진다
      matDbRpc_('rb_mat_import', { p_rows: [], p_links: [], p_on: true });
      P.setProperty('rb.matDb', 'ok ' + new Date().toISOString() + ' · 시트에서 옮김 줄 ' + (n && n.lines) + ' · 연결 ' + (n && n.links));
    } finally { lock.releaseLock(); }
    try { matDbDrainIn_(true); } catch (eD) { /* 다음 1분에 */ }
  } catch (e) {
    P.setProperty('rb.matDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
/** 1분 작업 */
function matDbTick_() {
  try { matDbSelfTest_(); } catch (e) { /* 다음 1분에 */ }
  try { matDbDrainIn_(false); } catch (e2) { try { PropertiesService.getScriptProperties().setProperty('rb.matJobErr', new Date().toISOString() + ' ' + String(e2 && e2.message || e2).slice(0, 300)); } catch (e3) { /* 넘어간다 */ } }
}
