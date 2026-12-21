/* ---------- f775 부자재 폐기 — Supabase 먼저, 구글시트는 1분 작업 사본(회사만 · 개인용은 이 파일 없음 → MatStock.js 시트 길) ----------
 * 켜지면(rb.mstDsp=ok) 화면이 rb_mst_dsp_save(세션 · rb_once)로 바로 저장 · 서버 길 apiMstDisp 도 rb_mst_dsp_srv(같은 함수 하나).
 * 켜기: m341 이주 뒤 1분 작업이 시트 줄을 올리고 rb_conf mstDspConf 를 켜고 가짜 토큰 자체 시험(RB_SESSION) → rb.mstDsp=ok. 끄개 rb.mstDsp=0 · 오류 rb.mstDspErr. */
function mstDspDbOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_('m341_mst_dsp_once') && PropertiesService.getScriptProperties().getProperty('rb.mstDsp') === 'ok'; } catch (e) { return false; }
}
function mstDspDbDo_(p) {
  try { return sbRpc_('rb_mst_dsp_srv', { p_email: String(me_() || ''), p_op: String(p.op || ''), p_body: p }); }
  catch (e) { var m = String(e && e.message || e), x = m.match(/RB_(?:INPUT|FALLBACK) ([^"\\]*)/); throw new Error(x ? x[1] : m); }
}
function mstDspDbList_() {
  return (sbGetAllRaw_('/rest/v1/rb_mst_dsp?select=' + RB_MST.DKEYS.join(',') + '&order=at.desc,id') || []).map(function (o) {
    var x = {}; RB_MST.DKEYS.forEach(function (k) { x[k] = o[k] == null ? '' : o[k]; }); return x;
  });
}
function mstDspDbConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstDspConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
/** 1분 작업 */
function mstDspDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m341_mst_dsp_once')) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.mstDsp');
  if (st === '0') { if (P.getProperty('rb.mstDspOff') !== '1') { mstDspDbConf_(false); P.setProperty('rb.mstDspOff', '1'); } return; }
  if (st !== 'ok') { mstDspDbSeed_(); return; }
  mstDspDbSync_();
}
function mstDspDbSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'mstDspSeed')) return;
  try {
    var v = mstDspRead_().v, seen = {}, A = [];
    v.forEach(function (r) {
      if (!r[0] || seen[r[0]]) return; seen[r[0]] = 1;
      var o = mstDspObj_(r); o.sync = 0;
      ['qty', 'price', 'amt', 'cost'].forEach(function (k) { if (o[k] === '') o[k] = k === 'qty' ? 0 : null; });
      if (o.state !== '취소') o.state = '폐기';
      A.push(o);
    });
    sbFetch_('delete', '/rest/v1/rb_mst_dsp?id=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 500) sbFetch_('post', '/rest/v1/rb_mst_dsp?on_conflict=id', A.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var n = sbGetAllRaw_('/rest/v1/rb_mst_dsp?select=id').length;
    if (n !== A.length) throw new Error('올린 줄 수가 다름 ' + n + ' / ' + A.length);
    mstDspDbConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_mst_dsp_save', { p_token: 'mstdspselftest', p_op: 'cancel', p_body: { ids: [] } }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (t) { mstDspDbConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.mstDsp', 'ok'); P.setProperty('rb.mstDspAt', new Date().toISOString() + ' 줄 ' + A.length);
    P.deleteProperty('rb.mstDspErr'); P.deleteProperty('rb.mstDspOff');
  } catch (e) {
    P.setProperty('rb.mstDspErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
/** Supabase 에서 바뀐 줄(sync>0)을 시트 사본에 */
function mstDspDbSync_() {
  var A = sbFetch_('get', '/rest/v1/rb_mst_dsp?select=*&sync=gt.0&order=at,id&limit=1000') || [];
  if (!A.length) return;
  var lock = LockService.getScriptLock(), done = [];
  if (!bgTryLock_(lock, 5000, 'mstDspSync')) return;
  try {
    var R = mstDspRead_(), sh = R.sh, M = {}, L = RB_MST.DHEAD.length, end = R.v.length + 1, add = [];
    R.v.forEach(function (r, i) { if (r[0]) M[r[0]] = i + 2; });
    A.forEach(function (o) {
      var row = mstDspRow_(o);
      if (M[o.id]) sh.getRange(M[o.id], 1, 1, L).setNumberFormat('@').setValues([row]);
      else { M[o.id] = end + 1 + add.length; add.push(row); }
      done.push({ id: o.id, sync: o.sync });
    });
    if (add.length) {
      if (sh.getMaxRows() < end + add.length) sh.insertRowsAfter(sh.getMaxRows(), end + add.length - sh.getMaxRows());
      sh.getRange(end + 1, 1, add.length, L).setNumberFormat('@').setValues(add);
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (done.length) sbRpc_('rb_mst_dsp_synced', { p_rows: done });
  var nOn = A.filter(function (o) { return o.state === '폐기'; }).length, nOff = A.length - nOn;
  var cs = A.reduce(function (s, o) { return s + (o.state === '폐기' ? Number(o.cost) || 0 : 0); }, 0);
  try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 폐기', after: (nOn ? '폐기 ' + nOn + '품목' + (cs ? ' · 폐기 비용 ' + cs.toLocaleString() + '원' : '') : '') + (nOn && nOff ? ' · ' : '') + (nOff ? '취소 ' + nOff + '품목' : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
}
