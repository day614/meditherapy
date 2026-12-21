/**
 * ============================================================
 * f497(안): 발주 수정 · 통화 · 표시 단추 · 여러 건 숨기기/담당자/상신일·승인일/단계 처리 — Supabase 함수로 바로(SQL m085_od_direct)
 * ------------------------------------------------------------
 * 화면이 rb_once → rb_od_save(apiEditOrder) / rb_pg_more(apiSetCur · apiSetFlag · apiBulkHide · apiBulkOwner · apiBulkDate · apiBulkStep)
 * 를 부르면 발주 DB 사본 · 진행 기록 사본이 그 자리에서 바뀌고 예전 api 와 같은 진짜 결과가 돌아온다(할 일 대기열 아님).
 * 시트 · 이력은 뒤에서:
 *  ① 'pdx'(발주 DB 칸 → 시트 · PdDirect.js) · 'pgx'(진행 기록 줄 → 시트 · PgDirect.js) — 지금 사본 값을 시트에.
 *  ② 'pj' '_pgPost' {x: api 이름} → pgDirectPost_ 가 odDirectPost_ 로 넘김: 이력(칸 변경 · 수량단가 · 단계 · 표시 단추) · 캐시 · AP ·
 *     진행 기록 묶음은 실제 api(apiBulkStep 등)를 before 상태에 다시 돌려(시트 쓰기는 막고) 단계 이력을 만들고 SQL 결과와 대조 —
 *     다르면 rb.odDiff 에 남기고 직접 저장을 끈다(rb.odDirect=0 · 같은 단계 정의일 때).
 *  ③ 수량 · 단가를 바꾼 발주 수정은 'pj' '_odLines' — 지급 줄 따라 고치기(linesFollowPrice_ · linesFollowQty_ — editOrder_ 와 같은 인자) + 이력.
 *     못 고치면 linesError · linesQtyNeed 를 그 사람 알림(pjNotePut_)으로 → 화면 pjKick 이 예전처럼 알린다. 이 일이 남은 건은 SQL 이 다음 직접 저장을 RB_FALLBACK.
 * 켜짐(rb_conf 'odConf')은 odConfPublish_: SQL m085 · rb.odDirect !== '0' · 발주 DB 직접(pdConf) 켜짐 · 열 위치 · 단계 정의(pgConf 와 같은 지문 sh).
 * 진행 기록 쪽 켜짐은 pgConf(PgDirect.js) 를 SQL 이 같이 본다. 세션 ods(Notes.js) = 자체 시험 rb.odDirectTest ok.
 * ============================================================
 */
function odDirectMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m085_od_direct'); }

