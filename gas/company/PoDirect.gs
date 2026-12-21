/**
 * ============================================================
 * f497(안): 발주 등록 · 품목코드 등록 · 업체 추가 · 기안 원복 · 상신 대기 · 상신 완료 — Supabase 함수로 바로(SQL m095~m097 · 회사 전용)
 * ------------------------------------------------------------
 * 화면이 rb_once → rb_co_create · rb_item_reg · rb_vendor_add · rb_po_redraft · rb_po_pend_add · rb_po_pend_drop · rb_po_submit 을 부르면
 * Supabase 사본(발주 DB · 지급 줄 · 품목 DB · 상신 대기 rb_conf 'poPend')이 그 자리에서 바뀌고 진짜 결과가 돌아온다. 시트 · 이력 · AP 는 뒤에서:
 *  ① 발주 DB 새 줄 rb_tab_job 'pdx' {add:[{id,row,w}]} — pdxDrainIn_(PdDirect.js)가 tvRepApply_ 새 줄(addAt) 규칙으로
 *  ② 지급 줄 'ln' — lnDbDrainIn_(예전 직접 저장과 같은 모양 · post 가 발주 행 맞추기 · AP)
 *  ③ 품목 DB 새 줄 'it' {add} — itemJobDrainIn_(IssueDb.js) 가 appendItems_ 로(슬랙 신규 코드 알림 그대로)
 *  ④ 'pj' fn '_poPost' — poDirectPost_ : 이력(누른 사람 · 누른 때) · 통화 기록(진행 기록 _cur) · 업체 설정(list.vendor) · 캐시 · AP — 할 일 차례 그대로
 * 켜짐(rb_conf 'poConf' · on='1' · parts)은 poConfPublish_ 가 1분 작업에서 올린다. 끄개 rb.poDirect=0.
 * ============================================================
 */
var RB_PO_MIG = 'm095_po_direct';

function poDirectMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_(RB_PO_MIG); }

/** 켜짐 · 열 위치 · 목록 — 발주 DB 직접 저장(pdConf) 조건 위에 지급 줄 · 품목 DB 직접 저장 조건 */
function poConfBuild_(why) {
  var P = PropertiesService.getScriptProperties();
  var pd = typeof pdConfBuild_ === 'function' ? pdConfBuild_() : { on: '0', why: 'PdDirect 없음' };
  var off = why || '';
  if (!off && !poDirectMig_()) off = 'SQL ' + RB_PO_MIG + ' 전';
  if (!off && str_(P.getProperty('rb.poDirect')) === '0') off = '끔(rb.poDirect=0)';
  if (!off && pd.on !== '1') off = '발주 DB 직접 저장 꺼짐(' + str_(pd.why) + ')';
  var c = { on: off ? '0' : '1', why: off, at: new Date().toISOString(), build: RB_BUILD, parts: {}, why_: {} };
  var part = function (k, ok, w) { c.parts[k] = ok ? '1' : '0'; if (!ok) c.why_[k] = w; };
  var lnOk = false, lnW = '';
  try { lnOk = typeof lnSaveOn_ === 'function' && lnSaveOn_() && !P.getProperty('rb.lndirty'); if (!lnOk) lnW = '지급 줄 직접 저장 꺼짐 · 시트 앞섬'; } catch (eL) { lnW = String(eL.message).slice(0, 80); }
  var itOk = typeof itemDbOn_ === 'function' && itemDbOn_() && !!str_(P.getProperty('rb.itemSync'));
  part('it', itOk, '품목 DB 직접 저장 꺼짐(rb.itemDb · 사본 맞추기 전)');
  part('ln', lnOk, lnW);
  part('co', lnOk && itOk, '지급 줄 · 품목 DB 직접 저장 조건');
  part('vd', true, '');
  try { poPendImport_(); } catch (eI) { /* 다음 1분 */ }
  part('pp', sbMigDone_('m097_po_pend') && poPendSbOn_(), 'SQL m097 · 상신 대기 옮기기 전');
  var ph = null; try { ph = JSON.parse(P.getProperty('rb.pdHead') || 'null'); } catch (e) { ph = null; }
  if (ph && ph.head) {
    var C = { hr: ph.hr || 1, head: ph.head, idx: headerIndex_(ph.head) }, S = statusFieldCols_(C);
    S.arr = colIdx_(C.idx, ['제품입고일']); S.hasParts = dbHasParts_(C, S.inQty); S.partial = RB.PARTIAL_MAX;
    c.cols = S;
  } else if (!off) { c.on = '0'; c.why = '머리글 정보 없음'; }
  try {
    var cfg = readConfig_(), ch = choicesOf_(cfg);
    c.choices = { cat: ch.cat, brand: ch.brand, channel: ch.channel, team: ch.team, chByBrand: ch.chByBrand || {} };
    c.vendorCfg = splitList_(cfg[RB_VENDOR_KEY]);
  } catch (eC) { if (!off) { c.on = '0'; c.why = '설정 못 읽음'; } }
  try { var bci = bomCheckItem_(stepsFast_('po')); c.bomKey = bci ? bci.key : ''; } catch (eB) { c.parts.pp = '0'; c.why_.pp = 'BOM 확인 항목 못 읽음'; }
  c.brandAlias = RB_BRAND_ALIAS; c.china = { kw: RB.CHINA_KEYWORD, mul: RB.CHINA_MULTIPLIER };
  return c;
}
function poConfPublish_(force, why) {
  if (!sbKey_() || !poDirectMig_()) return null;
  var c = poConfBuild_(why), sig = JSON.stringify([c.on, c.why, c.parts, c.cols, c.choices, c.vendorCfg]), cc = CacheService.getScriptCache();
  if (!force && cc.get('po:conf') === sig) return c;
  sbRpc_('rb_po_conf_put', { p_conf: c });
  cc.put('po:conf', sig, 600);
  return c;
}

