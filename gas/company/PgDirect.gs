/**
 * ============================================================
 * f493(안): 진행 기록 저장(체크 · 메모 · 변경 여부 · 날짜) — Supabase 함수로 바로(SQL m083_pg_direct · rb_pg_save)
 * ------------------------------------------------------------
 * 화면이 rb_once → rb_pg_save(p_fn = apiSetChecks · apiSetCheck · apiSetNote · apiSetChange · apiSetDate, p_args = 예전 인자 그대로,
 * p_keys = 체크 열쇠 순서)를 부르면 진행 기록 사본(sheet_rows '_실행판_진행' | '_실행판_샘플진행')의 그 건 줄이 그 자리에서 바뀌고
 * 예전 journalSave_ 와 같은 결과({checks, dates, updatedBy} · {notes} · {checks, notes, dates} · {dates, checks, state, stateDown})가 돌아온다.
 * 상신일 · 승인일을 넣고/지우면 발주 DB 사본의 진행상태도 같은 트랜잭션에서 올리고/되돌린다(drainJournal_ 규칙 · m081 도우미).
 * 시트 · 이력은 뒤에서:
 *  ① rb_tab_job tab='pgx' {mode,id,row} — pgxDrainIn_ 가 그 건 줄의 '지금 사본 값'을 시트에(가상 저장 대기열 rb.tv.pg/sp.* 먼저 · 열쇠 = 건ID).
 *  ② rb_tab_job tab='pj' fn='_pgPost' — pjDrainIn_ 가 차례대로: 실제 applyOp_ 를 before 에 다시 돌려 이력(단계 완료 · 변경 여부)을 쓰고,
 *     SQL 결과(after)와 다르면 rb.pgDiff 에 남기고 직접 저장을 끈다(rb.pgDirect=0 — 같은 단계 정의일 때만).
 *  ③ 진행상태가 바뀌었으면 m081 과 같은 'pdx' + '_pdPost'(kind state).
 * 켜짐(rb_conf 'pgConf' — 모드마다 on · 단계 정의 · 날짜 칸 · BOM 확인 막기)은 pgConfPublish_ 가 올린다(rb_pg_conf_put — 같은 잠금):
 *  SQL m083/m084 · rb.pgDirect !== '0' · 진행 기록 Supabase 먼저(tvOn_ pg/sp) · 시트 앞섬(rb.pgdirty/spdirty) 없음 · 사본 있음 · 단계 정의 있음.
 * 진행 장부(j1:)에 그 건 줄이 있으면 SQL 이 RB_FALLBACK — journalAdd_ 가 적기 전에 rb_conf 'pgJ' 에 '모드:건ID' 를 올린다(pgJournalPublish_).
 * ============================================================
 */
var RB_PGX_IN = false, RB_PGX_NONE_SKIP = false;

function pgDirectMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m083_pg_direct') && sbMigDone_('m084_once_pg'); }

/** 단계 정의 중 SQL 이 쓰는 칸만(항목 열쇠 k · 생략 가능 o · 변경 여부 chg · 구분 cats · 날짜 d(있음 자체가 뜻) · bom) */
function pgSlimSteps_(steps) {
  return (steps || []).map(function (st) {
    return { id: String(st.id), items: (st.items || []).map(function (it) {
      if (!it || typeof it !== 'object') return it;
      var o = {};
      ['k', 'o', 'chg', 'cats', 'd', 'bom'].forEach(function (f) { if (Object.prototype.hasOwnProperty.call(it, f) && it[f] !== undefined) o[f] = it[f]; });
      return o;
    }) };
  });
}
function pgHash_(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + ':' + s.length; }
/** 그 모드 단계 정의 지문(_pgPost 가 SQL 과 같은 정의로 돌렸는지 볼 때) */
function pgStepsSig_(mode) { var M = metaFast_(mode); return pgHash_(JSON.stringify(pgSlimSteps_(M.steps)) + '|' + JSON.stringify(dateSlots_(M.steps, M.cfg, mode).byField)); }

