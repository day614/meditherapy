/* ---------- f753 부자재 재고 발주 연결 — Supabase 먼저, 구글시트는 1분 작업 사본(회사만 · 개인용은 이 파일 없음 → MatStock.js 시트 길) ----------
 * 켜지면(rb.mstLnk=ok) 화면이 rb_mst_lnk_save(세션 · rb_once)로 바로 저장 · 서버 길 apiMstLinkSave 도 rb_mst_lnk_srv(같은 함수 하나).
 * 켜기: m331 이주 뒤 1분 작업이 시트 줄을 올리고 rb_conf mstLnkConf 를 켜고 가짜 토큰 자체 시험(RB_SESSION) → rb.mstLnk=ok. 끄개 rb.mstLnk=0 · 오류 rb.mstLnkErr. */
function mstLnkDbOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_('m331_mst_lnk_once') && PropertiesService.getScriptProperties().getProperty('rb.mstLnk') === 'ok'; } catch (e) { return false; }
}
function mstLnkDbSave_(p) {
  try { return sbRpc_('rb_mst_lnk_srv', { p_email: String(me_() || ''), p_mk: p.mk, p_code: p.code, p_ids: p.ids }); }
  catch (e) { var m = String(e && e.message || e), x = m.match(/RB_(?:INPUT|FALLBACK) ([^"\\]*)/); throw new Error(x ? x[1] : m); }
}
function mstLnkDbLinks_() {
  return (sbGetAllRaw_('/rest/v1/rb_mst_lnk?select=mk,code,oid,who,at&state=eq.%EC%97%B0%EA%B2%B0&order=k') || []).map(function (o) { return { mk: o.mk, code: o.code, id: o.oid, who: o.who, at: o.at }; });
}
function mstLnkDbConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstLnkConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
/** 1분 작업 */
function mstLnkDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m331_mst_lnk_once')) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.mstLnk');
  if (st === '0') { if (P.getProperty('rb.mstLnkOff') !== '1') { mstLnkDbConf_(false); P.setProperty('rb.mstLnkOff', '1'); } return; }
  if (st !== 'ok') { mstLnkDbSeed_(); return; }
  mstLnkDbSync_();
}
function mstLnkDbSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'mstLnkSeed')) return;
  try {
    var v = mstLnkRead_().v, seen = {}, A = [];
    v.forEach(function (r) {
      var k = mstLnkKey_(r[0], r[1], r[2]); if (!r[0] || !r[1] || !r[2] || seen[k]) return; seen[k] = 1;
      A.push({ k: k, mk: r[0], code: String(r[1]).toUpperCase().replace(/\s/g, ''), oid: String(r[2]).trim(), state: r[3] === '연결' ? '연결' : '풀림', who: r[4], at: r[5], sync: 0 });
    });
    sbFetch_('delete', '/rest/v1/rb_mst_lnk?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 500) sbFetch_('post', '/rest/v1/rb_mst_lnk?on_conflict=k', A.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var n = sbGetAllRaw_('/rest/v1/rb_mst_lnk?select=k').length;
    if (n !== A.length) throw new Error('올린 줄 수가 다름 ' + n + ' / ' + A.length);
    mstLnkDbConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_mst_lnk_save', { p_token: 'mstlnkselftest', p_mk: 'x', p_code: 'x', p_ids: [] }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (t) { mstLnkDbConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.mstLnk', 'ok'); P.setProperty('rb.mstLnkAt', new Date().toISOString() + ' 줄 ' + A.length);
    P.deleteProperty('rb.mstLnkErr'); P.deleteProperty('rb.mstLnkOff');
  } catch (e) {
    P.setProperty('rb.mstLnkErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
/** Supabase 에서 바뀐 줄(sync>0)을 시트 사본에 */
function mstLnkDbSync_() {
  var A = sbFetch_('get', '/rest/v1/rb_mst_lnk?select=*&sync=gt.0&limit=1000') || [];
  if (!A.length) return;
  var lock = LockService.getScriptLock(), done = [];
  if (!bgTryLock_(lock, 5000, 'mstLnkSync')) return;
  try {
    var R = mstLnkRead_(), sh = R.sh, M = {}, L = RB_MST.LHEAD.length, end = R.v.length + 1, add = [];
    R.v.forEach(function (r, i) { M[mstLnkKey_(r[0], r[1], r[2])] = i + 2; });
    A.forEach(function (o) {
      var row = [o.mk, o.code, o.oid, o.state, o.who, o.at].map(function (x) { return x == null ? '' : String(x); });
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
  if (done.length) sbRpc_('rb_mst_lnk_synced', { p_rows: done });
  var nOn = A.filter(function (o) { return o.state === '연결'; }).length, nOff = A.length - nOn;
  try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 발주 연결', after: (nOn ? '걸기 ' + nOn + '건' : '') + (nOn && nOff ? ' · ' : '') + (nOff ? '풀기 ' + nOff + '건' : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
}
