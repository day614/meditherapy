/**
 * ============================================================
 * f491(안): 진행상태 바꾸기 · 품의 취소 — Supabase 함수로 바로(SQL m081_pd_direct · rb_od_state · rb_po_cancel)
 * ------------------------------------------------------------
 * 화면이 rb_once → rb_od_state / rb_po_cancel 을 부르면 Supabase 발주 DB 사본(sheet_rows '_실행판_발주')의 칸이 그 자리에서 바뀌고
 * 진짜 결과(before · skipped …)가 돌아온다. 시트는 뒤에서 맞춘다:
 *  ① 시트 맞추기 일 rb_tab_job tab='pdx' {rows:[{id,row,cols}]} — pdxDrainIn_ 가 그 칸의 '지금 Supabase 값'을 시트에(가상 저장 대기열 rb.tv.pd.* 를 먼저 옮긴 뒤).
 *     값을 일에 담지 않고 지금 사본에서 읽으므로 차례가 뒤바뀌어도 시트 = 사본.
 *  ② 뒷정리 일 rb_tab_job tab='pj' fn='_pdPost' — pjDrainIn_ 가 다른 할 일과 차례대로: 이력(누른 때 · 누른 사람) · 품의번호 대기열(rb.docq) ·
 *     진행 기록 상신일/승인일 · 체크 지움(poCancelProg_) · 첫 화면 캐시 · 변경 번호 · AP.
 * 켜짐(rb_conf 'pdConf' · on='1')은 pdConfPublish_ 가 올린다: 발주 DB Supabase 먼저(tvOn_('pd') === true) · 시트 앞섬(rb.pddirty) 없음 ·
 * 사본 있음 · 머리글 정보(rb.pdHead.st) 있음 · SQL m081 끝 · rb.pdDirect !== '0'(끄개). 올리기는 rb_pd_conf_put(같은 advisory lock — 진행 중인 직접 저장이 끝난 뒤 바뀜).
 * 진행 장부(j1:)에 상태 올리기/내리기(bump · down)가 남은 건 · pj/od/ln 대기열에 남은 건은 SQL 이 RB_FALLBACK '앞선 저장' → 화면은 예전 할 일 길(차례 지킴).
 * ============================================================
 */
var RB_PDX_IN = false, RB_PDX_NONE_SKIP = false;      // NONE_SKIP: 전체 맞추기 — '없음' 캐시를 믿지 않고 꼭 본다

function pdDirectMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m081_pd_direct'); }

/** 열 위치 · 머리글 이름(검사용) · 켜짐 — rb.pdHead(전체 맞추기가 실제 시트에서 적음)로 만든다 */
function pdConfBuild_(why) {
  var P = PropertiesService.getScriptProperties(), ph = null;
  try { ph = JSON.parse(P.getProperty('rb.pdHead') || 'null'); } catch (e) { ph = null; }
  if (ph && ph.head && !(ph.st >= 0)) { try { ph.st = colIdx_(headerIndex_(ph.head), [RB_KEY.STATE]); } catch (eSt) { /* 전체 맞추기 뒤 */ } }      // f492: 진행상태 열은 적어 둔 머리글에서(전체 맞추기는 시트가 앞설 때만 돌아 st 가 안 생겼다)
  var d = tvDefs_().pd, off = '';
  if (why) off = why;
  else if (!pdDirectMig_()) off = 'SQL m081 전';
  else if (str_(P.getProperty('rb.pdDirect')) === '0') off = '끔(rb.pdDirect=0)';
  else if (tvOn_('pd') !== true) off = '발주 DB Supabase 먼저 꺼짐';
  else if (P.getProperty(tvP_('pd', 'dirty'))) off = '시트가 Supabase 보다 앞섬';
  else if (!str_(P.getProperty(tvP_('pd', 'mirror')))) off = '사본 없음';
  else if (!mirrorBuildOk_(str_(P.getProperty(tvP_('pd', 'mirror'))).split(' ')[2])) off = '사본이 다른 판';
  else if (!ph || !ph.head || !(ph.idc >= 0) || !(ph.st >= 0)) off = '머리글 정보 없음(전체 맞추기 뒤)';
  var c = { tab: d.tab, on: off ? '0' : '1', why: off, at: new Date().toISOString(), build: RB_BUILD };
  if (ph && ph.head) {
    var idx = headerIndex_(ph.head), head = ph.head;
    var col = function (names) { return colIdx_(idx, names); };
    c.hr = ph.hr || 1; c.idc = ph.idc; c.state = ph.st >= 0 ? ph.st : -1;
    c.doc = col(['품의번호']); c.apNo = col(['결재문서번호']); c.code = col(['품목코드']); c.name = col(['품목명']);
    c.ord = col(['발주일']);      // f493: 진행 기록 직접 저장(rb_pg_save)이 상신일 · 승인일을 지울 때 — 발주일이 있으면 '발주' 밑으로 안 내림(lowerStatesLocked_)
    c.names = {};
    [[c.idc, RB_KEY.ID], [c.state, RB_KEY.STATE], [c.doc], [c.apNo], [c.code], [c.ord]].forEach(function (x) {
      if (!(x[0] >= 0)) return;
      c.names[String(x[0])] = x[0] < head.length && str_(head[x[0]]) ? str_(head[x[0]]) : (x[1] || '');
    });
  }
  return c;
}
/** rb_conf 'pdConf' + 'gate:rb_od_state' · 'gate:rb_po_cancel' 올리기 — 바뀌었거나 force 일 때만(1분 작업 · 시트 앞섬 · 전체 맞추기가 부른다) */
function pdConfPublish_(force, why) {
  if (!sbKey_() || !pdDirectMig_()) return null;
  var c = pdConfBuild_(why), sig = JSON.stringify([c.on, c.why, c.hr, c.idc, c.state, c.doc, c.apNo, c.code, c.ord, c.names]), cc = CacheService.getScriptCache();
  if (!force && cc.get('pd:conf') === sig) return c;
  sbRpc_('rb_pd_conf_put', { p_conf: c });      // SQL 이 같은 잠금(rb_tab_pd)을 잡고 바꾼다 — 진행 중인 직접 저장이 다 끝난 뒤
  cc.put('pd:conf', sig, 600);
  return c;
}

