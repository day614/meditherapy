/**
 * ============================================================
 * 발주 DB(_실행판_발주) 행 칸 쓰기 — 장부 먼저(2026-11-03 · 스크립트 속성 SB_PODB_LATER · 기본 꺼짐)
 * ------------------------------------------------------------
 * 발주 수정(apiEditOrder) · 상신 완료(apiPoSubmit → apiBulkDoc + 건마다 결재문서번호) · 진행상태(apiSetState · bumpStates_ · lowerStates_)는
 * 잠금 → 행 찾기 · 칸 읽기 → 칸 쓰기 → 반영(flush)까지 시트 호출이 저장마다 10~57번이었다. 발주 DB 는 수식 · 서식이 많은 큰 탭이라
 * 쓰기 뒤 반영 · 쓰기 뒤 읽기(재계산 대기)가 대부분의 시간이다.
 * 진행 기록 장부(Journal.js · ProgLater.js)와 같은 틀로 — 바뀐 칸만 스크립트 속성 'jd:' 줄에 적고, 1분 작업이 시트에 옮긴다.
 *  · 장부 한 줄 = { rows: [{ id: 실행판ID, row: 적을 때 행(힌트), cs: [{ h: 머리글, c: 열(1부터), b: 옛 값(보이는 값), a: 쓸 값, f: 글자 서식 }] }] }
 *  · 읽는 쪽: sheet_(발주 DB)이 겹쳐 보는 시트(podbWrap_)를 준다 — 범위 읽기(getValues · getValue · getDisplayValues · getFormulas)에
 *    아직 안 옮긴 장부를 겹친다. 첫 화면(apiBootstrap · 목록 캐시) · AP · 보고서 · 행 찾기 · 종결 확인 · 품의번호 중복 검사 모두 sheet_ 를 거친다.
 *  · 겹치기 · 옮기기 규칙은 같다(칸마다 적힌 순서대로): 지금 칸 값 == 옛 값(b) 이면 새 값(a). 아니면 그 칸은 사람이(또는 다른 길이) 이미 바꾼 것 —
 *    덮지 않는다(옮길 때도 · 겹쳐 볼 때도). 행은 실행판ID 로 다시 찾는다(행이 밀려도).
 *  · 예전 길로 시트에 바로 쓰는 곳(입고 · 품목코드 · 품의 취소 · 행 넣기/지우기 …)이 장부가 걸린 칸을 쓰려 하면, 쓰기 전에 장부부터 옮긴다(순서 유지 · ABA 방지).
 *  · 미루지 않는 칸(그 자리에서 시트): 발주수량 · 단가(발주금액 수식 · 발주잔량 · 지급 줄이 따라감) · 입고목표 같은 날짜/숫자처럼 시트가 값을 바꿔 읽는 글자
 *    (예: '12/15' → 날짜) · 날짜 값 · 결재문서번호 열을 처음 만들 때. 그런 칸이 하나라도 있는 저장은 통째로 예전 길.
 *  · 장부에 못 적으면(속성 오류 · 장부 400줄 · 용량) 그 자리에서 시트에 쓴다(저장 실패 없음).
 * 켜기: 스크립트 속성 SB_PODB_LATER = 1(apiPodbLater(true)). 한 번 저절로 켜기는 rb.pdAutoArm 이 '0' 이 아닐 때(1분 작업 · 배포판이 이 코드일 때).
 * 끄기: apiPodbLater(false)(남은 장부를 그 자리에서 옮김) 또는 속성을 지움(남은 장부는 1분 작업이 옮기고 그때까지 읽는 쪽은 겹쳐 본다) · 다시 저절로 켜지 않게 rb.pdAutoArm = 0.
 * ============================================================
 */
var RB_PD = 'jd:';
var RB_PDL = null;            // SB_PODB_LATER(한 실행에 한 번)
var RB_PD_MEMO = null;        // { list: 장부 칸(적힌 순서), idMap: { 실행판ID: [행] } | null } — 잠금을 잡을 때마다 다시 읽는다(waitLock_)
var RB_PD_BUSY = false;       // 장부를 시트로 옮기는 중(실제 시트를 쓴다)
var RB_PD_W = null;           // { real, w } 겹쳐 보는 시트(한 실행에 하나)
var RB_PD_LAST = '';          // 마지막 저장이 간 길(점검 · 하네스용): '켬' | '끔: 사유'
var RB_PD_SEQ = 0;