/** 화면에 돌려준 결과 · 대조용 단계 정의(제목 · 표시 단추 · 건너뛰기 · 날짜 칸 · 요청일 열쇠) */
function odStepsConf_(m) {
  var M = metaFast_(m), slots = dateSlots_(M.steps, M.cfg, m), byKey = slots.byKey || {}, reqKey = {};
  var steps = (M.steps || []).map(function (st) {
    return { id: String(st.id), title: String(st.title || ''), skippable: !!st.skippable, items: (st.items || []).map(function (it) {
      if (!it || typeof it !== 'object') return it;
      var o = {};
      ['k', 't', 'o', 'chg', 'cats', 'd', 'bom', 'f'].forEach(function (f) { if (Object.prototype.hasOwnProperty.call(it, f) && it[f] !== undefined) o[f] = it[f]; });
      return o;
    }) };
  });
  Object.keys(byKey).forEach(function (k) { if (byKey[k] === 'req') reqKey[k] = reqLinkKey_(M.steps, k).replace(/[^A-Za-z0-9_-]/g, ''); });
  var sh = ''; try { sh = pgModeConf_(m).sh || ''; } catch (e) { sh = ''; }
  return { sh: sh, steps: steps, byKey: byKey, reqKey: reqKey };
}
function odConfBuild_(why) {
  var P = PropertiesService.getScriptProperties(), pd = pdConfBuild_(), off = why || '', ph = null;
  try { ph = JSON.parse(P.getProperty('rb.pdHead') || 'null'); } catch (e) { ph = null; }
  if (!off && !odDirectMig_()) off = 'SQL m085 전';
  if (!off && str_(P.getProperty('rb.odDirect')) === '0') off = '끔(rb.odDirect=0)';
  if (!off && pd.on !== '1') off = '발주 DB 직접 꺼짐: ' + pd.why;
  var c = { on: '1', why: '', at: new Date().toISOString(), build: RB_BUILD, tab: pd.tab, hr: pd.hr || 1, idc: pd.idc, col: {}, names: {}, steps: {} };
  if (ph && ph.head) {
    var idx = headerIndex_(ph.head), S = statusFieldCols_({ idx: idx });
    S.apNo = colIdx_(idx, ['결재문서번호']);
    Object.keys(S).forEach(function (k) {
      c.col[k] = S[k];
      if (S[k] >= 0) c.names[String(S[k])] = S[k] < ph.head.length ? str_(ph.head[S[k]]) : '';
    });
    c.ordLetter = S.ordered >= 0 ? colLetterRB_(S.ordered + 1) : '';
    c.amtCalc = ph.amt >= 0 && ph.qty >= 0 && ph.price >= 0 && ph.amt === S.amt && ph.qty === S.qty && ph.price === S.price;
    if (!off && (ph.amt >= 0) !== (S.amt >= 0)) off = '발주금액 열 위치가 다름';
  } else if (!off) off = '머리글 정보 없음';
  ['po', 'sample'].forEach(function (m) { try { c.steps[m] = odStepsConf_(m); } catch (eS) { /* 그 모드는 SQL 이 RB_FALLBACK */ } });
  if (off) { c.on = '0'; c.why = off; }
  return c;
}
/** rb_conf 'odConf' 올리기 — 바뀌었거나 force 일 때(1분 작업 · pgConfPublish_ · pdConfPublish_ 가 부른다) */
function odConfPublish_(force, why) {
  if (!sbKey_() || !odDirectMig_()) return null;
  var c = odConfBuild_(why), sig = pgHash_(JSON.stringify([c.on, c.why, c.hr, c.idc, c.col, c.names, c.amtCalc, c.steps])), cc = CacheService.getScriptCache();
  if (!force && cc.get('od:conf') === sig) return c;
  sbRpc_('rb_odx_conf_put', { p_conf: c });
  cc.put('od:conf', sig, 600);
  return c;
}

/** 사본/SQL 값 → 시트 값(이력에 그대로) — ISO 글자는 날짜 · { d } 는 날짜 */
function odVal_(v) { if (v && typeof v === 'object' && v.d) return new Date(v.d); return lnDec_(v); }

