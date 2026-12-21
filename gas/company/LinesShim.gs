/**
 * ============================================================
 * 지급 줄 — Supabase 먼저 저장(2026-11-02 · '가상 지급 탭', BOM 가상 저장 BomShim.js 와 같은 틀)
 * ------------------------------------------------------------
 * 지급 줄 저장(apiSaveLines → saveLinesCore_)이 6초 남짓 걸렸다(잠금 대기 · 시트 읽기 · 쓰기 · 반영). 스크립트 속성 SB_LINES_FIRST = '1' 이면:
 *  ① 잠금을 잡고 Supabase sheet_rows(tab = 지급 탭)를 통째로(1,000줄씩 세 쪽을 한꺼번에) 읽어 메모리 시트(LinesShim_)에 시트 행 번호대로 놓는다(1행 머리글 포함).
 *  ② 예전 저장 코드(readLinesAll_ · replaceLinesFor_ · writeLinesFor_ · mergeLines_)를 그대로 돌린다 — sheet_(지급 탭)가 이 흉내 시트를 준다.
 *  ③ 발주 DB(_실행판_발주)는 예전처럼 실제 시트에 바로 쓴다(한 행 · 값 칸 몇 개). 대신 그 행을 한 번만 읽는다(lnRowSheet_ — 칸마다 따로 읽던 것).
 *     발주 DB 는 첫 화면 · AP · 보고서 · 수식(발주금액)이 모두 시트에서 읽어, 미루면 저장 직후 화면이 옛 잔량을 보인다.
 *  ④ 끝나면 바뀐 행만 Supabase 에 올리고(지운 행은 지우고 · 한 번에 동시에), '시트 맞추기' 일을 대기열(rb.lr.*)에 넣는다.
 *  ⑤ 1분 작업(journalDrain → linesLaterDrain_)이 잠금 안에서 실제 지급 탭에 그 행들을 쓴다(값은 대기열에 들어 있다 — Supabase 를 다시 읽지 않는다).
 *  · 지급 탭을 시트에서 읽거나 쓰는 다른 길은 모두 sheet_(지급 탭)를 거친다 — 거기서 대기열부터 비운다(옛 시트를 읽지 않게).
 *  · 예전 길로 시트에 쓴 지급 줄(입고 등록 · 잔량 마감 · 등록 · 단가 따라가기 …)은 쓴 행을 바로 Supabase 에도 올린다(writeLinesFor_).
 *  · 탭 통째로 다시 쓰기 · 사람이 지급 탭을 고침(편집 트리거) · Supabase 올리기 실패 → 'rb.lndirty' → 1분 작업이 시트 → Supabase 전체 맞추기
 *    (linesSbFullSync_)를 마칠 때까지 가상 저장을 쓰지 않는다(예전 길로).
 *  · 가상 저장 중 Supabase 쓰기가 실패하면 흉내 시트에서 바뀐 행을 그 자리에서 실제 시트에 쓴다(느리지만 시트가 어긋나지 않게).
 * 켜기: [설정] → apiSbLinesFirst(true)(전체 맞추기까지) 또는 스크립트 속성 SB_LINES_FIRST = 1(1분 작업이 전체 맞추기를 한 뒤부터 가상 저장).
 * 끄기: SB_LINES_FIRST 를 지운다(남은 맞추기는 1분 작업 · 다음에 지급 탭을 읽는 실행이 끝낸다).
 * ============================================================
 */
var RB_LV = null;                  // 지급 줄 가상 저장 상태 { sh, snap, state: 'tx' | 'post' }
var RB_SBL = null;                 // SB_LINES_FIRST(한 실행에 한 번 읽음)
var RB_LN_NONE = false;            // 잠금 안에서 '맞출 일 없음'을 이미 봤다(그때 쥔 잠금 · RB_LOCK_OBJ)
var RB_LN_BUSY = false;            // 실제 지급 탭을 맞추는 중(sheet_ 가 다시 맞추지 않게)
var RB_LN_DIRTY_DONE = false;      // 이 실행에서 rb.lndirty 를 이미 적었다
var RB_LN_REP = 'rb.lr.';          // 지급 탭 시트 맞추기 대기열(스크립트 속성)
var RB_LN_DIRTY = 'rb.lndirty';    // 지급 탭 시트가 Supabase 보다 앞섬(전체 맞추기 전까지 가상 저장 안 함)
var RB_LN_MIRROR = 'rb.lnmirror';  // 지급 탭 전체 맞추기를 마친 때(없으면 Supabase 사본을 믿지 않는다)
var RB_LN_FMT_COL = 7;             // 지급월 칸(글자 서식 '@')

/** 가상 저장을 쓰는지(스크립트 속성 SB_LINES_FIRST = '1' · Supabase 키 있음) */
function linesSbFirstOn_() {
  if (RB_SBL === null) {
    try { RB_SBL = str_(PropertiesService.getScriptProperties().getProperty('SB_LINES_FIRST')) === '1' && !!sbKey_(); } catch (e) { RB_SBL = false; }
  }
  return RB_SBL;
}
/** 지급 탭 시트가 Supabase 보다 앞섰다 — 1분 작업이 전체 맞추기를 할 때까지 가상 저장을 쓰지 않는다 */
function linesSbDirty_(why) {
  if (RB_LN_DIRTY_DONE) return;
  try { PropertiesService.getScriptProperties().setProperty(RB_LN_DIRTY, new Date().toISOString() + ' ' + str_(why).slice(0, 80)); RB_LN_DIRTY_DONE = true; } catch (e) { /* 넘어간다 */ }
  try { lnGatePublish_(true); } catch (eG) { /* 1분 작업이 */ }
}
/** f485: 지급 탭 시트가 Supabase 보다 앞서면(rb.lndirty) 화면 직접 저장(rb_ln_save · rb_ln_inb)을 서버 길로 — rb_once 가 rb_conf 'gate:…' 를 본다.
 * 예전엔 막는 표시가 화면 세션(1시간)에만 있어, 옛 Supabase 줄로 합친 직접 저장이 시트의 새 줄을 덮거나 종결 건 예정 줄을 되살렸다. 1분 작업이 바뀔 때만 다시 올린다. */
function lnGatePublish_(force) {
  if (!sbKey_() || !sbMigDone_('m077_rb_once')) return;
  var on = !!str_(PropertiesService.getScriptProperties().getProperty(RB_LN_DIRTY)), c = CacheService.getScriptCache(), want = on ? '1' : '0';
  if (!force && c.get('ln:gate') === want) return;
  var now = new Date().toISOString(), v = { on: want, at: now };
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'gate:rb_ln_save', v: v, at: now }, { k: 'gate:rb_ln_inb', v: v, at: now }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('ln:gate', want, 1800);
}
function linesRepKeys_() {
  try { return PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_LN_REP) === 0; }).sort(); } catch (e) { return []; }
}
/** 실제 지급 탭(맞추기 · 가상 저장 없이) */
function linesRealSheet_() {
  if (RB_SHEETS && RB_SHEETS[RB_LINE.TAB]) return RB_SHEETS[RB_LINE.TAB];
  var sh = ss_().getSheetByName(RB_LINE.TAB);
  if (sh) { if (!RB_SHEETS) RB_SHEETS = {}; RB_SHEETS[RB_LINE.TAB] = sh; }
  return sh;
}
/**
 * sheet_(지급 탭)이 부른다: 가상 저장 중이면 흉내 시트를 준다(null 이 아니면 그걸 쓴다).
 * 아니면 남은 시트 맞추기부터 한다(잠금 안 · 못 잡으면 멈춘다) — 옛 지급 탭을 읽거나 그 위에 쓰지 않게.
 */
