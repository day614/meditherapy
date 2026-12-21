/* ---------- 작업자 D(이관 마무리) — 시트에 먼저 쓰던 저장 셋을 Supabase 먼저로(회사만 · 개인용은 이 파일 없음 → 예전 서버 길) ----------
 * ① 품목 삭제(apiItemDelete — 미리보기 · 지우기) → rb_itd_do(m310): bom_rows · 품목 사본 · bom_log 를 바로, 시트는 rb_tab_job bom · it{del} → 1분 작업.
 * ② 일일보고 회신 받음(apiWaitReply) → rb_wr_do(m311): 샘플 진행 기록 사본(rb_sm2_psave — pgx · _pgPost) · 일일보고 다시 계산 표시.
 * ③ 단계 항목 일괄 처리 · 되돌리기(apiBulkItems · apiBulkItemsUndo) → rb_bi_do(m312): 진행 기록 사본 · 발주 사본 진행상태 · pgx/pdx · _pgPost(이력 · 대조).
 * 화면은 rb_itd_save · rb_wr_save · rb_bi_save(세션 rb_vev_sess · rb_once — m313), 서버 길은 rb_*_srv(같은 함수 하나).
 * 켜기: m313 이주 뒤 1분 작업 mgdDbTick_ 가 rb_conf mgdConf{itd,wr,bi}='1' 을 켜고 가짜 토큰 자체 시험(셋 다 RB_SESSION) → rb.mgdDb=ok.
 * 끄개 rb.mgdDb=0(1분 안에 mgdConf 끔 → SQL 이 RB_FALLBACK → 예전 길) · 오류 rb.mgdDbErr · 길마다 끄개 rb.mgdDb.itd / .wr / .bi = 0. */
var RB_MGD_KS = ['itd', 'wr', 'bi'];
function mgdDbOn_(k) {
  try {
    if (typeof sbMigDone_ !== 'function' || !sbMigDone_('m313_mgd_once')) return false;
    var P = PropertiesService.getScriptProperties();
    return P.getProperty('rb.mgdDb') === 'ok' && (!k || P.getProperty('rb.mgdDb.' + k) !== '0');
  } catch (e) { return false; }
}
function mgdDbConf_(on) {
  var P = PropertiesService.getScriptProperties(), v = {};
  RB_MGD_KS.forEach(function (k) { v[k] = on && P.getProperty('rb.mgdDb.' + k) !== '0' ? '1' : '0'; });
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mgdConf', v: v, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  P.setProperty('rb.mgdConfSent', JSON.stringify(v));
}
/** 대조가 다르면(odProgPost_) 내 길만 끈다 */
function mgdDbOff_(why) {
  var P = PropertiesService.getScriptProperties();
  P.setProperty('rb.mgdDb', '0'); P.setProperty('rb.mgdDbErr', new Date().toISOString() + ' 꺼짐 — ' + String(why || '').slice(0, 300));
  try { mgdDbConf_(false); } catch (e) { /* 1분 작업이 */ }
}
/** 1분 작업 */
function mgdDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m313_mgd_once')) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.mgdDb');
  if (st === 'ok') {      // 길마다 끄개가 바뀌었으면 다시 올림
    var want = {}; RB_MGD_KS.forEach(function (k) { want[k] = P.getProperty('rb.mgdDb.' + k) !== '0' ? '1' : '0'; });
    if (JSON.stringify(want) !== P.getProperty('rb.mgdConfSent')) mgdDbConf_(true);
    return;
  }
  if (st === '0') { if (P.getProperty('rb.mgdConfSent') !== JSON.stringify({ itd: '0', wr: '0', bi: '0' })) mgdDbConf_(false); return; }
  try {
    var bad = [];
    [['rb_itd_save', { p_token: 'mgdselftest', p_args: { code: 'X', apply: false } }],
     ['rb_wr_save', { p_token: 'mgdselftest', p_argj: '[]' }],
     ['rb_bi_save', { p_token: 'mgdselftest', p_fn: 'apiBulkItems', p_args: [] }]].forEach(function (c) {
      try { sbRpcAnon_(c[0], c[1]); bad.push(c[0] + ' 가짜 토큰이 통과함'); } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) bad.push(c[0] + ' ' + String(eT.message).slice(0, 150)); }
    });
    // 서비스 키 길은 공개 키로 부를 수 없어야 한다
    try { sbRpcAnon_('rb_itd_srv', { p_email: 'x@x', p_args: { code: 'X' } }); bad.push('rb_itd_srv 가 공개 키로 불림'); } catch (eS) { /* 막혀야 맞다 */ }
    if (bad.length) throw new Error('자체 시험 ' + bad.join(' · '));
    mgdDbConf_(true);
    P.setProperty('rb.mgdDb', 'ok'); P.setProperty('rb.mgdDbAt', new Date().toISOString());
    P.deleteProperty('rb.mgdDbErr');
  } catch (e) {
    try { mgdDbConf_(false); } catch (eC) { /* 넘어간다 */ }
    P.setProperty('rb.mgdDbErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  }
}
/** 서버 길도 같은 SQL 로. null = 예전 길(꺼짐 · RB_FALLBACK) · 규칙 오류는 예전 문구 그대로 throw */
function mgdSrv_(k, fn, body) {
  if (!mgdDbOn_(k)) return null;
  try { return sbRpc_(fn, body); }
  catch (e) {
    var m = String(e && e.message || e), mm = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(m), msg = mm ? JSON.parse('"' + mm[1] + '"') : m;
    if (/RB_FALLBACK/.test(msg)) return null;
    throw new Error(msg.replace(/^RB_(INPUT|BUSY) /, ''));
  }
}
/** 직접 저장 뒤 '지금 맞추기'(화면 kick · 서버 길 끝) — bom/it 일 · pgx · pj(_pgPost) 를 옮김. 실패해도 1분 작업이 */
function mgdAfter_(k) {
  try {
    if (k === 'itd') {
      if (typeof bomDbDrainIn_ === 'function') { try { bomDbDrainIn_(); } catch (eB) { /* 1분 작업이 */ } }
      if (typeof itemJobDrainIn_ === 'function') { try { itemJobDrainIn_(); } catch (eI) { /* 1분 작업이 */ } }
    } else if (typeof pjDrainIn_ === 'function') { try { pjDrainIn_(true); } catch (eP) { /* 1분 작업이 */ } }
  } catch (e) { /* 넘어간다 */ }
}
/** 화면 직접 저장 뒤 지금 맞추기(기다리지 않음) */
function apiMgdKick(k) {
  requireEditor_();
  k = RB_MGD_KS.indexOf(String(k)) > -1 ? String(k) : 'bi';
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, busy: 1 };
  try { mgdAfter_(k); } finally { lock.releaseLock(); }
  if (k === 'itd') {
    try { cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); cacheDrop_(RB_II_REF); } catch (eC) { /* 넘어간다 */ }
  }
  return { ok: true };
}
