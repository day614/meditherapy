/**
 * ============================================================
 * 샘플 — Supabase 먼저 저장(2026-11-03 · '가상 샘플 탭', 지급 줄 LinesShim.js · BOM BomShim.js 와 같은 틀)
 * ------------------------------------------------------------
 * 샘플 저장(회차 고치기 · 상태 · 요청 추가 · 새 프로젝트 · 줄 지우기 · 일괄 · 진행 메모의 비고/기한)이 5~27초 걸렸다
 * (잠금 대기 · 머리글 · 행 찾기 · 칸마다 쓰기 · 반영). 스크립트 속성 SB_SAMPLE_FIRST = '1' 이면:
 *  ① 잠금을 잡고 Supabase sheet_rows(tab = 샘플 탭)를 통째로(1,000줄씩 세 쪽을 한꺼번에) 읽어 메모리 시트(SampleShim_)에 시트 행 번호대로 놓는다
 *     (머리글이 1행이 아니어도 위쪽 줄까지 그대로).
 *  ② 예전 저장 코드(apiSampleEditRow · apiSampleAdd …)를 그대로 돌린다 — sheet_(샘플 탭)가 이 흉내 시트를 준다(줄 지우기 · 맨 아래 붙이기 포함).
 *     안쪽의 잠금(waitLock_)은 다시 잡지 않는다(BomShim.js 와 같은 전제 — 같은 실행이 쥔 잠금을 같이 쓴다).
 *     변경이력(writeAudit_ → appendHist_)은 예전처럼 이력 장부(스크립트 속성 h1:)에 적고 1분 작업이 이력 탭에 옮긴다(시트 호출 없음).
 *     진행 기록(editProgress_ — _실행판_샘플진행)·삭제 보관 탭은 예전처럼 실제 시트에.
 *  ③ 끝나면 Supabase 와 달라진 행만 올리고(줄 지우기로 밀린 행 포함 · 빈 행은 지우고 · 한 번에 동시에),
 *     '시트 맞추기' 일(지운 줄 + 고친 행 값)을 대기열(rb.sr.*)에 넣는다.
 *  ④ 1분 작업(journalDrain → sampleLaterDrain_)이 잠금 안에서 실제 샘플 탭에 그대로 한다(Supabase 를 다시 읽지 않는다).
 *     먼저 시트의 샘플ID 칸을 한 번 읽어 Supabase 사본과 줄 순서가 같은지 본다 — 사람이 시트에서 정렬 · 줄 끼우기를 했으면
 *     (편집 트리거가 안 뜬다) 행 번호 대신 샘플ID 로 찾아 쓰고, 'rb.smdirty' → 전체 맞추기.
 *  · 샘플 탭을 시트에서 읽거나 쓰는 다른 길은 모두 sheet_(샘플 탭) · sampleColsFast_ 를 거친다 — 거기서 대기열부터 비운다(옛 시트를 읽지 않게).
 *  · 예전 길로 시트에 쓴 것(샘플ID 채우기 · 빈 줄 정리 · 브랜드 정리 · 머리글 칸 더함) · 사람이 샘플 탭을 고침(편집 트리거) ·
 *    Supabase 올리기 실패 → 'rb.smdirty' → 1분 작업이 시트 → Supabase 전체 맞추기(sampleSbFullSync_)를 마칠 때까지 가상 저장을 쓰지 않는다(예전 길로).
 *  · 가상 저장 중 Supabase 쓰기가 실패하면 대기열(앞서 밀린 것 + 이번 것)을 그 자리에서 실제 시트에 쓴다(느리지만 시트가 어긋나지 않게).
 * 켜기: [설정] → apiSbSampleFirst(true)(전체 맞추기까지) 또는 스크립트 속성 SB_SAMPLE_FIRST = 1(1분 작업이 전체 맞추기를 한 뒤부터 가상 저장).
 *       한 번만 저절로 켜기(지급 줄 rb.lnAutoOn 과 같은 틀)는 스크립트 속성 rb.smAutoArm = 1 을 넣었을 때만(기본은 안 켬).
 * 끄기: SB_SAMPLE_FIRST 를 지운다(남은 맞추기는 1분 작업 · 다음에 샘플 탭을 읽는 실행이 끝낸다).
 * ============================================================
 */
var RB_SV = null;                  // 샘플 가상 저장 상태 { sh, snap, state: 'tx' | 'post' }
var RB_SBS = null;                 // SB_SAMPLE_FIRST(한 실행에 한 번 읽음)
var RB_SM_NONE = false;            // 잠금 안에서 '맞출 일 없음'을 이미 봤다(그때 쥔 잠금 · RB_LOCK_OBJ)
var RB_SM_BUSY = false;            // 실제 샘플 탭을 맞추는 중(sheet_ 가 다시 맞추지 않게)
var RB_SM_DIRTY_DONE = false;      // 이 실행에서 rb.smdirty 를 이미 적었다
var RB_SM_REP = 'rb.sr.';          // 샘플 탭 시트 맞추기 대기열(스크립트 속성 · 긴 일은 여러 칸으로 나눔)
var RB_SM_DIRTY = 'rb.smdirty';    // 샘플 탭 시트가 Supabase 보다 앞섬(전체 맞추기 전까지 가상 저장 안 함)
var RB_SM_MIRROR = 'rb.smmirror';  // 샘플 탭 전체 맞추기를 마친 때 '시각 줄수 판 탭ID'(없으면 Supabase 사본을 믿지 않는다)
var RB_SM_PART = 2400;             // 대기열 한 칸 글자 수(한글 3바이트여도 9KB 아래)
var RB_SM_LASTAT = 0;              // 이 실행에서 마지막으로 넣은 일 시각(같은 1/1000초에 두 번 넣어도 순서가 뒤집히지 않게)

/** 가상 저장을 쓰는지(스크립트 속성 SB_SAMPLE_FIRST = '1' · Supabase 키 있음) */
function sampleSbFirstOn_() {
  if (RB_SBS === null) {
    try { RB_SBS = str_(PropertiesService.getScriptProperties().getProperty('SB_SAMPLE_FIRST')) === '1' && !!sbKey_(); } catch (e) { RB_SBS = false; }
  }
  return RB_SBS;
}
/** 샘플 탭 시트가 Supabase 보다 앞섰다 — 1분 작업이 전체 맞추기를 할 때까지 가상 저장을 쓰지 않는다 */
function sampleSbDirty_(why) {
  if (RB_SM_DIRTY_DONE) return;
  try { PropertiesService.getScriptProperties().setProperty(RB_SM_DIRTY, new Date().toISOString() + ' ' + str_(why).slice(0, 80)); RB_SM_DIRTY_DONE = true; } catch (e) { /* 넘어간다 */ }
  try { if (typeof sm2ConfPublish_ === 'function') sm2ConfPublish_(true, '샘플 탭 시트가 Supabase 보다 앞섬'); } catch (e2) { /* 1분 작업이 */ }      // f497: 샘플 탭 직접 저장 2 도 바로 멈춤
}
function sampleRepKeys_() {
  try { return PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_SM_REP) === 0; }).sort(); } catch (e) { return []; }
}
/** 실제 샘플 탭(맞추기 · 가상 저장 없이) */
function sampleRealSheet_() {
  if (RB_SHEETS && RB_SHEETS[RB.SAMPLE_TAB]) return RB_SHEETS[RB.SAMPLE_TAB];
  var sh = ss_().getSheetByName(RB.SAMPLE_TAB) || sampleTabRename_(RB.SAMPLE_TAB);
  if (sh) { if (!RB_SHEETS) RB_SHEETS = {}; RB_SHEETS[RB.SAMPLE_TAB] = sh; }
  return sh;
}
/**
 * sheet_(샘플 탭)이 부른다: 가상 저장 중이면 흉내 시트를 준다(null 이 아니면 그걸 쓴다).
 * 아니면 남은 시트 맞추기부터 한다(잠금 안 · 못 잡으면 멈춘다) — 옛 샘플 탭을 읽거나 그 위에 쓰지 않게.
 */