/** 한 모드 설정. why = 억지로 끔(전체 맞추기 중 등) */
function pgModeConf_(m, why) {
  var k = m === 'sample' ? 'sp' : 'pg', d = tvDefs_()[k], P = PropertiesService.getScriptProperties(), off = why || '';
  var mir = str_(P.getProperty(tvP_(k, 'mirror')));
  if (!off && !pgDirectMig_()) off = 'SQL m083 전';
  if (!off && str_(P.getProperty('rb.pgDirect')) === '0') off = '끔(rb.pgDirect=0)';
  if (!off && tvOn_(k) !== true) off = d.label + ' Supabase 먼저 꺼짐';
  if (!off && P.getProperty(tvP_(k, 'dirty'))) off = '시트가 Supabase 보다 앞섬';
  if (!off && !mir) off = '사본 없음';
  if (!off && !mirrorBuildOk_(mir.split(' ')[2])) off = '사본이 다른 판';
  var M = null; try { M = metaFast_(m); } catch (eM) { M = null; }
  if (!off && (!M || !M.steps || !M.steps.length)) off = '단계 정의 없음';
  var c = { on: off ? '0' : '1', why: off, tab: d.tab, v2: !!stepsV2Done_() };
  if (M && M.steps) {
    c.steps = pgSlimSteps_(M.steps);
    var bf = dateSlots_(M.steps, M.cfg, m).byField, sl = {};
    Object.keys(bf).forEach(function (f) { sl[f] = bf[f].map(function (s) { return { key: s.key }; }); });
    c.slots = sl;
    c.sh = pgHash_(JSON.stringify(c.steps) + '|' + JSON.stringify(bf));
    if (m !== 'sample') {      // bomGateChecks_ — BOM 확인 항목 · 그 단계의 품의 상신(submitted) 항목
      var b = bomCheckItem_(M.steps), sub = null;
      if (b) (b.st.items || []).forEach(function (it, i) { if (it && it.d === 'submitted') sub = itemKey_(b.st, i); });
      c.gate = b && sub ? { bkey: b.key, sub: sub } : null;
    }
  }
  return c;
}
function pgConfBuild_(k, why) {
  return { at: new Date().toISOString(), build: RB_BUILD, po: pgModeConf_('po', k === 'pg' ? why : ''), sample: pgModeConf_('sample', k === 'sp' ? why : '') };
}
/** rb_conf 'pgConf' 올리기 — 바뀌었거나 force 일 때(1분 작업 · 시트 앞섬 · 전체 맞추기 · 단계 저장이 부른다). k · why = 그 모드만 억지로 끔 */
function pgConfPublish_(force, k, why) {
  if (!sbKey_() || !pgDirectMig_()) return null;
  var c = pgConfBuild_(k, why), sig = pgHash_(JSON.stringify([c.po, c.sample])), cc = CacheService.getScriptCache();
  if (!force && cc.get('pg:conf') === sig) return c;
  sbRpc_('rb_pg_conf_put', { p_conf: c });      // SQL 이 같은 잠금(rb_tab_pg · rb_tab_sp)을 잡고 바꾼다 — 진행 중인 직접 저장이 끝난 뒤
  cc.put('pg:conf', sig, 600);
  try { if (typeof odConfPublish_ === 'function') odConfPublish_(true); } catch (eOd) { /* 1분 작업이 */ }      // f497: 단계 정의 지문(sh)을 같이
  return c;
}

/**
 * 진행 장부(j1:)에 든 건 — rb_conf 'pgJ'.ids['모드:건ID'].
 * add: 장부에 적기 전에 그 건을 더한다(30초 안에 이미 올렸으면 건너뜀 — SQL 이 2분 안에 더한 것은 지우지 않음).
 * add 없음: 지금 장부로 다시(장부를 옮긴 뒤 · 1분 작업).
 */
function pgJournalPublish_(add) {
  if (!sbKey_() || !pgDirectMig_()) return;
  var cc = CacheService.getScriptCache();
  if (add) {
    if (cc.get('pg:j:' + add)) return;
    sbRpc_('rb_pg_j', { p_add: [add], p_set: null });
    cc.put('pg:j:' + add, '1', 30);
    return;
  }
  var keys = {};
  journalList_().forEach(function (x) { keys[(x.op.mode === 'sample' ? 'sample' : 'po') + ':' + str_(x.op.id)] = 1; });
  sbRpc_('rb_pg_j', { p_add: null, p_set: Object.keys(keys), p_keep_sec: 120 });
}