function podbLaterOn_() {
  if (RB_PDL === null) {
    try { RB_PDL = str_(PropertiesService.getScriptProperties().getProperty('SB_PODB_LATER')) === '1'; } catch (e) { RB_PDL = false; }
    try { if (RB_PDL && typeof tvOn_ === 'function' && tvOn_('pd')) RB_PDL = false; } catch (eT) { /* 넘어간다 */ }      // f466: 발주 DB Supabase 먼저가 켜지면 칸 장부는 안 쓴다
  }
  return RB_PDL;
}

/* ---------- 값 ---------- */
function podbEnc_(v) { return v instanceof Date ? { d: v.toISOString() } : (v == null ? '' : v); }
function podbDec_(v) { return v && typeof v === 'object' && v.d ? new Date(v.d) : (v == null ? '' : v); }
/** 칸 값 비교(날짜는 시각 · 나머지는 글자로) */
function podbKey_(v) { return v instanceof Date ? 'D' + v.getTime() : (v == null ? '' : String(v)); }
/** 시트가 돌려줄 값(쓸 때 글자 표시 ' 는 시트가 뗀다) */
function podbShown_(v) { return (typeof v === 'string' && v.charAt(0) === "'") ? v.slice(1) : (v == null ? '' : v); }
/** 미뤄도 되는 값인지: 글자로 그대로 남는 값만(시트가 숫자 · 날짜 · 수식으로 바꿔 읽을 수 있는 값은 그 자리에서 쓴다) */
function podbSafe_(v, fmt) {
  if (typeof v !== 'string') return false;
  if (v === '' || v.charAt(0) === "'") return true;
  if (v.charAt(0) === '=') return false;
  if (fmt) return true;                                           // 글자 서식(@)을 먼저 입힌다
  if (/^\s*[-+]?[\d.,\s]+%?\s*$/.test(v)) return false;           // 숫자로 읽힘
  if (/^\s*\d{1,4}\s*[\/.\-년]\s*\d{1,2}/.test(v)) return false;   // 날짜로 읽힘('12/15' · '2026-12-15')
  if (/^\s*\d{1,2}:\d{2}/.test(v) || /^\s*(true|false)\s*$/i.test(v)) return false;
  return true;
}

/* ---------- 장부 읽기 ---------- */
function podbListFrom_(all) {
  var out = [];
  Object.keys(all || {}).filter(function (k) { return k.indexOf(RB_PD) === 0; }).sort().forEach(function (k) {
    var o = null;
    try { o = JSON.parse(all[k]); } catch (e) { o = null; }
    if (!o || !o.rows) return;
    o.rows.forEach(function (r) {
      (r.cs || []).forEach(function (c) { out.push({ key: k, id: str_(r.id), row: Number(r.row) || 0, h: str_(c.h), c: Number(c.c) || 0, b: podbDec_(c.b), a: podbDec_(c.a), f: !!c.f }); });
    });
  });
  return out;
}
/** 아직 안 옮긴 장부 칸(적힌 순서) — 한 실행에서 잠금을 잡기 전까지 한 번 읽는다 */
function podbPending_() {
  if (RB_PD_MEMO) return RB_PD_MEMO.list;
  var list = [];
  try {
    var P = PropertiesService.getScriptProperties();
    if (P.getKeys().some(function (k) { return k.indexOf(RB_PD) === 0; })) list = podbListFrom_(P.getProperties());
  } catch (e) { list = []; }
  RB_PD_MEMO = { list: list, idMap: null };
  return list;
}
function podbForget_() { RB_PD_MEMO = null; }
/** 장부 칸의 열(1부터) — 기억해 둔 머리글로(시트에 묻지 않는다). 머리글이 옮겨졌으면 그 이름 열 */
function podbCol_(x) {
  var C = RB_COLS_MEMO || null;
  if (!C) { try { var m = cacheGet_('hdr:status:v4'); if (m && m.head) C = { head: m.head, idx: headerIndex_(m.head) }; } catch (e) { C = null; } }
  if (!C || !x.h) return x.c;
  if (norm_(C.head[x.c - 1]) === norm_(x.h)) return x.c;
  var i = colIdx_(C.idx, [x.h]);
  return i >= 0 ? i + 1 : x.c;
}

