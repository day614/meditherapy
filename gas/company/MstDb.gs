/* ---------- f747 부자재 사용 이력 — Supabase 먼저, 구글시트는 1분 작업 사본(회사만 · 개인용은 이 파일 없음 → MatStock.js 시트 길) ----------
 * 담당자(2026-12-14): "순서가 Supabase 에 올리고 그다음 구글시트 — 그게 빠르다".
 * 켜지면(rb.mstDb=ok) 화면이 rb_mst_use_save(세션 · rb_once)로 바로 저장 · 서버 길 apiMstUseSave 도 rb_mst_use_srv(같은 함수 하나).
 * 시트 숨김 탭 '_실행판_부자재사용'은 보기용 사본 — mstDbTick_ 가 sync>0 줄을 옮기고 rb_mst_use_synced 로 내림.
 * 켜기: m271 이주 뒤 1분 작업이 시트 줄을 올리고 rb_conf mstConf 를 켜고 가짜 토큰 자체 시험(RB_SESSION) → rb.mstDb=ok. 끄개 rb.mstDb=0 · 오류 rb.mstDbErr. */
function mstDbOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_('m271_mst_once') && PropertiesService.getScriptProperties().getProperty('rb.mstDb') === 'ok'; } catch (e) { return false; }
}
function mstDbKey_(mk, code, id) { return mstK_(mk) + '|' + String(code || '').toUpperCase().replace(/\s/g, '') + '|' + String(id || '').trim(); }
function mstDbSave_(p) {
  try { return sbRpc_('rb_mst_use_srv', { p_email: String(me_() || ''), p_sig: String(p.sig || ''), p_list: Array.isArray(p.list) ? p.list : [] }); }
  catch (e) { var m = String(e && e.message || e), x = m.match(/RB_(?:INPUT|FALLBACK) ([^"\\]*)/); throw new Error(x ? x[1] : m); }
}
function mstDbRow_(o) { return [o.mk, o.code, o.oid, o.at, o.p, o.name, o.batch, o.qty, o.per, o.need, o.st, o.base, o.state, o.first, o.last, o.gone, o.who]; }
/** 기록 읽기(Supabase 원본) — apiMstUseLog 모양 */
function mstDbLog_() {
  var L = sbGetAllRaw_('/rest/v1/rb_mst_use?select=*&order=k');
  var c = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.mstUseSig') || [])[0];
  return { list: (L || []).map(function (o) { return mstUseObj_(mstDbRow_(o)); }), sig: c && c.v && c.v.sig || '', db: 1 };
}
/** 1분 작업 */
function mstDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m271_mst_once')) return;
  var st = PropertiesService.getScriptProperties().getProperty('rb.mstDb');
  if (st === '0') return;
  if (st !== 'ok') { mstDbSeed_(); return; }
  mstDbSync_();
}
function mstDbConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
function mstDbSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'mstDbSeed')) return;
  try {
    var v = mstUseRead_().v, seen = {}, A = [];
    v.forEach(function (r) {
      var k = mstDbKey_(r[0], r[1], r[2]); if (!r[0] || !r[1] || !r[2] || seen[k]) return; seen[k] = 1;
      A.push({ k: k, mk: r[0], code: r[1], oid: r[2], at: r[3], p: r[4], name: r[5], batch: r[6], qty: r[7], per: r[8], need: r[9], st: r[10], base: r[11], state: r[12], first: r[13], last: r[14], gone: r[15], who: r[16], sync: 0 });
    });
    sbFetch_('delete', '/rest/v1/rb_mst_use?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 500) sbFetch_('post', '/rest/v1/rb_mst_use?on_conflict=k', A.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var n = sbGetAllRaw_('/rest/v1/rb_mst_use?select=k').length;
    if (n !== A.length) throw new Error('올린 줄 수가 다름 ' + n + ' / ' + A.length);
    sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstUseSig', v: { sig: P.getProperty('rb.mstUseSig') || '', at: P.getProperty('rb.mstUseAt') || '' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    mstDbConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_mst_use_save', { p_token: 'mstselftest', p_sig: '', p_list: [] }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (t) { mstDbConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.mstDb', 'ok'); P.setProperty('rb.mstDbAt', new Date().toISOString() + ' 줄 ' + A.length);
    P.deleteProperty('rb.mstDbErr');
    try { CacheService.getScriptCache().remove(RB_MST.CK); } catch (eC) { /* 넘어간다 */ }
  } catch (e) {
    P.setProperty('rb.mstDbErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
/** Supabase 에서 바뀐 줄(sync>0)을 시트 사본에 */
function mstDbSync_() {
  var A = sbFetch_('get', '/rest/v1/rb_mst_use?select=*&sync=gt.0&limit=1000') || [];
  if (!A.length) return;
  var lock = LockService.getScriptLock(), done = [];
  if (!bgTryLock_(lock, 5000, 'mstDbSync')) return;
  try {
    var R = mstUseRead_(), sh = R.sh, M = {}, L = RB_MST.UHEAD.length, end = R.v.length + 1;
    R.v.forEach(function (r, i) { M[mstDbKey_(r[0], r[1], r[2])] = i + 2; });
    var add = [];
    A.forEach(function (o) {
      var row = mstDbRow_(o).map(function (x) { return x == null ? '' : String(x); });
      if (M[o.k]) sh.getRange(M[o.k], 1, 1, L).setNumberFormat('@').setValues([row]);
      else { M[o.k] = end + 1 + add.length; add.push(row); }
      done.push({ k: o.k, sync: o.sync });
    });
    if (add.length) {
      if (sh.getMaxRows() < end + add.length) sh.insertRowsAfter(sh.getMaxRows(), end + add.length - sh.getMaxRows());
      sh.getRange(end + 1, 1, add.length, L).setNumberFormat('@').setValues(add);
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (done.length) sbRpc_('rb_mst_use_synced', { p_rows: done });
  var nAdd = A.filter(function (o) { return o.state === '차감' && o.sync === 1 && o.first === o.last; }).length, nGone = A.filter(function (o) { return o.state === '빠짐'; }).length;
  try { if ((nAdd || nGone) && typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 사용 이력', after: (nAdd ? '새 차감 ' + nAdd + '건' : '') + (nAdd && nGone ? ' · ' : '') + (nGone ? '빠짐 ' + nGone + '건' : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
}