/** 진행 기록 첫 화면 캐시(prog:v2)의 그 건을 사본 줄 값으로 */
function pgCachePatch_(mode, id, cells) {
  try {
    var key = 'prog:v2:' + (mode === 'sample' ? 'sample' : 'po'), m = cacheGet_(key);
    if (!m) return;
    var j = function (x) { try { var o = JSON.parse(x || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } };
    m[id] = { checks: j(cells[6]), notes: j(cells[7]), dates: j(cells[10]), ownerSet: str_(cells[5]), updatedBy: str_(cells[9]) };
    cachePut_(key, m, RB_TTL);
  } catch (e) { /* 넘어간다 — 다음 읽기가 사본에서 */ }
}

/**
 * 시트 맞추기(pgx) — 잠금은 쥔 채(held) 또는 여기서. 가상 저장 대기열(rb.tv.pg/sp.*)을 먼저 옮긴 뒤,
 * 일에 적힌 건 줄의 지금 사본 값을 시트에(있는 건ID → 그 줄 고침, 없으면 맨 아래 — tvRepApply_ 진행 기록 규칙). 실패하면 일을 되돌린다.
 */
function pgxDrainIn_(held) {
  if (RB_PGX_IN || !sbKey_() || !pgDirectMig_()) return 0;
  var cc = CacheService.getScriptCache();
  if (!RB_PGX_NONE_SKIP && cc.get('pgx:none')) return 0;
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pgx&done_at=is.null&order=id&limit=' + (RB_IS_BG ? 80 : 300)) || [];      // f503(sf2): 1분 작업은 80개씩
  if (!L.length) { cc.put('pgx:none', '1', 5); return 0; }
  // f503(sf2): Supabase 읽기는 잠금 밖에서(11/16 1분 작업 pgxDrainIn_ 11초 — 잠금을 쥔 채 건마다 Supabase 를 물었다).
  //   밀린 줄 찾기도 건마다가 아니라 한 번에(건ID 40개씩). 읽은 뒤 바뀐 값은 그 저장의 새 pgx 일이 다음에 다시 쓴다.
  var ids = L.map(function (J) { return J.id; });
  var want = { po: {}, sample: {} };
  L.forEach(function (J) { var j = J.job || {}, m = j.mode === 'sample' ? 'sample' : 'po'; if (str_(j.id)) want[m][String(j.id)] = Number(j.row) || 0; });
  var plan = [];
  ['po', 'sample'].forEach(function (m) {
    var idl = Object.keys(want[m]);
    if (!idl.length) return;
    var k = m === 'sample' ? 'sp' : 'pg', d = tvDefs_()[k], lost = 0;
    var rows = idl.map(function (id) { return want[m][id]; }).filter(function (r) { return r > 1; });
    var got = rows.length ? (sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&row=in.(' + rows.join(',') + ')') || []) : [];
    var byRow = {}; got.forEach(function (x) { byRow[Number(x.row)] = x.cells || []; });
    var miss = idl.filter(function (id) { var c = byRow[want[m][id]]; return !c || String(c[0]) !== id; }), byId = {};
    for (var q0 = 0; q0 < miss.length; q0 += 40) {      // 줄이 밀렸다 — 건ID 로(같은 건ID 가 여럿이면 마지막 줄)
      var part = miss.slice(q0, q0 + 40).map(function (id) { return '"' + String(id).replace(/["\\]/g, '') + '"'; }).join(',');
      (sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&' + encodeURIComponent('cells->>0') + '=in.' + encodeURIComponent('(' + part + ')') + '&order=row.asc') || []).forEach(function (x) { byId[String((x.cells || [])[0])] = x.cells || []; });
    }
    var job = { k: k, at: Date.now(), put: {}, del: [], add: [] }, pc = [];
    idl.forEach(function (id) {
      var cells = byRow[want[m][id]];
      if (!cells || String(cells[0]) !== id) { cells = byId[id]; if (!cells) { lost++; return; } }
      var line = [], w = Math.max(d.head.length, cells.length);
      for (var i = 0; i < w; i++) line.push(lnRawEnc_(lnDec_(cells[i])));
      job.add.push(line);
      pc.push([id, cells]);
    });
    plan.push({ m: m, k: k, d: d, job: job, pc: pc, lost: lost });
  });
  var lk = null, prev = RB_LOCK_OBJ;
  if (!held && !bomHoldsLock_()) { lk = LockService.getScriptLock(); if (!bgTryLock_(lk, 30000, 'pgxDrainIn_')) return 0; RB_LOCK_OBJ = lk; }
  RB_PGX_IN = true;
  var claimedX = [];
  try {
    ['pg', 'sp'].forEach(function (k) { if (tvRepKeys_(k).length) tvRepDrain_(k); });      // 앞선 가상 저장 맞추기 먼저(그보다 앞선 값이 나중에 덮지 않게)
    // 2026-11-23: 가져온 일만 확인한다(CfDirect 와 같은 틀) — 값은 잠금 밖에서 읽었으므로, 그사이 다른 실행이 일부라도 먼저 옮겼으면
    //   이 값이 옛 값일 수 있다 → 가져온 것을 되돌려 두고 이번엔 쓰지 않는다(다음 맞추기가 새로 읽는다). 예전엔 옛 값을 시트에 써 Supabase 와 영영 어긋났다.
    var gotX = sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + ids.join(',') + ')&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
    var gotIdsX = gotX.map(function (x) { return x.id; });
    claimedX = gotIdsX;
    if (gotIdsX.length < ids.length) {
      if (gotIdsX.length) sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + gotIdsX.join(',') + ')', { done_at: null }, { Prefer: 'return=minimal' });
      claimedX = [];
      cc.remove('pgx:none');
      return 0;
    }
    plan.forEach(function (o) {
      var lost = o.lost;
      o.pc.forEach(function (x) { pgCachePatch_(o.m, x[0], x[1]); });
      if (o.job.add.length) {
        var sh = ss_().getSheetByName(o.d.tab);
        if (!sh) throw new Error(o.d.label + ' 탭이 없습니다.');
        var r2 = tvRepApply_(o.d, sh, [o.job]);
        if (r2.miss) lost += r2.miss;
        SpreadsheetApp.flush();
      }
      if (lost) tvDirty_(o.k, '진행 기록 직접 저장 시트 맞추기: 건을 못 찾음 ' + lost);
    });
    cc.remove('pgx:none');
    return L.length;
  } catch (e) {
    try { if (claimedX.length) sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + claimedX.join(',') + ')', { done_at: null }, { Prefer: 'return=minimal' }); } catch (eU) { /* 다음에 */ }      // 2026-11-23: 내가 가져온 일만 되돌린다
    try { PropertiesService.getScriptProperties().setProperty('rb.pgxErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ }
    throw e;
  } finally {
    RB_PGX_IN = false;
    if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; }
  }
}
/** 진행 기록 탭을 시트에서 읽기 전(sheet_ 갈고리) — 직접 저장 맞추기가 남았으면 먼저(못 잡으면 다음 · 읽기는 그대로) */
function pgxEnsure_() {
  if (RB_PGX_IN || !sbKey_() || !pgDirectMig_()) return;
  try { if (CacheService.getScriptCache().get('pgx:none')) return; } catch (e) { return; }
  try {
    if (bomHoldsLock_()) { pgxDrainIn_(true); return; }
    var l = LockService.getScriptLock();
    if (!repTryLock_(l, '진행 기록 직접 저장 맞추기')) return;
    var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
    try { pgxDrainIn_(true); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
  } catch (e2) { /* 1분 작업이 */ }
}

/** SQL 장부 줄 → applyOp_ 가 받는 모양(체크는 순서대로 객체) */
function pgOpJs_(op, meta) {
  var o = { kind: op.kind, mode: op.mode, id: op.id, at: Number(op.at), who: op.who, meta: meta || null, v: 1 };
  if (op.kind === 'checks') { o.changes = {}; (op.ch || []).forEach(function (x) { o.changes[x[0]] = !!x[1]; }); }
  else if (op.kind === 'note') { o.stepId = op.stepId; o.text = op.text; }
  else if (op.kind === 'change') { o.stepId = op.stepId; o.idx = Number(op.idx); o.patch = op.patch || {}; }
  else if (op.kind === 'date') { o.field = op.field; o.value = op.value; }
  else if (op.kind === 'set') { o.set = op.set || {}; o.del = op.del || {}; if (op.own !== undefined) o.own = op.own; }      // f497: 샘플 직접 저장 2(SmDirect2.js) — 바뀐 열쇠 값 그대로(progSetApply_)
  return o;
}
function pgCanon_(v) { return Array.isArray(v) ? v.map(pgCanon_) : (v && typeof v === 'object' ? Object.keys(v).sort().reduce(function (o, k) { o[k] = pgCanon_(v[k]); return o; }, {}) : v); }
function pgStateSame_(a, b) {
  var f = function (s) { s = s || {}; return JSON.stringify(pgCanon_({ c: s.checks || {}, n: s.notes || {}, d: s.dates || {}, o: str_(s.ownerSet) })); };
  return f(a) === f(b);
}

/** pjDrainIn_ 의 '_pgPost' — 직접 저장 뒷정리(이력 · 캐시 · 결과 대조). RB_ME_AS = 누른 사람 · RB_J_AT = 누른 때 */
function pgDirectPost_(p) {
  p = p || {};
  if (p.x && typeof odDirectPost_ === 'function') return odDirectPost_(p);      // f497: 발주 수정 · 진행 기록 묶음 직접 저장 뒷정리(OdDirect.js)
  try { pgxDrainIn_(); } catch (eX) { /* 1분 작업이 다시 — 뒷정리는 계속 */ }
  var m = p.mode === 'sample' ? 'sample' : 'po', op = pgOpJs_(p.op || {}, p.meta), st = JSON.parse(JSON.stringify(p.before || {})), hist = [], why = '';
  st.checks = st.checks || {}; st.notes = st.notes || {}; st.dates = st.dates || {}; st.ownerSet = st.ownerSet || '';
  try { hist = applyOp_(st, op, journalCtx_(m, true)); } catch (eA) { why = '다시 돌리기 실패: ' + eA.message; }
  if (!why && !pgStateSame_(st, p.after)) why = 'SQL 결과와 다름';
  if (why) {
    var P = PropertiesService.getScriptProperties(), sameSteps = false;
    try { sameSteps = pgStepsSig_(m) === str_(p.sh); } catch (eS) { sameSteps = false; }
    try { P.setProperty('rb.pgDiff', new Date().toISOString() + ' ' + why + (sameSteps ? '' : '(단계 정의가 바뀐 뒤)') + ' ' + JSON.stringify({ id: p.id, op: p.op, js: st, sql: p.after }).slice(0, 7000)); } catch (eP) { /* 넘어간다 */ }
    if (sameSteps) { try { P.setProperty('rb.pgDirect', '0'); pgConfPublish_(true); } catch (eOff) { /* 1분 작업이 */ } }      // 같은 정의인데 다르면 규칙이 어긋남 — 직접 저장을 끄고 예전 길로
  }
  if (hist.length) { try { appendHistRows_(hist); } catch (eH) { try { console.warn('진행 기록 직접 저장 이력 실패: ' + eH.message); } catch (eW) { /* 넘어간다 */ } } }
  try { bumpVer_('p'); } catch (eV) { /* 넘어간다 */ }
  return {};
}

/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) — 시트 줄 · 첫 화면 캐시 · 이력. left = 내 남은 뒷정리 수 */
function apiPgKick() {
  var n = 0, left = 0;
  try { n = pgxDrainIn_(); } catch (e) { /* 1분 작업이 */ }
  try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(true); } catch (e2) { /* 1분 작업이 */ }
  try {
    var me = str_(me_()).toLowerCase();
    left = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pj&done_at=is.null&order=id&limit=200') || []).filter(function (J) { return str_((J.job || {}).who).toLowerCase() === me; }).length;
  } catch (eL) { left = 0; }
  return { n: n, left: left };
}

/**
 * 자체 시험(1분 작업 · ok 가 되면 세션에 pgs) — ① 세션 없는 호출은 RB_SESSION ② 지금 올린 단계 정의로 만든 경우들을
 * SQL rb_pg_apply(rb_pg_selftest — 쓰기 없음)와 실제 applyOp_ 로 돌려 상태가 모두 같아야. 결과 rb.pgDirectTest.
 */
function pgDirectSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.pgDirectTest'))) || !pgDirectMig_()) return;
  var c0 = CacheService.getScriptCache(); if (c0.get('pg:test')) return; c0.put('pg:test', '1', 240);
  try {
    var conf = pgConfPublish_(true);
    var modes = ['po', 'sample'].filter(function (m) { return conf && conf[m] && conf[m].on === '1'; });
    if (!modes.length) { P.setProperty('rb.pgDirectTest', '기다림 ' + new Date().toISOString() + ' ' + str_(conf && conf.po && conf.po.why)); return; }
    var m1 = ''; try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'pgtest' + Date.now(), p_call: 'rb_pg_save', p_body: { p_fn: 'apiSetNote', p_args: ['ZZ-SELFTEST', {}, '_memo', 'x', 'po'] } }); } catch (e1) { m1 = String(e1 && e1.message || e1); }
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_pg_save 응답이 다름: ' + m1.slice(0, 150));
    var cases = [];
    modes.forEach(function (m) { cases = cases.concat(pgSelfCases_(m)); });
    var got = sbRpc_('rb_pg_selftest', { p_cases: cases }) || [], bad = [];
    cases.forEach(function (x, i) {
      var st = JSON.parse(JSON.stringify(x.st)), r = got[i];
      try { applyOp_(st, pgOpJs_(x.op, {}), journalCtx_(x.mode, false)); } catch (eJ) { st = { err: eJ.message }; }
      if (!r || r.err || !pgStateSame_(st, r)) bad.push(x.name + ' ' + JSON.stringify(r && r.err ? r.err : '').slice(0, 80));
    });
    if (bad.length) throw new Error('규칙 다름 ' + bad.length + '/' + cases.length + ': ' + bad.slice(0, 3).join(' | '));
    P.setProperty('rb.pgDirectTest', 'ok ' + new Date().toISOString() + ' ' + cases.length + '가지');
  } catch (e) { P.setProperty('rb.pgDirectTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300)); }
}
/** 자체 시험 경우 — 단계 · 항목마다 체크/풀기/생략/단계 건너뛰기 · 변경 여부 · 날짜(넣기 · 지우기). 시각은 고정 */
function pgSelfCases_(m) {
  var M = metaFast_(m), steps = M.steps || [], at = Date.UTC(2026, 10, 15, 1, 2, 3), who = 'selftest@rb.local', out = [];
  var E = function () { return { checks: {}, notes: {}, dates: {}, ownerSet: '' }; };
  var add = function (name, st, op) { op.at = at; op.who = who; op.mode = m; op.id = 'ZZ-SELFTEST'; if (out.length < 400) out.push({ name: m + ' ' + name, mode: m, st: st, op: op }); };
  var all = E(); steps.forEach(function (s) { (s.items || []).forEach(function (it, i) { all.checks[itemKey_(s, i)] = 1; }); });
  steps.forEach(function (s) {
    var keys = (s.items || []).map(function (it, i) { return itemKey_(s, i); });
    keys.forEach(function (k, i) {
      add(k + ' 켬', E(), { kind: 'checks', ch: [[k, true]] });
      add(k + ' 끔', JSON.parse(JSON.stringify(all)), { kind: 'checks', ch: [[k, false]] });
      add(k + ' 생략', E(), { kind: 'checks', ch: [['sk:' + k, true]] });
      var it = s.items[i];
      if (it && it.chg) {
        add(k + ' 변경 있음', E(), { kind: 'change', stepId: s.id, idx: i, patch: { dec: 'Y', types: ['단가', ' 업체 '], memo: '메모' } });
        add(k + ' 변경 없음', JSON.parse(JSON.stringify(all)), { kind: 'change', stepId: s.id, idx: i, patch: { dec: 'N' } });
      }
    });
    add(s.id + ' 단계 건너뛰기', E(), { kind: 'checks', ch: [['_skip_' + s.id, true]] });
    add(s.id + ' 다 체크', E(), { kind: 'checks', ch: keys.map(function (k) { return [k, true]; }) });
  });
  ['submitted', 'approved', 'need', 'req:x1'].forEach(function (f) {
    add(f + ' 넣기', E(), { kind: 'date', field: f, value: '2026-11-15' });
    var s0 = JSON.parse(JSON.stringify(all)); s0.dates[f] = '2026-11-01';
    add(f + ' 지우기', s0, { kind: 'date', field: f, value: '' });
  });
  add('메모', E(), { kind: 'note', stepId: '_memo', text: '시험' });
  return out;
}