/* ---------- 겹쳐 보는 시트 ---------- */
/** sheet_(발주 DB) 가 부른다: 켜져 있거나 안 옮긴 장부가 있으면 겹쳐 보는 시트(null 이면 실제 시트 그대로) */
function podbSheetHook_() {
  if (RB_PD_BUSY || typeof Proxy === 'undefined') return null;
  if (!podbLaterOn_() && !podbPending_().length) return null;
  if (!RB_SHEETS) RB_SHEETS = {};
  if (!(RB.STATUS_TAB in RB_SHEETS)) RB_SHEETS[RB.STATUS_TAB] = ss_().getSheetByName(RB.STATUS_TAB) || null;
  var real = RB_SHEETS[RB.STATUS_TAB];
  if (!real) return null;
  if (RB_PD_W && RB_PD_W.real === real) return RB_PD_W.w;
  RB_PD_W = { real: real, w: podbWrap_(real) };
  return RB_PD_W.w;
}
function podbRealSheet_() {
  var s = sheet_(RB.STATUS_TAB);
  return (s && s.__pdReal) ? s.__pdReal : s;
}
function podbUnwrap_(args) {
  var a = [];
  for (var i = 0; i < args.length; i++) a.push(args[i] && args[i].__pdReal ? args[i].__pdReal : args[i]);
  return a;
}
/** (시트 메서드는 apply · bind 없이 그대로 부른다) */
function podbCall_(o, p, a) {
  switch (a.length) {
    case 0: return o[p]();
    case 1: return o[p](a[0]);
    case 2: return o[p](a[0], a[1]);
    case 3: return o[p](a[0], a[1], a[2]);
    case 4: return o[p](a[0], a[1], a[2], a[3]);
    default: return o[p](a[0], a[1], a[2], a[3], a[4]);
  }
}
function podbWrap_(real) {
  var w;
  var struct = function (p) { return function () { var a = podbUnwrap_(arguments); podbBeforeStruct_(); if (RB_PD_MEMO) RB_PD_MEMO.idMap = null; return podbCall_(real, p, a); }; };
  var over = {
    __pdReal: real,
    getRange: function () { return podbRange_(podbCall_(real, 'getRange', podbUnwrap_(arguments)), w); },
    getDataRange: function () { return podbRange_(real.getDataRange(), w); },
    getRangeList: function (list) {
      try { (list || []).forEach(function (a1) { podbBeforeWrite_(w, real.getRange(a1)); }); } catch (e) { if (e && e.podb) throw e; }
      return real.getRangeList(list);
    }
  };
  ['insertRowsAfter', 'insertRowAfter', 'insertRowsBefore', 'insertRowBefore', 'deleteRows', 'deleteRow',
   'insertColumnsAfter', 'insertColumnAfter', 'insertColumnsBefore', 'insertColumnBefore', 'deleteColumns', 'deleteColumn', 'sort'].forEach(function (p) { over[p] = struct(p); });
  w = new Proxy(over, { get: function (t, p) {
    if (p in t) return t[p];
    var v = real[p];
    return typeof v === 'function' ? function () { var r = podbCall_(real, p, podbUnwrap_(arguments)); return r === real ? w : r; } : v;
  } });
  return w;
}
function podbRange_(rg, w) {
  if (!rg || rg.__pdReal) return rg;
  var R = null, box = function () { return R || (R = { r: rg.getRow(), c: rg.getColumn(), nr: rg.getNumRows(), nc: rg.getNumColumns() }); };
  var p;
  var write = function (m) { return function () { var a = podbUnwrap_(arguments); podbBeforeWrite_(w, rg); var r = podbCall_(rg, m, a); return r === rg ? p : r; }; };
  var over = {
    __pdReal: rg,
    getSheet: function () { return w; },
    getValues: function () { var v = rg.getValues(); podbNoteIds_(box(), v); podbOverlay_(box(), v, 'v'); return v; },
    getValue: function () { var b = box(), v = [[rg.getValue()]]; podbOverlay_({ r: b.r, c: b.c, nr: 1, nc: 1 }, v, 'v'); return v[0][0]; },
    getDisplayValues: function () { var v = rg.getDisplayValues(); podbOverlay_(box(), v, 'd'); return v; },
    getDisplayValue: function () { var b = box(), v = [[rg.getDisplayValue()]]; podbOverlay_({ r: b.r, c: b.c, nr: 1, nc: 1 }, v, 'd'); return v[0][0]; }
  };
  ['setValue', 'setValues', 'clearContent', 'clear', 'setFormula', 'setFormulas', 'setFormulaR1C1', 'setFormulasR1C1', 'setRichTextValue', 'setRichTextValues',
   'deleteCells', 'insertCells', 'moveTo'].forEach(function (m) { over[m] = write(m); });
  over.copyTo = function (dest) {
    if (dest && dest.__pdReal) podbBeforeWrite_(w, dest.__pdReal);
    var a = podbUnwrap_(arguments), r = podbCall_(rg, 'copyTo', a); return r === rg ? p : r;
  };
  p = new Proxy(over, { get: function (t, k) {
    if (k in t) return t[k];
    var v = rg[k];
    return typeof v === 'function' ? function () { var r = podbCall_(rg, k, podbUnwrap_(arguments)); return r === rg ? p : r; } : v;
  } });
  return p;
}