/** pjDrainIn_ 의 '_pgPost'(x 있음) · '_odLines' — RB_ME_AS = 누른 사람 · RB_J_AT = 누른 때 */
function odDirectPost_(p) {
  p = p || {};
  if (p.x === 'edit') return odEditPost_(p);
  if (p.x === 'bulkDoc' || p.x === 'bulkOrd') return odBulkPost_(p);
  if (p.x === 'setCode') return odSetCodePost_(p);
  if (p.x === 'kv') return kvPost_(p);
  return odProgPost_(p);
}
function odEditPost_(p) {
  var out = {};
  try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 */ }
  try { if (typeof pgxDrainIn_ === 'function') pgxDrainIn_(); } catch (eG) { /* 1분 작업이 다시 */ }
  var at = new Date(RB_J_AT || Date.now());
  if (p.qp && p.qp.length) {
    try { appendHist_(p.qp.map(function (h) { var o = Object.assign({}, h); o.at = at; return o; })); } catch (eQ) { try { console.warn('수량단가 이력 실패(직접 저장): ' + eQ.message); } catch (eW) { /* 넘어간다 */ } }
  }
  if (p.lines) {
    var L = p.lines;
    try {
      pdVirtual_(function () {
        var lock = pdLock_(); waitLock_(lock);
        var lv = null, cerr = null;
        try {
          var sh = statusSheet_();
          if (poFirstOn_()) { lv = linesVirtualBegin_(); sh = lnRowSheet_(sh); }
          var C = sheetCols_(sh), row = checkStatusRow_(sh, C, Number(L.row) || 0, { id: L.id });
          if (L.price) {
            try { var lf = linesFollowPrice_(sh, C, row, L.id, L.price, L.meta, L.reason); if (lf) { out.linesFollowed = lf.n; out.linesKept = lf.kept; } }
            catch (eLf) { out.linesError = eLf.message; }
          }
          if (L.qty) {
            try { var lq = linesFollowQty_(sh, C, row, L.id, L.qty, L.meta, L.reason); if (lq && lq.lines) out.linesQty = lq.n; else if (lq && lq.need) out.linesQtyNeed = lq.need; }
            catch (eLq) { out.linesError = eLq.message; }
          }
        } finally {
          if (lv && lv.sh) { try { linesVirtualCommit_(lv); } catch (eCm) { cerr = eCm; } finally { RB_LV = null; } }
          lock.releaseLock();
        }
        if (cerr) out.linesError = cerr.message;
      });
    } catch (eL) { out.linesError = String(eL && eL.message || eL); }      // 발주 DB 칸은 이미 바뀌었다 — 예전처럼 linesError(화면이 지급 줄 표에서 고치게 알림)
  }
  if (p.audits && p.audits.length) {
    var ex = p.expect || {};
    if (str_(ex.id)) RB_ROWKEY[Number(p.row)] = { id: str_(ex.id), doc: str_(ex.doc), code: str_(ex.code) };      // rowKeyNote_ 와 같게
    writeAudits_(p.audits.map(function (a) { return { tab: RB.STATUS_TAB, row: a.row, col: a.col, what: a.what, before: odVal_(a.before), after: odVal_(a.after), item: a.item }; }));
  }
  cacheDrop_(rowsCacheKey_('po'));
  try { bumpVer_('r'); if (p.ap || p.lines) apRefreshSoon_(); } catch (eV) { /* 넘어간다 */ }
  return out;
}