/** 진행 장부(j1:)에 상태 올리기 · 내리기가 남은 건 — rb_conf 'pdJ'.ids. add = 이제 적을 건ID(적기 전에 먼저 올린다) */
function pdJournalPublish_(add) {
  if (!sbKey_() || !pdDirectMig_()) return;
  var ids = {};
  try { journalList_().forEach(function (x) { if (x.op.mode === 'po' && (x.op.bump || x.op.down || !RB_J_KINDS[x.op.kind])) ids[str_(x.op.id)] = 1; }); } catch (e) { /* 못 읽으면 아래 add 만 */ }
  if (add) ids[str_(add)] = 1;
  var sig = Object.keys(ids).sort().join(','), cc = CacheService.getScriptCache();
  if (!add && cc.get('pd:j') === sig) return;
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'pdJ', v: { ids: ids, at: new Date().toISOString() }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  cc.put('pd:j', sig, 600);
}

/**
 * 시트 맞추기(pdx) — 잠금은 쥔 채(held) 또는 여기서 잡는다. 가상 저장 대기열(rb.tv.pd.*)을 먼저 옮긴 뒤,
 * 일에 적힌 건 · 칸을 지금 Supabase 값으로 시트에 쓴다. 실패하면 일을 되돌린다(다음에 다시). 돌려줌 옮긴 일 수
 */