/** 장부 칸 → 지금 행(실행판ID 로). 처음 한 번 ID 열을 읽는다(statusIdIndex_ 가 이미 읽었으면 그걸) */
function podbIdMap_(real) {
  if (RB_PD_MEMO && RB_PD_MEMO.idMap) return RB_PD_MEMO.idMap;
  var C = sheetCols_(real), kc = statusKeyCols_(real, C.hr), map = {};
  if (kc.id >= 0) {
    var n = real.getLastRow() - C.hr;
    if (n > 0) real.getRange(C.hr + 1, kc.id + 1, n, 1).getValues().forEach(function (r, i) { var v = str_(r[0]); if (v) (map[v] = map[v] || []).push(C.hr + 1 + i); });
  }
  if (RB_PD_MEMO) RB_PD_MEMO.idMap = map;
  return map;
}
/** 범위(R) 안에 걸린 장부 칸 { 'r:c': [칸들(적힌 순서)] }. 열이 안 걸리면 시트에 묻지 않는다 */
function podbCellsIn_(R) {
  var list = podbPending_();
  if (!list.length) return null;
  var hit = list.filter(function (x) { var c = podbCol_(x); return c >= R.c && c < R.c + R.nc; });
  if (!hit.length) return null;
  var real = (RB_PD_W && RB_PD_W.real) || podbRealSheet_();
  var map = podbIdMap_(real), out = {}, any = false;
  hit.forEach(function (x) {
    var rs = map[x.id] || [];
    if (rs.length !== 1) return;                     // 줄이 지워졌거나 ID 가 겹침 — 옮길 때 남긴다
    var r = rs[0], c = podbCol_(x);
    if (r < R.r || r >= R.r + R.nr) return;
    (out[r + ':' + c] = out[r + ':' + c] || []).push(x); any = true;
  });
  return any ? out : null;
}
/** 읽은 값(grid)에 장부를 겹친다. mode: v 값 · d 보이는 값(글자로 비교 — 미루는 칸은 글자뿐이라 보이는 값 = 값) */
function podbOverlay_(R, grid, mode) {
  if (RB_PD_BUSY) return;
  var cells = null;
  try { cells = podbCellsIn_(R); } catch (e) { cells = null; }
  if (!cells) return;
  Object.keys(cells).forEach(function (k) {
    var rc = k.split(':'), i = Number(rc[0]) - R.r, j = Number(rc[1]) - R.c;
    if (!grid[i] || j < 0 || j >= grid[i].length) return;
    var cur = grid[i][j], hit = false;
    cells[k].forEach(function (x) {
      var b = mode === 'd' && !(x.b instanceof Date) ? String(x.b) : x.b;
      if (podbKey_(cur) === podbKey_(b)) { cur = podbShown_(x.a); hit = true; }
    });
    if (hit) grid[i][j] = mode === 'd' ? String(cur) : cur;
  });
}
/** statusIdIndex_ 등이 ID 열을 통째로 읽었으면 그 값으로 행 지도를 기억한다(장부 겹치기가 ID 열을 다시 읽지 않게) */
function podbNoteIds_(R, v) {
  if (R.nc !== 1 || !podbPending_().length || RB_PD_MEMO.idMap) return;
  var C = RB_COLS_MEMO, kc = RB_KEYCOLS_MEMO && RB_KEYCOLS_MEMO['keycols:v4:status'];
  if (!C || !kc || kc.id < 0 || R.c !== kc.id + 1 || R.r !== C.hr + 1) return;
  var map = {};
  v.forEach(function (r, i) { var x = str_(r[0]); if (x) (map[x] = map[x] || []).push(R.r + i); });
  RB_PD_MEMO.idMap = map;
}

/** 예전 길이 시트에 바로 쓰기 전: 그 칸에 안 옮긴 장부가 있으면 먼저 옮긴다(옛 장부가 나중에 이 값을 덮지 않게) */
function podbBeforeWrite_(w, rg) {
  if (RB_PD_BUSY || !podbPending_().length) return;
  var R = { r: rg.getRow(), c: rg.getColumn(), nr: rg.getNumRows(), nc: rg.getNumColumns() };
  if (podbCellsIn_(R)) podbDrainNow_();
}
function podbBeforeStruct_() {
  if (RB_PD_BUSY || !podbPending_().length) return;
  podbDrainNow_();
}
/** 지금 장부를 옮긴다(잠금 안이면 그대로 · 아니면 잡고) */
function podbDrainNow_() {
  if (RB_PD_BUSY) return 0;
  if (bomHoldsLock_()) return podbDrain_();
  var l = pdLock_();
  if (!bgTryLock_(l, 30000)) { var e = new Error('발주 DB 장부를 시트로 옮기는 중입니다 — 잠시 뒤 다시 해 주세요.'); e.podb = 1; throw e; }
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return podbDrain_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}

