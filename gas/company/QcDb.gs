/* ---------- 작업자 B(f748 뒤) 견적서 변환 — 시트 저장 · 이력을 Supabase 먼저, 구글시트는 1분 작업 사본(회사만 · 개인용은 이 파일 없음 → QcSave.js 시트 길) ----------
 * 켜지면(rb.qcDb=ok) 화면이 rb_qc_save · rb_qc_hist_save(세션 · rb_once)로 바로 저장 · 서버 길 apiQcSave · apiQcHistPut 도 rb_qc_srv(같은 함수 하나).
 * 이력 목록 · 다시 열기(apiQcHist · apiQcHistGet)도 Supabase 원본에서(화면은 읽기 토큰으로 바로).
 * 시트 '견적변환' · 숨김 '_실행판_견적변환이력' 은 보기용 사본 — qcDbTick_ 가 sync>0 줄을 옮기고 rb_qc_synced 로 내림(이력 JSON 은 시트 칸 한도라 49000자 넘으면 사본만 비움).
 * 켜기: m291 이주 뒤 1분 작업이 두 탭 줄을 올리고 rb_conf qcConf(on · head · url)를 켜고 가짜 토큰 자체 시험(RB_SESSION) → rb.qcDb=ok.
 * 끄개 rb.qcDb=0(다음 1분에 qcConf 도 끔 — 화면 · 서버 모두 시트 길) · 오류 rb.qcDbErr. 다시 켜려면 rb.qcDb 를 지움(시트에서 다시 올림 — 남은 사본 일부터 옮김). */