function linesSheetHook_() {
  if (RB_LV && RB_LV.state === 'tx') return RB_LV.sh;
  if (RB_READ_SB && linesSbFirstOn_()) { var rsL = readShim_('ln', linesVirtualLoad_); if (rsL) return rsL; }      // f465
  if (RB_LN_BUSY) return null;
  linesRepEnsure_();
  return null;
}
function linesRepEnsure_() {
  var held = bomHoldsLock_();
  if (held && RB_LN_NONE && RB_LN_NONE === RB_LOCK_OBJ) return;       // 같은 잠금을 쥔 채 이미 봤다(잠금을 놓았다 다시 잡았으면 다시 본다)
  var pendDb = false; try { pendDb = !!CacheService.getScriptCache().get('ln:jobsPend'); } catch (eP) { pendDb = false; }
  // f441: 화면이 Supabase 에 바로 넣은 지급 줄 일(rb_ln_save · rb_ln_inb)은 캐시 표시가 없다 — 잠금을 쥐었으면 대기열을 직접 보고 먼저 시트에.
  //   안 그러면 잔량 마감(할 일 길)이 옛 지급 탭을 읽어 예정 줄을 지운 뒤, 늦게 옮겨진 지급 줄 일이 예정 줄을 되살려 AP 에 다시 들어갔다
  if (!pendDb && held && !RB_LN_DB_IN && typeof lnDbOn_ === 'function' && lnDbOn_()) pendDb = true;      // f445: 대기열을 옮기는 중(뒷정리가 지급 탭을 다시 읽음)에는 다시 보지 않는다 — f441 이 같은 일을 끝없이 다시 옮겼다      // f334: 새 대기열에 서버가 넣은 일(표시)
  if (linesRepKeys_().length || pendDb) {
    if (held) lnDbDrainIn_();
    else {
      var l = pdLock_();
      if (!repTryLock_(l, '지급 줄')) return;
      var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
      try { lnDbDrainIn_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
    }
  }
  if (held) RB_LN_NONE = RB_LOCK_OBJ || false;     // 잠금을 쥐고 있는 동안엔 다른 실행이 대기열에 넣지 못한다
}

/* ---------- 칸 값 ↔ Supabase(sheet_rows.cells — sbSyncTab_ 과 같은 모양: 날짜는 ISO 글자 · 빈 칸 null) ---------- */

var RB_LN_ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
/** 시트가 돌려줄 값(글자 앞 ' 는 시트가 떼어 보여 준다) */
function lnShown_(v) {
  if (v == null) return '';
  if (typeof v === 'string' && v.charAt(0) === "'") return v.slice(1);
  return v;
}
/** Supabase 칸 → 시트 값(ISO 날짜 글자는 날짜로) */
function lnDec_(x) {
  if (x == null) return '';
  if (typeof x === 'string' && RB_LN_ISO.test(x)) { var d = new Date(x); return isNaN(d.getTime()) ? x : d; }
  return x;
}
/** 대기열용(쓸 값 그대로 · 날짜는 { d }) */
function lnRawEnc_(v) { return v instanceof Date ? { d: v.toISOString() } : (v == null ? '' : v); }
function lnRawDec_(v) { return v && typeof v === 'object' && v.d ? new Date(v.d) : v; }
/** 한 행 → cells(뒤쪽 빈 칸까지 nc 칸 · 모두 비었으면 null) */
function lnCells_(vals, nc) {
  var out = [], any = false;
  for (var i = 0; i < nc; i++) { var x = sbCell_(i < vals.length ? vals[i] : ''); if (x !== null) any = true; out.push(x); }
  return any ? out : null;
}

/* ============================================================
 * 흉내 지급 탭(LinesShim_) — 지급 줄 저장 코드가 쓰는 Sheet · Range 기능만.
 * 행 = { v: 보이는 값[], raw: 쓴 값[](쓴 칸만 · 맞추기가 시트에 그대로 쓴다), d: 고친 행, fmt: 지급월 글자 서식 }
 * ============================================================ */
function LinesShim_(name, rows, nc) {
  this.name = name; this.nc = nc; this.R = []; this.ro = false; this.lnShim = true;
  var self = this;
  (rows || []).forEach(function (x) {
    var r = Number(x.row);
    if (!(r >= 1)) return;
    var o = self._row(r), cells = x.cells || [];
    for (var j = 0; j < nc; j++) o.v[j] = lnDec_(cells[j]);
  });
  this.mr = this.R.length + 5000;          // 실제 시트 행 수는 맞추기가 본다(흉내 시트는 늘 넉넉하게)
}
LinesShim_.prototype._row = function (r) {
  while (this.R.length < r) { var a = []; for (var i = 0; i < this.nc; i++) a.push(''); this.R.push({ v: a, raw: null, d: false, fmt: false }); }
  return this.R[r - 1];
};
LinesShim_.prototype._w = function () { if (this.ro) throw new Error('지급 줄 가상 저장이 이미 끝났습니다(내부 순서 오류) — 다시 저장해 주세요.'); };
LinesShim_.prototype._grow = function (c) {
  if (c <= this.nc) return;
  var n = c - this.nc;
  this.R.forEach(function (o) { for (var i = 0; i < n; i++) o.v.push(''); if (o.raw) for (var k = 0; k < n; k++) o.raw.push(undefined); });
  this.nc = c;
};
LinesShim_.prototype._set = function (r, c, val) {
  this._grow(c);
  var o = this._row(r);
  if (!o.raw) { o.raw = []; for (var i = 0; i < this.nc; i++) o.raw.push(undefined); }
  o.raw[c - 1] = val == null ? '' : val;
  o.v[c - 1] = lnShown_(val);
  o.d = true;
};
LinesShim_.prototype._val = function (r, c) { var o = this.R[r - 1]; return o && c <= this.nc ? o.v[c - 1] : ''; };
LinesShim_.prototype.getName = function () { return this.name; };
LinesShim_.prototype.getSheetName = LinesShim_.prototype.getName;
LinesShim_.prototype.getSheetId = function () { return -2; };
LinesShim_.prototype.getParent = function () { return ss_(); };
LinesShim_.prototype.getLastRow = function () {
  for (var i = this.R.length - 1; i >= 0; i--) { var v = this.R[i].v; for (var j = 0; j < v.length; j++) if (v[j] !== '' && v[j] != null) return i + 1; }
  return 0;
};
LinesShim_.prototype.getLastColumn = function () {
  var m = 0;
  this.R.forEach(function (o) { for (var j = o.v.length - 1; j >= m; j--) if (o.v[j] !== '' && o.v[j] != null) { m = j + 1; break; } });
  return m;
};
LinesShim_.prototype.getMaxRows = function () { return Math.max(this.mr, this.R.length); };
LinesShim_.prototype.getMaxColumns = function () { return this.nc; };
LinesShim_.prototype.getFrozenRows = function () { return 1; };
LinesShim_.prototype.insertRowsAfter = function (r, n) {
  this._w();
  if (r < this.getLastRow()) throw new Error('흉내 지급 탭: 중간에 행을 끼울 수 없습니다.');
  this.mr = this.getMaxRows() + (n || 1);
};
LinesShim_.prototype.getRange = function (a, b, c, d) {
  if (typeof a === 'string') {
    var m = a.replace(/\$/g, '').match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
    if (!m) throw new Error('흉내 지급 탭: 범위 ' + a);
    var c1 = bomColNum_(m[1]), r1 = Number(m[2]), c2 = m[3] ? bomColNum_(m[3]) : c1, r2 = m[4] ? Number(m[4]) : r1;
    return new LinesShimRange_(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
  var nr = c == null ? 1 : c, ncol = d == null ? 1 : d;
  if (!(a >= 1) || !(b >= 1) || !(nr >= 1) || !(ncol >= 1)) throw new Error('흉내 지급 탭: 범위가 올바르지 않습니다(' + [a, b, nr, ncol].join(',') + ')');
  return new LinesShimRange_(this, a, b, nr, ncol);
};
LinesShim_.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
['setFrozenRows', 'setColumnWidth', 'hideSheet', 'showSheet', 'activate'].forEach(function (m) { LinesShim_.prototype[m] = function () { return this; }; });

function LinesShimRange_(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
LinesShimRange_.prototype._grid = function (fn) { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; };
LinesShimRange_.prototype.getRow = function () { return this.r; };
LinesShimRange_.prototype.getColumn = function () { return this.c; };
LinesShimRange_.prototype.getNumRows = function () { return this.nr; };
LinesShimRange_.prototype.getNumColumns = function () { return this.nc; };
LinesShimRange_.prototype.getLastRow = function () { return this.r + this.nr - 1; };
LinesShimRange_.prototype.getSheet = function () { return this.sh; };
LinesShimRange_.prototype.getValues = function () { var sh = this.sh; return this._grid(function (r, c) { return sh._val(r, c); }); };
LinesShimRange_.prototype.getValue = function () { return this.sh._val(this.r, this.c); };
LinesShimRange_.prototype.getDisplayValues = function () {
  var sh = this.sh;
  return this._grid(function (r, c) { var v = sh._val(r, c); return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy. M. d') : (v == null ? '' : String(v)); });
};
LinesShimRange_.prototype.getDisplayValue = function () { return this.getDisplayValues()[0][0]; };
LinesShimRange_.prototype.setValues = function (vals) {
  var sh = this.sh; sh._w();
  if (!vals || vals.length !== this.nr || vals.some(function (row) { return !row || row.length !== this.nc; }, this)) throw new Error('흉내 지급 탭: 값 크기가 범위(' + this.nr + 'x' + this.nc + ')와 다릅니다.');
  for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) sh._set(this.r + i, this.c + j, vals[i][j]);
  return this;
};
LinesShimRange_.prototype.setValue = function (v) { var sh = this.sh; sh._w(); for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) sh._set(this.r + i, this.c + j, v); return this; };
LinesShimRange_.prototype.clearContent = function () { return this.setValue(''); };
LinesShimRange_.prototype.setNumberFormat = function (f) {
  var sh = this.sh; sh._w();
  if (String(f) === '@' && this.c <= RB_LN_FMT_COL && this.c + this.nc - 1 >= RB_LN_FMT_COL) for (var i = 0; i < this.nr; i++) { var o = sh._row(this.r + i); o.fmt = true; o.d = true; }
  return this;
};
['setFontWeight', 'setBackground', 'setFontColor', 'setWrapStrategy', 'setHorizontalAlignment', 'setNote', 'clearFormat', 'activate'].forEach(function (m) {
  LinesShimRange_.prototype[m] = function () { return this; };
});

/* ============================================================
 * 발주 DB 한 행 읽기 묶음(가상 저장 때만): 같은 행을 칸마다 따로 읽던 것(실행판ID · 진행상태 · 실행판ID · 입고일정 · 행 전체 = 5번)을 한 번에.
 * 쓰기는 실제 시트에 그대로(읽어 둔 값도 같이 고친다). 여러 행 · 다른 범위는 실제 시트 그대로.
 * ============================================================ */
function lnRowSheet_(real) {
  var memo = {}, lc = 0;
  var width = function () { if (!lc) { try { lc = sheetCols_(real).lc; } catch (e) { lc = 0; } lc = Math.max(lc || 0, 1); } return lc; };
  var w = {
    real: real,
    getName: function () { return real.getName(); }, getSheetName: function () { return real.getName(); }, getSheetId: function () { return real.getSheetId(); },
    getParent: function () { return real.getParent(); }, getLastRow: function () { return real.getLastRow(); }, getLastColumn: function () { return real.getLastColumn(); },
    getMaxRows: function () { return real.getMaxRows(); }, getMaxColumns: function () { return real.getMaxColumns(); }, getFrozenRows: function () { return real.getFrozenRows(); },
    getDataRange: function () { return real.getDataRange(); },
    insertColumnsAfter: function (c, n) { memo = {}; lc = 0; return real.insertColumnsAfter(c, n); },      // 발주 수정이 결재문서번호 열을 처음 만들 때(ProgLater.js · SB_PO_FIRST)
    getRange: function (a, b, c, d) {
      // (시트 메서드는 apply · bind 없이 그대로 부른다)
      var pass = function () { return b == null ? real.getRange(a) : (c == null ? real.getRange(a, b) : (d == null ? real.getRange(a, b, c) : real.getRange(a, b, c, d))); };
      if (typeof a !== 'number' || (c != null && c !== 1)) return pass();
      var ncol = d == null ? 1 : d, W = width();
      if (!(b >= 1) || b + ncol - 1 > W) return pass();
      var row = a;
      var vals = function () { if (!memo[row]) memo[row] = real.getRange(row, 1, 1, W).getValues()[0]; return memo[row]; };
      var rg = function () { return real.getRange(a, b, 1, ncol); };
      var cut = function () { return vals().slice(b - 1, b - 1 + ncol); };
      var o = {
        getValues: function () { return [cut()]; }, getValue: function () { return cut()[0]; },
        // 글자 칸은 보이는 값 = 값(그대로). 날짜 · 숫자 칸은 시트 표시 형식을 몰라 실제 시트에 묻는다
        getDisplayValues: function () { var x = cut(); return x.every(function (v) { return typeof v === 'string'; }) ? [x.slice()] : rg().getDisplayValues(); },
        getDisplayValue: function () { return o.getDisplayValues()[0][0]; },
        setValues: function (v) { rg().setValues(v); if (memo[row]) for (var j = 0; j < ncol; j++) memo[row][b - 1 + j] = lnShown_(v[0][j]); return o; },
        setValue: function (v) { rg().setValue(v); if (memo[row]) for (var j = 0; j < ncol; j++) memo[row][b - 1 + j] = lnShown_(v); return o; },
        getRow: function () { return a; }, getColumn: function () { return b; }, getNumRows: function () { return 1; }, getNumColumns: function () { return ncol; },
        getSheet: function () { return w; }
      };
      ['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontColor', 'setNote', 'clearContent', 'setFormula', 'setDataValidation'].forEach(function (m) {
        o[m] = function () { var r = rg(); if (arguments.length) r[m](arguments[0]); else r[m](); if (m === 'clearContent' || m === 'setFormula') delete memo[row]; return o; };
      });
      return o;
    }
  };
  return w;
}

/* ============================================================
 * 가상 저장(잠금 안에서 부른다): 불러오기 → 예전 저장 코드 → 올리기 · 대기열
 * ============================================================ */

/**
 * 가상 저장 시작. 꺼져 있으면 null(예전 그대로 · 결과에 sbv 도 없음). 못 쓰면 { off: 사유 }(예전 길). 쓰면 RB_LV(흉내 시트 준비됨).
 * opt.fullRewrite(탭 통째로 다시 쓰기)는 예전 길로.
 */
function linesVirtualBegin_(opt) {
  if (RB_LV || !linesSbFirstOn_()) return null;
  var lv;
  if (opt && opt.fullRewrite) lv = { off: '탭 통째로 다시 쓰기(속도 비교)' };
  else { try { lv = linesVirtualLoad_(); } catch (e) { lv = { off: 'Supabase 읽기 실패: ' + String(e && e.message || e).slice(0, 200) }; } }
  if (!lv.sh) { try { console.log('지급 줄 가상 저장 안 함 — ' + lv.off); } catch (eC) { /* 넘어간다 */ } return lv; }
  lv.state = 'tx'; RB_LV = lv;
  return lv;
}
/** Supabase 에서 흉내 지급 탭을 만든다. 못 쓰면 { off: 사유 } */
function linesVirtualLoad_() {
  var P = PropertiesService.getScriptProperties();
  var dt = P.getProperty(RB_LN_DIRTY);
  if (dt) return { off: '지급 탭 시트가 Supabase 보다 앞섬(' + dt.slice(0, 19) + ' ' + dt.slice(25, 60) + ')' };
  var mir = str_(P.getProperty(RB_LN_MIRROR));
  if (!mir) return { off: '지급 탭 Supabase 사본 없음(전체 맞추기 전)' };
  // 사본은 이 판(RB_BUILD) 코드가 만든 것만 믿는다 — 예전 판(지급 줄을 Supabase 에 안 올리는 코드)이 그사이 시트에 썼을 수 있다
  if (!mirrorBuildOk_(mir.split(' ')[2])) return { off: '지급 탭 사본이 다른 판(' + (mir.split(' ')[2] || '-') + ')에서 만들어짐 — 1분 작업이 다시 맞춘 뒤' };
  var t0 = Date.now();
  var rows = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(RB_LINE.TAB) + '&order=row.asc');
  if (!rows.length) return { off: 'Supabase 에 지급 탭 줄 없음' };
  var nc = RB_LINE.HEAD.length, seen = {}, bad = '';
  rows.forEach(function (x) { var r = Number(x.row); if (seen[r]) bad = '행 번호 겹침 ' + r; seen[r] = 1; if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  if (bad) return { off: bad };
  var h0 = rows[0] && Number(rows[0].row) === 1 ? (rows[0].cells || []) : [];
  var hs = RB_LINE.HEAD.map(function (x, i) { return str_(h0[i]); }).join('|');
  if (hs !== RB_LINE.HEAD.join('|')) return { off: 'Supabase 지급 탭 머리글이 다름(' + hs.slice(0, 80) + ')' };
  var sh = new LinesShim_(RB_LINE.TAB, rows, nc), snap = {};
  var rawS = {};      // f485: Supabase 에서 읽은 그대로(끝맺기 때 '그사이 바뀌었나' 비교용 — snap 은 풀어서 맞춘 값이라 비교에 못 씀)
  rows.forEach(function (x) { rawS[Number(x.row)] = x.cells; var c = lnCells_((x.cells || []).map(lnDec_), nc); if (c) snap[Number(x.row)] = JSON.stringify(c); });
  return { sh: sh, snap: snap, raw: rawS, n: rows.length, ms: Date.now() - t0 };
}
/**
 * 끝맺기(잠금 안): 고친 행 중 Supabase 와 달라진 것만 ① 대기열에 시트 맞추기 ② Supabase 올리기 · 지우기(한 번에 동시에).
 * Supabase 가 실패하면 대기열(앞서 밀린 것 포함)을 그 자리에서 실제 시트에 쓴다 + rb.lndirty.
 */
function linesVirtualCommit_(lv) {
  var t0 = Date.now(), sh = lv.sh, now = new Date().toISOString(), ups = [], dels = [];
  var job = { k: 'ln', at: Date.now(), rows: {} };
  sh.R.forEach(function (o, i) {
    if (!o.d) return;
    var r = i + 1, cells = lnCells_(o.v, sh.nc), was = lv.snap[r];
    if (cells ? JSON.stringify(cells) === was : !was) return;          // Supabase(= 시트)와 같다
    if (cells) ups.push({ tab: RB_LINE.TAB, row: r, cells: cells, synced_at: now }); else dels.push(r);
    var c0 = 0, c1 = -1;
    if (o.raw) o.raw.forEach(function (x, j) { if (x !== undefined) { if (c1 < 0) c0 = j; c1 = j; } });
    var w = [];
    for (var j = c0; j <= c1; j++) w.push(lnRawEnc_(o.raw[j] !== undefined ? o.raw[j] : o.v[j]));
    job.rows[r] = { c: c0 + 1, v: w, f: o.fmt ? 1 : 0 };
  });
  lv.state = 'post'; sh.ro = true; RB_LV = null;
  var nRows = Object.keys(job.rows).length;
  if (!nRows) return { msg: '바뀐 행 없음' };
  // f334: Supabase 함수로 끝맺기 — 있던 행은 바뀐 칸만(그사이 화면이 직접 저장한 칸을 덮지 않게) · 시트 일도 같은 대기열(rb_tab_job tab=ln)
  if (typeof lnDbOn_ === 'function' && lnDbOn_()) {
    var pSet = [], pFull = [];
    ups.forEach(function (u) {
      var was = lv.snap[u.row];
      if (!was) { pFull.push({ row: u.row, cells: u.cells }); return; }
      var W = JSON.parse(was), set = {}, any = false, n = Math.max(W.length, u.cells.length);
      for (var q = 0; q < n; q++) { var a = q < u.cells.length ? u.cells[q] : null, b = q < W.length ? W[q] : null; if (JSON.stringify(a) !== JSON.stringify(b)) { set[q] = a === undefined ? null : a; any = true; } }
      if (any) pSet.push({ row: u.row, set: set });
    });
    try {
      var lnArg = { p_tab: RB_LINE.TAB, p_kind: 'ln', p_set: pSet, p_full: pFull, p_dels: dels, p_job: job };
      if (sbMigDone_('m078_commit_chk')) { var chkL = {}; pFull.forEach(function (f) { chkL[f.row] = (lv.raw && lv.raw[f.row]) || null; }); dels.forEach(function (r) { chkL[r] = (lv.raw && lv.raw[r]) || null; }); if (lv.raw) lnArg.p_chk = chkL; }      // f485: 읽어 둔 값 — 그사이 직접 저장이 바꿨으면 덮지 않는다
      var cr = sbRpc_('rb_tab_commit', lnArg);
      try { var cN = CacheService.getScriptCache(); cN.put('ln:jobsPend', '1', 600); } catch (eN) { /* 넘어간다 */ }
      try { journalTriggerEnsure_(true); } catch (eJ2) { /* 10분 작업이 */ }
      return { msg: 'Supabase 함수 · 칸 ' + cr.set + '행 · 통째 ' + cr.full + '행 · 지움 ' + cr.del + '행 · 맞추기 대기 ' + nRows + '행 · ' + (Date.now() - t0) + 'ms' };
    } catch (eR) {
      if (/RB_ROW_TAKEN/.test(String(eR && eR.message || eR))) throw new Error('지급 줄: 그사이 다른 사람이 같은 줄에 저장했습니다 — 덮어쓰지 않고 멈췄습니다. 새로고침한 뒤 다시 해 주세요.');      // f485: 시트에도 쓰지 않는다(쓰면 남의 줄을 덮음)
      try { linesRepDrain_(job); linesSbDirty_('지급 줄 Supabase 함수 실패 — 시트에 바로 씀'); } catch (eF2) { throw new Error('지급 줄을 Supabase 에 올리지 못했고(' + String(eR.message || eR).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다: ' + String(eF2.message || eF2).slice(0, 150)); }
      return { msg: 'Supabase 함수 실패 → 시트에 바로 씀(' + String(eR.message || eR).slice(0, 120) + ')', fell: true };
    }
  }
  var keys = [], sbErr = null;
  try { keys = linesRepPut_(job); } catch (eQ) { sbErr = eQ; }
  if (!sbErr) {
    try {
      var Q = [];
      for (var i = 0; i < ups.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', ups.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var k = 0; k < dels.length; k += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_LINE.TAB) + '&row=in.' + encodeURIComponent('(' + dels.slice(k, k + 100).join(',') + ')'), undefined, { Prefer: 'return=minimal' }]);
      sbFetchMany_(Q);
    } catch (eS) { sbErr = eS; }
  }
  if (sbErr) {
    // Supabase 를 못 썼다 — 대기열(앞서 밀린 것 + 이번 것)을 지금 실제 시트에. 대기열에 못 넣었으면 이번 것만 덧붙여 쓴다
    try {
      linesRepDrain_(keys.length ? null : job);
      linesSbDirty_('지급 줄 Supabase 저장 실패 — 시트에 바로 씀');
      try { console.log('지급 줄 가상 저장: Supabase 실패 → 시트에 바로 씀 ' + String(sbErr.message || sbErr).slice(0, 200)); } catch (eC) { /* 넘어간다 */ }
      return { msg: 'Supabase 실패 → 시트에 바로 씀(' + String(sbErr.message || sbErr).slice(0, 120) + ')', fell: true };
    } catch (eF) {
      throw new Error('지급 줄을 Supabase 에 올리지 못했고(' + String(sbErr.message || sbErr).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다 — 지급 줄을 다시 확인해 주세요: ' + String(eF.message || eF).slice(0, 200));
    }
  }
  try { journalTriggerEnsure_(true); } catch (eJ) { /* 10분 작업이 만든다 */ }      // 맞추기를 할 1분 작업(캐시 표시로 보통 바로 끝)
  return { msg: 'Supabase ' + ups.length + '행 올림 · ' + dels.length + '행 지움 · 맞추기 대기 ' + nRows + '행 · ' + (Date.now() - t0) + 'ms' };
}

/* ---------- 시트 맞추기 대기열 ---------- */

/** 맞추기 일을 대기열에 — 속성 한 칸(9KB)을 넘으면 나눠 넣는다(뒤 조각이 앞 조각보다 늦게 쓰이게 이름 순서). 반환: 넣은 속성 이름들 */
function linesRepPut_(job) {
  var parts = [], cur = { k: 'ln', at: job.at, rows: {} }, n = 0;
  Object.keys(job.rows).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
    cur.rows[r] = job.rows[r]; n++;
    if (n > 1 && JSON.stringify(cur).length > 7500) { delete cur.rows[r]; parts.push(cur); cur = { k: 'ln', at: job.at, rows: {} }; cur.rows[r] = job.rows[r]; }
  });
  parts.push(cur);
  var P = PropertiesService.getScriptProperties(), keys = [], rnd = Math.floor(Math.random() * 1e6);
  parts.forEach(function (j, i) {
    var s = JSON.stringify(j);
    if (s.length > 8800) throw new Error('지급 줄 한 행이 너무 깁니다(' + s.length + '자).');
    var key = RB_LN_REP + job.at + '.' + ('00' + i).slice(-3) + '.' + rnd;
    P.setProperty(key, s);
    keys.push(key);
  });
  RB_LN_NONE = false;
  return keys;
}
/** 대기열 여러 건 → 행마다 마지막 값(이름 순서 = 저장 순서) */
function linesRepMerge_(list) {
  var M = {};
  list.forEach(function (j) {
    if (!j || !j.rows) return;
    Object.keys(j.rows).forEach(function (r) {
      var x = j.rows[r], p = M[r];
      if (p && (p.c < x.c || p.c + p.v.length > x.c + x.v.length)) {       // 앞 일이 더 넓게 썼으면 그 위에 겹쳐 쓴다(드묾)
        var c0 = Math.min(p.c, x.c), c1 = Math.max(p.c + p.v.length, x.c + x.v.length), v = [];
        for (var c = c0; c < c1; c++) v.push(c >= x.c && c < x.c + x.v.length ? x.v[c - x.c] : (c >= p.c && c < p.c + p.v.length ? p.v[c - p.c] : ''));
        M[r] = { c: c0, v: v, f: p.f || x.f };
      } else M[r] = { c: x.c, v: x.v, f: (p && p.f) || x.f };
    });
  });
  return M;
}
/** 실제 지급 탭에 행들을 쓴다: 이어진 행(같은 칸 범위)끼리 한 번에 — 지급월 글자 서식 먼저(예전 writeLinesFor_ 와 같은 순서) */
function linesRepApply_(sh, M) {
  var rows = Object.keys(M).map(Number).filter(function (r) { return r >= 1; }).sort(function (a, b) { return a - b; });
  if (!rows.length) return;
  var maxR = rows[rows.length - 1], mx = sh.getMaxRows();
  if (maxR > mx) sh.insertRowsAfter(mx, maxR - mx);
  for (var i = 0; i < rows.length;) {
    var a = M[rows[i]], j = i;
    while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1 && M[rows[j + 1]].c === a.c && M[rows[j + 1]].v.length === a.v.length && !!M[rows[j + 1]].f === !!a.f) j++;
    var block = [];
    for (var q = i; q <= j; q++) block.push(M[rows[q]].v.map(lnRawDec_));
    if (a.f && a.c <= RB_LN_FMT_COL && a.c + a.v.length - 1 >= RB_LN_FMT_COL) sh.getRange(rows[i], RB_LN_FMT_COL, block.length, 1).setNumberFormat('@');
    if (a.v.length) sh.getRange(rows[i], a.c, block.length, a.v.length).setValues(block);
    i = j + 1;
  }
}
/**
 * 대기열의 맞추기를 한 번에(잠금은 부르는 쪽이). extra = 대기열에 못 넣은 이번 일(Supabase 실패 때). 실패하면 대기열은 그대로(다음에 다시 · 오류는 rb.lrErr)
 */
function linesRepDrain_(extra) {
  var P = PropertiesService.getScriptProperties(), keys = linesRepKeys_();
  if (!keys.length && !extra) return 0;
  var all = keys.length ? P.getProperties() : {}, t0 = Date.now();
  var list = keys.map(function (k) { try { return JSON.parse(all[k]); } catch (e) { return null; } });
  if (extra) list = list.concat(Array.isArray(extra) ? extra : [extra]);
  var M = linesRepMerge_(list);
  RB_LN_BUSY = true;
  try {
    var sh = linesRealSheet_();
    if (!sh) throw new Error('지급 줄 탭이 없습니다.');
    linesRepApply_(sh, M);
    SpreadsheetApp.flush();
    keys.forEach(function (k) { P.deleteProperty(k); });
    try { P.deleteProperty('rb.lrErr'); } catch (eD) { /* 넘어간다 */ }
  } catch (e) {
    try { P.setProperty('rb.lrErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 400)); } catch (e2) { /* 넘어간다 */ }
    throw new Error('지급 줄 시트를 Supabase 에 맞추지 못했습니다: ' + String(e && e.message || e));
  } finally { RB_LN_BUSY = false; }
  try { console.log('지급 탭 시트 맞추기 ' + keys.length + '건 · ' + Object.keys(M).length + '행 · ' + (Date.now() - t0) + 'ms'); } catch (eC) { /* 넘어간다 */ }
  return keys.length;
}
/** 1분 작업: 잠금을 잡고 대기열을 비운다(가상 저장이 꺼져 있어도 — 남은 일은 끝낸다) */
/* f334: 새 대기열(rb_tab_job tab=ln — Supabase 에 들어간 순서) · 켜기 rb.lnDb(자체 시험 · 새벽만) */
function lnDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.lnDb'))) && linesSbFirstOn_(); } catch (e) { return false; } }
function lnDbJobs_() {
  if (!/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.lnDb')))) return [];
  return sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.ln&done_at=is.null&order=id&limit=40') || [];
}
var RB_LN_DB_IN = false;            // f445: lnDbDrainIn_ 이 도는 중
function lnDbDrainIn_() {
  if (RB_LN_DB_IN) return 0;
  RB_LN_DB_IN = true;
  try { return lnDbDrainIn0_(); } finally { RB_LN_DB_IN = false; }
}
function lnDbDrainIn0_() {
  var L = lnDbJobs_();
  if (!L.length) return linesRepKeys_().length ? linesRepDrain_() : 0;
  var n = linesRepDrain_(L.map(function (x) { return x.job; }));
  try { CacheService.getScriptCache().remove('ln:jobsPend'); } catch (eR) { /* 넘어간다 */ }
  var posts = L.map(function (x) { return (x.job || {}).post; }).filter(function (p) { return p && p.id; });
  // f485: 발주 DB 칸(입고수량 · 잔량 · 입고일정)은 Supabase 먼저 길로 — 예전엔 시트에 바로 써 거의 매번 '시트 앞섬'이 켜져 다른 저장이 느린 길로 갔다
  // f681(m250): 직접 저장이 발주 DB 사본(입고수량 · 잔량 · 자동 종결)을 같은 트랜잭션에서 고치고 'pdx' 일을 남겼다 — 그 칸을 시트에 먼저(뒤 맞추기가 옛 상태로 보지 않게)
  if (posts.some(function (p) { return p.ordNow; })) { try { if (typeof pdxDrainIn_ === 'function') pdxDrainIn_(!!RB_LOCK_OBJ); } catch (eX) { /* 1분 작업이 */ } }
  if (posts.length) { try { if (typeof tabVirtualHeld_ === 'function') tabVirtualHeld_('pd', function () { return lnPostApply_(posts); }); else lnPostApply_(posts); } catch (eP) { try { PropertiesService.getScriptProperties().setProperty('rb.lnPostErr', new Date().toISOString() + ' ' + String(eP.message).slice(0, 250)); } catch (eP2) { /* 넘어간다 */ } } }
  sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + L.map(function (x) { return x.id; }).join(',') + ')', { done_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
  return n + L.length;
}
/** f335: 화면이 직접 저장한 지급 줄의 뒷정리(잠금 안 · 시트 지급 탭은 이미 맞춤) — 발주 DB 칸(입고수량 · 잔량 · 입고일정 · 진행상태 자동) · 이력 · AP · 캐시 */
function lnPostApply_(posts) {
  var sh = statusSheet_(), C = sheetCols_(sh), kc = statusKeyCols_(sh, C.hr), lr = sh.getLastRow();
  var ids = kc.id >= 0 && lr > C.hr ? sh.getRange(C.hr + 1, kc.id + 1, lr - C.hr, 1).getValues() : [];
  var all = readLinesAll_(), H = [], anyChanged = false;
  var lastOf = {}; posts.forEach(function (p, ip) { lastOf[p.id] = ip; });      // md(f614): 발주 행 맞추기는 건마다 마지막 일로 한 번(잔량 마감 취소 noAuto 가 앞 일의 자동 종결에 지지 않게 — 줄은 이미 다 썼다)
  posts.forEach(function (p, ip) {
    var row = 0; for (var i = 0; i < ids.length; i++) if (str_(ids[i][0]) === p.id) { row = C.hr + 1 + i; break; }
    if (p.row > C.hr && ids[p.row - C.hr - 1] && str_(ids[p.row - C.hr - 1][0]) === p.id) row = Number(p.row);      // md(f614): 저장이 고른 행(같은 실행판ID 가 둘이어도 그 행)
    if (row) {
      var lines = all.rows.filter(function (r) { return str_(r[0]) === p.id; }).map(rowToLine_);
      var prevMeP = RB_ME_AS; if (p.who) RB_ME_AS = str_(p.who);      // f493: 자동 종결 이력 등이 1분 작업 계정이 아니라 저장한 사람으로
      try {
        // f493: 첫 납기 변경(예정 줄이 없던 건의 입고목표 → 첫 예정일) — 서버 길(LinesWrite)과 같은 규칙 · 직접 저장(rb_ln_do)은 eb 만 넘김
        if (p.eb && !p.eb.length && str_(p.etaWas)) {
          var eaP = lines.filter(function (L) { return L.kind === '예정' && L.date; }).map(function (L) { return String(L.date).slice(0, 10); }).sort();
          if (eaP.length && etaNorm_(str_(p.etaWas)) !== etaNorm_(eaP.join(', '))) H.push({ at: new Date(), who: str_(p.who), kind: '입고일정', id: p.id, item: '입고예정', before: str_(p.etaWas), after: eaP.join(', '), reason: str_(p.reason), where: RB.STATUS_TAB + ' ' + row + '행' });
        }
      } catch (eEta) { /* 이력은 저장을 막지 않는다 */ }
      // f681: ordNow = 발주 행은 저장 때 이미 맞춤(자동 종결 포함) — 여기서는 표시 칸(제품입고일 · 입고일정 · 입고기록)만, 다시 닫지 않는다 · 자동 종결 감사는 저장한 사람으로
      if (p.audit && p.audit.after) { try { writeAudits_([{ tab: RB.STATUS_TAB, row: row || Number(p.audit.row), col: Number(p.audit.col), what: str_(p.audit.what), before: str_(p.audit.before), after: str_(p.audit.after) }]); } catch (eAu) { /* 넘어간다 */ } if (p.audit.plan) { try { CacheService.getScriptCache().remove('cl:leftAt'); } catch (eCl) { /* 15분 안에 */ } } }
      try { if (lastOf[p.id] === ip) syncOrderFromLines_(sh, C, row, lines, !!p.noAuto || !!p.ordNow); } catch (eS) { try { console.log('지급 줄 뒷정리(발주 행) 실패 ' + p.id + ': ' + eS.message); } catch (eS2) { /* 넘어간다 */ } }
      RB_ME_AS = prevMeP;
    }
    (p.hist || []).forEach(function (h) { var o = {}; Object.keys(h).forEach(function (k) { o[k] = h[k]; }); var dt = new Date(o.at); o.at = isNaN(dt.getTime()) ? new Date() : dt; if (row) o.where = RB.STATUS_TAB + ' ' + row + '행'; H.push(o); });
    if (p.changed) anyChanged = true;
  });
  SpreadsheetApp.flush();
  if (H.length) { try { appendHist_(H); } catch (eH) { /* 넘어간다 */ } }
  try { cacheDrop_(rowsCacheKey_('po')); cacheDrop_(RB_LINES_CK); bumpVer_('l'); } catch (eC) { /* 넘어간다 */ }
  if (anyChanged) { try { apRebuildLater_(); } catch (eA) { /* 넘어간다 */ } }
}
/** 화면: 지급 줄을 직접 저장한 뒤 '지금 맞추기'(기다리지 않음) — 시트 지급 탭 · 발주 행 · AP 를 1분 기다리지 않고 바로 */
function apiLinesKick() {
  if (!/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.lnDb')))) return 0;
  var l = pdLock_(); if (!l.tryLock(20000)) return 0; lockWhoMark_('apiLinesKick');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return lnDbDrainIn_(); } catch (e) { return 0; } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}
function lnSaveOn_() { try { var P = PropertiesService.getScriptProperties(); return /^ok/.test(str_(P.getProperty('rb.lnDb'))) && /^ok/.test(str_(P.getProperty('rb.lnSave'))) && linesSbFirstOn_(); } catch (e) { return false; } }
/** f337: 입고 추가 직접(rb_ln_inb) — 지급 줄 저장 직접(rb.lnSave)이 켜진 뒤 자체 시험(rb.lnInb · 새벽) */
function lnInbOn_() { try { return lnSaveOn_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.lnInb'))); } catch (e) { return false; } }
function lnInbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.lnInb'))) || !/^ok/.test(str_(P.getProperty('rb.lnSave')))) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m016_ln_inb') < 0) { P.setProperty('rb.lnInb', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.lnInb', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:lnInbTest')) return; c.put('sb:lnInbTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'i', tv = Utilities.getUuid().replace(/-/g, '') + 'j', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_ln_inb', { p_token: t, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    if (!/입고 수량/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', inb: { qty: 0 } }); }))) throw new Error('수량 검사가 다름');
    if (!/지급월/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', inb: { qty: 1, unit: 1, date: '2099-01-01', payYm: '' } }); }))) throw new Error('지급월 검사가 다름');
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: { locked: true }, inb: { qty: 1, unit: 1, date: '2099-01-01', payYm: '99-01' } }); }))) throw new Error('종결 건이 서버 길로 안 감');
    if (!/RB_SESSION/.test(msg(function () { call(tv, { id: 'x', inb: {} }); }))) throw new Error('보기 전용 세션이 통과');
    if (!msg(function () { sbRpcAnon_('rb_ln_inb_do', { e: T, a: {} }); })) throw new Error('공개 키로 안쪽 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.lnInb', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.lnInb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
function lnConfPublish_() {
  if (!sbKey_() || !/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.lnDb')))) return;
  var c = CacheService.getScriptCache(); if (c.get('ln:confAt')) return;
  var ch = {}; try { ch = choicesOf_() || {}; } catch (eC) { ch = {}; }
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'lnLists', v: { channel: ch.channel || [] }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('ln:confAt', '1', 600);
}
function lnSaveSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.lnSave'))) || !/^ok/.test(str_(P.getProperty('rb.lnDb')))) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m014_ln_save') < 0) { P.setProperty('rb.lnSave', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.lnSave', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:lnSaveTest')) return; c.put('sb:lnSaveTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    lnConfPublish_();
    var tok = Utilities.getUuid().replace(/-/g, '') + 'p', tv = Utilities.getUuid().replace(/-/g, '') + 'q', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_ln_save', { p_token: t, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    if (!/지급월을 골라/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', lines: [{ kind: '예정', amt: 1 }] }); }))) throw new Error('줄 검사가 다름');
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: { locked: true }, lines: [] }); }))) throw new Error('종결 건이 서버 길로 안 감');
    if (!/RB_SESSION/.test(msg(function () { call(tv, { id: 'x', lines: [] }); }))) throw new Error('보기 전용 세션이 통과');
    if (!msg(function () { sbRpcAnon_('rb_ln_do', { e: T, a: {} }); })) throw new Error('공개 키로 안쪽 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.lnSave', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.lnSave', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
function lnDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.lnDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m013_tab_commit') < 0) { P.setProperty('rb.lnDb', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.lnDb', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:lnTest')) return; c.put('sb:lnTest', '1', 240);
  var T = '_rb_selftest_ln';
  try {
    sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    sbRpc_('rb_tab_commit', { p_tab: T, p_kind: 'ln', p_set: [], p_full: [{ row: 2, cells: ['a', 'b'] }], p_dels: [], p_job: null });
    sbRpc_('rb_tab_commit', { p_tab: T, p_kind: 'ln', p_set: [{ row: 2, set: { 1: 'B', 3: 'D' } }], p_full: [], p_dels: [], p_job: null });
    var L = sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(T)) || [];
    sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    if (!(L.length === 1 && JSON.stringify(L[0].cells) === JSON.stringify(['a', 'B', null, 'D']))) throw new Error('결과가 다름: ' + JSON.stringify(L).slice(0, 160));
    var bad = null; try { sbRpcAnon_('rb_tab_commit', { p_tab: T, p_kind: 'ln', p_set: [], p_full: [], p_dels: [], p_job: null }); } catch (eA) { bad = eA; }
    if (!bad) throw new Error('공개 키로 함수가 불림');
    P.setProperty('rb.lnDb', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.lnDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
function linesRepDrainLocked_() {
  try { lnDbSelfTest_(); } catch (eT) { /* 다음 1분에 */ }
  try { lnConfPublish_(); } catch (eCp) { /* 다음에 */ }
  try { lnSaveSelfTest_(); } catch (eT2) { /* 다음 1분에 */ }
  try { lnInbSelfTest_(); } catch (eT3) { /* 다음 1분에 */ }
  if (!linesRepKeys_().length && !lnDbJobs_().length) return 0;
  var l = pdLock_();
  if (!bgTryLock_(l, 60000)) return 0;
  lockWhoMark_('지급 탭 시트 맞추기(1분 작업)');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return lnDbDrainIn_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}

/* ---------- 예전 길(실제 시트)에 쓴 지급 줄 → Supabase 에도 ---------- */

/**
 * writeLinesFor_ 가 실제 지급 탭에 쓴 뒤: writes = { 행: 값[] }(1칸부터). 켜져 있으면 그 행들을 바로 Supabase 에(실패 → rb.lndirty).
 * 꺼져 있으면 사본 표시(rb.lnmirror)만 지운다 — 나중에 켤 때 옛 사본을 믿지 않게(전체 맞추기부터).
 */
function linesRealWrote_(writes) {
  try {
    var P = PropertiesService.getScriptProperties();
    if (!linesSbFirstOn_()) { if (P.getProperty(RB_LN_MIRROR)) P.deleteProperty(RB_LN_MIRROR); return; }
    if (!P.getProperty(RB_LN_MIRROR) || P.getProperty(RB_LN_DIRTY)) return;       // 전체 맞추기가 곧 한다
    var now = new Date().toISOString(), ups = [], dels = [];
    Object.keys(writes).forEach(function (r) {
      var cells = lnCells_(writes[r].map(lnShown_), writes[r].length);
      if (cells) ups.push({ tab: RB_LINE.TAB, row: Number(r), cells: cells, synced_at: now }); else dels.push(Number(r));
    });
    var Q = [];
    for (var i = 0; i < ups.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', ups.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
    for (var k = 0; k < dels.length; k += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_LINE.TAB) + '&row=in.' + encodeURIComponent('(' + dels.slice(k, k + 100).join(',') + ')'), undefined, { Prefer: 'return=minimal' }]);
    sbFetchMany_(Q);
  } catch (e) { linesSbDirty_('지급 탭 시트에 바로 씀 — Supabase 맞추기 실패'); }
}
/** 탭 통째로 다시 쓰기 · 손으로 고침 등(어느 행인지 모름) → 켜져 있으면 rb.lndirty, 꺼져 있으면 사본 표시를 지운다 */
function linesRealWroteAll_(why) {
  try {
    if (linesSbFirstOn_()) linesSbDirty_(why || '지급 탭 통째로 다시 씀');
    else { var P = PropertiesService.getScriptProperties(); if (P.getProperty(RB_LN_MIRROR)) P.deleteProperty(RB_LN_MIRROR); }
  } catch (e) { /* 넘어간다 */ }
}

/* ---------- 전체 맞추기(시트 → Supabase) ---------- */

/**
 * 지급 탭 전체를 Supabase sheet_rows 에(sbSyncTab_ 과 같은 모양) — 잠금 안에서: 남은 시트 맞추기부터 한 뒤 시트를 읽어 올린다.
 * 다 되면 rb.lnmirror 를 적고, 그사이 시트에 또 쓴 게 없으면 rb.lndirty 를 지운다(가상 저장 다시).
 */
function linesSbFullSync_() {
  var held = bomHoldsLock_(), lk = null;
  if (!held) { lk = pdLock_(); if (!bgTryLock_(lk, 30000, 'linesSbFullSync_')) return '잠금을 못 잡아 다음에'; }
  var prev = RB_LOCK_OBJ; if (lk) RB_LOCK_OBJ = lk;
  try {
    var P = PropertiesService.getScriptProperties(), dirty0 = P.getProperty(RB_LN_DIRTY), t0 = Date.now(), now = new Date().toISOString();
    // f334 · 2026-11-23: 옛 대기열 + 새 대기열을 먼저 시트에 — 한 번에 40개까지라 다 옮길 때까지(10번), 남으면 다음에(샘플 f485 와 같은 틀)
    for (var dn = 0; dn < 10; dn++) { lnDbDrainIn_(); if (!lnDbJobs_().length) break; }
    if (lnDbJobs_().length) return '지급 시트에 옮길 일이 남아 다음에';
    var sh = linesRealSheet_();
    if (!sh) return '지급 탭 없음';
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), rows = [];
    if (lr && lc) sh.getRange(1, 1, lr, lc).getValues().forEach(function (r, i) {
      var cells = lnCells_(r, lc);
      if (cells) rows.push({ tab: RB_LINE.TAB, row: i + 1, cells: cells, synced_at: now });
    });
    if (lnDbJobs_().length) return '지급 — 읽는 사이 직접 저장이 들어와 다음에';      // 2026-11-23
    var Q = [];
    for (var i = 0; i < rows.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', rows.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
    sbFetchMany_(Q);
    sbFetchMany_([['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_LINE.TAB) + '&synced_at=lt.' + encodeURIComponent(now), undefined, { Prefer: 'return=minimal' }]]);
    P.setProperty(RB_LN_MIRROR, now + ' ' + rows.length + ' ' + RB_BUILD);      // 어느 판 코드가 만든 사본인지도(linesVirtualLoad_ 가 같은 판만 믿는다)
    if (dirty0 && P.getProperty(RB_LN_DIRTY) === dirty0) { P.deleteProperty(RB_LN_DIRTY); RB_LN_DIRTY_DONE = false; }
    return '지급 탭 ' + rows.length + '행 · ' + (Date.now() - t0) + 'ms';
  } finally { if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; } }
}

/* ---------- 1분 작업 ---------- */

/** journalDrain 이 부른다: ① 남은 시트 맞추기 ② 켜져 있고 사본이 없거나 시트가 앞섰으면 전체 맞추기 */
function linesLaterDrain_() {
  try { linesRepDrainLocked_(); } catch (e) { try { console.log('지급 탭 시트 맞추기 실패: ' + e.message); } catch (e2) { /* 다음 1분에 */ } }
  try {
    if (linesSbFirstOn_()) {
      var P = PropertiesService.getScriptProperties();
      var mir = str_(P.getProperty(RB_LN_MIRROR));
      // 트리거는 마지막으로 올린 코드(HEAD)로 돈다 — 배포판과 같은 코드일 때만 사본을 만든다(사본 판 = 배포판 판)
      if ((P.getProperty(RB_LN_DIRTY) || !mir || !mirrorBuildOk_(mir.split(' ')[2])) && deployedBuildOk_()) console.log('지급 탭 전체 맞추기 ' + linesSbFullSync_());
    }
  } catch (eS) { try { console.log('지급 탭 전체 맞추기 실패: ' + eS.message); } catch (eS2) { /* 다음 1분에 */ } }
  try { apWantRun_(180000); } catch (eA) { try { console.log('AP 다시 쓰기(미룸) 실패: ' + eA.message); } catch (eA2) { /* 넘어간다 */ } }
}
/**
 * AP 다시 쓰기 예약(가상 저장 때): 트리거 목록 묻기 · 만들기(0.5~1초) 대신 스크립트 속성 한 칸 — 1분 작업(apWantRun_)이 돌린다.
 * 이미 예약된 트리거가 있으면(ap:soon) 그대로 둔다.
 */
function apRebuildLater_() {
  try { if (CacheService.getScriptCache().get('ap:soon')) return { queued: true }; } catch (e) { /* 넘어간다 */ }
  PropertiesService.getScriptProperties().setProperty('rb.apWant', String(Date.now()));
  try { journalTriggerEnsure_(true); } catch (eJ) { return apRebuildSoon_(); }
  return { queued: true };
}
/**
 * 1분 작업 끝: 예약된 AP 다시 쓰기가 있으면 돌린다(AP 작업이 이미 돌고 있으면 다음 1분에).
 * minAge: 예약한 지 이만큼(ms) 지난 것만 — 1분 작업 앞쪽(linesLaterDrain_)은 3분 넘게 밀린 것만(끝까지 못 간 1분 작업이 있어도 AP 가 늦지 않게)
 */
function apWantRun_(minAge) {
  var P = PropertiesService.getScriptProperties(), w = P.getProperty('rb.apWant');
  if (!w || Date.now() - Number(w) < (minAge || 0)) return;
  P.deleteProperty('rb.apWant');
  apRebuildRun_(function () { P.setProperty('rb.apWant', String(Date.now())); });
}

/** 상태(설정 화면 · 점검) */
function linesVirtualStatus_() {
  var P = PropertiesService.getScriptProperties();
  return { on: linesSbFirstOn_(), pending: linesRepKeys_().length, dirty: str_(P.getProperty(RB_LN_DIRTY)), mirror: str_(P.getProperty(RB_LN_MIRROR)), err: str_(P.getProperty('rb.lrErr')) };
}
/** 화면(관리자): 지급 줄 저장을 Supabase 먼저로 켜기 · 끄기. 켜면 바로 전체 맞추기 */
function apiSbLinesFirst(on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties(), msg = '';
  if (on) { P.setProperty('SB_LINES_FIRST', '1'); RB_SBL = null; try { msg = linesSbFullSync_(); } catch (e) { msg = '전체 맞추기 실패(1분 작업이 다시): ' + e.message; } }
  else { P.deleteProperty('SB_LINES_FIRST'); P.deleteProperty(RB_LN_MIRROR); RB_SBL = null; }
  var st = linesVirtualStatus_(); st.msg = msg; return st;
}