/* ---------- 장부에 적기(잠금 안) ---------- */
/**
 * cells: [{ row, col0, val(시트에 쓸 값), before(지금 보이는 값 — 장부 겹친), id(그 행 실행판ID), fmt(글자 서식) }]
 * 장부에 적었으면 true. 꺼져 있거나 못 미루는 값 · 못 적으면 false — 부르는 쪽이 예전처럼 그 자리에서 시트에 쓴다.
 */
function podbDefer_(cells, why) {
  if (!podbLaterOn_() || RB_PD_BUSY || typeof Proxy === 'undefined') return false;
  cells = (cells || []).filter(Boolean);
  if (!cells.length) return false;
  var bad = cells.filter(function (c) { return !(c.row >= 2) || !str_(c.id) || !podbSafe_(c.val, c.fmt); })[0];
  if (bad) { RB_PD_LAST = '끔: 미루지 않는 칸(' + (str_(bad.id) ? JSON.stringify(bad.val).slice(0, 30) : 'ID 없음') + ')'; return false; }
  var P = PropertiesService.getScriptProperties(), all;
  try { all = P.getProperties(); } catch (e) { RB_PD_LAST = '끔: 장부 읽기 실패'; return false; }
  var n = Object.keys(all).filter(function (k) { return k.indexOf(RB_PD) === 0; }).length;
  if (n >= RB_J_MAX) { RB_PD_LAST = '끔: 장부 ' + n + '줄'; return false; }
  var C = RB_COLS_MEMO || sheetCols_(podbRealSheet_());
  var by = {}, order = [];
  cells.forEach(function (c) {
    var k = c.row + '|' + str_(c.id);
    if (!by[k]) { by[k] = { id: str_(c.id), row: c.row, cs: [] }; order.push(k); }
    by[k].cs.push({ h: str_(C.head[c.col0]), c: c.col0 + 1, b: podbEnc_(c.before), a: podbEnc_(c.val), f: c.fmt ? 1 : 0 });
  });
  var at = Date.now(), who = me_(), put = {}, chunk = [], size = 0, total = 0;
  var flush = function () {
    if (!chunk.length) return;
    RB_PD_SEQ = (RB_PD_SEQ + 1) % 10000;
    var key = RB_PD + at + ':' + ('000' + RB_PD_SEQ).slice(-4) + Utilities.getUuid().slice(0, 4);
    put[key] = JSON.stringify({ v: 1, at: at, who: who, why: str_(why).slice(0, 40), rows: chunk });
    total += key.length + put[key].length; chunk = []; size = 0;
  };
  order.forEach(function (k) {
    var s = JSON.stringify(by[k]).length;
    if (s > 7000) { bad = by[k]; return; }
    if (size + s > 7000) flush();
    chunk.push(by[k]); size += s;
  });
  if (bad) { RB_PD_LAST = '끔: 한 줄이 너무 김'; return false; }
  flush();
  if (!journalRoom_(all, total + 40)) { RB_PD_LAST = '끔: 장부 용량'; return false; }
  try {
    P.setProperties(put);
    var ok = Object.keys(put).every(function (k) { return P.getProperty(k) === put[k]; });
    if (!ok) { Object.keys(put).forEach(function (k) { try { P.deleteProperty(k); } catch (e2) { /* 넘어간다 */ } }); RB_PD_LAST = '끔: 장부에 못 적음'; return false; }
  } catch (e) { Object.keys(put).forEach(function (k) { try { P.deleteProperty(k); } catch (e3) { /* 넘어간다 */ } }); RB_PD_LAST = '끔: 장부 쓰기 실패'; return false; }
  try { journalTriggerEnsure_(true); } catch (eT) { /* 다음 저장 · 10분 작업이 만든다 */ }
  // 이 실행이 읽는 쪽도 바로 겹쳐 보게
  var mine = podbListFrom_(put);
  if (RB_PD_MEMO) RB_PD_MEMO.list = RB_PD_MEMO.list.concat(mine); else RB_PD_MEMO = { list: mine, idMap: null };
  RB_PD_LAST = '켬';
  return true;
}

