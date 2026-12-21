/**
 * ============================================================
 * 진행 기록 저장 — 장부 먼저(2026-11-03 · 스크립트 속성 SB_PROG_FIRST · 기본 꺼짐)
 * ------------------------------------------------------------
 * editProgress_(샘플 완료 · 진행 메모 · 대기 회신 · 표시 버튼 · 프로젝트 링크/비고/정보 · 통화 · 발주일 체크 …)는
 * 잠금 → 진행 탭 한 줄 읽기 → 쓰기 → 반영(flush)까지 시트 호출이 8번 남짓이었다.
 * 진행 기록에는 이미 '장부'(Journal.js — 체크 · 메모 · 날짜를 스크립트 속성 j1: 에 적고 1분 작업이 시트에 모아 씀 ·
 * 읽는 쪽은 journalOverlay_ / progView_ 로 겹쳐 봄)가 있다. 새 가상 탭(Supabase sheet_rows 사본)을 하나 더 두는 것보다
 * 이 장부에 '바뀐 칸(열쇠)만 적는 줄'(kind 'set')을 더하는 쪽이 짧고(시트 호출 1~2번 · Supabase 왕복 없음) 안전하다
 * (진행 탭을 직접 고치는 곳 — editProgress_ 예전 길 · bulkEditProgress_ · reconcile · 건ID 옮기기 — 은 이미 장부부터 비운다).
 *
 * SB_PROG_FIRST = '1' 이면 editProgress_ 가:
 *  ① 예전처럼 잠금을 잡고(같은 열쇠를 두 사람이 동시에 고쳐도 하나가 사라지지 않게) 진행 탭 그 줄 + 아직 안 옮긴 장부 = 지금 상태를 만든다.
 *  ② fn(state)을 한 번 돌리고(예전과 같은 코드 · 같은 오류), 바뀐 열쇠만(checks · notes · dates · 담당자) 장부 한 줄로 적는다
 *     — 값 그대로(덧붙이기가 아니라 '이 열쇠는 이 값'). after(res)(이력 남기기)는 예전처럼 잠금 안에서 바로.
 *  ③ 1분 작업(drainJournal_)이 다른 장부 줄과 함께 적힌 순서대로 시트에 쓴다(예전 길과 같은 줄 모양 — progRowValues_).
 *  · 장부에 못 적으면(장부 400줄 넘음 · 300KB 넘음 · 한 줄 8천 자 넘음(긴 진행 메모 목록) · 속성 오류) 잠금을 쥔 채 예전 길로 그 자리에서 시트에 쓴다
 *    (fn 은 다시 돌리지 않고 계산해 둔 바뀐 열쇠를 얹는다 — 저장 실패 없음).
 * 켜기: 스크립트 속성 SB_PROG_FIRST = 1. 한 번 저절로 켜기(rb.lnAutoOn 과 같은 틀)는 rb.pgAutoArm 이 '0' 이 아닐 때(1분 작업 · 배포판이 이 코드일 때).
 * 끄기: SB_PROG_FIRST 를 지운다(남은 장부는 1분 작업이 그대로 옮긴다) · 다시 저절로 켜지 않게 하려면 rb.pgAutoArm = 0.
 *
 * 발주 DB(SB_PO_FIRST · 기본 꺼짐): 입고 등록 · 발주 수정 · 새 발주 등록의 지급 줄 쓰기를 지급 줄 가상 저장(LinesShim.js)에 태운다
 * (SB_LINES_FIRST 도 켜져 있고 사본이 맞을 때만). 발주 DB 행은 여전히 그 자리에서 실제 시트에 쓴다 — 첫 화면 · AP · 보고서 · 수식(발주금액)
 * · 사람이 직접 고치는 탭이라 미루면 저장 직후 옛 값이 보이고 수식 · 서식이 Supabase 사본과 어긋난다. 대신 그 행 읽기를 한 번으로 묶는다(lnRowSheet_).
 * ============================================================
 */
var RB_PGL = null;          // SB_PROG_FIRST(한 실행에 한 번 읽음)
var RB_POF = null;          // SB_PO_FIRST(한 실행에 한 번 읽음)
var RB_PGL_LAST = '';       // 마지막 진행 기록 저장이 간 길(점검 · 하네스용): '켬' | '끔: 사유'

/** 진행 기록 저장을 장부 먼저로(스크립트 속성 SB_PROG_FIRST = '1') */
function progLaterOn_() {
  if (RB_PGL === null) {
    try { RB_PGL = str_(PropertiesService.getScriptProperties().getProperty('SB_PROG_FIRST')) === '1'; } catch (e) { RB_PGL = false; }
  }
  return RB_PGL;
}
/** 발주 DB 저장의 지급 줄을 가상 저장으로(스크립트 속성 SB_PO_FIRST = '1' — 지급 줄 가상 저장 SB_LINES_FIRST 도 켜져 있어야 실제로 탄다) */
function poFirstOn_() {
  if (RB_POF === null) {
    try { RB_POF = str_(PropertiesService.getScriptProperties().getProperty('SB_PO_FIRST')) === '1'; } catch (e) { RB_POF = false; }
  }
  return RB_POF;
}

