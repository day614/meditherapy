/* ---------- f749 협력사 평가표 설정(판 기록) — Supabase 먼저, 구글시트는 1분 작업 사본(회사만 · 개인용은 이 파일 없음 → VendorEval.js 시트 길) ----------
 * 켜지면(rb.vevTt=ok · 평가 원본 rb.vevDb=ok 일 때만) 화면이 rb_vtt_save(세션 · rb_once)로 바로 저장 · 서버 길 apiVevTplSave 도 rb_vtt_srv(같은 함수 하나).
 * 원본 표 rb_vev_tt(k · v · cur · js · by · at · sync) = 시트 숨김 탭 '_실행판_협력사평가표' 와 같은 줄. 저장한 트랜잭션에서 rb_conf vevConf 의 boms · tplV 도 맞춘다.
 * 읽기(vevTpl_ · apiVevTplOld · vevTplV_)도 켜지면 Supabase(VendorEval.js vevTtAny_). 화면은 읽기 토큰으로 rb_vev_tt 를 바로(RLS authenticated 읽기).
 * 켜기: m281 이주 뒤 1분 작업이 시트 줄을 올리고(시트가 비었으면 기본값 RB_VEV_TPL 줄) rb_conf vttConf 를 켜고 가짜 토큰 자체 시험(RB_SESSION) ·
 *       Supabase 지금 평가표 = 시트 지금 평가표 확인 → rb.vevTt=ok. 끄개 rb.vevTt=0(남은 sync 줄은 그대로 시트로 옮김) · 오류 rb.vevTtErr. */
function vevTtOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_('m281_vtt_once') && PropertiesService.getScriptProperties().getProperty('rb.vevTt') === 'ok' && vevDbOn_(); } catch (e) { return false; }
}
/** Supabase 원본 줄 → vevTtRows_ 모양(js 는 글자) */
function vevTtDbRows_(q) {
  var L = sbGetAllRaw_('/rest/v1/rb_vev_tt?select=k,v,cur,js,by,at' + (q ? '&' + q : '') + '&order=k,v');
  return (L || []).map(function (o) { return { k: String(o.k), v: String(o.v), cur: !!o.cur, js: JSON.stringify(o.js || {}), by: String(o.by || ''), at: String(o.at || '') }; });
}
function vevTtSrv_(t) {
  var r;
  try { r = sbRpc_('rb_vtt_srv', { p_email: String(me_() || ''), p_t: { base: String(t.base || ''), grades: t.grades, boms: t.boms } }); } catch (e) { throw vevSbErr_(e); }
  RB_VEV_TPL_MEMO = null;
  var out = vevTpl_();
  try { PropertiesService.getScriptProperties().setProperty('rb.vevTplV', String(out.v)); } catch (eP) { /* 넘어간다 */ }
  if (r && r.same) return { same: true, tpl: out };
  try { vevPub_(); } catch (eB) { /* 넘어간다 */ }
  return { tpl: out, changed: r && r.changed || [], removed: r && r.removed || [] };
}
function vevTtConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'vttConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
/** 1분 작업 — 켜기(처음) · 시트 사본 맞추기 */
function vevTtTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m281_vtt_once')) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.vevTt');
  if (st === 'ok' || st === '0') {
    if (!vevTtOn_()) {      // 끄개 · 평가 원본이 꺼짐 → 화면 · 서버 직접 저장도 막는다(시트 길로)
      var c = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.vttConf') || [])[0];
      if (c && c.v && c.v.on === '1') vevTtConf_(false);
    }
    vevTtSync_();
    return;
  }
  if (!vevDbOn_()) return;      // 평가(rb_vev)가 Supabase 원본이 된 뒤에만 — 쓰인 평가표 지우기 검사를 SQL 이 rb_vev 로 한다
  vevTtSeed_();
}
function vevTtSame_(a, b) {
  var n = function (v) {
    if (Array.isArray(v)) return v.map(n);
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function (k) { o[k] = n(v[k]); }); return o; }
    return v;
  };
  return JSON.stringify(n(a)) === JSON.stringify(n(b));
}
function vevTtSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'vevTtSeed')) return;
  try {
    var rows = vevTtRows_(vevTtSheet_(false)), A = [], at = {};
    if (!rows.length) {      // 아직 한 번도 저장 안 함 — 기본값을 그 판 줄로(시트에도 옮김 · 예전 평가 채점용)
      RB_VEV_TPL.boms.forEach(function (b) { A.push({ k: b.k, v: RB_VEV_TPL.v, cur: true, js: b, by: '기본값', at: RB_VEV_TPL.v, sync: 1 }); });
      A.push({ k: '_g', v: RB_VEV_TPL.v, cur: true, js: { v: RB_VEV_TPL.v, grades: RB_VEV_TPL.grades, order: RB_VEV_TPL.boms.map(function (b) { return b.k; }) }, by: '기본값', at: RB_VEV_TPL.v, sync: 1 });
    } else {
      rows.forEach(function (o) {
        var js; try { js = JSON.parse(o.js); } catch (e) { return; }      // 깨진 줄은 시트 길에서도 건너뜀
        var key = o.k + '|' + o.v;
        if (at[key] != null) A[at[key]] = null;      // 같은 키 · 판이 두 번이면 아래 줄
        at[key] = A.length; A.push({ k: o.k, v: o.v, cur: o.cur, js: js, by: o.by, at: o.at, sync: 0 });
      });
      A = A.filter(function (x) { return x; });
      if (!A.some(function (x) { return x.k === '_g' && x.cur; })) throw new Error('시트에 지금 판(_g) 줄이 없음 — 손으로 확인');
    }
    sbFetch_('delete', '/rest/v1/rb_vev_tt?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 20) sbFetch_('post', '/rest/v1/rb_vev_tt?on_conflict=k,v', A.slice(i, i + 20), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var n = sbGetAllRaw_('/rest/v1/rb_vev_tt?select=k').length;
    if (n !== A.length) throw new Error('올린 줄 수가 다름 ' + n + ' / ' + A.length);
    RB_VEV_TPL_MEMO = null;
    var T = vevTpl_(), D = sbRpc_('rb_vtt_tpl', {});      // 시트 지금 평가표 = Supabase 지금 평가표
    var pick = function (x) { return { v: String(x.v), grades: x.grades, boms: (x.boms || []).map(function (b) { var c = JSON.parse(JSON.stringify(b)); delete c.bv; return c; }) }; };
    if (!D || !vevTtSame_(pick(T), pick(D))) throw new Error('올린 지금 평가표가 시트와 다름');
    vevTtConf_(true);
    vevDbConf_(true);      // vevConf boms · tplV 를 지금 평가표로(평가 저장 검사)
    var t = '';
    try { sbRpcAnon_('rb_vtt_save', { p_token: 'vttselftest', p_t: {} }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (t) { vevTtConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.vevTt', 'ok'); P.setProperty('rb.vevTtAt', new Date().toISOString() + ' 줄 ' + A.length + ' · 판 ' + T.v);
    P.deleteProperty('rb.vevTtErr');
  } catch (e) {
    P.setProperty('rb.vevTtErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
  if (vevTtOn_()) { try { vevPub_(); } catch (eP) { /* 넘어간다 */ } }
}
/** Supabase 에서 바뀐 줄(sync>0)을 시트 사본에 — 키 · 판으로 찾아 그 줄을 고치거나 아래에 붙임 */
function vevTtSync_() {
  var A = sbFetch_('get', '/rest/v1/rb_vev_tt?select=*&sync=gt.0&order=k,v&limit=500') || [];
  if (!A.length) return;
  var lock = LockService.getScriptLock(), done = [], gv = '';
  if (!bgTryLock_(lock, 5000, 'vevTtSync')) return;
  try {
    var sh = vevTtSheet_(true), M = {}, L = RB_VEV_TT.HEAD.length, end = Math.max(sh.getLastRow(), 1), add = [];
    vevTtRows_(sh).forEach(function (o) { M[o.k + '|' + o.v] = o.row; });
    A.forEach(function (o) {
      var row = [String(o.k), String(o.v), o.cur ? 'Y' : '', JSON.stringify(o.js || {}), String(o.by || ''), String(o.at || '')], key = row[0] + '|' + row[1];
      if (M[key]) sh.getRange(M[key], 1, 1, L).setNumberFormat('@').setValues([row]);
      else { M[key] = end + 1 + add.length; add.push(row); }
      if (o.k === '_g' && o.cur && String(o.v) > gv) gv = String(o.v);
      done.push({ k: o.k, v: o.v, sync: o.sync });
    });
    if (add.length) sh.getRange(end + 1, 1, add.length, L).setNumberFormat('@').setValues(add);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (gv) { try { PropertiesService.getScriptProperties().setProperty('rb.vevTplV', gv); } catch (eP) { /* 넘어간다 */ } }
  if (done.length) sbRpc_('rb_vtt_synced', { p_rows: done });
}