/** f497: 상신 대기 원본이 Supabase(rb_conf 'poPend')인지 — m097 뒤 한 번 옮기면(rb.poPendSb) 그 뒤로는 늘 */
function poPendSbOn_() {
  try { return !!PropertiesService.getScriptProperties().getProperty('rb.poPendSb') && !!sbKey_(); } catch (e) { return false; }
}
/** 처음 한 번: 스크립트 속성(rb:popend)의 상신 대기를 Supabase 로(잠금 안 · 이미 있으면 그대로) */
function poPendImport_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.poPendSb') || !sbKey_() || !sbMigDone_('m097_po_pend')) return;
  var lock = null;
  if (!bomHoldsLock_()) { lock = pdLock_(); if (!bgTryLock_(lock, 20000, 'poPendImport_')) return; }
  try { var o = poPendRead_(); sbRpc_('rb_po_pend_import', { p_o: o }); P.setProperty('rb.poPendSb', new Date().toISOString() + ' ' + Object.keys(o).length + '건'); }
  finally { if (lock) lock.releaseLock(); }
}

/** pj '_poPost' — 직접 저장 뒷정리. RB_ME_AS = 누른 사람 · RB_J_AT = 누른 때 */
function poDirectPost_(p) {
  p = p || {};
  if (p.kind === 'create') {
    try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 */ }
    pdDirectPost_({ audits: p.audits || [], ap: true });      // 이력 '실행판 신규 등록' · 캐시 · 변경 번호 · AP
    if (p.cur && p.id) {      // 단가 통화(기본값과 다를 때만) — 예전과 같이 진행 기록 checks._cur
      try { editProgress_(p.id, p.meta || {}, 'po', function (st) { st.checks._cur = p.cur; }); } catch (eCur) { return { warn: '통화 기록(' + p.cur + ')은 못 남김: ' + eCur.message }; }
    }
    return {};
  }
  if (p.kind === 'vendor') {
    var name = str_(p.name), added = false, lock = pdLock_();
    waitLock_(lock);
    try {
      var cur = splitList_(readConfig_()[RB_VENDOR_KEY]);
      if (cur.indexOf(name) < 0) { cur.push(name); var patch = {}; patch[RB_VENDOR_KEY] = cur.join(', '); writeConfigNoLock_(patch); added = true; }
    } finally { lock.releaseLock(); }
    cacheDrop_(RB_VENDOR_CACHE);
    if (added) { try { appendHist_([{ at: new Date(RB_J_AT || Date.now()), kind: '설정', item: '업체 목록', before: '', after: name + ' 추가', where: '_실행판_설정 ' + RB_VENDOR_KEY }]); } catch (e) { /* 넘어간다 */ } }
    try { poConfPublish_(true); } catch (eP) { /* 1분 작업이 */ }
    return {};
  }
  if (p.kind === 'redraft') return pdDirectPost_(Object.assign({}, p, { kind: 'poCancel' }));      // 품의 취소와 같은 뒷정리(rb.docq · 진행 기록 상신일/승인일)
  if (p.kind === 'submit') return poSubmitPost_(p);
  throw new Error('모르는 뒷정리 ' + p.kind);
}