var RB_OD_REPLAY = null;
/** 진행 기록 묶음 뒷정리: 실제 api 를 before 상태에 다시 돌려(시트 · 발주 DB 쓰기는 막음) 단계 이력 · 표시 단추 이력을 만들고 SQL 결과와 대조 */
function odProgPost_(p) {
  try { if (typeof pgxDrainIn_ === 'function') pgxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 */ }
  try { if (p.ap) pdxDrainIn_(); } catch (eD) { /* 1분 작업이 다시 */ }
  var m = p.mode === 'sample' ? 'sample' : 'po', items = p.items || [], byId = {}, states = {}, logs = [], fauds = [], why = '', res = null;
  items.forEach(function (x) { byId[x.id] = x; });
  var E = function () { return { checks: {}, notes: {}, dates: {}, ownerSet: '' }; };
  var got = function (id) { id = String(id); if (!states[id]) { var b = byId[id] ? JSON.parse(JSON.stringify(byId[id].before || E())) : E(); b.checks = b.checks || {}; b.notes = b.notes || {}; b.dates = b.dates || {}; b.ownerSet = b.ownerSet || ''; states[id] = b; } return states[id]; };
  var G = (function () { return this; })() || globalThis, saved = {}, swap = function (k, f) { saved[k] = G[k]; G[k] = f; };
  var FN = { apiSetCur: 'apiSetCur0_', apiSetFlag: 'apiSetFlag', apiBulkHide: 'apiBulkHide', apiBulkOwner: 'apiBulkOwner0_', apiBulkDate: 'apiBulkDate0_', apiBulkStep: 'apiBulkStep', apiBulkItems: 'apiBulkItems', apiBulkItemsUndo: 'apiBulkItemsUndo' };      // 작업자 D(m312): 단계 항목 일괄 처리 · 되돌리기(rb_bi_do)
  var actPrev = RB_ACT;
  try {
    swap('bulkEditProgress_', function (its, mode, fn, after) {
      var n = 0; (its || []).forEach(function (it) { if (!it || !it.id) return; var st = got(String(it.id)); if (fn(st, it) === false) return; n++; }); if (after) after(); return n;
    });
    swap('editProgress_', function (id, meta, mode, fn, after) { var st = got(id); fn(st); var r = { state: st, row: byId[String(id)] ? Number(byId[String(id)].row) : 0 }; if (after) after(r); return r; });
    swap('journalSave_', function (op, shape) { var st = got(op.id); applyOp_(st, op, journalCtx_(m, false)); RB_ACT = { at: new Date(RB_J_AT || Date.now()) }; return shape(st); });
    swap('dbSetCur_', function () { });
    swap('writeOwnerCells_', function () { return p.res && p.res.sheet != null ? p.res.sheet : 0; });
    swap('bumpStates_', function () { return 0; });
    swap('lowerStates_', function () { return 0; });      // 작업자 D: 진행상태 내리기도 SQL 이 이미(감사는 p.audits)
    swap('logSteps_', function (mode, rows) { logs = logs.concat(rows || []); });
    swap('writeAudits_', function (list) { fauds = fauds.concat(list || []); });
    RB_ACT = { at: new Date(RB_J_AT || Date.now()) };
    var biPrev = typeof RB_BI_REPLAY !== 'undefined' ? RB_BI_REPLAY : false; if (typeof RB_BI_REPLAY !== 'undefined') RB_BI_REPLAY = true;      // 작업자 D: 다시 돌리기는 예전 길(SQL 을 다시 부르지 않게)
    try { res = G[FN[p.x]].apply(null, JSON.parse(JSON.stringify(p.args || []))); } finally { if (typeof RB_BI_REPLAY !== 'undefined') RB_BI_REPLAY = biPrev; }
  } catch (eR) { why = '다시 돌리기 실패: ' + eR.message; }
  finally { Object.keys(saved).forEach(function (k) { G[k] = saved[k]; }); RB_ACT = actPrev; }
  // 대조 — 상태(체크 시각 ct: 은 '지금'이라 값은 빼고) · 결과 수
  var norm = function (s) { s = JSON.parse(JSON.stringify(s || {})); var d = s.dates || {}; Object.keys(d).forEach(function (k) { if (k.indexOf('ct:') === 0) d[k] = 1; }); return s; };
  if (!why) items.forEach(function (x) { if (x.touched && !pgStateSame_(norm(got(x.id)), norm(x.after))) why = why || ('SQL 결과와 다름(' + x.id + ')'); });
  if (!why && res && p.res) {
    if (res.n !== undefined && Number(res.n) !== Number(p.res.n)) why = 'n 다름';
    else if (p.x === 'apiBulkStep' && (Number(res.kept) !== Number(p.res.kept) || JSON.stringify(res.miss || []) !== JSON.stringify(p.res.miss || []))) why = 'kept/miss 다름';
  }
  if (why) {
    var P = PropertiesService.getScriptProperties(), same = false;
    try { same = pgStepsSig_(m) === str_(p.sh); } catch (eS) { same = false; }
    try { P.setProperty('rb.odDiff', new Date().toISOString() + ' ' + p.x + ' ' + why + (same ? '' : '(단계 정의가 바뀐 뒤)') + ' ' + JSON.stringify({ items: items, res: p.res, js: states, jsRes: res }).slice(0, 7000)); } catch (eP) { /* 넘어간다 */ }
    if (same && /^apiBulkItems/.test(String(p.x)) && typeof mgdDbOff_ === 'function') { try { mgdDbOff_('대조 다름 ' + p.x); } catch (eOff2) { /* 1분 작업이 */ } }      // 작업자 D: 내 길만 끈다
    else if (same) { try { P.setProperty('rb.odDirect', '0'); odConfPublish_(true); } catch (eOff) { /* 1분 작업이 */ } }
  }
  if (logs.length) { try { logSteps_(m, logs); } catch (eL) { /* 넘어간다 */ } }
  var aud = fauds.concat((p.audits || []).filter(function (a) { return a.tab !== progTabName_(m) || p.x !== 'apiSetFlag'; }).map(function (a) { return Object.assign({}, a, { tab: a.tab || RB.STATUS_TAB }); }));
  if (p.x === 'apiSetFlag' && !fauds.length && why) aud = aud.concat((p.audits || []).filter(function (a) { return a.tab === progTabName_(m); }));      // 다시 돌리기가 실패해도 이력은 SQL 것으로
  if (aud.length) { try { writeAudits_(aud); } catch (eA) { /* 넘어간다 */ } }
  cacheDrop_('prog:v2:' + m);
  if (p.ap) { cacheDrop_(rowsCacheKey_('po')); try { bumpVer_('r'); apRefreshSoon_(); } catch (eAp) { /* 넘어간다 */ } }
  try { bumpVer_('p'); } catch (eV) { /* 넘어간다 */ }
  return {};
}