/* ---------- 시트로 옮기기(잠금 안) ---------- */
/** 장부를 발주 DB 시트로 옮긴다. 옮긴(지운) 장부 줄 수. 칸마다: 지금 값 == 옛 값일 때만 쓴다(사람이 고친 칸은 그대로) */
function podbDrain_() {
  var P = PropertiesService.getScriptProperties(), all = P.getProperties();
  var keys = Object.keys(all).filter(function (k) { return k.indexOf(RB_PD) === 0; }).sort();
  if (!keys.length) { RB_PD_MEMO = { list: [], idMap: null }; return 0; }
  RB_PD_BUSY = true;
  var conflicts = [], lost = [], wrote = 0;
  try {
    var list = podbListFrom_(all), sh = podbRealSheet_();
    var C = sheetCols_(sh), kc = statusKeyCols_(sh, C.hr), map = {};
    if (kc.id >= 0 && sh.getLastRow() > C.hr) {
      sh.getRange(C.hr + 1, kc.id + 1, sh.getLastRow() - C.hr, 1).getValues().forEach(function (r, i) { var v = str_(r[0]); if (v) (map[v] = map[v] || []).push(C.hr + 1 + i); });
    }
    var cells = {}, rows = [], maxC = 0;
    list.forEach(function (x) {
      var rs = map[x.id] || [];
      if (rs.length !== 1) { lost.push(x.id + '(' + (rs.length ? rs.length + '행' : '없음') + ') ' + x.h); return; }
      var r = rs[0], c = podbCol_(x), k = r + ':' + c;
      if (!cells[k]) { cells[k] = { r: r, c: c, xs: [] }; if (rows.indexOf(r) < 0) rows.push(r); if (c > maxC) maxC = c; }
      cells[k].xs.push(x);
    });
    // 걸린 행만 읽는다(가까운 행끼리 한 번에)
    rows.sort(function (a, b) { return a - b; });
    var vals = {};
    for (var i = 0; i < rows.length;) {
      var j = i;
      while (j + 1 < rows.length && rows[j + 1] - rows[j] <= 10) j++;
      var v = sh.getRange(rows[i], 1, rows[j] - rows[i] + 1, maxC).getValues();
      for (var r = rows[i]; r <= rows[j]; r++) vals[r] = v[r - rows[i]];
      i = j + 1;
    }
    // 칸마다 적힌 순서대로
    var out = [];
    Object.keys(cells).forEach(function (k) {
      var o = cells[k], orig = vals[o.r][o.c - 1], cur = orig, raw = null, fmt = false;
      o.xs.forEach(function (x) {
        if (podbKey_(cur) === podbKey_(x.b)) { cur = podbShown_(x.a); raw = x.a; fmt = fmt || x.f; }
        else conflicts.push(x.id + ' ' + x.h + ': 시트 ' + JSON.stringify(podbEnc_(cur)).slice(0, 40) + ' · 장부 옛 값 ' + JSON.stringify(podbEnc_(x.b)).slice(0, 40));
      });
      if (raw === null || podbKey_(cur) === podbKey_(orig)) return;          // 바뀐 칸만
      out.push({ r: o.r, c: o.c, v: raw, f: fmt });
    });
    // 쓰기: 행 하나면 붙은 칸끼리 · 여러 행이면 같은 열 · 같은 값끼리(setCellsSame_ — 예전 길과 같은 쓰기)
    var byRow = {}, byCol = {}, nRow = 0;
    out.forEach(function (x) {
      (byRow[x.r] = byRow[x.r] || []).push(x);
      var g = x.c + '|' + (x.f ? 1 : 0) + '|' + podbKey_(x.v) + '|' + typeof x.v;
      (byCol[g] = byCol[g] || { c: x.c, f: x.f, v: x.v, rows: [] }).rows.push(x.r);
    });
    Object.keys(byRow).forEach(function (r) {
      var cs = byRow[r].filter(function (x) { return !x.f; }).map(function (x) { return x.c; }).sort(function (a, b) { return a - b; });
      for (var q = 0; q < cs.length; q++) if (!q || cs[q] !== cs[q - 1] + 1) nRow++;
      nRow += byRow[r].filter(function (x) { return x.f; }).length;
    });
    if (out.length && nRow <= Object.keys(byCol).length) {
      Object.keys(byRow).forEach(function (r) {
        var pend = {};
        byRow[r].forEach(function (x) { if (x.f) setCellsSame_(sh, [Number(r)], x.c - 1, x.v, true); else pend[x.c] = x.v; });
        setRowCells_(sh, Number(r), pend);
      });
    } else {
      Object.keys(byCol).forEach(function (g) { var o = byCol[g]; setCellsSame_(sh, o.rows, o.c - 1, o.v, o.f); });
    }
    wrote = out.length;
    if (wrote) SpreadsheetApp.flush();            // 시트에 확실히 들어간 뒤에 장부를 지운다
    keys.forEach(function (k) { try { P.deleteProperty(k); } catch (e) { /* 다음에 다시 옮겨도 결과는 같다(옛 값 확인) */ } });
  } finally {
    RB_PD_BUSY = false;
    RB_PD_MEMO = null;
  }
  if (conflicts.length || lost.length) {
    try { console.warn('발주 DB 장부 — 시트에서 먼저 바뀐 칸은 덮지 않음 ' + JSON.stringify(conflicts.slice(0, 20)) + (lost.length ? ' · 줄 못 찾음 ' + JSON.stringify(lost.slice(0, 20)) : '')); } catch (eW) { /* 넘어간다 */ }
    try { P.setProperty('rb.pdSkip', (new Date().toISOString() + ' ' + JSON.stringify(conflicts.concat(lost).slice(0, 10))).slice(0, 1500)); } catch (eP) { /* 넘어간다 */ }
    cacheDrop_(rowsCacheKey_('po'));            // 첫 화면 목록은 장부를 겹쳐 담았다 — 안 들어간 칸이 있으니 다시 읽게
  }
  if (wrote || conflicts.length || lost.length) { try { bumpVer_('r'); } catch (eV) { /* 넘어간다 */ } }
  return keys.length;
}