/** 상신 완료 뒷정리 — 품의번호 대기열(rb.docq) · 이력 · 캐시 · AP. 진행 기록(상신일 · 체크)과 발주 DB 칸은 SQL 이 이미 바꿨다 */
function poSubmitPost_(p) {
  try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 */ }
  if (typeof pgxDrainIn_ === 'function') { try { pgxDrainIn_(); } catch (eG) { /* 1분 작업이 */ } }
  var out = pdDirectPost_({ audits: p.audits || [], ap: true });      // 이력(품의번호(일괄) · 진행상태 · 결재문서번호) · 캐시 · AP
  if (p.docq && p.docq.length) {      // apiBulkDoc0_ 와 같게: 품의번호 대기열(그 건 ID 로 — 같은 품의번호의 다른 줄까지 상신되지 않게) → 상신 항목 체크 + 상신일
    var lock = pdLock_();
    waitLock_(lock);
    try {
      var q = docQueueRead_(), today0 = ymd_(new Date(RB_J_AT || Date.now()));
      p.docq.forEach(function (w) { var key = RB_ID_RE.test(str_(w.id)) ? 'id:' + w.id : norm_(p.no); if (!q[key]) q[key] = today0; });
      docQueueWrite_(q);
    } finally { lock.releaseLock(); }
    try { markSubmitted_(p.docq, /^\d{4}-\d{2}-\d{2}$/.test(str_(p.day)) ? str_(p.day) : ymd_(new Date())); } catch (eM) { out.warn = '상신일 · 체크는 못 넣음: ' + eM.message; }
  }
  return out;
}

/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) — 발주 DB 새 줄 · 지급 줄 · 품목 DB · 내 뒷정리 */
function apiPoKick() {
  var n = 0;
  try { cacheDrop_(rowsCacheKey_('po')); bumpVer_('r'); } catch (eC) { /* 넘어간다 */ }
  try { n += pdxDrainIn_(); } catch (e) { /* 1분 작업이 */ }
  try { if (typeof apiLinesKick === 'function') n += Number(apiLinesKick()) || 0; } catch (e2) { /* 1분 작업이 */ }
  try { if (typeof itemJobDrain_ === 'function') n += itemJobDrain_() || 0; } catch (e3) { /* 1분 작업이 */ }
  try { if (typeof pjDrainIn_ === 'function') n += pjDrainIn_(true) || 0; } catch (e4) { /* 1분 작업이 */ }
  var left = 0;
  try { left = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=in.(pj,pdx,ln,it)&done_at=is.null&limit=50') || []).length; } catch (e5) { left = 0; }
  return { n: n, left: left };
}

/** 자체 시험 — SQL 끝 · poConf 켜짐 · 공개 키로 부르면 세션 검사를 먼저(가짜 토큰 → RB_SESSION · 아무것도 안 바뀜). 통과 → rb.poDirectTest=ok → 세션 pos=1 */
function poDirectSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.poDirectTest'))) || !poDirectMig_()) return;
  try {
    var cf = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.poConf') || [])[0];
    if (!cf || !cf.v || str_(cf.v.on) !== '1') { P.setProperty('rb.poDirectTest', '기다림 ' + new Date().toISOString() + ' ' + str_(cf && cf.v && cf.v.why)); return; }
    var call = function (fn, args) { try { sbRpcAnon_(fn, { p_token: 'selftest-no-session', p_args: args }); return ''; } catch (e) { return String(e && e.message || e); } };
    var T = [['rb_co_create', [{ id: 'RB000000-000000', name: 'selftest' }]], ['rb_item_reg', ['ZZ0000TEST', 'selftest']], ['rb_vendor_add', ['selftest']], ['rb_po_redraft', [[], 'selftest']]];
    if (sbMigDone_('m097_po_pend')) T = T.concat([['rb_po_pend_add', [[]]], ['rb_po_pend_drop', ['x']], ['rb_po_submit', ['x', 'x-2026-1', '']]]);
    T.forEach(function (t) { var m = call(t[0], t[1]); if (!/RB_SESSION/.test(m)) throw new Error(t[0] + ' 응답이 다름: ' + m.slice(0, 150)); });
    P.setProperty('rb.poDirectTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.poDirectTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}