/** 두 진행 상태의 차이 → 장부 'set' 줄의 몸통 { set: { checks|notes|dates: { 열쇠: 값 } }, del: { …: [열쇠] }, own?: 담당자 } */
function progDiff_(a, b) {
  var out = { set: {}, del: {} };
  ['checks', 'notes', 'dates'].forEach(function (f) {
    var x = (a && a[f]) || {}, y = (b && b[f]) || {}, s = {}, d = [], seen = {}, any = false;
    Object.keys(x).concat(Object.keys(y)).forEach(function (k) {
      if (seen[k]) return; seen[k] = 1;
      var vx = JSON.stringify(x[k]), vy = JSON.stringify(y[k]);
      if (vx === vy) return;
      if (vy === undefined) d.push(k); else { s[k] = JSON.parse(vy); any = true; }
    });
    if (any) out.set[f] = s;
    if (d.length) out.del[f] = d;
  });
  if (str_(a && a.ownerSet) !== str_(b && b.ownerSet)) out.own = (b && b.ownerSet) || '';
  return out;
}
/** 장부 'set' 줄을 진행 상태에 얹는다(값 그대로 — 몇 번 얹어도 같다) */
function progSetApply_(st, op) {
  ['checks', 'notes', 'dates'].forEach(function (f) {
    var s = (op.set || {})[f], d = (op.del || {})[f];
    if (!st[f]) st[f] = {};
    if (s) Object.keys(s).forEach(function (k) { st[f][k] = JSON.parse(JSON.stringify(s[k])); });
    if (d) d.forEach(function (k) { delete st[f][k]; });
  });
  if (op.own !== undefined) st.ownerSet = op.own;
}

/**
 * editProgress_ 의 장부 길(SB_PROG_FIRST). 반환 모양은 같다({ state, row, sh }).
 * 잠금 · 오류 · 이력(after)은 예전과 같고, 진행 탭 쓰기만 1분 작업으로 미룬다.
 */
function progLaterEdit_(id, meta, mode, fn, after) {
  requireEditor_();
  if (!id) throw new Error('건ID가 비어 있습니다.');
  id = sampleProgIdFix_(id, mode);
  var m = mode === 'sample' ? 'sample' : 'po';
  var lock = sampleLock_();
  waitLock_(lock);
  var outer = deferVer_(), held = false;
  try {
    var all = null, list = null, why = '';
    try { all = PropertiesService.getScriptProperties().getProperties(); list = journalList_(all); } catch (eP) { why = '장부 읽기 실패'; }
    if (!why && list.length >= RB_J_MAX) why = '장부 ' + list.length + '줄';
    if (!why && !journalRoom_(all, 2000)) why = '장부 용량';
    if (why) { held = true; RB_PGL_LAST = '끔: ' + why; return progEditHeld_(id, meta, m, fn, after); }
    // 지금 상태 = 시트 그 줄 + 그 건의 아직 안 옮긴 장부(progView_ 와 같게)
    var p = readProgressOne_(m, id), rec = findProg_(p, id);
    var st0 = progState_(rec), ctx = journalCtx_(m, false);
    list.forEach(function (x) { if (x.op.mode === m && x.op.id === id) applyOp_(st0, x.op, ctx); });
    var base = JSON.parse(JSON.stringify(st0)), st = JSON.parse(JSON.stringify(st0));
    fn(st);
    var op = progDiff_(base, st);
    op.kind = 'set'; op.mode = m; op.id = id; op.meta = meta || null;
    var res = { state: st, row: rec ? rec.row : 0, sh: p.sh };
    if (!rec && after) res.row = p.sh.getLastRow() + 1;        // 새 줄(이력의 '어디' — 예전처럼 끝 다음 행)
    if (after) after(res);
    var key = false;
    try { key = journalAdd_(op, all, true); } catch (eA) { key = false; }
    if (!key) {
      // 장부에 못 적었다(한 줄 8천 자 넘음 등) — 잠금을 쥔 채 예전 길로 지금 시트에(fn 은 다시 돌리지 않고 바뀐 열쇠만 얹는다)
      held = true; RB_PGL_LAST = '끔: 장부에 못 적음(' + JSON.stringify(op).length + '자)';
      var r2 = progEditHeld_(id, meta, m, function (s2) { progSetApply_(s2, op); }, null);
      res.state = r2.state; res.row = r2.row; res.sh = r2.sh;
      return res;
    }
    RB_PGL_LAST = '켬';
    return res;
  } finally {
    if (held) { try { endVer_(outer); } catch (e) { /* 넘어간다 */ } }
    else if (!outer) {
      // 시트에 쓴 게 없다 — 반영(flush) 없이 변경 번호만(장부 줄은 journalAdd_ 가 'rb:ver:p' 를 이미 올렸다)
      var kinds = Object.keys(RB_VER_DEFER || {}); RB_VER_DEFER = null;
      if (kinds.length) {
        try { var v = String(Date.now()) + ':' + me_(), mm = {}; kinds.forEach(function (k) { mm['rb:ver:' + k] = v; }); mm['daily:dirty'] = String(Date.now()); CacheService.getScriptCache().putAll(mm, 21600); } catch (eV) { /* 넘어간다 */ }
      }
    }
    lock.releaseLock();
  }
}