/**
 * 자체 시험(1분 작업) — ① SQL m085 · odConf 켜짐 ② 공개 키로 rb_once → rb_od_save · rb_pg_more 가 닿고 세션 검사를 먼저(가짜 토큰 → RB_SESSION).
 * 통과하면 rb.odDirectTest=ok → 세션 ods=1(화면 직접 저장 켜짐). 규칙 대조는 매 저장의 _pgPost 가(다르면 rb.odDirect=0).
 */
function odDirectSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.odDirectTest'))) || !odDirectMig_()) return;
  try {
    var c = odConfPublish_(true);
    if (!c || c.on !== '1') { P.setProperty('rb.odDirectTest', '기다림 ' + new Date().toISOString() + ' ' + str_(c && c.why)); return; }
    var call = function (fn, body) { try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'odtest' + Date.now() + fn.length, p_call: fn, p_body: body }); return ''; } catch (e) { return String(e && e.message || e); } };
    var m1 = call('rb_od_save', { p_args: [2, { id: 'selftest' }, { memo: 'x' }] });
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_od_save 응답이 다름: ' + m1.slice(0, 150));
    var m2 = call('rb_pg_more', { p_fn: 'apiBulkHide', p_args: [[{ id: 'ZZ-SELFTEST' }], true, 'po'] });
    if (!/RB_SESSION/.test(m2)) throw new Error('rb_pg_more 응답이 다름: ' + m2.slice(0, 150));
    P.setProperty('rb.odDirectTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.odDirectTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}


/* ---------- f497(g1 2차): 일괄 품의번호 · 일괄 발주일 · 품목코드 넣기 뒷정리(rb_od_bulk · SQL m086) ---------- */
/** 발주 DB 이력(SQL 이 id · doc · code 를 붙여 줌 — writeAudits_ 의 RB_ROWKEY 와 같은 값) */
function odAudits_(list) {
  if (!list || !list.length) return;
  writeAudits_(list.map(function (a) {
    var o = { tab: RB.STATUS_TAB, row: a.row, col: a.col, what: a.what, before: odVal_(a.before), after: odVal_(a.after), id: a.id, doc: a.doc, code: a.code };
    if (!a.noItem) o.item = a.item;
    return o;
  }));
}
function odBulkPost_(p) {
  try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 */ }
  try { if (typeof pgxDrainIn_ === 'function') pgxDrainIn_(); } catch (eG) { /* 1분 작업이 다시 */ }
  var at = new Date(RB_J_AT || Date.now()), n = Number((p.res || {}).n) || 0;
  if (p.x === 'bulkDoc' && n) {      // 품의번호 대기열(자동 상신) — apiBulkDoc0_ 과 같게 그 건 ID 로
    var lock = pdLock_(); waitLock_(lock);
    try { var q = docQueueRead_(), d0 = ymd_(at); (p.wrote || []).forEach(function (w) { var key = RB_ID_RE.test(str_(w.id)) ? 'id:' + w.id : norm_(p.doc); if (!q[key]) q[key] = d0; }); docQueueWrite_(q); }
    finally { lock.releaseLock(); }
  }
  if (p.x === 'bulkOrd' && (p.guard || []).length) {
    try { var og = ordGuardRead_(), ogW = me_(); p.guard.forEach(function (id) { og[id] = { v: p.stamp, at: at.getTime(), who: ogW }; }); ordGuardWrite_(og); } catch (eOg) { /* 지킴 목록은 실패해도 된다 */ }
  }
  // 진행 기록 단계 이력 — 실제 규칙(markSubmitted_ / 발주일 항목 체크)을 before 에 다시 돌려 만들고 SQL 결과와 대조
  var M = metaFast_('po'), slots = dateSlots_(M.steps, M.cfg, 'po'), me = me_(), logs = [], why = '', prevAct = RB_ACT;
  try {
    RB_ACT = { at: at };
    (p.items || []).forEach(function (x) {
      if (!x.touched) return;
      var st = JSON.parse(JSON.stringify(x.before || {})); st.checks = st.checks || {}; st.dates = st.dates || {};
      if (p.x === 'bulkDoc') {
        var day = str_(p.day) || ymd_(at);
        if (!st.dates.submitted) st.dates.submitted = day;
        checkByDate_(st.checks, slots, 'submitted', true);
        if (!st.dates.__docAuto) st.dates.__docAuto = day;
      } else checkByDate_(st.checks, slots, 'ordered');
      var ch = stampSteps_(st.checks, st.dates, M.steps);
      logs = logs.concat(stepLogRows_('po', x.id, x.meta || {}, ch, st.dates, M.steps, me));
      if (!why && !pgStateSame_({ checks: st.checks, dates: st.dates, notes: (x.after || {}).notes, ownerSet: (x.after || {}).ownerSet }, x.after)) why = 'SQL 결과와 다름(' + x.id + ')';
    });
  } catch (eR) { why = '다시 돌리기 실패: ' + eR.message; }
  finally { RB_ACT = prevAct; }
  if (why) {
    var P = PropertiesService.getScriptProperties();
    try { P.setProperty('rb.odDiff', new Date().toISOString() + ' ' + p.x + ' ' + why + ' ' + JSON.stringify(p.items || []).slice(0, 6000)); } catch (eP) { /* 넘어간다 */ }
    try { if (pgStepsSig_('po') === str_(p.sh)) { P.setProperty('rb.odDirect', '0'); odConfPublish_(true); } } catch (eOff) { /* 1분 작업이 */ }
  }
  if (logs.length) { try { logSteps_('po', logs); } catch (eL) { /* 넘어간다 */ } }
  try { odAudits_(p.audits); } catch (eA) { try { console.warn('이력 실패(직접 저장): ' + eA.message); } catch (eW) { /* 넘어간다 */ } }
  cacheDrop_(rowsCacheKey_('po')); cacheDrop_('prog:v2:po');
  try { bumpVer_('r'); bumpVer_('p'); if (n) apRefreshSoon_(); } catch (eV) { /* 넘어간다 */ }
  return {};
}
function odSetCodePost_(p) {
  try { pdxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 */ }
  var ex = p.expect || {}, it = p.item || {};
  try { odAudits_((p.audits || []).map(function (a) { return Object.assign({ id: str_(ex.id), doc: str_(ex.doc), code: str_(a.after) }, a); })); } catch (eA) { /* 넘어간다 */ }
  var lock = pdLock_(); waitLock_(lock);
  try {
    var nm = lnDec_(it.name) || str_(ex.name);
    appendItems_([{ code: it.code, name: nm, brand: lnDec_(it.brand), channel: lnDec_(it.channel), vendor: lnDec_(it.vendor), price: lnDec_(it.price), barcode: it.barcode }], '실행판 품목코드 입력');
    productCodeRegister_(it.code, nm, lnDec_(it.brand), '실행판 품목코드 입력');
    if (it.barcode) setItemBarcode_(it.code, it.barcode);
  } finally { lock.releaseLock(); }
  cacheDrop_(rowsCacheKey_('po'));
  try { bumpVer_('r'); apRefreshSoon_(); } catch (eV) { /* 넘어간다 */ }
  return {};
}