var QC_DB_MIG = 'm291_qc_once';
function qcDbOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_(QC_DB_MIG) && PropertiesService.getScriptProperties().getProperty('rb.qcDb') === 'ok'; } catch (e) { return false; }
}
function qcDbSrv_(op, arg) {
  try { return sbRpc_('rb_qc_srv', { p_email: String(me_() || ''), p_op: op, p_arg: arg }); }
  catch (e) { var m = String(e && e.message || e), x = m.match(/RB_(?:INPUT|FALLBACK) ([^"\\]*)/); throw new Error(x ? x[1] : m); }
}
function qcDbAt_(v, full) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', full || v.getHours() || v.getMinutes() ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  return v;
}
/** 이력 목록 — apiQcHist 모양(새 것 먼저 · 300개 · JSON 빼고) */
function qcDbHistList_() {
  var L = sbFetch_('get', '/rest/v1/rb_qc_hist?select=hid,at,who,supplier,pino,date,kind,n,items,total,link,can&order=at.desc,ord.asc&limit=300') || [];
  return L.map(function (r) { return { hid: String(r.hid), at: String(r.at || ''), who: String(r.who || ''), supplier: String(r.supplier || ''), piNo: String(r.pino || ''), date: String(r.date || ''), kind: String(r.kind || ''), n: Number(r.n) || 0, items: String(r.items || ''), total: String(r.total || ''), link: String(r.link || ''), can: !!r.can }; });
}
function qcDbHistGet_(hid) {
  var L = sbFetch_('get', '/rest/v1/rb_qc_hist?select=js&hid=eq.' + encodeURIComponent(String(hid))) || [];
  if (!L.length) throw new Error('이력에서 찾지 못했습니다.');
  if (!L[0].js) throw new Error('이 견적서는 내용이 커서 이력에 저장되지 않았습니다.');
  return String(L[0].js);
}
function qcDbConf_(on) {
  var ss = ss_(), sh = ss.getSheetByName(QC_TAB), url = sh ? ss.getUrl() + '#gid=' + sh.getSheetId() : ss.getUrl();
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'qcConf', v: { on: on ? '1' : '0', head: QC_HEAD.slice(3), url: url }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  PropertiesService.getScriptProperties().setProperty('rb.qcHeadSig', on ? JSON.stringify(QC_HEAD).length + ':' + QC_HEAD.join('|').slice(-60) : '');
}
/** 1분 작업 */
function qcDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_(QC_DB_MIG)) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.qcDb');
  if (st === '0') { if (P.getProperty('rb.qcConfOff') !== '1') { qcDbConf_(false); P.setProperty('rb.qcConfOff', '1'); } return; }
  if (st !== 'ok') { qcDbSeed_(); return; }
  if (P.getProperty('rb.qcHeadSig') !== JSON.stringify(QC_HEAD).length + ':' + QC_HEAD.join('|').slice(-60)) qcDbConf_(true);      // 칸이 늘었으면(QC_HEAD) 다시 올림
  qcDbSync_();
}
function qcDbSeed_() {
  var P = PropertiesService.getScriptProperties();
  try {      // 예전에 켜졌다 꺼진 뒤 다시 켜는 것 — 사본에 아직 안 옮긴 줄이 있으면 먼저(지우기 전에)
    if ((sbFetch_('get', '/rest/v1/rb_qc_row?select=k&sync=gt.0&limit=1') || []).length || (sbFetch_('get', '/rest/v1/rb_qc_hist?select=hid&sync=gt.0&limit=1') || []).length) qcDbSync_();
  } catch (eS) { P.setProperty('rb.qcDbErr', new Date().toISOString() + ' 남은 사본 ' + String(eS.message).slice(0, 200)); return; }
  var lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'qcDbSeed')) return;
  try {
    var ss = ss_(), sh = qcRowSheet_(ss), hs = qcHistSheet_(ss), A = [], B = [], seen = {}, seenH = {};
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, QC_HEAD.length).getValues().forEach(function (r) {
      var k = String(r[0] || ''); if (!k || seen[k]) return; seen[k] = 1;
      var cells = {}; QC_HEAD.slice(3).forEach(function (h, i) { var v = qcDbAt_(r[i + 3]); cells[h] = typeof v === 'number' ? v : String(v == null ? '' : v); });
      A.push({ k: k, at: String(qcDbAt_(r[1], 1) || ''), who: String(r[2] || ''), cells: cells, sync: 0 });
    });
    if (hs.getLastRow() > 1) hs.getRange(2, 1, hs.getLastRow() - 1, QC_HIST_HEAD.length).getValues().forEach(function (r) {
      var k = String(r[0] || ''); if (!k || seenH[k]) return; seenH[k] = 1;
      B.push({ hid: k, at: String(qcDbAt_(r[1], 1) || ''), who: String(r[2] || ''), supplier: String(r[3]), pino: String(r[4]), date: String(qcDbAt_(r[5])), kind: String(r[6]), n: Number(r[7]) || 0, items: String(r[8]), total: String(r[9]), link: String(r[10]), js: String(r[11] || ''), sync: 0 });
    });
    sbFetch_('delete', '/rest/v1/rb_qc_row?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    sbFetch_('delete', '/rest/v1/rb_qc_hist?hid=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 200) sbFetch_('post', '/rest/v1/rb_qc_row?on_conflict=k', A.slice(i, i + 200), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    for (var j = 0; j < B.length; j += 40) sbFetch_('post', '/rest/v1/rb_qc_hist?on_conflict=hid', B.slice(j, j + 40), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var n1 = sbGetAllRaw_('/rest/v1/rb_qc_row?select=k').length, n2 = sbGetAllRaw_('/rest/v1/rb_qc_hist?select=hid').length;
    if (n1 !== A.length || n2 !== B.length) throw new Error('올린 줄 수가 다름 ' + n1 + '/' + A.length + ' · 이력 ' + n2 + '/' + B.length);
    qcDbConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_qc_save', { p_token: 'qcselftest', p_rows: [], p_hist: [] }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (!t) try { sbRpcAnon_('rb_qc_hist_save', { p_token: 'qcselftest', p_hist: [] }); t = '가짜 토큰이 통과함(이력)'; } catch (eT2) { if (!/RB_SESSION/.test(String(eT2.message))) t = String(eT2.message).slice(0, 200); }
    if (t) { qcDbConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.qcDb', 'ok'); P.setProperty('rb.qcDbAt', new Date().toISOString() + ' 줄 ' + A.length + ' · 이력 ' + B.length);
    P.deleteProperty('rb.qcDbErr'); P.deleteProperty('rb.qcConfOff');
  } catch (e) {
    P.setProperty('rb.qcDbErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
/** Supabase 에서 바뀐 줄(sync>0)을 시트 사본 두 탭에 — 같은 키면 그 줄 · 아니면 아래에 */
function qcDbSync_() {
  var A = sbFetch_('get', '/rest/v1/rb_qc_row?select=*&sync=gt.0&order=ord&limit=500') || [], B = sbFetch_('get', '/rest/v1/rb_qc_hist?select=*&sync=gt.0&order=ord&limit=100') || [];
  if (!A.length && !B.length) return;
  var lock = LockService.getScriptLock(), done = [];
  if (!bgTryLock_(lock, 5000, 'qcDbSync')) return;
  try {
    var ss = ss_();
    if (A.length) {
      var sh = qcRowSheet_(ss), L = QC_HEAD.length, n = sh.getLastRow() - 1, M = {}, txt = qcTxtCols_(), add = [];
      (n > 0 ? sh.getRange(2, 1, n, 1).getValues() : []).forEach(function (r, i) { var k = String(r[0]); if (k && !M[k]) M[k] = i + 2; });
      A.forEach(function (o) {
        var c = o.cells || {}, vals = [o.k, o.at, o.who].concat(QC_HEAD.slice(3).map(function (h) { var v = c[h]; return v == null ? '' : v; }));
        if (M[o.k]) { txt.forEach(function (i) { sh.getRange(M[o.k], i + 1).setNumberFormat('@'); }); sh.getRange(M[o.k], 1, 1, L).setValues([vals]); }
        else { M[o.k] = 'add'; add.push(vals); }
        done.push({ k: o.k, sync: o.sync });
      });
      if (add.length) {
        var at = sh.getLastRow() + 1;
        if (sh.getMaxRows() < at + add.length - 1) sh.insertRowsAfter(sh.getMaxRows(), at + add.length - 1 - sh.getMaxRows());
        txt.forEach(function (i) { sh.getRange(at, i + 1, add.length, 1).setNumberFormat('@'); });
        sh.getRange(at, 1, add.length, L).setValues(add);
      }
    }
    if (B.length) {
      var hs = qcHistSheet_(ss), hn = hs.getLastRow() - 1, H = {}, addH = [];
      (hn > 0 ? hs.getRange(2, 1, hn, 1).getValues() : []).forEach(function (r, i) { var k = String(r[0]); if (k && !H[k]) H[k] = i + 2; });
      B.forEach(function (o) {
        var js = String(o.js || ''); if (js.length > 49000) js = '';      // 시트 칸 한도 — 원본(Supabase)에는 그대로
        var vals = [o.hid, o.at, o.who, o.supplier, o.pino, o.date, o.kind, Number(o.n) || 0, o.items, o.total, o.link, js].map(function (v) { return v == null ? '' : v; });
        if (H[o.hid]) { var r = H[o.hid]; hs.getRange(r, 1, 1, 11).setNumberFormat('@'); hs.getRange(r, 8).setNumberFormat('0'); hs.getRange(r, 1, 1, vals.length).setValues([vals]); }
        else { H[o.hid] = 'add'; addH.push(vals); }
        done.push({ hid: o.hid, sync: o.sync });
      });
      if (addH.length) {
        var at2 = hs.getLastRow() + 1;
        if (hs.getMaxRows() < at2 + addH.length - 1) hs.insertRowsAfter(hs.getMaxRows(), at2 + addH.length - 1 - hs.getMaxRows());
        hs.getRange(at2, 1, addH.length, 11).setNumberFormat('@'); hs.getRange(at2, 8, addH.length, 1).setNumberFormat('0');
        hs.getRange(at2, 1, addH.length, QC_HIST_HEAD.length).setValues(addH);
      }
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  if (done.length) sbRpc_('rb_qc_synced', { p_rows: done });
}