/** 1분 작업(journalDrain)이 부른다: 장부가 있으면 잠금 안에서 옮긴다 */
function podbLaterDrain_() {
  var keys = PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_PD) === 0; });
  if (!keys.length) return 0;
  var lock = pdLock_();
  if (!bgTryLock_(lock, 60000, 'podbLaterDrain_')) return 0;
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = lock;
  var t0 = Date.now(), n = 0;
  try { n = podbDrain_(); } finally { lock.releaseLock(); RB_LOCK_OBJ = prev; }
  try { console.log('podbDrain ' + n + '줄 ' + (Date.now() - t0) + 'ms'); } catch (e) { /* 넘어간다 */ }
  return n;
}
/** 1분 작업: 한 번 저절로 켜기(rb.pdAutoArm 이 '0' 이 아니면 · 배포판이 이 코드일 때 · 사람이 끈 뒤에는 다시 안 켬) */
function podbAutoArm_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.pdAutoArm') !== '0' && !P.getProperty('rb.pdAutoOn') && deployedBuildOk_()) {
    var st = podbSelfTest_();              // f162: 실제 Apps Script 에서 겹쳐 보는 시트(Proxy)가 진짜 시트와 똑같이 읽히는지 먼저 본다 — 다르면 켜지 않는다
    P.setProperty('rb.pdSelf', st);
    if (st !== 'ok') return;
    P.setProperty('rb.pdAutoOn', new Date().toISOString()); P.setProperty('SB_PODB_LATER', '1'); RB_PDL = null;
  }
}
/** f162: 겹쳐 보는 시트 자체 시험 — 장부 없이 감싼 시트가 진짜 시트와 같은 값을 돌려주는지(읽기만) */
function podbSelfTest_() {
  try {
    if (typeof Proxy === 'undefined') return 'Proxy 없음';
    var real = ss_().getSheetByName(RB.STATUS_TAB); if (!real) return '발주 DB 탭 없음';
    var w = podbWrap_(real);
    if (w.getLastRow() !== real.getLastRow() || w.getLastColumn() !== real.getLastColumn()) return '행·열 수 다름';
    if (w.getName() !== real.getName()) return '이름 다름';
    var lr = real.getLastRow(), lc = Math.min(real.getLastColumn(), 40), n = Math.min(lr, 30);
    if (n < 1 || lc < 1) return 'ok';
    var a = JSON.stringify(w.getRange(lr - n + 1, 1, n, lc).getValues()), b = JSON.stringify(real.getRange(lr - n + 1, 1, n, lc).getValues());
    if (a !== b) return '값 다름';
    if (JSON.stringify(w.getRange(1, 1, 1, lc).getDisplayValues()) !== JSON.stringify(real.getRange(1, 1, 1, lc).getDisplayValues())) return '머리글 다름';
    var rg = w.getRange(2, 1); if (rg.getSheet().getName() !== real.getName() || rg.getRow() !== 2) return '칸 다름';
    if (w.getDataRange().getNumRows() !== real.getDataRange().getNumRows()) return '데이터 범위 다름';
    return 'ok';
  } catch (e) { return '오류: ' + String((e && e.message) || e).slice(0, 200); }
}
/** 화면(관리자): 발주 DB 칸 쓰기 장부 먼저 켜기 · 끄기(끄면 남은 장부를 그 자리에서 옮긴다) */
function apiPodbLater(on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties();
  if (on) P.setProperty('SB_PODB_LATER', '1'); else P.deleteProperty('SB_PODB_LATER');
  RB_PDL = null; RB_PD_MEMO = null;
  var moved = 0;
  if (!on) { var lock = pdLock_(); waitLock_(lock); try { moved = podbDrain_(); } finally { lock.releaseLock(); RB_LOCK_OBJ = null; } }
  var keys = P.getKeys();
  return { on: podbLaterOn_(), moved: moved, journal: keys.filter(function (k) { return k.indexOf(RB_PD) === 0; }).length,
    autoArm: str_(P.getProperty('rb.pdAutoArm')), autoOn: str_(P.getProperty('rb.pdAutoOn')), skip: str_(P.getProperty('rb.pdSkip')) };
}