function sampleSheetHook_() {
  if (RB_SV && RB_SV.state === 'tx') return RB_SV.sh;
  if (RB_READ_SB && sampleSbFirstOn_()) { var rsS = readShim_('sm', sampleVirtualLoad_); if (rsS) return rsS; }      // f465 첫 화면: Supabase 사본에서
  if (RB_SM_BUSY) return null;
  sampleRepEnsure_();
  return null;
}
/** 남은 시트 맞추기를 한다. 잠금을 쥐고 있으면 그 잠금으로, 아니면 잠깐 잡아서 */
function sampleRepEnsure_() {
  if (RB_SM_BUSY || (RB_SV && RB_SV.state === 'tx')) return;
  var held = bomHoldsLock_();
  if (held && RB_SM_NONE && RB_SM_NONE === RB_LOCK_OBJ) return;       // 같은 잠금을 쥔 채 이미 봤다(잠금을 놓았다 다시 잡았으면 다시 본다)
  var pendDb = false; try { pendDb = !!CacheService.getScriptCache().get('sm:jobsPend') || (smEditOn_() && smDbJobs_(false).length > 0); } catch (eP) { pendDb = false; }      // f332: 화면이 직접 저장한 일(서버는 모른다)도 — 읽기 전에 시트에      // f331: 새 대기열에 서버가 넣은 일(표시 — 매번 Supabase 를 묻지 않게)
  if (sampleRepKeys_().length || pendDb) {
    if (held) smDbDrainIn_(true);
    else {
      var l = pdLock_();
      if (!repTryLock_(l, '샘플')) return;
      var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
      try { smDbDrainIn_(true); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
    }
  }
  if (held) RB_SM_NONE = RB_LOCK_OBJ || false;     // 잠금을 쥐고 있는 동안엔 다른 실행이 대기열에 넣지 못한다
}
/**
 * 예전 길로 실제 샘플 탭에 썼다(어느 행인지 모름 — 샘플ID 채우기 · 빈 줄 정리 · 브랜드 정리 · 사람이 고침 …).
 * 켜져 있으면 rb.smdirty(전체 맞추기 전까지 예전 길), 꺼져 있으면 사본 표시를 지운다(나중에 켤 때 옛 사본을 믿지 않게).
 * sh 가 흉내 시트면 아무것도 안 한다(가상 저장이 올린다).
 */
function sampleRealWroteAll_(sh, why) {
  if (sh && sh.smShim) return;
  try {
    if (sampleSbFirstOn_()) sampleSbDirty_(why || '샘플 탭 시트에 바로 씀');
    else { var P = PropertiesService.getScriptProperties(); if (P.getProperty(RB_SM_MIRROR)) P.deleteProperty(RB_SM_MIRROR); }
  } catch (e) { /* 넘어간다 */ }
}

/** 샘플ID 칸 목록 → 짧은 지문(줄 순서가 Supabase 사본과 같은지 볼 때). 뒤쪽 빈 칸은 뺀다 */
function sampleSidHash_(list) {
  var a = list.map(function (x) { return str_(x); });
  while (a.length && a[a.length - 1] === '') a.pop();
  var s = a.join('\n'), h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return a.length + ':' + h.toString(36);
}

/* ============================================================
 * 흉내 샘플 탭(SampleShim_) — 샘플 저장 코드가 쓰는 Sheet · Range 기능만.
 * 행 = { v: 보이는 값[], raw: 쓴 값[](쓴 칸만 · 맞추기가 시트에 그대로 쓴다), d: 고친 행, o: 불러올 때 칸(JSON — 시트에 쓸 게 있는지) }
 * 줄 지우기(deleteRow · deleteRows)는 순서대로 적어 두고(ops) 맞추기가 시트에서도 같은 순서로 지운다.
 * ============================================================ */
function SampleShim_(rows, nc, gid) {
  this.nc = nc; this.R = []; this.ro = false; this.smShim = true; this.ops = []; this.gid = gid;
  var self = this;
  (rows || []).forEach(function (x) {
    var r = Number(x.row);
    if (!(r >= 1)) return;
    var o = self._row(r), cells = x.cells || [];
    for (var j = 0; j < nc; j++) o.v[j] = lnDec_(cells[j]);
  });
  this.R.forEach(function (o) { o.o = JSON.stringify(lnCells_(o.v, nc)); });
  this.mr = this.R.length + 5000;          // 실제 시트 행 수는 맞추기가 본다(흉내 시트는 늘 넉넉하게)
}
SampleShim_.prototype._row = function (r) {
  while (this.R.length < r) { var a = []; for (var i = 0; i < this.nc; i++) a.push(''); this.R.push({ v: a, raw: null, d: false, o: 'null' }); }
  return this.R[r - 1];
};
SampleShim_.prototype._w = function () { if (this.ro) throw new Error('샘플 가상 저장이 이미 끝났습니다(내부 순서 오류) — 다시 저장해 주세요.'); };
SampleShim_.prototype._grow = function (c) {
  if (c <= this.nc) return;
  var n = c - this.nc;
  this.R.forEach(function (o) { for (var i = 0; i < n; i++) o.v.push(''); if (o.raw) for (var k = 0; k < n; k++) o.raw.push(undefined); });
  this.nc = c;
};
SampleShim_.prototype._set = function (r, c, val) {
  this._grow(c);
  var o = this._row(r);
  if (!o.raw) { o.raw = []; for (var i = 0; i < this.nc; i++) o.raw.push(undefined); }
  o.raw[c - 1] = val == null ? '' : val;
  o.v[c - 1] = lnShown_(val);
  o.d = true;
};
SampleShim_.prototype._val = function (r, c) { var o = this.R[r - 1]; return o && c <= this.nc ? o.v[c - 1] : ''; };
SampleShim_.prototype.getName = function () { return RB.SAMPLE_TAB; };
SampleShim_.prototype.getSheetName = SampleShim_.prototype.getName;
SampleShim_.prototype.getSheetId = function () { return this.gid == null ? -3 : this.gid; };      // 실제 탭 ID(칸 자리 캐시 scol:v1 을 같이 쓴다)
SampleShim_.prototype.getParent = function () { return ss_(); };
SampleShim_.prototype.getLastRow = function () {
  for (var i = this.R.length - 1; i >= 0; i--) { var v = this.R[i].v; for (var j = 0; j < v.length; j++) if (v[j] !== '' && v[j] != null) return i + 1; }
  return 0;
};
SampleShim_.prototype.getLastColumn = function () {
  var m = 0;
  this.R.forEach(function (o) { for (var j = o.v.length - 1; j >= m; j--) if (o.v[j] !== '' && o.v[j] != null) { m = j + 1; break; } });
  return m;
};
SampleShim_.prototype.getMaxRows = function () { return Math.max(this.mr, this.R.length); };
SampleShim_.prototype.getMaxColumns = function () { return Math.max(this.nc, 26); };
SampleShim_.prototype.getFrozenRows = function () { return 0; };
SampleShim_.prototype.isSheetHidden = function () { return false; };
SampleShim_.prototype.insertRowsAfter = function (r, n) {
  this._w();
  if (r < this.getLastRow()) throw new Error('흉내 샘플 탭: 중간에 행을 끼울 수 없습니다.');
  this.mr = this.getMaxRows() + (n || 1);
};
SampleShim_.prototype.insertRowAfter = function (r) { return this.insertRowsAfter(r, 1); };
/** 줄 지우기: 아래 줄이 위로 붙는다(실제 시트와 같게). 맞추기가 같은 순서로 지우게 적어 둔다(지운 줄의 샘플ID 도 — 줄 순서가 다를 때) */
SampleShim_.prototype.deleteRows = function (r, n) {
  this._w();
  n = n || 1;
  if (!(r >= 1) || !(n >= 1)) throw new Error('흉내 샘플 탭: 지울 줄이 올바르지 않습니다(' + r + ',' + n + ')');
  var sc = RB_SV && RB_SV.sc, sids = [];
  for (var i = 0; i < n; i++) { var o = this.R[r - 1 + i]; sids.push(o && sc ? str_(o.v[sc - 1]) : ''); }
  this.ops.push({ r: r, n: n, s: sids });
  if (r <= this.R.length) this.R.splice(r - 1, n);
  this.mr = Math.max(0, this.getMaxRows() - n);
};
SampleShim_.prototype.deleteRow = function (r) { return this.deleteRows(r, 1); };
SampleShim_.prototype.appendRow = function (vals) {
  this._w();
  var r = this.getLastRow() + 1;
  for (var j = 0; j < vals.length; j++) this._set(r, j + 1, vals[j]);
  return this;
};
SampleShim_.prototype.getRange = function (a, b, c, d) {
  if (typeof a === 'string') {
    var m = a.replace(/\$/g, '').match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
    if (!m) throw new Error('흉내 샘플 탭: 범위 ' + a);
    var c1 = bomColNum_(m[1]), r1 = Number(m[2]), c2 = m[3] ? bomColNum_(m[3]) : c1, r2 = m[4] ? Number(m[4]) : r1;
    return new SampleShimRange_(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
  var nr = c == null ? 1 : c, ncol = d == null ? 1 : d;
  if (!(a >= 1) || !(b >= 1) || !(nr >= 1) || !(ncol >= 1)) throw new Error('흉내 샘플 탭: 범위가 올바르지 않습니다(' + [a, b, nr, ncol].join(',') + ')');
  return new SampleShimRange_(this, a, b, nr, ncol);
};
SampleShim_.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); };
/** 여러 칸(A1 목록)에 같은 값 — apiSampleProject · apiSampleRename · apiSampleRemap */
SampleShim_.prototype.getRangeList = function (list) {
  var self = this, rgs = (list || []).map(function (x) { return self.getRange(String(x)); });
  var o = {
    getRanges: function () { return rgs.slice(); },
    setValue: function (v) { rgs.forEach(function (rg) { rg.setValue(v); }); return o; },
    clearContent: function () { rgs.forEach(function (rg) { rg.clearContent(); }); return o; }
  };
  ['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontColor', 'setWrapStrategy'].forEach(function (m) { o[m] = function () { return o; }; });
  return o;
};
['setFrozenRows', 'setFrozenColumns', 'setColumnWidth', 'hideSheet', 'showSheet', 'activate', 'setName'].forEach(function (m) { SampleShim_.prototype[m] = function () { return this; }; });

function SampleShimRange_(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
SampleShimRange_.prototype._grid = function (fn) { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; };
SampleShimRange_.prototype.getRow = function () { return this.r; };
SampleShimRange_.prototype.getColumn = function () { return this.c; };
SampleShimRange_.prototype.getNumRows = function () { return this.nr; };
SampleShimRange_.prototype.getNumColumns = function () { return this.nc; };
SampleShimRange_.prototype.getLastRow = function () { return this.r + this.nr - 1; };
SampleShimRange_.prototype.getLastColumn = function () { return this.c + this.nc - 1; };
SampleShimRange_.prototype.getSheet = function () { return this.sh; };
SampleShimRange_.prototype.getA1Notation = function () { return colLetterRB_(this.c) + this.r + (this.nr > 1 || this.nc > 1 ? ':' + colLetterRB_(this.c + this.nc - 1) + (this.r + this.nr - 1) : ''); };
SampleShimRange_.prototype.getValues = function () { var sh = this.sh; return this._grid(function (r, c) { return sh._val(r, c); }); };
SampleShimRange_.prototype.getValue = function () { return this.sh._val(this.r, this.c); };
SampleShimRange_.prototype.getFormulas = function () { return this._grid(function () { return ''; }); };          // 샘플 탭은 수식이 없다
SampleShimRange_.prototype.getFormula = function () { return ''; };
SampleShimRange_.prototype.getDisplayValues = function () {
  var sh = this.sh;
  return this._grid(function (r, c) { var v = sh._val(r, c); return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy. M. d') : (v == null ? '' : String(v)); });
};
SampleShimRange_.prototype.getDisplayValue = function () { return this.getDisplayValues()[0][0]; };
SampleShimRange_.prototype.setValues = function (vals) {
  var sh = this.sh; sh._w();
  if (!vals || vals.length !== this.nr || vals.some(function (row) { return !row || row.length !== this.nc; }, this)) throw new Error('흉내 샘플 탭: 값 크기가 범위(' + this.nr + 'x' + this.nc + ')와 다릅니다.');
  for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) sh._set(this.r + i, this.c + j, vals[i][j]);
  return this;
};
SampleShimRange_.prototype.setValue = function (v) { var sh = this.sh; sh._w(); for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) sh._set(this.r + i, this.c + j, v); return this; };
SampleShimRange_.prototype.clearContent = function () { return this.setValue(''); };
// 서식은 흉내 시트에 없다(샘플 저장 길은 값만 쓴다 — 샘플ID · 프로젝트ID 글자 서식은 예전 길 sampleIdsEnsure_ 가)
['setNumberFormat', 'setNumberFormats', 'setFontWeight', 'setBackground', 'setFontColor', 'setWrapStrategy', 'setHorizontalAlignment', 'setNote', 'clearFormat', 'activate', 'setDataValidation', 'clearDataValidations'].forEach(function (m) {
  SampleShimRange_.prototype[m] = function () { return this; };
});

/**
 * 샘플 저장 코드 · editProgress_ 의 잠금: 샘플 가상 저장 중이면(이 실행이 이미 잠금을 쥠) 아무것도 안 하는 잠금 —
 * 다시 잡았다 놓으면 바깥 잠금까지 풀려(같은 실행) 올리기 전에 남이 들어올 수 있다. 아니면 예전 그대로 스크립트 잠금.
 */
function sampleLock_() {
  if (RB_SV && RB_SV.state === 'tx') return { tryLock: function () { return true; }, waitLock: function () { }, releaseLock: function () { }, hasLock: function () { return true; } };
  return pdLock_();
}

/* ============================================================
 * 가상 저장 껍데기: 잠금 → 불러오기 → 예전 저장 코드 → 올리기 · 대기열 → 잠금 놓기
 * ============================================================ */

/**
 * 샘플 탭에 쓰는 화면 함수를 감싼다. 꺼져 있으면 fn() 그대로(결과도 그대로). 켜져 있으면 잠금을 잡고 흉내 시트로 fn 을 돌린다.
 * 못 쓰면(사본 없음 · 시트 앞섬 · Supabase 읽기 실패) 잠금을 놓고 예전 길(fn — 안에서 잠금을 다시 잡는다) + 결과 timing.sbv = '끔: 사유'.
 * fn 이 오류를 내도 쓴 데까지는 올린다(예전에도 쓴 데까지는 시트에 남았다).
 */
function sampleVirtual_(fn) {
  if (RB_SV || (typeof RB_BV !== 'undefined' && RB_BV) || !sampleSbFirstOn_()) {
    var r0 = fn();
    if (!RB_SV) sampleRealWroteAll_(null);           // 꺼짐: 시트에 바로 썼다 — 사본 표시만 지운다(켜져 있으면 가상 저장 중이 아닐 때 rb.smdirty)
    return r0;
  }
  requireEditor_();                                  // 잠금 · Supabase 읽기 전에(권한 없는 사람이 남의 저장을 기다리게 하지 않게)
  var T = {}, t0 = Date.now(), lock = pdLock_(), prev = RB_LOCK_OBJ;
  waitLock_(lock);
  T['잠금'] = Date.now() - t0;
  var tR = Date.now(), sv;
  try { sv = sampleVirtualLoad_(); } catch (eL) { sv = { off: 'Supabase 읽기 실패: ' + String(eL && eL.message || eL).slice(0, 200) }; }
  T['Supabase읽기'] = Date.now() - tR;
  if (!sv.sh) {
    try { console.log('샘플 가상 저장 안 함 — ' + sv.off); } catch (eC) { /* 넘어간다 */ }
    lock.releaseLock(); RB_LOCK_OBJ = prev;
    var r1;
    try { r1 = fn(); }                                 // 예전 길(시트) — sheet_ 가 남은 맞추기부터 한다
    finally { if (!sv.keep) sampleSbDirty_('예전 길로 시트에 씀 — ' + sv.off); }      // 사본은 맞는데 Supabase 를 못 읽었다 → 시트가 앞섬
    try { if (r1 && typeof r1 === 'object') { r1.timing = r1.timing || {}; r1.timing.sbv = '끔: ' + sv.off; } } catch (eT) { /* 넘어간다 */ }
    return r1;
  }
  sv.state = 'tx'; RB_SV = sv;
  var outer = deferVer_();                           // 변경 번호 · 반영(flush)은 올린 뒤 한 번
  var res, err = null, cm = null, cerr = null, tF = Date.now();
  try { res = fn(); } catch (e) { err = e; }
  T['가상안'] = Date.now() - tF;
  var tC = Date.now();
  try { cm = sampleVirtualCommit_(sv); } catch (eC2) { cerr = eC2; }
  finally {
    sv.state = 'post'; sv.sh.ro = true; RB_SV = null;
    T['Supabase쓰기'] = Date.now() - tC;
    try { endVer_(outer); } catch (eV) { /* 넘어간다 */ }
    try { lock.releaseLock(); } catch (eR) { /* 넘어간다 */ }
    RB_LOCK_OBJ = prev;
  }
  if (cerr) throw cerr;
  if (err) throw err;
  try {
    if (res && typeof res === 'object') {
      res.timing = res.timing || {};
      Object.keys(T).forEach(function (k) { res.timing[k] = T[k]; });
      res.timing.sbv = '켬 · 읽기 ' + sv.ms + 'ms · ' + (cm ? cm.msg : '');
    }
  } catch (eT2) { /* 넘어간다 */ }
  return res;
}

/** Supabase 에서 흉내 샘플 탭을 만든다(잠금 안). 못 쓰면 { off: 사유, keep: 시트가 이미 앞섬으로 표시됨 } */
function sampleVirtualLoad_() {
  var P = PropertiesService.getScriptProperties();
  var dt = P.getProperty(RB_SM_DIRTY);
  if (dt) return { off: '샘플 탭 시트가 Supabase 보다 앞섬(' + dt.slice(0, 19) + ' ' + dt.slice(25, 60) + ')', keep: true };
  var mir = str_(P.getProperty(RB_SM_MIRROR));
  if (!mir) return { off: '샘플 탭 Supabase 사본 없음(전체 맞추기 전)', keep: true };
  var mp = mir.split(' ');
  // 사본은 이 판(RB_BUILD) 코드가 만든 것만 믿는다 — 예전 판(샘플을 Supabase 에 안 올리는 코드)이 그사이 시트에 썼을 수 있다
  if (!mirrorBuildOk_(mp[2])) return { off: '샘플 탭 사본이 다른 판(' + (mp[2] || '-') + ')에서 만들어짐 — 1분 작업이 다시 맞춘 뒤', keep: true };
  var t0 = Date.now();
  var rows = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(RB.SAMPLE_TAB) + '&order=row.asc');
  if (!rows.length) return { off: 'Supabase 에 샘플 탭 줄 없음' };
  var nc = 1, seen = {}, bad = '';
  rows.forEach(function (x) { var r = Number(x.row); if (seen[r]) bad = '행 번호 겹침 ' + r; seen[r] = 1; if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  if (bad) return { off: bad };
  var gid = mp[3] != null && mp[3] !== '' && !isNaN(Number(mp[3])) ? Number(mp[3]) : null;
  var sh = new SampleShim_(rows, nc, gid);
  // 머리글(품목명 · 담당자가 있는 줄 — sampleCols_ 와 같게) · 샘플ID 칸
  var hr = -1, sc = 0;
  for (var i = 0; i < Math.min(20, sh.R.length) && hr < 0; i++) { var j0 = sh.R[i].v.join('|'); if (j0.indexOf('품목명') > -1 && j0.indexOf('담당자') > -1) hr = i + 1; }
  if (hr < 0) return { off: 'Supabase 샘플 탭에 머리글(품목명 · 담당자) 없음' };
  sh.R[hr - 1].v.forEach(function (h, k) { if (!sc && norm_(h) === norm_('샘플ID')) sc = k + 1; });
  var snap = {};
  var rawS = {};      // f485: Supabase 에서 읽은 그대로(끝맺기 때 '그사이 바뀌었나' 비교용 — snap 은 풀어서 맞춘 값이라 비교에 못 씀)
  rows.forEach(function (x) { rawS[Number(x.row)] = x.cells; var c = lnCells_((x.cells || []).map(lnDec_), nc); if (c) snap[Number(x.row)] = JSON.stringify(c); });
  var h0 = sc ? sampleSidHash_(sh.R.map(function (o) { return o.v[sc - 1]; })) : '';
  return { sh: sh, snap: snap, raw: rawS, n: rows.length, ms: Date.now() - t0, hr: hr, sc: sc, h0: h0 };
}

/**
 * 끝맺기(잠금 안): ① Supabase — 행 번호마다 지금 흉내 시트와 불러온 때가 다른 행(줄 지우기로 밀린 행 포함)을 올리고 빈 행은 지운다
 * ② 시트 맞추기 — 지운 줄(순서대로) + 고친 행(지운 뒤 행 번호 · 쓴 칸 범위 · 샘플ID)을 대기열에.
 * Supabase 가 실패하면 대기열(앞서 밀린 것 + 이번 것)을 그 자리에서 실제 시트에 쓴다 + rb.smdirty.
 */
function sampleVirtualCommit_(sv) {
  var t0 = Date.now(), sh = sv.sh, now = new Date().toISOString(), ups = [], dels = [], nc = sh.nc;
  var qAt = 0;
  sampleRepKeys_().forEach(function (k) { var x = Number(k.slice(RB_SM_REP.length).split('.')[0]); if (x > qAt) qAt = x; });      // 앞서 밀린 일보다 늘 뒤(이름 순서 = 맞추기 순서)
  RB_SM_LASTAT = Math.max(Date.now(), RB_SM_LASTAT + 1, qAt + 1);
  var job = { k: 'sm', at: RB_SM_LASTAT, sc: sv.sc, h0: sv.h0, ops: sh.ops.slice(), rows: {} };
  var maxR = Math.max(sh.R.length, Object.keys(sv.snap).reduce(function (a, r) { return Math.max(a, Number(r)); }, 0));
  for (var r = 1; r <= maxR; r++) {
    var o = sh.R[r - 1], cells = o ? lnCells_(o.v, nc) : null, was = sv.snap[r];
    if (cells ? JSON.stringify(cells) === was : !was) continue;          // Supabase 와 같다
    if (cells) ups.push({ tab: RB.SAMPLE_TAB, row: r, cells: cells, synced_at: now }); else dels.push(r);
  }
  sh.R.forEach(function (o, i) {
    if (!o.d) return;
    var cur = JSON.stringify(lnCells_(o.v, nc));
    if (!job.ops.length && cur === o.o) return;                        // 그 줄 그대로(쓴 값 = 있던 값)
    // 쓴 칸만(쓴 값 그대로 — 글자 앞 ' 포함). 사이의 안 쓴 칸은 건드리지 않는다(보이는 값을 다시 쓰면 '02035' · '10/15' 같은 글자가 숫자 · 날짜로 바뀐다)
    var w = {}, any = false;
    if (o.raw) o.raw.forEach(function (x, j) { if (x !== undefined) { w[j + 1] = lnRawEnc_(x); any = true; } });
    if (!any) return;
    job.rows[i + 1] = { s: sv.sc ? str_(o.v[sv.sc - 1]) : '', w: w };
  });
  sv.state = 'post'; sh.ro = true;
  var nRows = Object.keys(job.rows).length;
  if (!nRows && !job.ops.length && !ups.length && !dels.length) return { msg: '바뀐 행 없음' };
  // f331: Supabase 함수로 끝맺기 — 줄을 안 지웠으면 바뀐 칸만(그사이 화면이 직접 저장한 다른 칸을 덮지 않게) · 시트 일도 같은 대기열(rb_tab_job)에
  if (typeof smDbOn_ === 'function' && smDbOn_()) {
    var pSet = [], pFull = [];
    if (job.ops.length) pFull = ups.map(function (u) { return { row: u.row, cells: u.cells }; });
    else ups.forEach(function (u) {
      var was = sv.snap[u.row];
      if (!was) { pFull.push({ row: u.row, cells: u.cells }); return; }
      var W = JSON.parse(was), set = {}, any = false, n = Math.max(W.length, u.cells.length);
      for (var q = 0; q < n; q++) { var a = q < u.cells.length ? u.cells[q] : null, b = q < W.length ? W[q] : null; if (JSON.stringify(a) !== JSON.stringify(b)) { set[q] = a === undefined ? null : a; any = true; } }
      if (any) pSet.push({ row: u.row, set: set });
    });
    try {
      var smArg = { p_set: pSet, p_full: pFull, p_dels: dels, p_job: (nRows || job.ops.length) ? job : null };
      if (sbMigDone_('m078_commit_chk')) { var chkS = {}; pFull.forEach(function (f) { chkS[f.row] = (sv.raw && sv.raw[f.row]) || null; }); dels.forEach(function (r) { chkS[r] = (sv.raw && sv.raw[r]) || null; }); if (sv.raw) smArg.p_chk = chkS; smArg.p_tab = RB.SAMPLE_TAB; }      // f485
      var cr = sbRpc_('rb_sm_commit', smArg);
      if (nRows || job.ops.length) { try { journalTriggerEnsure_(true); } catch (eJ2) { /* 10분 작업이 */ } try { var cN = CacheService.getScriptCache(); cN.remove('sm:jobNone'); cN.put('sm:jobsPend', '1', 600); } catch (eN) { /* 넘어간다 */ } }
      return { msg: 'Supabase 함수 · 칸 ' + cr.set + '행 · 통째 ' + cr.full + '행 · 지움 ' + cr.del + '행 · 맞추기 대기 ' + nRows + '행 · ' + (Date.now() - t0) + 'ms' };
    } catch (eR) {
      if (/RB_ROW_TAKEN/.test(String(eR && eR.message || eR))) throw new Error('샘플: 그사이 다른 사람이 같은 줄에 저장했습니다 — 덮어쓰지 않고 멈췄습니다. 새로고침한 뒤 다시 해 주세요.');      // f485
      try { sampleRepDrain_(job); sampleSbDirty_('샘플 Supabase 함수 실패 — 시트에 바로 씀'); } catch (eF2) { throw new Error('샘플을 Supabase 에 올리지 못했고(' + String(eR.message || eR).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다: ' + String(eF2.message || eF2).slice(0, 150)); }
      return { msg: 'Supabase 함수 실패 → 시트에 바로 씀(' + String(eR.message || eR).slice(0, 120) + ')', fell: true };
    }
  }
  var keys = [], sbErr = null;
  if (nRows || job.ops.length) { try { keys = sampleRepPut_(job); } catch (eQ) { sbErr = eQ; } }
  if (!sbErr) {
    try {
      var Q = [];
      for (var i = 0; i < ups.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', ups.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var k = 0; k < dels.length; k += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB.SAMPLE_TAB) + '&row=in.' + encodeURIComponent('(' + dels.slice(k, k + 100).join(',') + ')'), undefined, { Prefer: 'return=minimal' }]);
      sbFetchMany_(Q);
    } catch (eS) { sbErr = eS; }
  }
  if (sbErr) {
    // Supabase 를 못 썼다 — 대기열(앞서 밀린 것 + 이번 것)을 지금 실제 시트에. 대기열에 못 넣었으면 이번 것만 덧붙여 쓴다
    try {
      sampleRepDrain_(keys.length ? null : job);
      sampleSbDirty_('샘플 Supabase 저장 실패 — 시트에 바로 씀');
      try { console.log('샘플 가상 저장: Supabase 실패 → 시트에 바로 씀 ' + String(sbErr.message || sbErr).slice(0, 200)); } catch (eC) { /* 넘어간다 */ }
      return { msg: 'Supabase 실패 → 시트에 바로 씀(' + String(sbErr.message || sbErr).slice(0, 120) + ')', fell: true };
    } catch (eF) {
      throw new Error('샘플을 Supabase 에 올리지 못했고(' + String(sbErr.message || sbErr).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다 — 샘플 탭을 다시 확인해 주세요: ' + String(eF.message || eF).slice(0, 200));
    }
  }
  if (keys.length) { try { journalTriggerEnsure_(true); } catch (eJ) { /* 10분 작업이 만든다 */ } }      // 맞추기를 할 1분 작업
  return { msg: 'Supabase ' + ups.length + '행 올림 · ' + dels.length + '행 지움 · 맞추기 대기 ' + nRows + '행' + (job.ops.length ? ' · 줄 지우기 ' + job.ops.length + '번' : '') + ' · ' + (Date.now() - t0) + 'ms' };
}

/* ---------- 시트 맞추기 대기열 ---------- */

/** 맞추기 일을 대기열에 — 글자로 바꿔 RB_SM_PART 자씩 나눠 넣는다(긴 비고 칸도). 이름: rb.sr.시각.무작위.조각번호.조각수. 반환: 넣은 속성 이름들 */
function sampleRepPut_(job) {
  var s = JSON.stringify(job), P = PropertiesService.getScriptProperties(), keys = [], rnd = ('00000' + Math.floor(Math.random() * 1e6)).slice(-6);
  var n = Math.max(1, Math.ceil(s.length / RB_SM_PART));
  if (n > 400) throw new Error('샘플 맞추기 일이 너무 큽니다(' + s.length + '자).');
  var base = RB_SM_REP + job.at + '.' + rnd + '.';
  try {
    for (var i = 0; i < n; i++) {
      var key = base + ('00' + i).slice(-3) + '.' + ('00' + n).slice(-3);
      P.setProperty(key, s.slice(i * RB_SM_PART, (i + 1) * RB_SM_PART));
      keys.push(key);
    }
  } catch (e) {
    keys.forEach(function (k) { try { P.deleteProperty(k); } catch (e2) { /* 넘어간다 */ } });      // 반쯤 넣은 조각은 버린다
    throw e;
  }
  RB_SM_NONE = false;
  return keys;
}
/** 대기열 → 일 목록(넣은 순서). 조각이 모자란 일(넣다 끊긴 것 — 잠금 안에서만 넣으므로 쓰레기)은 버릴 이름에 */
function sampleRepRead_(keys, all) {
  var G = {}, order = [], jobs = [], junk = [];
  keys.forEach(function (k) {
    var m = k.slice(RB_SM_REP.length).match(/^(\d+\.\d+)\.(\d+)\.(\d+)$/);
    if (!m) { junk.push(k); return; }
    if (!G[m[1]]) { G[m[1]] = { n: Number(m[3]), p: {}, keys: [] }; order.push(m[1]); }
    G[m[1]].p[Number(m[2])] = all[k]; G[m[1]].keys.push(k);
  });
  order.forEach(function (g) {
    var x = G[g], s = '', ok = true;
    for (var i = 0; i < x.n; i++) { if (x.p[i] == null) { ok = false; break; } s += x.p[i]; }
    var j = null;
    if (ok) { try { j = JSON.parse(s); } catch (e) { j = null; } }
    if (!j) { junk = junk.concat(x.keys); return; }
    jobs.push(j);
  });
  return { jobs: jobs, junk: junk };
}
/** 칸마다 마지막 값(나중 일이 이긴다) */
function sampleRepMergeInto_(M, rows) {
  Object.keys(rows || {}).forEach(function (r) {
    var x = rows[r], p = M[r] || (M[r] = { s: x.s, w: {} });
    Object.keys(x.w || {}).forEach(function (c) { p.w[c] = x.w[c]; });
    p.s = x.s;
  });
}
/** 한 행의 쓴 칸 → 이어진 칸 덩어리 [[칸, [값…]], …] */
function sampleRepSegs_(w) {
  var cols = Object.keys(w || {}).map(Number).sort(function (a, b) { return a - b; }), out = [];
  cols.forEach(function (c) { var g = out[out.length - 1]; if (g && g[0] + g[1].length === c) g[1].push(w[c]); else out.push([c, [w[c]]]); });
  return out;
}
/**
 * 행 번호대로 쓴다: 이어진 행(같은 칸 덩어리)끼리 한 번에(setValues) · 남은 한 칸짜리는 같은 값끼리 한 번에(RangeList — 목록 값 정리 · 일괄 상태).
 */
function sampleRepApply_(sh, M) {
  var rows = Object.keys(M).map(Number).filter(function (r) { return r >= 1; }).sort(function (a, b) { return a - b; });
  if (!rows.length) return;
  var maxR = rows[rows.length - 1], mx = sh.getMaxRows();
  if (maxR > mx) sh.insertRowsAfter(mx, maxR - mx);
  var segs = [];
  rows.forEach(function (r) { sampleRepSegs_(M[r].w).forEach(function (g) { segs.push({ r: r, c: g[0], v: g[1] }); }); });
  // 한 칸짜리 중 같은 값이 둘 넘으면 RangeList 한 번(목록 값 정리 · 일괄 상태 — 줄이 띄엄띄엄이어도)
  var singles = {}, byVal = {};
  segs.forEach(function (g) { if (g.v.length === 1) { var k0 = JSON.stringify(g.v[0]); (byVal[k0] = byVal[k0] || []).push(g); } });
  Object.keys(byVal).forEach(function (k0) { if (byVal[k0].length > 1) { singles[k0] = byVal[k0]; byVal[k0].forEach(function (g) { g.rl = 1; }); } });
  segs = segs.filter(function (g) { return !g.rl; });
  segs.sort(function (a, b) { return a.c - b.c || a.v.length - b.v.length || a.r - b.r; });
  for (var i = 0; i < segs.length;) {
    var a = segs[i], j = i;
    while (j + 1 < segs.length && segs[j + 1].c === a.c && segs[j + 1].v.length === a.v.length && segs[j + 1].r === segs[j].r + 1) j++;
    var block = [];
    for (var q = i; q <= j; q++) block.push(segs[q].v.map(lnRawDec_));
    sh.getRange(a.r, a.c, block.length, a.v.length).setValues(block);
    i = j + 1;
  }
  Object.keys(singles).forEach(function (k) {
    var L = singles[k], v = lnRawDec_(L[0].v[0]);
    for (var p = 0; p < L.length; p += 400) sh.getRangeList(L.slice(p, p + 400).map(function (x) { return colLetterRB_(x.c) + x.r; })).setValue(v);
  });
}
/**
 * 줄 순서가 Supabase 사본과 다를 때(사람이 시트를 정렬 · 줄 끼움): 샘플ID 로 찾아 쓴다. sids = 실제 시트 샘플ID 칸(1행부터).
 * 지운 줄 → 그 샘플ID 줄을 지운다(샘플ID 없는 빈 줄은 그대로) · 고친 줄 → 그 샘플ID 줄에 · 시트에 없는 샘플ID(새 줄) → 맨 아래에.
 */
function sampleRepApplyBySid_(sh, job, sids) {
  var find = function (s) { if (!s) return -1; for (var i = 0; i < sids.length; i++) if (sids[i] === s) return i + 1; return -1; };
  (job.ops || []).forEach(function (op) {
    (op.s || []).forEach(function (s) { var r = find(s); if (r > 0) { sh.deleteRow(r); sids.splice(r - 1, 1); } });
  });
  var last = sids.length, miss = 0;
  while (last && !sids[last - 1]) last--;
  try { last = Math.max(last, sh.getLastRow()); } catch (eL) { /* 넘어간다 */ }
  Object.keys(job.rows || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r0) {
    var x = job.rows[r0], r = find(x.s);
    if (r < 0) {
      if (!x.s) { miss++; return; }
      r = ++last; while (sids.length < r) sids.push(''); sids[r - 1] = x.s;
      if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), r - sh.getMaxRows());
    }
    sampleRepSegs_(x.w).forEach(function (g) { sh.getRange(r, g[0], 1, g[1].length).setValues([g[1].map(lnRawDec_)]); });
  });
  return miss;
}
/**
 * 대기열의 맞추기를 한 번에(잠금은 부르는 쪽이). extra = 대기열에 못 넣은 이번 일(Supabase 실패 때).
 * 먼저 시트 샘플ID 칸을 한 번 읽어 첫 일의 지문(h0)과 견준다 — 같으면 행 번호대로, 다르면 샘플ID 로 찾아 쓰고 rb.smdirty.
 * 실패하면 대기열은 그대로(다음에 다시 · 오류는 rb.srErr)
 */
function sampleRepDrain_(extra) {
  var P = PropertiesService.getScriptProperties(), keys = sampleRepKeys_();
  if (!keys.length && !extra) return 0;
  var all = keys.length ? P.getProperties() : {}, t0 = Date.now();
  var rd = sampleRepRead_(keys, all), jobs = rd.jobs;
  if (extra) jobs = jobs.concat(Array.isArray(extra) ? extra : [extra]);
  RB_SM_BUSY = true;
  var how = '';
  try {
    if (jobs.length) {
      var sh = sampleRealSheet_();
      if (!sh) throw new Error('샘플 탭이 없습니다.');
      var j0 = jobs[0], byId = false, sids = null;
      if (j0.sc && j0.h0) {
        var lr = sh.getLastRow();
        sids = lr ? sh.getRange(1, j0.sc, lr, 1).getValues().map(function (x) { return str_(x[0]); }) : [];
        byId = sampleSidHash_(sids) !== j0.h0;
      }
      if (byId) {
        var miss = 0;
        // f372: 샘플ID 로 줄 번호만 찾고, 쓰기는 일반 경로처럼 모아서 한 번에(sampleRepApply_) — 예전엔 일마다 · 줄마다 · 칸 묶음마다 시트를 따로 써서
        //       저장이 수십 건 쌓이면 1분 작업이 잠금을 몇 분씩 쥐었다(2026-11-12 12:54~ · 13:50~ 다른 저장이 3분 기다리다 취소)
        var MB = {}, at = {}, lastB = sids.length;
        var reIdx = function () { at = {}; for (var q = 0; q < sids.length; q++) if (sids[q] && !at[sids[q]]) at[sids[q]] = q + 1; };
        reIdx();
        while (lastB && !sids[lastB - 1]) lastB--;
        try { lastB = Math.max(lastB, sh.getLastRow()); } catch (eL) { /* 넘어간다 */ }
        jobs.forEach(function (j) {
          var del = [];
          (j.ops || []).forEach(function (op) { (op.s || []).forEach(function (sd) { var rr = at[sd]; if (rr > 0 && del.indexOf(rr) < 0) del.push(rr); }); });
          if (del.length) {                                    // 지우기 전에 앞 일들의 쓰기부터(행 번호가 그때 기준)
            sampleRepApply_(sh, MB); MB = {};
            del.sort(function (x, y) { return y - x; }).forEach(function (rr) { sh.deleteRow(rr); sids.splice(rr - 1, 1); lastB--; });
            reIdx();
          }
          var put = {};
          Object.keys(j.rows || {}).map(Number).sort(function (x, y) { return x - y; }).forEach(function (r0) {
            var x = j.rows[r0], rr = x && x.s ? at[x.s] : 0;
            if (!rr) {
              if (!x || !x.s) { miss++; return; }
              rr = ++lastB; while (sids.length < rr) sids.push(''); sids[rr - 1] = x.s; at[x.s] = rr;
            }
            put[rr] = x;
          });
          sampleRepMergeInto_(MB, put);
        });
        sampleRepApply_(sh, MB);
        how = ' · 줄 순서가 사본과 달라 샘플ID 로 씀' + (miss ? '(샘플ID 없는 ' + miss + '행 못 씀)' : '');
        sampleSbDirty_('샘플 탭 줄 순서가 Supabase 사본과 다름(정렬 · 줄 끼움?)');
      } else {
        var M = {};
        jobs.forEach(function (j) {
          if (j.ops && j.ops.length) {                       // 이 일의 줄 지우기 전에 앞 일들의 쓰기부터(행 번호가 그때 기준)
            sampleRepApply_(sh, M); M = {};
            j.ops.forEach(function (op) { sh.deleteRows(op.r, op.n); });
          }
          sampleRepMergeInto_(M, j.rows);
        });
        sampleRepApply_(sh, M);
      }
      smPhase_(t0, '칸 씀 · flush 전(' + jobs.length + '일)');
      SpreadsheetApp.flush();
      smPhase_(t0, 'flush 끝');
    }
    keys.forEach(function (k) { P.deleteProperty(k); });
    try { P.deleteProperty('rb.srErr'); } catch (eD) { /* 넘어간다 */ }
  } catch (e) {
    try { P.setProperty('rb.srErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 400)); } catch (e2) { /* 넘어간다 */ }
    throw new Error('샘플 시트를 Supabase 에 맞추지 못했습니다: ' + String(e && e.message || e));
  } finally { RB_SM_BUSY = false; }
  try { dropSampleCache_(); } catch (eCa) { /* 넘어간다 */ }
  try { console.log('샘플 탭 시트 맞추기 ' + jobs.length + '건' + how + ' · ' + (Date.now() - t0) + 'ms'); } catch (eC) { /* 넘어간다 */ }
  return jobs.length;
}
/** 1분 작업: 잠금을 잡고 대기열을 비운다(가상 저장이 꺼져 있어도 — 남은 일은 끝낸다) */
/* f331: 새 대기열(rb_tab_job tab=sm — Supabase 에 들어간 순서) */
function smDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.smDb'))) && sampleSbFirstOn_(); } catch (e) { return false; } }
function smDbJobs_(force) {
  if (!/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.smDb')))) return [];
  var c = CacheService.getScriptCache(); if (!force && c.get('sm:jobNone')) return [];
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.sm&done_at=is.null&order=id&limit=40') || [];
  if (!L.length) { try { c.put('sm:jobNone', '1', 3); } catch (eC) { /* 넘어간다 */ } }      // 화면이 직접 저장한 일은 서버가 모른다 — 짧게만 기억
  return L;
}
function smEditOn_() { try { var P = PropertiesService.getScriptProperties(); return /^ok/.test(str_(P.getProperty('rb.smDb'))) && /^ok/.test(str_(P.getProperty('rb.smEdit'))) && sampleSbFirstOn_(); } catch (e) { return false; } }
/** f332: 샘플 탭 열 위치 · 목록 · 브랜드 옛 이름을 Supabase(rb_conf)에 — 줄 고치기 함수가 쓴다(10분마다 · 머리글이 바뀌면 바로) */
function smConfPublish_(force) {
  if (!sbKey_() || !/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.smDb')))) return;
  var c = CacheService.getScriptCache(); if (!force && c.get('sm:confAt')) return;
  var sh = sampleRealSheet_(); if (!sh) return;
  var C = sampleColsFast_(sh), ch = {}; try { ch = choicesOf_() || {}; } catch (eC) { ch = {}; }
  var now = new Date().toISOString();
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [
    { k: 'smK', v: { hr: C.hr, lc: C.lc, K: C.K }, at: now },
    { k: 'smLists', v: { smake: ch.smake || [], sspec: ch.sspec || [], skind: ch.skind || [], status: RB_SAMPLE_STATUS }, at: now },
    { k: 'brandAlias', v: RB_BRAND_ALIAS, at: now }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('sm:confAt', '1', 600);
}
function smEditSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.smEdit'))) || !/^ok/.test(str_(P.getProperty('rb.smDb')))) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m012_sm_edit') < 0) { P.setProperty('rb.smEdit', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.smEdit', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:smEditTest')) return; c.put('sb:smEditTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    smConfPublish_(true);
    var tok = Utilities.getUuid().replace(/-/g, '') + 's', tv = Utilities.getUuid().replace(/-/g, '') + 't', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_sm_edit', { p_token: t, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    var m1 = msg(function () { call(tok, { exp: {}, fields: { note: 'x' } }); });
    if (!/RB_FALLBACK/.test(m1)) throw new Error('샘플ID 없을 때 서버 길로 안 감: ' + m1.slice(0, 120));
    var m2 = msg(function () { call(tok, { exp: { sid: 'ZZ-SELFTEST-NONE' }, fields: { note: 'x' } }); });
    if (!/지워졌거나 바뀐 회차/.test(m2)) throw new Error('없는 샘플ID 처리가 다름: ' + m2.slice(0, 120));
    var m3 = msg(function () { call(tok, { exp: { sid: 'ZZ-SELFTEST-NONE' }, fields: { status: '이상한' } }); });
    if (!/알 수 없는 상태|지워졌거나/.test(m3)) throw new Error('상태 검사가 다름: ' + m3.slice(0, 120));
    var m4 = msg(function () { call(tv, { exp: { sid: 'x' }, fields: {} }); });
    if (!/RB_SESSION/.test(m4)) throw new Error('보기 전용 세션이 통과');
    var m5 = msg(function () { sbRpcAnon_('rb_sm_edit_do', { e: T, a: {} }); });
    if (!m5) throw new Error('공개 키로 안쪽 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.smEdit', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.smEdit', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
/** 잠금 안: 옛 대기열(속성) → 새 대기열(순서대로)을 시트에. 다 쓴 일만 끝 표시 */
/** f444: 샘플 1분 작업 단계별 시간(잠금을 몇 분씩 쥔 곳 찾기) — 'Supabase 상태' 잠금 줄에 보인다 */
function smPhase_(t0, what) { try { PropertiesService.getScriptProperties().setProperty('rb.srPhase', Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss') + ' ' + what + ' ' + (Date.now() - t0) + 'ms'); } catch (e) { /* 넘어간다 */ } }
/* f484: 재귀 막기 — 이력 쓰기(writeAudits_ → sheet_(샘플) → sampleRepEnsure_)가 아직 끝 표시 안 된 같은 일을 보고 이 함수를 다시 불렀다
 * (스택이 넘칠 때까지 같은 일을 다시 쓰고 · 이력이 겹쳐 쌓이고 · 잠금을 29분 쥠 — 11/14 00:25~00:54). 지급 줄은 f445 에 같은 막기가 있다. */
var RB_SM_DB_IN = false;
function smDbDrainIn_(force) {
  if (RB_SM_DB_IN) return 0;
  RB_SM_DB_IN = true;
  try { return smDbDrainIn0_(force); } finally { RB_SM_DB_IN = false; }
}
function smDbDrainIn0_(force) {
  var tP = Date.now(), L = smDbJobs_(force);
  if (!L.length) return sampleRepKeys_().length ? sampleRepDrain_() : 0;
  smPhase_(tP, '일 ' + L.length + '건 읽음');
  var n = sampleRepDrain_(L.map(function (x) { return x.job; }));
  smPhase_(tP, '시트에 씀(' + L.length + '건)');
  try { CacheService.getScriptCache().remove('sm:jobsPend'); } catch (eR) { /* 넘어간다 */ }
  var AU = []; L.forEach(function (x) { ((x.job || {}).audits || []).forEach(function (a) { AU.push(a); }); });
  if (AU.length) { try { writeAudits_(AU); } catch (eA) { /* 이력은 저장을 막지 않는다 */ } }
  smPhase_(tP, '이력 ' + AU.length + '줄 씀');
  sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + L.map(function (x) { return x.id; }).join(',') + ')', { done_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
  return n;
}
function smDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.smDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m011_sm_commit') < 0) { P.setProperty('rb.smDb', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.smDb', '새벽(2~6시) 전환 기다림'); return; }      // 저장 길을 바꾸는 전환은 아무도 안 쓰는 새벽에(2026-11-11 담당자)
  var c = CacheService.getScriptCache(); if (c.get('sb:smTest')) return; c.put('sb:smTest', '1', 240);
  var T = '_rb_selftest_sm';
  try {
    sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    sbRpc_('rb_sm_commit', { p_set: [], p_full: [{ row: 2, cells: ['a', 'b', 'c'] }, { row: 3, cells: ['d'] }], p_dels: [], p_job: null, p_tab: T });
    sbRpc_('rb_sm_commit', { p_set: [{ row: 2, set: { 1: 'B', 4: 'E' } }], p_full: [], p_dels: [3], p_job: null, p_tab: T });
    var L = sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(T) + '&order=row') || [];
    var ok = L.length === 1 && L[0].row === 2 && JSON.stringify(L[0].cells) === JSON.stringify(['a', 'B', 'c', null, 'E']);
    sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    if (!ok) throw new Error('결과가 다름: ' + JSON.stringify(L).slice(0, 160));
    var bad = null; try { sbRpcAnon_('rb_sm_commit', { p_set: [], p_full: [], p_dels: [], p_job: null, p_tab: T }); } catch (eA) { bad = eA; }
    if (!bad) throw new Error('공개 키로 함수가 불림');
    P.setProperty('rb.smDb', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.smDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
function sampleRepDrainLocked_() {
  try { smDbSelfTest_(); } catch (eT) { /* 다음 1분에 */ }
  try { smConfPublish_(false); } catch (eCp) { /* 다음에 */ }
  try { smEditSelfTest_(); } catch (eT2) { /* 다음 1분에 */ }
  if (!sampleRepKeys_().length && !smDbJobs_(true).length) return 0;
  var l = pdLock_();
  if (!bgTryLock_(l, 60000)) return 0;
  lockWhoMark_('샘플 탭 시트 맞추기(1분 작업)');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  // f432: 얼마나 오래 쥐는지 남긴다(요약 파일 'Supabase 상태' · 잠금 줄) — 11/13 12:41~ 이 일이 잠금을 오래 쥐어 상신 완료 · 샘플 추가가 막혔다
  var Pk = PropertiesService.getScriptProperties(), tS = Date.now();
  try { Pk.setProperty('rb.srRun', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm:ss') + ' 시작 · 대기 ' + sampleRepKeys_().length + '칸'); } catch (eR) { /* 넘어간다 */ }
  try { return smDbDrainIn_(true); } finally {
    l.releaseLock(); RB_LOCK_OBJ = prev;
    try { Pk.setProperty('rb.srRun', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm:ss') + ' 끝 · ' + (Date.now() - tS) + 'ms'); } catch (eR2) { /* 넘어간다 */ }
  }
}

/* ---------- 전체 맞추기(시트 → Supabase) ---------- */

/**
 * 샘플 탭 전체를 Supabase sheet_rows 에(sbSyncTab_ 과 같은 모양) — 잠금 안에서: 남은 시트 맞추기부터 한 뒤 시트를 읽어 올린다.
 * 다 되면 rb.smmirror 를 적고, 그사이 시트에 또 쓴 게 없으면 rb.smdirty 를 지운다(가상 저장 다시).
 */
function sampleSbFullSync_() {
  var held = bomHoldsLock_(), lk = null;
  if (!held) { if (RB_IS_BG && userWaiting_()) return '사람 저장이 기다려 다음에'; lk = pdLock_(); if (!bgTryLock_(lk, 5000, 'sampleSbFullSync_')) return '잠금을 못 잡아 다음에'; }
  var prev = RB_LOCK_OBJ; if (lk) RB_LOCK_OBJ = lk;
  try {
    var P = PropertiesService.getScriptProperties(), dirty0 = P.getProperty(RB_SM_DIRTY), t0 = Date.now(), now = new Date().toISOString();
    for (var dn = 0; dn < 10; dn++) { smDbDrainIn_(true); if (!smDbJobs_(true).length) break; }      // f331: 옛 대기열 + 새 대기열(rb_tab_job)을 먼저 시트에(안 그러면 아래 시트 → Supabase 가 지운다)
    if (smDbJobs_(true).length) return '시트에 옮길 일이 남아 다음에';      // f485: 한 번에 40개까지만 옮겨, 나머지가 빠진 시트로 Supabase 를 덮어 직접 저장한 줄이 지워질 수 있었다
    dirty0 = P.getProperty(RB_SM_DIRTY) || dirty0;          // 맞추기가 줄 순서 다름을 봤으면 그것까지 이번에 맞춘다
    var sh = sampleRealSheet_();
    if (!sh) return '샘플 탭 없음';
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), rows = [];
    if (lr && lc) sh.getRange(1, 1, lr, lc).getValues().forEach(function (r, i) {
      var cells = lnCells_(r, lc);
      if (cells) rows.push({ tab: RB.SAMPLE_TAB, row: i + 1, cells: cells, synced_at: now });
    });
    if (smDbJobs_(true).length) return '읽는 사이 직접 저장이 들어와 다음에';      // f485: 그사이 화면이 직접 저장한 줄을 옛 시트로 덮지 않게
    var Q = [];
    for (var i = 0; i < rows.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', rows.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
    sbFetchMany_(Q);
    sbFetchMany_([['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB.SAMPLE_TAB) + '&synced_at=lt.' + encodeURIComponent(now), undefined, { Prefer: 'return=minimal' }]]);
    var gid = ''; try { gid = String(sh.getSheetId()); } catch (eG) { gid = ''; }
    P.setProperty(RB_SM_MIRROR, now + ' ' + rows.length + ' ' + RB_BUILD + ' ' + gid);      // 어느 판 코드가 만든 사본인지(sampleVirtualLoad_ 가 같은 판만 믿는다) · 탭 ID
    if (dirty0 && P.getProperty(RB_SM_DIRTY) === dirty0) { P.deleteProperty(RB_SM_DIRTY); RB_SM_DIRTY_DONE = false; }
    return '샘플 탭 ' + rows.length + '행 · ' + (Date.now() - t0) + 'ms';
  } finally { if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; } }
}

/* ---------- 1분 작업 ---------- */

/**
 * journalDrain 이 부른다: ① (rb.smAutoArm = 1 일 때만) 한 번 저절로 켜기 ② 남은 시트 맞추기 ③ 켜져 있고 사본이 없거나 시트가 앞섰으면 전체 맞추기.
 * 꺼져 있는데 사본 표시가 남았으면 지운다(꺼진 동안 예전 길로 쓴 것을 나중에 믿지 않게).
 */
function sampleLaterDrain_() {
  var P = PropertiesService.getScriptProperties();
  // 한 번 저절로 켜기(지급 줄 rb.lnAutoOn 과 같은 틀) — 기본은 안 켠다. 스크립트 속성 rb.smAutoArm = 1 을 넣으면 배포판이 이 코드일 때 한 번 켠다(끄면 다시 켜지 않음)
  try { if (P.getProperty('rb.smAutoArm') !== '0' && !P.getProperty('rb.smAutoOn') && deployedBuildOk_()) { P.setProperty('rb.smAutoOn', new Date().toISOString()); P.setProperty('SB_SAMPLE_FIRST', '1'); RB_SBS = null; } } catch (eA) { /* 넘어간다 */ }
  try { sampleRepDrainLocked_(); } catch (e) { try { console.log('샘플 탭 시트 맞추기 실패: ' + e.message); } catch (e2) { /* 다음 1분에 */ } }
  try {
    var mir = str_(P.getProperty(RB_SM_MIRROR));
    if (sampleSbFirstOn_()) {
      // 트리거는 마지막으로 올린 코드(HEAD)로 돈다 — 배포판과 같은 코드일 때만 사본을 만든다(사본 판 = 배포판 판)
      if ((P.getProperty(RB_SM_DIRTY) || !mir || !mirrorBuildOk_(mir.split(' ')[2])) && deployedBuildOk_()) console.log('샘플 탭 전체 맞추기 ' + sampleSbFullSync_());
    } else if (mir) P.deleteProperty(RB_SM_MIRROR);
  } catch (eS) { try { console.log('샘플 탭 전체 맞추기 실패: ' + eS.message); } catch (eS2) { /* 다음 1분에 */ } }
}

/** 상태(설정 화면 · 점검) */
function sampleVirtualStatus_() {
  var P = PropertiesService.getScriptProperties(), keys = sampleRepKeys_(), g = {};
  keys.forEach(function (k) { g[k.split('.').slice(0, 4).join('.')] = 1; });
  return { on: sampleSbFirstOn_(), pending: Object.keys(g).length, dirty: str_(P.getProperty(RB_SM_DIRTY)), mirror: str_(P.getProperty(RB_SM_MIRROR)), err: str_(P.getProperty('rb.srErr')),
    autoArm: str_(P.getProperty('rb.smAutoArm')), autoOn: str_(P.getProperty('rb.smAutoOn')) };
}
/** 화면(관리자): 샘플 저장을 Supabase 먼저로 켜기 · 끄기. 켜면 바로 전체 맞추기 */
function apiSbSampleFirst(on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties(), msg = '';
  if (on) { P.setProperty('SB_SAMPLE_FIRST', '1'); RB_SBS = null; try { msg = sampleSbFullSync_(); } catch (e) { msg = '전체 맞추기 실패(1분 작업이 다시): ' + e.message; } }
  else { P.deleteProperty('SB_SAMPLE_FIRST'); P.deleteProperty(RB_SM_MIRROR); RB_SBS = null; }
  var st = sampleVirtualStatus_(); st.msg = msg; return st;
}