/* ---------- f497(g1 2차): 설정 값 원본을 rb_conf 로(SQL m087 · rb_kv_set / rb_kv_srv) ----------
 * kv:oldack(rb.oldack) · kv:negoqty(rb.negoqty) · kv:negopick(rb.negopick) · kv:closeexp(숨김 탭 _실행판_마감상신).
 * ① 1분 작업 kvSeed_ 가 한 번 지금 값(속성 · 탭)을 올린다(rb_kv_seed — 이미 있으면 그대로) → rb.kvSeed 에 이름.
 * ② 그 뒤 읽기(oldAckRead_ · negoQtyRead_ · negoPickRead_ · closeExpMap_)는 rb_conf 먼저, 쓰기는 화면 직접(rb_kv_set) · 서버 길(kvSrv_ → rb_kv_srv) 둘 다 같은 SQL.
 * ③ 뒷정리 kvPost_ 가 속성 · 탭을 rb_conf 지금 값으로 맞추고 이력을 남긴다(옛 판 · 개인용 · 진단이 읽어도 같게).
 */
var RB_KV = { 'kv:oldack': 'rb.oldack', 'kv:negoqty': 'rb.negoqty', 'kv:negopick': 'rb.negopick', 'kv:closeexp': '' };
var RB_KV_FN = { apiOldAck: 'kv:oldack', apiNegoQtySet: 'kv:negoqty', apiNegoPick: 'kv:negopick', apiCloseExpSet: 'kv:closeexp' };
function kvMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m087_kv') && !!sbKey_(); }
function kvOn_(k) { try { return kvMig_() && str_(PropertiesService.getScriptProperties().getProperty('rb.kvSeed')).split(',').indexOf(k) > -1; } catch (e) { return false; } }
/** 지금 원본 값(올리기 전) — { o, ks } */
function kvSource_(k) {
  if (k === 'kv:closeexp') {
    var sh = ss_().getSheetByName(RB_CLOSE_EXP_TAB), o = {}, ks = [];
    if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
      var id = str_(r[0]); if (!id) return;
      if (!(id in o)) ks.push(id);
      o[id] = { on: str_(r[1]) === 'Y' ? 'Y' : '', by: str_(r[2]), at: r[3] instanceof Date ? Utilities.formatDate(r[3], tz_(), 'yyyy-MM-dd HH:mm') : str_(r[3]) };
    });
    return { o: o, ks: ks };
  }
  var v = {}; try { v = JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_KV[k]) || '{}') || {}; } catch (e) { v = {}; }
  return { o: v, ks: Object.keys(v) };
}
/** 1분 작업: 아직 안 올린 것을 한 번 올린다(쓰는 쪽과 같은 잠금 안 — 그사이 속성만 바뀌는 일이 없게) */
function kvSeed_() {
  if (!kvMig_()) return;
  var P = PropertiesService.getScriptProperties(), done = str_(P.getProperty('rb.kvSeed')).split(',').filter(String), todo = Object.keys(RB_KV).filter(function (k) { return done.indexOf(k) < 0; });
  if (!todo.length) return;
  var lock = pdLock_(); if (!bgTryLock_(lock, 20000)) return;
  try {
    todo.forEach(function (k) {
      try { sbRpc_('rb_kv_seed', { p_k: k, p_v: kvSource_(k) }); done.push(k); }
      catch (e) { P.setProperty('rb.kvSeedErr', new Date().toISOString() + ' ' + k + ' ' + String(e && e.message || e).slice(0, 200)); }
    });
    P.setProperty('rb.kvSeed', done.join(','));
  } finally { lock.releaseLock(); }
}
/** rb_conf 값 → 열쇠 차례대로 객체(못 읽으면 null — 부르는 쪽이 예전 원본) */
var RB_KV_MEMO = {};
function kvRead_(k) {
  if (!kvOn_(k)) return null;
  if (RB_KV_MEMO[k]) return JSON.parse(JSON.stringify(RB_KV_MEMO[k]));
  try {
    var v = ((sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.' + encodeURIComponent(k)) || [])[0] || {}).v;
    if (!v || !v.o) return null;
    var out = {}; (v.ks || Object.keys(v.o)).forEach(function (x) { if (x in v.o) out[x] = v.o[x]; });
    Object.keys(v.o).forEach(function (x) { if (!(x in out)) out[x] = v.o[x]; });
    RB_KV_MEMO[k] = out;
    return JSON.parse(JSON.stringify(out));
  } catch (e) { return null; }
}
/** 서버 길 저장도 같은 SQL 로(올린 뒤). null = 예전 길(올리기 전 · RB_FALLBACK) */
function kvSrv_(fn, args) {
  var k = RB_KV_FN[fn];
  if (!k || !kvOn_(k)) return null;
  try { var r = sbRpc_('rb_kv_srv', { p_who: me_(), p_fn: fn, p_args: args }); RB_KV_MEMO = {}; try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(true); } catch (eD) { /* 1분 작업이 */ } return r; }
  catch (e) {
    var m = String(e && e.message || e), mm = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(m), msg = mm ? JSON.parse('"' + mm[1] + '"') : m;
    if (/RB_FALLBACK/.test(msg)) return null;
    throw new Error(msg);
  }
}
/** 뒷정리: 속성 · 탭을 rb_conf 지금 값으로 + 이력(예전 api 와 같은 줄) */
function kvPost_(p) {
  RB_KV_MEMO = {};
  var k = p.k, cur = null;
  try { var v = ((sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.' + encodeURIComponent(k)) || [])[0] || {}).v; if (v && v.o) { cur = {}; (v.ks || Object.keys(v.o)).forEach(function (x) { if (x in v.o) cur[x] = v.o[x]; }); } } catch (eR) { cur = null; }
  if (cur && RB_KV[k]) { try { PropertiesService.getScriptProperties().setProperty(RB_KV[k], JSON.stringify(cur)); } catch (eS) { /* 속성 한 칸이 넘치면 rb_conf 가 원본 — 넘어간다 */ } }
  if (cur && k === 'kv:closeexp' && cur[p.id]) {
    var lock = pdLock_(); waitLock_(lock);
    try {
      var ss = ss_(), sh = ss.getSheetByName(RB_CLOSE_EXP_TAB), e0 = cur[p.id];
      if (!sh) { sh = ss.insertSheet(RB_CLOSE_EXP_TAB); sh.getRange(1, 1, 1, 4).setValues([RB_CLOSE_EXP_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); try { sh.hideSheet(); } catch (eH) { /* 넘어간다 */ } }
      var n = sh.getLastRow() - 1, ids = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(function (r) { return str_(r[0]); }) : [], i = ids.indexOf(p.id);
      var line = [[p.id, e0.on, e0.by, "'" + e0.at]];
      if (i > -1) sh.getRange(i + 2, 1, 1, 4).setValues(line); else sh.getRange(n + 2, 1, 1, 4).setValues(line);
    } finally { lock.releaseLock(); }
    cacheDrop_(RB_CLOSE_CACHE);
  }
  try {
    if (k === 'kv:closeexp') appendHist_([{ kind: '마감', item: p.item, after: p.after, where: RB_CLOSE_EXP_TAB }], 'h');
    else if (p.what) writeAudit_(RB.T_CONFIG, 1, 1, p.what, '', p.after);
  } catch (eA) { /* 넘어간다 */ }
  return {};
}