/**
 * 상신 완료(apiPoSubmit)의 결재문서번호를 건마다 editOrder_(잠금 · 행 찾기 · 행 읽기 · 쓰기 · 반영 = 건마다 시트 4~6번) 대신 한 번에:
 * 잠금 한 번 · 행 찾기(ID 열) · 진행상태 · 결재문서번호 칸 읽기 → 장부. 건마다 오류(행 없음 · 종결 · 취소)는 editOrder_ 와 같은 글로.
 * 결재문서번호 열이 아직 없으면(처음 만들기) null — 예전 길(editOrder_).
 */
function podbBulkApprovalNo_(list) {
  var items = (list || []).filter(function (x) { return x && str_(x.approvalNo); });
  var out = { n: 0, fails: [], failIds: [] };
  if (!items.length) return out;
  var sh = statusSheet_();
  if (colIdx_(sheetCols_(sh).idx, ['결재문서번호']) < 0) return null;
  var lock = pdLock_();
  waitLock_(lock);
  var outer = deferVer_(), audits = [], back = false;
  try {
    var C = sheetCols_(sh), cAppr = colIdx_(C.idx, ['결재문서번호']);
    if (cAppr < 0) { back = true; return null; }
    var ix = statusIdIndex_(sh, C), kc = ix.kc, found = [], rows = [];
    items.forEach(function (x) {
      try { var row = findStatusRow_(ix, sh, C, Number(x.statusRow) || 0, x.expect); found.push({ row: row }); if (rows.indexOf(row) < 0) rows.push(row); }
      catch (e) { found.push({ err: e.message }); }
    });
    var stNow = kc.state >= 0 ? colAt_(sh, kc.state, rows) : {}, apNow = colAt_(sh, cAppr, rows), idOfRow = {}, cells = {}, order = [];
    Object.keys(ix.map).forEach(function (id) { if (ix.map[id].length === 1) idOfRow[ix.map[id][0]] = id; });
    items.forEach(function (x, i) {
      var f = found[i], name = str_((x.expect || {}).name);
      var fail = function (msg) { out.fails.push((name || x.statusRow) + ': ' + msg); out.failIds.push(str_((x.expect || {}).id)); };
      if (f.err) return fail(f.err);
      var s0 = str_(stNow[f.row]);
      if (s0 === '종결' || s0 === '취소') return fail(s0 + '된 건은 고칠 수 없습니다 — 먼저 ' + (s0 === '종결' ? '[종결 풀기]' : '[취소 풀기]') + '를 해 주세요.');
      var v = str_(str_(x.approvalNo).slice(0, 80)).slice(0, 100), val = v ? asText_(v) : '';
      audits.push({ tab: RB.STATUS_TAB, row: f.row, col: cAppr + 1, what: '결재문서번호', before: apNow[f.row], after: val, item: name });
      if (!cells[f.row]) { cells[f.row] = { row: f.row, col0: cAppr, before: apNow[f.row], id: idOfRow[f.row] }; order.push(f.row); }
      cells[f.row].val = val;
      apNow[f.row] = podbShown_(val);
      out.n++;
    });
    var list2 = order.map(function (r) { return cells[r]; });
    if (list2.length && !podbDefer_(list2, '결재문서번호')) setCellsGrouped_(sh, list2.map(function (c) { return { row: c.row, value: c.val }; }), cAppr);
    writeAudits_(audits);
  } finally {
    try { endVer_(outer); } catch (e) { /* 넘어간다 */ }
    lock.releaseLock();
  }
  if (back) return null;
  cacheDrop_(rowsCacheKey_('po'));
  if (audits.length) apRefreshSoon_();
  return out;
}