function pdxDrainIn_(held) {
  if (RB_PDX_IN || !sbKey_() || !pdDirectMig_()) return 0;
  var cc = CacheService.getScriptCache();
  if (!RB_PDX_NONE_SKIP && cc.get('pdx:none')) return 0;
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pdx&done_at=is.null&order=id&limit=' + (RB_IS_BG ? 60 : 200)) || [];      // f503(sf2): 1분 작업은 60개씩
  if (!L.length) { cc.put('pdx:none', '1', 5); return 0; }
  // f503(sf2): Supabase 읽기(일에 적힌 줄의 지금 값 · 밀린 줄 찾기)는 잠금 밖에서 — 예전엔 잠금을 쥔 채 줄마다 물었다(밀린 줄이 많으면 수십 초).
  //   읽은 뒤 바뀐 값은 그 저장이 새 pdx 일을 남기므로 다음 맞추기가 다시 쓴다(차례는 일 번호 순).
  var d = tvDefs_().pd, ids = L.map(function (J) { return J.id; });
  var want = {};      // 행 → { id, cols{} }
  L.forEach(function (J) { ((J.job || {}).rows || []).forEach(function (r) { var w = want[r.row] || (want[r.row] = { id: str_(r.id), cols: {} }); (r.cols || []).forEach(function (c) { w.cols[c] = 1; }); }); });
  var rows = Object.keys(want);
  var got = rows.length ? (sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&row=in.(' + rows.join(',') + ')') || []) : [];
  var byRow = {}; got.forEach(function (x) { byRow[Number(x.row)] = x.cells || []; });
  var idc = d.key[0] - 1, job = { k: 'pd', at: Date.now(), put: {}, del: [], add: [] }, lost = 0;
  rows.forEach(function (r) {
    var w = want[r], cells = byRow[Number(r)];
    if (!cells || str_(lnDec_(cells[idc])) !== w.id) {      // 줄이 밀렸다 — 실행판ID 로 다시
      var q = sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&' + encodeURIComponent('cells->>' + idc) + '=eq.' + encodeURIComponent(w.id)) || [];
      if (q.length !== 1) { lost++; return; }
      cells = q[0].cells || [];
    }
    var p = job.put[w.id] || (job.put[w.id] = {});
    Object.keys(w.cols).forEach(function (c) { p[Number(c) + 1] = lnRawEnc_(lnDec_(cells[Number(c)])); });
  });
  L.forEach(function (J) { ((J.job || {}).add || []).forEach(function (x) { if (x && x.id && Number(x.row) > 1) (job.addAt || (job.addAt = [])).push({ r: Number(x.row), key: str_(x.id), w: x.w || {} }); }); });      // f497: 발주 등록 직접(rb_co_create) — 새 줄(tvVirtualCommit_ 새 줄과 같은 addAt)
  var lk = null, prev = RB_LOCK_OBJ;
  if (!held && !bomHoldsLock_()) { lk = LockService.getScriptLock(); if (!bgTryLock_(lk, 30000, 'pdxDrainIn_')) return 0; RB_LOCK_OBJ = lk; }
  RB_PDX_IN = true;
  var claimedX = [];
  try {
    if (tvRepKeys_('pd').length) tvRepDrain_('pd');      // 가상 저장 대기열 먼저(그보다 앞선 값이 나중에 덮지 않게)
    // 2026-11-23: 가져온 일만 확인한다(CfDirect 와 같은 틀) — 값은 잠금 밖에서 읽었으므로, 그사이 다른 실행이 일부라도 먼저 옮겼으면
    //   이 값이 옛 값일 수 있다 → 가져온 것을 되돌려 두고 이번엔 쓰지 않는다(다음 맞추기가 새로 읽는다). 예전엔 옛 값을 시트에 써 Supabase 와 영영 어긋났다.
    var gotX = sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + ids.join(',') + ')&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
    var gotIdsX = gotX.map(function (x) { return x.id; });
    claimedX = gotIdsX;
    if (gotIdsX.length < ids.length) {
      if (gotIdsX.length) sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + gotIdsX.join(',') + ')', { done_at: null }, { Prefer: 'return=minimal' });
      claimedX = [];
      cc.remove('pdx:none');
      return 0;
    }
    if (Object.keys(job.put).length || (job.addAt && job.addAt.length)) {
      var sh = ss_().getSheetByName(d.tab);
      if (!sh) throw new Error(d.label + ' 탭이 없습니다.');
      var r2 = tvRepApply_(d, sh, [job]);
      if (r2.miss) lost += r2.miss;
      SpreadsheetApp.flush();
    }
    if (lost) tvDirty_('pd', '직접 저장 시트 맞추기: 건을 못 찾음 ' + lost);
    cc.remove('pdx:none');
    return L.length;
  } catch (e) {
    try { if (claimedX.length) sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + claimedX.join(',') + ')', { done_at: null }, { Prefer: 'return=minimal' }); } catch (eU) { /* 다음에 */ }      // 2026-11-23: 내가 가져온 일만 되돌린다
    try { PropertiesService.getScriptProperties().setProperty('rb.pdxErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ }
    throw e;
  } finally {
    RB_PDX_IN = false;
    if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; }
  }
}

/** 품의 취소의 진행 기록 쪽(poCancel_ 와 같은 규칙) — 상신일 · 승인일 · 그 날짜 체크 · 자동 상신 표시 지움. 실패 문구를 돌려줌('' = 됨) */
function poCancelProg_(ids) {
  if (!ids || !ids.length) return '';
  try {
    var M = metaFast_('po'), slots = dateSlots_(M.steps, M.cfg, 'po');
    bulkEditProgress_(ids, 'po', function (st) {
      var ch = false;
      ['submitted', 'approved'].forEach(function (f) { if (st.dates[f]) { delete st.dates[f]; ch = true; } if (checkByDate_(st.checks, slots, f, false).length) ch = true; });
      if (st.dates.__docAuto) { delete st.dates.__docAuto; ch = true; }
      return ch ? undefined : false;
    });
    return '';
  } catch (eP) { return '진행 기록(상신일 · 체크)은 못 지움: ' + eP.message; }
}
/** 품의번호 대기열(자동 상신)에서 뺀다 — 잠금 안 */
function poCancelDocq_(ids) {
  var q = docQueueRead_(), qch = false;
  (ids || []).forEach(function (w) { if (q['id:' + w.id]) { delete q['id:' + w.id]; qch = true; } if (w.doc && q[norm_(w.doc)]) { delete q[norm_(w.doc)]; qch = true; } });
  if (qch) docQueueWrite_(q);
}