/** 예전 editProgress_ 본체(잠금은 부르는 쪽이 쥠) — 장부에 못 적을 때 */
function progEditHeld_(id, meta, mode, fn, after) {
  var outer = deferVer_(), own = null, wrote = false;
  try {
    try { own = journalTakeOne_(mode, id); } catch (eJ) { throw new Error('앞서 저장한 변경을 시트로 옮기지 못해 이번 저장을 멈췄습니다. 잠시 뒤 다시 해 주세요. (' + eJ.message + ')'); }
    return tabVirtualHeld_(progTvKey_(mode), function () {      // f493: 진행 기록 Supabase 먼저면 사본에(끝맺기 p_chk) · 장부 옮기기는 위(두 모드를 각자 가상 탭으로)
    var p = readProgressOne_(mode, id);
    var rec = findProg_(p, id);
    var st = progState_(rec);
    var jHist = own ? journalApplyOwn_(st, own, mode) : [];
    fn(st);
    var vals = progRowValues_(id, meta, st);
    var at = rec ? rec.row : p.sh.getLastRow() + 1;
    if (!rec) {
      try { var hn = cacheGet_(progHintKey_(mode)); if (hn) { hn[id] = at; cachePut_(progHintKey_(mode), hn, RB_TTL); } } catch (e) { /* 넘어간다 */ }
    }
    var res = { state: st, row: at, sh: p.sh };
    if (jHist.length) { try { appendHistRows_(jHist); } catch (eH) { try { console.warn('장부 이력 쓰기 실패: ' + eH.message); } catch (eW) { /* 넘어간다 */ } } }
    if (after) after(res);
    if (!rec) ensureRows_(p.sh, at);
    p.sh.getRange(at, 1, 1, vals.length).setValues([vals]);
    progCachePatch_(id, st, mode);
    bumpVer_('p');
    wrote = true;
    return res;
    });
  } finally {
    try { endVer_(outer); } catch (e) { /* 넘어간다 */ }
    if (wrote && own) { try { if (outer) SpreadsheetApp.flush(); journalDropOwn_(own); } catch (eD) { /* 넘어간다 */ } }
  }
}

/**
 * 1분 작업(journalDrain)이 부른다: 한 번 저절로 켜기(지급 줄 rb.lnAutoOn · 샘플 rb.smAutoOn 과 같은 틀).
 * rb.pgAutoArm / rb.poAutoArm 이 '0' 이면 켜지 않는다. 한 번 켠 뒤(rb.pgAutoOn · rb.poAutoOn) 사람이 끄면 다시 켜지 않는다.
 */
function progPoAutoArm_() {
  var P = PropertiesService.getScriptProperties();
  try { if (P.getProperty('rb.pgAutoArm') !== '0' && !P.getProperty('rb.pgAutoOn') && deployedBuildOk_()) { P.setProperty('rb.pgAutoOn', new Date().toISOString()); P.setProperty('SB_PROG_FIRST', '1'); RB_PGL = null; } } catch (e) { /* 넘어간다 */ }
  try { if (P.getProperty('rb.poAutoArm') !== '0' && !P.getProperty('rb.poAutoOn') && deployedBuildOk_()) { P.setProperty('rb.poAutoOn', new Date().toISOString()); P.setProperty('SB_PO_FIRST', '1'); RB_POF = null; } } catch (e2) { /* 넘어간다 */ }
}

/** 화면(관리자): 진행 기록 장부 먼저 · 발주 DB 지급 줄 가상 저장 켜기 · 끄기. which = 'prog' | 'po' */
function apiProgPoFirst(which, on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties(), k = which === 'po' ? 'SB_PO_FIRST' : 'SB_PROG_FIRST';
  if (on) P.setProperty(k, '1'); else P.deleteProperty(k);
  RB_PGL = null; RB_POF = null;
  var keys = P.getKeys();
  return { prog: progLaterOn_(), po: poFirstOn_(), lines: str_(P.getProperty('SB_LINES_FIRST')) === '1',
    journal: keys.filter(function (x) { return x.indexOf(RB_J) === 0; }).length,
    pgAutoArm: str_(P.getProperty('rb.pgAutoArm')), pgAutoOn: str_(P.getProperty('rb.pgAutoOn')),
    poAutoArm: str_(P.getProperty('rb.poAutoArm')), poAutoOn: str_(P.getProperty('rb.poAutoOn')) };
}