/** pjDrainIn_ 의 '_pdPost' — 직접 저장(rb_od_state · rb_po_cancel) 뒷정리. RB_ME_AS = 누른 사람 · RB_J_AT = 누른 때 */
function pdDirectPost_(p) {
  p = p || {};
  var out = {};
  try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 — 뒷정리는 계속 */ }
  var at = new Date(RB_J_AT || Date.now());
  if (p.audits && p.audits.length) {
    try {
      appendHist_(p.audits.map(function (a) {
        return { at: at, kind: '칸 변경', id: a.id, doc: a.doc, code: a.code, name: a.item, item: a.what, before: a.before, after: a.after,
                 where: [RB.STATUS_TAB, a.row ? a.row + '행' : '', a.col ? colLetterRB_(a.col) + '열' : ''].filter(String).join(' ') };
      }));
    } catch (eH) { try { console.warn('변경이력 쓰기 실패(직접 저장): ' + eH.message); } catch (eW) { /* 넘어간다 */ } }
  }
  if (p.kind === 'poCancel' && p.ids && p.ids.length) {
    var lock = pdLock_();
    waitLock_(lock);
    try { poCancelDocq_(p.ids); } finally { lock.releaseLock(); }
    var m = poCancelProg_(p.ids);
    if (m) out.skipped = [m];
    if (typeof poCancelProgQueue_ === 'function') poCancelProgQueue_(p.ids);      // f651: 30분 동안 다시 확인
  }
  cacheDrop_(rowsCacheKey_('po'));
  try { bumpVer_('r'); if (p.ap) apRefreshSoon_(); } catch (eV) { /* 넘어간다 */ }
  return out;
}

/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음 · 화면은 결과를 이미 받았다) — 시트 칸 + 내 뒷정리 */
function apiPdKick() {
  var n = 0;
  try { cacheDrop_(rowsCacheKey_('po')); bumpVer_('r'); } catch (eC) { /* 넘어간다 */ }      // 먼저 — 첫 화면 목록 캐시(rows:v36:po)가 직접 저장 전 값을 다시 주지 않게(다시 읽기는 Supabase 사본에서)
  try { n = pdxDrainIn_(); } catch (e) { /* 1분 작업이 */ }
  try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(true); } catch (e2) { /* 1분 작업이 */ }
  return { n: n };
}

/**
 * f491: 자체 시험 — 켜기 전에 ① SQL m081 · m082 끝 ② pdConf 켜짐(머리글 · 사본 · 시트 앞섬 없음) ③ 공개 키로 rb_once → rb_od_state · rb_po_cancel 이 닿고
 * 세션 검사를 먼저 함(가짜 토큰 → RB_SESSION · 칸은 하나도 안 바뀜). 통과하면 rb.pdDirectTest=ok → 세션 pds=1(화면 직접 저장 켜짐).
 */
function pdDirectSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.pdDirectTest'))) || !pdDirectMig_() || !sbMigDone_('m082_once_pd')) return;
  try {
    var cf = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.pdConf') || [])[0];
    if (!cf || !cf.v || str_(cf.v.on) !== '1') { P.setProperty('rb.pdDirectTest', '기다림 ' + new Date().toISOString() + ' ' + str_(cf && cf.v && cf.v.why)); return; }
    var call = function (fn, body) { try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'pdtest' + Date.now() + fn.length, p_call: fn, p_body: body }); return ''; } catch (e) { return String(e && e.message || e); } };
    var m1 = call('rb_od_state', { p_args: [2, { id: 'selftest' }, '계획'] });
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_od_state 응답이 다름: ' + m1.slice(0, 150));
    var m2 = call('rb_po_cancel', { p_args: [[], 'selftest'] });
    if (!/RB_SESSION/.test(m2)) throw new Error('rb_po_cancel 응답이 다름: ' + m2.slice(0, 150));
    P.setProperty('rb.pdDirectTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.pdDirectTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}
