/**
 * ============================================================
 * 작은 기록 탭 — Supabase 먼저 저장(2026-11-03 · '가상 탭' 공통 틀 · 마감 CloseShim.js 를 탭 이름으로 일반화)
 * ------------------------------------------------------------
 * 화면 버튼 저장이 시트에 바로 쓰던 작은 탭들: 이슈(_실행판_이슈) · 품질 이력(_실행판_품질) · 품목 링크(_실행판_품목링크).
 * 저장마다 탭 열기 · 머리글 · 마지막 행 · 행 늘리기 · 쓰기 · 전체 다시 읽기(응답 목록)로 시트 호출이 6~10번 들었다.
 * 탭마다 스크립트 속성 플래그(SB_ISSUE_FIRST · SB_QUAL_FIRST · SB_BLINK_FIRST)가 '1' 이면 tabVirtual_(탭, fn):
 *  ① 잠금을 잡고 Supabase sheet_rows(tab = 그 탭)를 통째로 읽어 메모리 시트(TabShim_ — SampleShim_ 을 그대로 씀)에 행 번호대로 놓는다.
 *  ② 예전 저장 코드(…0_)를 그대로 돌린다 — sheet_(탭) · tab_(탭) · tvHook_(탭) 이 흉내 시트를 준다. 안쪽 잠금은 tvLock_()(아무것도 안 하는 잠금).
 *     저장 뒤 응답 목록(apiIssueList · apiQualityAll · bomLinksOf_)도 흉내 시트에서 읽어 캐시에 담는다(실제 시트를 읽지 않음).
 *  ③ 끝나면 Supabase 와 달라진 행만 올리고(지운 줄로 밀린 행 포함 · 빈 행은 지움), '시트 맞추기' 일을 대기열(rb.tv.<탭키>.*)에 넣는다.
 *     맞추기는 열쇠(이슈 · 품질 = A칸 ID, 품목 링크 = 품목코드 + 주소)로 한다: 지운 열쇠 → 그 줄 지움 · 고친 열쇠 → 바뀐 칸만(쓴 값 그대로 —
 *     글자 앞 ' 포함, 그래서 '02035' · '10/15' 같은 글자가 그대로) · 새 줄 → 맨 아래(예전과 같게 한 번에 쓰기).
 *  ④ 1분 작업(journalDrain → tvLaterDrain_)이 잠금 안에서 실제 탭에 한다. 먼저 열쇠 칸을 한 번 읽어 Supabase 사본과 줄 순서가 같은지 본다 —
 *     다르면(사람이 정렬 · 줄 끼움) 그래도 열쇠로 쓰고 'rb.<탭키>dirty' → 전체 맞추기(Supabase 행 번호를 다시).
 *  · 그 탭을 읽는 다른 길(캐시가 빈 목록 읽기 · 주간 보고 · 10분 전체 사본)은 sheet_ · tvHook_ · sbSyncTab_ 에서 대기열부터 비운다.
 *  · 사람이 탭을 고침(편집 트리거) · 예전 길로 씀 · Supabase 올리기 실패 → 'rb.<탭키>dirty' → 1분 작업이 시트 → Supabase 전체 맞추기를 마칠 때까지 예전 길.
 *  · 가상 저장 중 Supabase 쓰기가 실패하면 대기열(앞서 밀린 것 + 이번 것)을 그 자리에서 실제 시트에 쓴다(저장은 실패하지 않는다).
 * 켜기: [설정] → apiSbTabFirst('is' | 'ql' | 'lk', true)(바로 전체 맞추기) 또는 스크립트 속성 플래그 = 1(1분 작업이 전체 맞추기를 한 뒤부터).
 *       1분 작업이 탭마다 한 번 저절로 켠다(rb.<탭키>AutoArm 이 '0' 이 아니고 배포판이 이 코드일 때 · 마감 rb.clAutoArm 과 같은 틀).
 * 끄기: 플래그를 지운다(이미 저절로 켰으면 rb.<탭키>AutoOn 이 남아 다시 켜지 않는다 · 남은 맞추기는 1분 작업 · 다음 읽기가 끝낸다).
 * 뺀 탭(이유는 harness/rest_inventory.md): 설정 · 품목 DB(다른 길이 바로 읽음) · 일일보고(하루 한 번 · 큰 글 칸) · BOM 수식 탭 등.
 * ============================================================
 */
var RB_TVX = null;                 // 지금 가상 저장 중인 탭 { d, sh, snap, ids0, h0, state: 'tx' | 'post' }
var RB_TVS = {};                   // 탭키마다 한 실행 상태 { on, none, busy, dirtyDone, lastAt }

/** 탭 목록(처음 부를 때 만든다 — 탭 이름 변수는 다른 파일에 있다) */
var RB_TV_DEFS = null;
function tvDefs_() {
  if (RB_TV_DEFS) return RB_TV_DEFS;
  RB_TV_DEFS = {
    is: { k: 'is', label: '이슈', tab: RB_ISS_TAB, head: RB_ISS_HEAD, flag: 'SB_ISSUE_FIRST', key: [1], drop: function () { issDrop_(); } },
    ql: { k: 'ql', label: '품질', tab: RB_QUAL.TAB, head: RB_QUAL.HEAD, flag: 'SB_QUAL_FIRST', key: [1], drop: function () { cacheDrop_(RB_QUAL.CACHE); } },
    lk: { k: 'lk', label: '품목 링크', tab: RB_BLINK.TAB, head: RB_BLINK.HEAD, flag: 'SB_BLINK_FIRST', key: [1, 3], drop: function () { bomLinksDrop_(); } }
  };
  // f480: 진행 기록(발주 · 샘플) — 건ID(1열)로 찾는다. 1분 작업(장부 옮기기)이 Supabase 에 먼저 쓰고 시트는 맞추기로
  RB_TV_DEFS.pg = { k: 'pg', label: '진행 기록', tab: RB.T_PROGRESS, head: RB.PROGRESS_HEAD, flag: 'SB_PG_FIRST', noAuto: true, key: [1], drop: function () { try { cacheDrop_('prog:v2:po'); } catch (e) { /* 넘어간다 */ } } };
  RB_TV_DEFS.sp = { k: 'sp', label: '샘플 진행 기록', tab: RB.T_SPROGRESS, head: RB.PROGRESS_HEAD, flag: 'SB_SP_FIRST', noAuto: true, key: [1], drop: function () { try { cacheDrop_('prog:v2:sample'); } catch (e) { /* 넘어간다 */ } } };
  // f466: 발주 DB(_실행판_발주) — 머리글 · 실행판ID 열은 전체 맞추기가 실제 시트에서 읽어 rb.pdHead 에 둔다(없으면 가상 저장 안 함)
  var ph = null; try { ph = JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.pdHead') || 'null'); } catch (ePh) { ph = null; }
  RB_TV_DEFS.pd = { k: 'pd', label: '발주 DB', tab: RB.STATUS_TAB, head: ph && ph.head ? ph.head : null, hr: ph ? ph.hr : 1, flag: 'SB_PODB_FIRST', noAuto: true,
    key: [ph && ph.idc >= 0 ? ph.idc + 1 : 1], nameCol: ph && ph.name >= 0 ? ph.name : -1, amt: ph ? ph.amt : -1, qty: ph ? ph.qty : -1, price: ph ? ph.price : -1, ok: !!(ph && ph.head && ph.idc >= 0),
    drop: function () { try { cacheDrop_(rowsCacheKey_('po')); } catch (eDp) { /* 넘어간다 */ } } };
  return RB_TV_DEFS;
}
/** 탭 이름 → 탭키(가상 저장 대상이 아니면 '') */
function tvTabOf_(name) {
  var D = tvDefs_();
  for (var k in D) if (D[k].tab === name) return k;
  return '';
}
function tvSt_(k) { return RB_TVS[k] || (RB_TVS[k] = { on: null, none: false, busy: false, dirtyDone: false, lastAt: 0 }); }
function tvP_(k, what) { return { rep: 'rb.tv.' + k + '.', dirty: 'rb.' + k + 'dirty', mirror: 'rb.' + k + 'mirror', err: 'rb.' + k + 'Err', arm: 'rb.' + k + 'AutoArm', armOn: 'rb.' + k + 'AutoOn' }[what]; }

function tvOn_(k) {
  var s = tvSt_(k);
  if (s.on === null) {
    try { s.on = str_(PropertiesService.getScriptProperties().getProperty(tvDefs_()[k].flag)) === '1' && !!sbKey_(); } catch (e) { s.on = false; }
    if (k === 'pd' && s.on && !tvDefs_().pd.head) s.on = 'nohead';      // f466: 머리글을 아직 모름 — 전체 맞추기만(가상 저장은 머리글을 안 뒤)
  }
  return s.on;
}
function tvDirty_(k, why) {
  var s = tvSt_(k);
  if (s.dirtyDone) return;
  try { PropertiesService.getScriptProperties().setProperty(tvP_(k, 'dirty'), new Date().toISOString() + ' ' + str_(why).slice(0, 80)); s.dirtyDone = true; } catch (e) { /* 넘어간다 */ }
  if (k === 'pd') { try { if (typeof pdConfPublish_ === 'function') pdConfPublish_(true); } catch (eG) { /* 1분 작업이 다시 */ } }      // f491: 시트가 앞서면 직접 저장(rb_od_state · rb_po_cancel)을 바로 막는다
  if (k === 'pg' || k === 'sp') { try { if (typeof pgConfPublish_ === 'function') pgConfPublish_(true); } catch (eG2) { /* 1분 작업이 다시 */ } }      // f493: 진행 기록 직접 저장(rb_pg_save)도 바로 막는다
}
function tvRepKeys_(k) {
  var pre = tvP_(k, 'rep');
  try { return PropertiesService.getScriptProperties().getKeys().filter(function (x) { return x.indexOf(pre) === 0; }).sort(); } catch (e) { return []; }
}
function tvInTx_(k) { return !!(RB_TVX && RB_TVX.state === 'tx' && (!k || RB_TVX.d.k === k)); }
/** 저장 코드의 잠금: 가상 저장 중이면(이 실행이 이미 쥠) 아무것도 안 하는 잠금, 아니면 예전 그대로 */
function tvLock_() {
  if (tvInTx_()) return { tryLock: function () { return true; }, waitLock: function () { }, releaseLock: function () { }, hasLock: function () { return true; } };
  return LockService.getScriptLock();
}
/**
 * sheet_(탭) · tvHook_ 이 부른다: 그 탭 가상 저장 중이면 흉내 시트. 아니면 남은 시트 맞추기부터(옛 탭을 읽거나 그 위에 쓰지 않게) · null.
 */
function tvSheetHook_(name) {
  var k = tvTabOf_(name);
  if (!k) return null;
  if (tvInTx_(k)) return RB_TVX.sh;
  // f479: 발주 DB 도 Supabase 에서 읽는다
  if (RB_READ_SB && tvOn_(k) === true) { var rsT = readShim_('tv' + k, function () { return tvVirtualLoad_(tvDefs_()[k]); }); if (rsT) return rsT; }      // f465
  if (tvSt_(k).busy) return null;
  tvRepEnsure_(k);
  if ((k === 'pg' || k === 'sp') && tvOn_(k) === true && typeof pgxEnsure_ === 'function') pgxEnsure_();      // f493: 진행 기록 직접 저장(SQL)이 사본에만 쓴 줄을 먼저 시트에 — 시트를 읽어 줄째로 다시 쓰는 길이 옛 줄로 덮지 않게
  if ((k === 'pd' || k === 'pg' || k === 'sp') && tvOn_(k) === true && typeof Proxy !== 'undefined') return tvPdWatch_(k);      // f480: 진행 기록도      // f466: 발주 DB 를 가상 저장 밖에서 바로 쓰면 '시트 앞섬'(다음 전체 맞추기까지 가상 저장 안 함)
  return null;
}
/** f466: 실제 발주 DB 시트 — 쓰기 · 줄 넣기/지우기를 하면 Supabase 사본을 믿지 않게 표시한다(읽기는 그대로) */
var RB_PD_WATCH = {};
function tvPdWatch_(k) {
  k = k || 'pd';
  var real = ss_().getSheetByName(tvDefs_()[k].tab);
  if (!real) return null;
  if (RB_PD_WATCH[k] && RB_PD_WATCH[k].real === real) return RB_PD_WATCH[k].w;
  var mark = function (why) { try { tvDirty_(k, tvDefs_()[k].label + ' 시트에 바로 씀 — ' + why); } catch (e) { /* 넘어간다 */ } };
  var WR = /^(set|clear|insert|delete|copyTo|moveTo|sort|appendRow|merge|breakApart|autoFill|randomize|trimWhitespace|removeDuplicates)/;
  var wrapRange = function (rg) {
    return new Proxy(rg, { get: function (t, p) {
      if (p === '__pdReal') return t;
      var v = t[p];
      if (typeof v !== 'function') return v;
      return function () { if (WR.test(String(p))) mark(String(p)); var r = podbCall_(t, p, podbUnwrap_(arguments)); return r === t ? wrapRange(t) : r; };
    } });
  };
  var w = new Proxy(real, { get: function (t, p) {
    if (p === '__pdReal') return real;
    var v = t[p];
    if (typeof v !== 'function') return v;
    return function () {
      if (WR.test(String(p)) || p === 'getRangeList') mark(String(p));
      var r = podbCall_(t, p, podbUnwrap_(arguments));
      if (r === t) return w;
      if (r && /^get(Range|DataRange|ActiveRange)$/.test(String(p))) return wrapRange(r);
      return r;
    };
  } });
  RB_PD_WATCH[k] = { real: real, w: w };
  return w;
}
/** 탭을 sheet_ 밖에서(ss_().getSheetByName) 읽는 곳이 먼저 부른다 — 흉내 시트면 그것, 아니면 null(맞추기는 해 둠) */
function tvHook_(name) { return tvSheetHook_(name); }
function tvRepEnsure_(k) {
  var s = tvSt_(k);
  if (s.busy || tvInTx_(k)) return;
  var held = bomHoldsLock_();
  if (held && s.none && s.none === RB_LOCK_OBJ) return;
  if (tvRepKeys_(k).length) {
    if (held) tvRepDrain_(k);
    else {
      var l = LockService.getScriptLock();
      if (!repTryLock_(l, tvDefs_()[k].label)) return;
      var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
      try { tvRepDrain_(k); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
    }
  }
  if (held) s.none = RB_LOCK_OBJ || false;
}
/** 예전 길로 실제 탭에 썼다 — 켜져 있으면 dirty, 꺼져 있으면 사본 표시를 지운다. 흉내 시트면 아무것도 안 한다 */
function tvRealWroteAll_(k, sh, why) {
  if (!k || (sh && sh.tvShim)) return;
  try {
    if (tvOn_(k)) tvDirty_(k, why || tvDefs_()[k].label + ' 탭 시트에 바로 씀');
    else { var P = PropertiesService.getScriptProperties(), m = tvP_(k, 'mirror'); if (P.getProperty(m)) P.deleteProperty(m); }
  } catch (e) { /* 넘어간다 */ }
}
/** 한 행의 열쇠(보이는 값) */
function tvKey_(d, v) { return d.key.map(function (c) { return str_(v[c - 1]); }).join('\u0001'); }
function tvKeyOk_(d, key) { return key.split('\u0001').every(function (x) { return x !== ''; }); }

/* ---------- 흉내 탭: SampleShim_ 을 그대로 쓰고 이름 · 줄 지우기(열쇠를 적음)만 바꾼다 ---------- */
function TabShim_(d, rows, nc) {
  // f207: 파일 읽는 순서가 SampleShim.js 보다 앞이면 아래 Object.create 가 옛 SampleShim_ 원형을 잡아 _row 가 없었다(실제: 'self._row is not a function' → 마감 Supabase 끔) — 만들 때 원형을 다시 잇는다
  if (Object.getPrototypeOf(TabShim_.prototype) !== SampleShim_.prototype) Object.setPrototypeOf(TabShim_.prototype, SampleShim_.prototype);
  SampleShim_.call(this, rows, nc, -5);
  this.smShim = false; this.tvShim = true; this.tvd = d;
  this.R.forEach(function (o) { o.v0 = o.v.slice(); });              // 불러온 때 값(맞추기는 바뀐 칸만 쓴다 · 있던 줄 표시)
}
TabShim_.prototype = Object.create(SampleShim_.prototype);
TabShim_.prototype.constructor = TabShim_;
TabShim_.prototype.getName = function () { return this.tvd.tab; };
TabShim_.prototype.getSheetName = TabShim_.prototype.getName;
TabShim_.prototype._w = function () { if (this.ro) throw new Error(this.tvd.label + ' 가상 저장이 이미 끝났습니다(내부 순서 오류) — 다시 저장해 주세요.'); };
TabShim_.prototype.deleteRows = function (r, n) {
  this._w();
  n = n || 1;
  if (!(r >= 1) || !(n >= 1)) throw new Error('흉내 ' + this.tvd.label + ' 탭: 지울 줄이 올바르지 않습니다(' + r + ',' + n + ')');
  for (var i = 0; i < n; i++) {
    var o = this.R[r - 1 + i];
    if (o && o.v0) this.ops.push(tvKey_(this.tvd, o.v0));          // 있던 줄만(이번에 붙였다 지운 줄은 시트에 없다)
  }
  if (r <= this.R.length) this.R.splice(r - 1, n);
  this.mr = Math.max(0, this.getMaxRows() - n);
};
TabShim_.prototype.deleteRow = function (r) { return this.deleteRows(r, 1); };
TabShim_.prototype.insertColumnsAfter = function () { return this; };

/* ---------- 가상 저장 껍데기 ---------- */

/**
 * 탭에 쓰는 화면 함수를 감싼다. 꺼져 있으면 fn() 그대로. 켜져 있으면 잠금을 잡고 흉내 시트로 fn 을 돌린다.
 * 못 쓰면(사본 없음 · 시트 앞섬 · Supabase 읽기 실패) 잠금을 놓고 예전 길 + 결과 timing.sbv = '끔: 사유'.
 */
function tabVirtual_(k, fn) {
  var d = tvDefs_()[k];
  RB_TV_LAST = '';
  if (RB_TVX || (typeof RB_BV !== 'undefined' && RB_BV) || (typeof RB_SV !== 'undefined' && RB_SV) || (typeof RB_CV !== 'undefined' && RB_CV) || !tvOn_(k)) {
    var r0 = fn();
    if (!tvInTx_(k)) tvRealWroteAll_(k, null);
    return r0;
  }
  requireEditor_();
  var T = {}, t0 = Date.now(), lock = LockService.getScriptLock(), prev = RB_LOCK_OBJ;
  waitLock_(lock, 40000);
  T['잠금'] = Date.now() - t0;
  var tR = Date.now(), sv;
  try { sv = tvVirtualLoad_(d); } catch (eL) { sv = { off: 'Supabase 읽기 실패: ' + String(eL && eL.message || eL).slice(0, 200) }; }
  T['Supabase읽기'] = Date.now() - tR;
  if (!sv.sh) {
    try { console.log(d.label + ' 가상 저장 안 함 — ' + sv.off); } catch (eC) { /* 넘어간다 */ }
    lock.releaseLock(); RB_LOCK_OBJ = prev;
    var r1;
    try { r1 = fn(); }
    finally { if (!sv.keep) tvDirty_(k, '예전 길로 시트에 씀 — ' + sv.off); RB_TV_LAST = '끔: ' + sv.off; }
    try { if (r1 && typeof r1 === 'object' && !Array.isArray(r1)) { r1.timing = r1.timing || {}; r1.timing.sbv = '끔: ' + sv.off; } } catch (eT) { /* 넘어간다 */ }
    return r1;
  }
  sv.d = d; sv.state = 'tx'; RB_TVX = sv;
  var outer = deferVer_();
  var res, err = null, cm = null, cerr = null, tF = Date.now();
  try { res = fn(); } catch (e) { err = e; }
  T['가상안'] = Date.now() - tF;
  var tC = Date.now();
  try { cm = tvVirtualCommit_(sv); } catch (eC2) { cerr = eC2; }
  finally {
    sv.state = 'post'; sv.sh.ro = true; RB_TVX = null;
    T['Supabase쓰기'] = Date.now() - tC;
    try { endVer_(outer); } catch (eV) { /* 넘어간다 */ }
    try { lock.releaseLock(); } catch (eR) { /* 넘어간다 */ }
    RB_LOCK_OBJ = prev;
  }
  if (cerr || err) { try { d.drop(); } catch (eD) { /* 넘어간다 */ } }      // 흉내 시트로 담은 목록 캐시를 믿지 않는다
  // 2026-11-23: fn 이 이미 돈 뒤의 오류는 표시해 둔다 — pdVirtual_ 가 예전 길로 fn 을 한 번 더 돌려 이력 · 입고 줄이 두 번 들어가지 않게
  var tagRan = function (x) { try { if (x && typeof x === 'object') x.rbTvRan = true; } catch (eTg) { /* 넘어간다 */ } return x; };
  if (cerr) throw tagRan(cerr);
  if (err) throw tagRan(err);
  RB_TV_LAST = '켬 · 읽기 ' + sv.ms + 'ms · ' + (cm ? cm.msg : '');
  try {
    if (res && typeof res === 'object' && !Array.isArray(res)) {        // 배열(이슈 목록)은 칸을 더하지 않는다(화면이 그대로 그린다)
      res.timing = res.timing || {};
      Object.keys(T).forEach(function (x) { res.timing[x] = T[x]; });
      res.timing.sbv = RB_TV_LAST;
    }
  } catch (eT2) { /* 넘어간다 */ }
  return res;
}
var RB_TV_LAST = '';               // 마지막 가상 저장 결과(점검 · 하네스 — 배열 응답은 timing 을 못 단다)

/** Supabase 에서 흉내 탭을 만든다(잠금 안). 못 쓰면 { off, keep } */
function tvVirtualLoad_(d) {
  var P = PropertiesService.getScriptProperties(), k = d.k;
  var dt = P.getProperty(tvP_(k, 'dirty'));
  if (dt) return { off: d.label + ' 탭 시트가 Supabase 보다 앞섬(' + dt.slice(0, 19) + ' ' + dt.slice(25, 60) + ')', keep: true };
  var mir = str_(P.getProperty(tvP_(k, 'mirror')));
  if (!mir) return { off: d.label + ' 탭 Supabase 사본 없음(전체 맞추기 전)', keep: true };
  if (!mirrorBuildOk_(mir.split(' ')[2])) return { off: d.label + ' 탭 사본이 다른 판(' + (mir.split(' ')[2] || '-') + ')에서 만들어짐 — 1분 작업이 다시 맞춘 뒤', keep: true };
  var t0 = Date.now();
  var rows = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&order=row.asc');
  if (!rows.length) return { off: 'Supabase 에 ' + d.label + ' 탭 줄 없음' };
  var nc = d.head.length, seen = {}, bad = '';
  rows.forEach(function (x) { var r = Number(x.row); if (seen[r]) bad = '행 번호 겹침 ' + r; seen[r] = 1; if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  if (bad) return { off: bad };
  var sh = new TabShim_(d, rows, nc);
  if (!d.head) return { off: d.label + ' 머리글을 아직 모름(전체 맞추기 전)', keep: true };
  var hri = (d.hr || 1) - 1;
  var h = sh.R.length > hri ? sh.R[hri].v.slice(0, d.head.length).map(function (x) { return String(x == null ? '' : x).trim(); }) : [];
  if (h.join('|') !== d.head.map(function (x) { return String(x == null ? '' : x).trim(); }).join('|')) return { off: 'Supabase ' + d.label + ' 탭 머리글이 예상과 다름' };
  var snap = {}, rawS = {};
  rows.forEach(function (x) { rawS[Number(x.row)] = x.cells; var c = lnCells_((x.cells || []).map(lnDec_), nc); if (c) snap[Number(x.row)] = JSON.stringify(c); });      // f491: rawS = 읽은 그대로(끝맺기 '그사이 바뀌었나' 비교)
  var ids0 = {};
  sh.R.forEach(function (o, i) { if (i >= (d.hr || 1)) { var key = tvKey_(d, o.v); if (tvKeyOk_(d, key)) ids0[key] = 1; } });
  return { sh: sh, snap: snap, raw: rawS, ids0: ids0, n: rows.length, ms: Date.now() - t0, h0: sampleSidHash_(sh.R.map(function (o) { return tvKey_(d, o.v); })) };
}

/**
 * f503(sf2): 끝맺기 3-way — base = 불러온 때 줄(sv.raw) · cur = 지금 Supabase 줄 · mine = 내가 만든 줄(ups).
 *  내가 안 바꾼 칸 → 지금 값 · 그쪽이 안 바꾼(또는 같은 값) 칸 → 내 값 · 둘 다 다르게 바꾼 칸 → 최종수정/수정자 칸이면 내 값,
 *  JSON 객체 칸이면 열쇠 단위로 합침(같은 열쇠를 둘 다 다르게 → 충돌) · 그 밖 → 충돌. 지울 줄 · 새 줄이 그사이 바뀌었으면 충돌.
 *  반환 { ups(합친 줄), chk(지금 값 — 다시 보낼 비교값), put{열쇠:{칸:값}}(시트에 합친 값으로 쓸 칸), conflicts[] }
 */
var RB_TV_MERGED = 0;
function tvJsonMerge3_(b, c, m) {
  var P = function (x) { if (typeof x !== 'string' || x.charAt(0) !== '{') return x === '' || x == null ? {} : undefined; try { var o = JSON.parse(x); return o && typeof o === 'object' && !Array.isArray(o) ? o : undefined; } catch (e) { return undefined; } };
  var B = P(b), C = P(c), M = P(m);
  if (!B || !C || !M) return undefined;
  var out = {}, bad = false, ks = {};
  [B, C, M].forEach(function (o) { Object.keys(o).forEach(function (q) { ks[q] = 1; }); });
  Object.keys(ks).forEach(function (q) {
    var jb = JSON.stringify(B[q]), jc = JSON.stringify(C[q]), jm = JSON.stringify(M[q]), v;
    if (jm === jb) v = C[q]; else if (jc === jb || jc === jm) v = M[q]; else { bad = true; return; }
    if (v !== undefined) out[q] = v;
  });
  return bad ? undefined : JSON.stringify(out);
}
function tvMerge3_(d, sv, ups, dels, nc) {
  var rows = ups.map(function (u) { return u.row; }).concat(dels), cur = {};
  for (var i = 0; i < rows.length; i += 100) {
    (sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(d.tab) + '&row=in.(' + rows.slice(i, i + 100).join(',') + ')') || []).forEach(function (x) { cur[Number(x.row)] = x.cells; });
  }
  var lastW = {}; (d.head || []).forEach(function (h, j) { if (/최종\s*수정|수정\s*일시|수정자|업데이트/.test(String(h))) lastW[j] = 1; });
  var J = function (x) { return JSON.stringify(x === undefined ? null : x); };
  var dec = function (raw) { return raw ? lnCells_(raw.map(lnDec_), nc) : null; };
  var out = { ups: [], chk: {}, put: {}, conflicts: [] };
  dels.forEach(function (r) { var c = cur[r] || null; out.chk[r] = c; if (J(dec(sv.raw[r] || null)) !== J(dec(c))) out.conflicts.push(r + '행(지울 줄)'); });
  ups.forEach(function (u) {
    var bRaw = sv.raw[u.row] || null, cRaw = cur[u.row] || null;
    out.chk[u.row] = cRaw;
    var B = dec(bRaw), C = dec(cRaw), M = u.cells;
    if (J(B) === J(C)) { out.ups.push(u); return; }
    if (!B || !C) { out.conflicts.push(u.row + '행(새 줄 자리)'); return; }
    var n = Math.max(B.length, C.length, M.length), cells = [], key = tvKey_(d, B.map(function (x) { return lnDec_(x); }));
    for (var j = 0; j < n; j++) {
      var b = j < B.length ? B[j] : null, c = j < C.length ? C[j] : null, m = j < M.length ? M[j] : null;
      if (J(m) === J(b)) { cells.push(c); continue; }
      if (J(c) === J(b) || J(c) === J(m)) { cells.push(m); continue; }
      if (lastW[j]) { cells.push(m); continue; }
      var mj = tvJsonMerge3_(b, c, m);
      if (mj !== undefined) { cells.push(mj); var p = out.put[key] || (out.put[key] = {}); p[j + 1] = mj; continue; }
      out.conflicts.push(u.row + '행 ' + str_((d.head || [])[j] || (j + 1)));
      cells.push(m);
    }
    out.ups.push({ tab: u.tab, row: u.row, cells: cells, synced_at: u.synced_at });
  });
  return out;
}

/**
 * 끝맺기(잠금 안): ① Supabase — 행마다 불러온 때와 다른 행을 올리고 빈 행은 지운다
 * ② 시트 맞추기 일 — { del: [열쇠…](지운 순서), put: { 열쇠: { 칸: 쓴 값 } }(바뀐 칸만), add: [[쓴 값…]](새 줄 · 위에서부터) }
 */
function tvVirtualCommit_(sv) {
  var d = sv.d, k = d.k, t0 = Date.now(), sh = sv.sh, now = new Date().toISOString(), ups = [], dels = [], nc = sh.nc, st = tvSt_(k);
  var qAt = 0, pre = tvP_(k, 'rep');
  tvRepKeys_(k).forEach(function (x) { var a = Number(x.slice(pre.length).split('.')[0]); if (a > qAt) qAt = a; });
  st.lastAt = Math.max(Date.now(), st.lastAt + 1, qAt + 1);
  var job = { k: k, at: st.lastAt, h0: sv.h0, del: sh.ops.slice(), put: {}, add: [] };
  if (k === 'pd' && d.amt >= 0 && d.qty >= 0 && d.price >= 0) sh.R.forEach(function (o) {      // f466: 발주금액(시트는 수식) — Supabase 사본은 값으로 맞춘다(시트에는 쓰지 않음)
    if (!o.d) return;
    var q = o.v[d.qty], pr = o.v[d.price];
    o.v[d.amt] = (q === '' || q == null || pr === '' || pr == null || isNaN(Number(q)) || isNaN(Number(pr))) ? '' : Number(q) * Number(pr);
  });
  var maxR = Math.max(sh.R.length, Object.keys(sv.snap).reduce(function (a, r) { return Math.max(a, Number(r)); }, 0));
  for (var r = 1; r <= maxR; r++) {
    var o = sh.R[r - 1], cells = o ? lnCells_(o.v, nc) : null, was = sv.snap[r];
    if (cells ? JSON.stringify(cells) === was : !was) continue;
    if (cells) ups.push({ tab: d.tab, row: r, cells: cells, synced_at: now }); else dels.push(r);
  }
  var miss = 0;
  sh.R.forEach(function (o, i) {
    if (!o.d || !o.raw) return;
    if (o.v0) {
      // 있던 줄: 불러온 때와 보이는 값이 다른 칸만(쓴 값 그대로). 같은 값을 다시 쓰면 '02035' 같은 글자가 숫자로 바뀔 수 있다
      var key = tvKey_(d, o.v0), w = {}, any = false;
      o.raw.forEach(function (x, j) {
        if (x === undefined) return;
        if (JSON.stringify(sbCell_(o.v[j])) === JSON.stringify(sbCell_(j < o.v0.length ? o.v0[j] : ''))) return;
        w[j + 1] = lnRawEnc_(x); any = true;
      });
      if (!any) return;
      if (i < (d.hr || 1) || !tvKeyOk_(d, key) || !sv.ids0[key]) { miss++; return; }       // 머리글 · 열쇠 없는 줄(저장 길은 쓰지 않는다)
      var p = job.put[key] || (job.put[key] = {});
      Object.keys(w).forEach(function (c) { p[c] = w[c]; });
    } else if (i >= (d.hr || 1) && k === 'pd') {
      // f469: 발주 DB 새 줄 — 시트의 같은 줄 번호에 쓴 칸만(빈 값은 안 씀 — 빈 줄에 미리 걸린 수식 · 서식을 지우지 않게)
      var wa = {}, anyA = false;
      (o.raw || []).forEach(function (x, j) { if (x === undefined || x === '' || x === null) return; wa[j + 1] = lnRawEnc_(x); anyA = true; });
      if (anyA) (job.addAt || (job.addAt = [])).push({ r: i + 1, key: tvKey_(d, o.v), w: wa });
    } else if (i >= (d.hr || 1)) {
      var line = [], wd = d.head.length;
      o.raw.forEach(function (x, j) { if (x !== undefined && j + 1 > wd) wd = j + 1; });
      for (var j = 0; j < wd; j++) line.push(lnRawEnc_(o.raw[j] === undefined ? '' : o.raw[j]));
      job.add.push(line);
    } else miss++;
  });
  sv.state = 'post'; sh.ro = true;
  if (miss) tvDirty_(k, d.label + ' 가상 저장: 열쇠 없는 줄을 고침');
  var nPut = Object.keys(job.put).length + (job.addAt ? job.addAt.length : 0);
  if (!nPut && !job.add.length && !job.del.length && !ups.length && !dels.length) return { msg: '바뀐 행 없음' };
  var keys = [], sbErr = null;
  if (nPut || job.add.length || job.del.length) { try { keys = tvRepPut_(k, job); } catch (eQ) { sbErr = eQ; } }
  var chkOn = (k === 'pd' && typeof pdDirectMig_ === 'function' && pdDirectMig_()) || ((k === 'pg' || k === 'sp') && typeof pgDirectMig_ === 'function' && pgDirectMig_());      // f493: 진행 기록도
  if (!sbErr && chkOn) {
    // f491: 발주 DB 는 직접 저장(rb_od_state · rb_po_cancel)과 같은 잠금(rb_tab_pd) 안에서 · 읽어 둔 줄 그대로일 때만 올린다(그사이 직접 저장한 칸을 통째로 덮지 않게)
    try {
      var chk = {};
      ups.forEach(function (u) { chk[u.row] = (sv.raw && sv.raw[u.row]) || null; });
      dels.forEach(function (r0) { chk[r0] = (sv.raw && sv.raw[r0]) || null; });
      // f503(sf2): 그사이 직접 저장이 같은 줄을 바꿨으면(RB_ROW_TAKEN) — 바뀐 칸이 내 칸과 다르면 최신 줄 위에 내 칸만 얹어 다시(최대 3번).
      //   같은 칸을 둘 다 바꿨을 때만(진짜 충돌) 예전처럼 멈춘다. 최종수정 · 수정자 칸은 내 값 · JSON 칸(진행 · 메모 · 날짜)은 열쇠 단위로 합친다.
      var upsC = ups, mg = null;
      for (var tryM = 0; ; tryM++) {
        try {
          sbRpc_('rb_tab_commit', { p_tab: d.tab, p_kind: k, p_set: [], p_full: upsC.map(function (u) { return { row: u.row, cells: u.cells }; }), p_dels: dels, p_job: null, p_chk: sv.raw ? chk : null });
          break;
        } catch (eT) {
          if (!/RB_ROW_TAKEN/.test(String(eT && eT.message || eT)) || !sv.raw || tryM >= 3) throw eT;
          mg = tvMerge3_(d, sv, ups, dels, nc);
          if (mg.conflicts.length) { var eC3 = new Error('RB_ROW_TAKEN ' + mg.conflicts.slice(0, 3).join(', ')); eC3.rbConflict = mg.conflicts; throw eC3; }
          upsC = mg.ups; chk = mg.chk;
          if (Object.keys(mg.put).length) {      // 합친 칸은 시트에도 합친 값으로(시트 맞추기 일을 다시 넣는다)
            Object.keys(mg.put).forEach(function (key) { var p0 = job.put[key] || (job.put[key] = {}); Object.keys(mg.put[key]).forEach(function (c) { p0[c] = mg.put[key][c]; }); });
            keys.forEach(function (x) { try { PropertiesService.getScriptProperties().deleteProperty(x); } catch (eDk0) { /* 넘어간다 */ } });
            keys = tvRepPut_(k, job);
          }
          RB_TV_MERGED = (RB_TV_MERGED || 0) + 1;
        }
      }
      if (keys.length) { try { journalTriggerEnsure_(true); } catch (eJ0) { /* 10분 작업이 만든다 */ } }
      return { msg: 'Supabase 함수 ' + ups.length + '행 올림 · ' + dels.length + '행 지움 · 맞추기 대기(고침 ' + nPut + ' · 새 ' + job.add.length + ' · 지움 ' + job.del.length + ') · ' + (Date.now() - t0) + 'ms' };
    } catch (eR) {
      if (/RB_ROW_TAKEN/.test(String(eR && eR.message || eR))) {
        keys.forEach(function (x) { try { PropertiesService.getScriptProperties().deleteProperty(x); } catch (eDk) { /* 넘어간다 */ } });      // 시트에도 쓰지 않는다(쓰면 남의 칸을 덮음)
        var cfl = eR.rbConflict ? ' (같은 칸: ' + eR.rbConflict.slice(0, 3).join(', ') + ')' : '';      // f503(sf2): 무엇이 겹쳤는지
        if (k !== 'pd') throw new Error(d.label + ': 그사이 다른 사람이 같은 칸을 바꿨습니다' + cfl + ' — 덮어쓰지 않고 멈췄습니다. 잠시 뒤 다시 해 주세요.');      // f493: 할 일 길(pjDrainIn_)은 '잠시 뒤 다시'로 다시 넣고 · 화면 gsr 은 저절로 다시
        throw new Error('발주 DB: 그사이 다른 사람이 같은 칸을 바꿨습니다' + cfl + ' — 덮어쓰지 않고 멈췄습니다. 새로고침한 뒤 다시 해 주세요.');
      }
      sbErr = eR;
    }
  }
  if (!sbErr) {
    try {
      var Q = [];
      for (var i = 0; i < ups.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', ups.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var q = 0; q < dels.length; q += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(d.tab) + '&row=in.' + encodeURIComponent('(' + dels.slice(q, q + 100).join(',') + ')'), undefined, { Prefer: 'return=minimal' }]);
      sbFetchMany_(Q);
    } catch (eS) { sbErr = eS; }
  }
  if (sbErr) {
    try {
      tvRepDrain_(k, keys.length ? null : job);
      tvDirty_(k, d.label + ' Supabase 저장 실패 — 시트에 바로 씀');
      try { console.log(d.label + ' 가상 저장: Supabase 실패 → 시트에 바로 씀 ' + String(sbErr.message || sbErr).slice(0, 200)); } catch (eC) { /* 넘어간다 */ }
      return { msg: 'Supabase 실패 → 시트에 바로 씀(' + String(sbErr.message || sbErr).slice(0, 120) + ')', fell: true };
    } catch (eF) {
      throw new Error(d.label + '을(를) Supabase 에 올리지 못했고(' + String(sbErr.message || sbErr).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다 — ' + d.tab + ' 탭을 다시 확인해 주세요: ' + String(eF.message || eF).slice(0, 200));
    }
  }
  if (keys.length) { try { journalTriggerEnsure_(true); } catch (eJ) { /* 10분 작업이 만든다 */ } }
  return { msg: 'Supabase ' + ups.length + '행 올림 · ' + dels.length + '행 지움 · 맞추기 대기(고침 ' + nPut + ' · 새 ' + job.add.length + ' · 지움 ' + job.del.length + ') · ' + (Date.now() - t0) + 'ms' };
}

/* ---------- 시트 맞추기 대기열 ---------- */

function tvRepPut_(k, job) {
  var s = JSON.stringify(job), P = PropertiesService.getScriptProperties(), keys = [], rnd = ('00000' + Math.floor(Math.random() * 1e6)).slice(-6);
  var n = Math.max(1, Math.ceil(s.length / RB_SM_PART));
  if (n > 400) throw new Error(tvDefs_()[k].label + ' 맞추기 일이 너무 큽니다(' + s.length + '자).');
  var base = tvP_(k, 'rep') + job.at + '.' + rnd + '.';
  try {
    for (var i = 0; i < n; i++) {
      var key = base + ('00' + i).slice(-3) + '.' + ('00' + n).slice(-3);
      P.setProperty(key, s.slice(i * RB_SM_PART, (i + 1) * RB_SM_PART));
      keys.push(key);
    }
  } catch (e) {
    keys.forEach(function (x) { try { P.deleteProperty(x); } catch (e2) { /* 넘어간다 */ } });
    throw e;
  }
  tvSt_(k).none = false;
  return keys;
}
/** 대기열 이름 rb.tv.<탭키>.시각.무작위.조각.조각수 → 일 목록(sampleRepRead_ 와 같은 모양 · 앞붙이만 다름) */
function tvRepRead_(k, keys, all) {
  var tmp = {}, map = {}, pre = tvP_(k, 'rep');
  keys.forEach(function (x) { var k2 = RB_SM_REP + x.slice(pre.length); tmp[k2] = all[x]; map[k2] = x; });
  var rd = sampleRepRead_(Object.keys(tmp), tmp);
  return { jobs: rd.jobs, junk: rd.junk.map(function (x) { return map[x]; }) };
}
/**
 * 일들을 실제 탭에(잠금은 부르는 쪽). 열쇠 칸을 한 번 읽어 열쇠 → 행. 지우기가 있는 일 앞에서 모인 고침 · 새 줄을 먼저 쓴다(예전 순서 그대로).
 * 돌려줌 { miss: 열쇠를 못 찾은 고침 수, order: 줄 순서가 사본과 달랐는지 }
 */
function tvRepApply_(d, sh, jobs) {
  var lr = sh.getLastRow(), kc = Math.max.apply(null, d.key);
  var ids = lr ? sh.getRange(1, 1, lr, kc).getValues().map(function (x) { return tvKey_(d, x); }) : [];
  var out = { miss: 0, order: !!(jobs[0] && jobs[0].h0 && sampleSidHash_(ids) !== jobs[0].h0) };
  var uniq = d.k === 'pg' || d.k === 'sp';      // f484: 진행 기록은 건ID 가 한 줄 — 겹친 줄(11/14 점검 4건)이 있으면 마지막 줄(readProgress_ · 사본과 같은 줄)
  var find = function (id) { if (!tvKeyOk_(d, id)) return -1; var hit = -1; for (var i = 1; i < ids.length; i++) if (ids[i] === id) { hit = i + 1; if (!uniq) return hit; } return hit; };
  var lineKey = function (l) { return tvKey_(d, l.map(function (x) { return lnShown_(lnRawDec_(x)); })); };
  var M = {}, adds = [];
  var flush = function () {
    var rows = {};
    Object.keys(M).forEach(function (id) {
      var r = find(id);
      if (r < 0) { out.miss++; return; }
      rows[r] = { w: M[id] };
    });
    if (Object.keys(rows).length) sampleRepApply_(sh, rows);
    if (adds.length) {
      var r0 = sh.getLastRow() + 1, wd = adds.reduce(function (a, l) { return Math.max(a, l.length); }, 1);
      ensureRows_(sh, r0 + adds.length - 1);
      sh.getRange(r0, 1, adds.length, wd).setValues(adds.map(function (l) { var x = l.map(lnRawDec_); while (x.length < wd) x.push(''); return x; }));
      while (ids.length < r0 - 1) ids.push('');
      adds.forEach(function (l) { ids.push(lineKey(l)); });
    }
    M = {}; adds = [];
  };
  jobs.forEach(function (j) {
    if (j.del && j.del.length) {
      flush();
      j.del.forEach(function (id) { var r = find(id); if (r > 0) { sh.deleteRow(r); ids.splice(r - 1, 1); } });
    }
    Object.keys(j.put || {}).forEach(function (id) {
      var w = j.put[id], at = -1;
      for (var a = 0; a < adds.length; a++) if (lineKey(adds[a]) === id) at = a;
      if (at > -1) { Object.keys(w).forEach(function (c) { while (adds[at].length < Number(c)) adds[at].push(''); adds[at][Number(c) - 1] = w[c]; }); return; }     // 아직 안 쓴 새 줄을 고침
      var p = M[id] || (M[id] = {});
      Object.keys(w).forEach(function (c) { p[c] = w[c]; });
    });
    (j.add || []).forEach(function (l) {
      if (uniq) {      // f484: 이미 있는 건ID 를 다시 '새 줄'로 받으면(끊긴 1분 작업이 다시 옮김 · 다른 길이 먼저 씀) 줄을 늘리지 않고 그 줄을 고친다
        var key = lineKey(l);
        if (tvKeyOk_(d, key)) {
          for (var a = adds.length - 1; a >= 0; a--) if (lineKey(adds[a]) === key) { adds[a] = l.slice(); return; }
          if (find(key) > 0) { var p = M[key] || (M[key] = {}); l.forEach(function (x, i) { p[i + 1] = lnRawDec_(x); }); return; }
        }
      }
      adds.push(l.slice());
    });
    if (j.addAt && j.addAt.length) {      // f469: 발주 DB 새 줄(줄 번호 · 쓴 칸만)
      flush();
      var nameC = (d.nameCol || 0) + 1;
      j.addAt.forEach(function (x) {
        if (find(x.key) > 0) { var r0 = find(x.key); var w0 = {}; Object.keys(x.w).forEach(function (c) { w0[c] = x.w[c]; }); var rr = {}; rr[r0] = { w: w0 }; sampleRepApply_(sh, rr); return; }      // 이미 있는 줄(다시 옮김)
        var r = x.r;
        var busy = function (rw) { if (rw > sh.getMaxRows()) return false; var v = sh.getRange(rw, 1, 1, Math.max.apply(null, d.key.concat([nameC]))).getValues()[0]; return str_(v[d.key[0] - 1]) !== '' || (nameC > 0 && str_(v[nameC - 1]) !== ''); };
        while (busy(r)) r++;
        if (r !== x.r) out.miss++;
        var w = {};
        Object.keys(x.w).forEach(function (c) { var v = x.w[c]; if (r !== x.r && typeof v === 'string' && v.charAt(0) === '=') v = v.replace(new RegExp('([A-Z]+)' + x.r + '(?![0-9])', 'g'), '$1' + r); w[c] = v; });
        ensureRows_(sh, r);
        var rr2 = {}; rr2[r] = { w: w }; sampleRepApply_(sh, rr2);
        while (ids.length < r) ids.push('');
        ids[r - 1] = x.key;
      });
    }
  });
  flush();
  return out;
}
/** 대기열의 맞추기를 한 번에(잠금은 부르는 쪽). extra = 대기열에 못 넣은 이번 일. 실패하면 대기열은 그대로(rb.<탭키>Err) */
function tvRepDrain_(k, extra) {
  var d = tvDefs_()[k], st = tvSt_(k), P = PropertiesService.getScriptProperties(), keys = tvRepKeys_(k);
  if (!keys.length && !extra) return 0;
  var all = keys.length ? P.getProperties() : {}, t0 = Date.now();
  var rd = tvRepRead_(k, keys, all), jobs = rd.jobs;
  if (extra) jobs.push(extra);
  st.busy = true;
  var how = '';
  try {
    if (jobs.length) {
      var sh = ss_().getSheetByName(d.tab);
      if (!sh) throw new Error(d.label + ' 탭이 없습니다.');
      var r = tvRepApply_(d, sh, jobs);
      if (r.order || r.miss) {
        how = (r.order ? ' · 줄 순서가 사본과 달라 열쇠로 씀' : '') + (r.miss ? ' · 열쇠를 못 찾은 줄 ' + r.miss : '');
        tvDirty_(k, d.label + ' 탭 줄 순서가 Supabase 사본과 다름' + (r.miss ? '(열쇠 못 찾음 ' + r.miss + ')' : ''));
      }
      SpreadsheetApp.flush();
    }
    keys.forEach(function (x) { P.deleteProperty(x); });
    try { P.deleteProperty(tvP_(k, 'err')); } catch (eD) { /* 넘어간다 */ }
  } catch (e) {
    try { P.setProperty(tvP_(k, 'err'), new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 400)); } catch (e2) { /* 넘어간다 */ }
    throw new Error(d.label + ' 시트를 Supabase 에 맞추지 못했습니다: ' + String(e && e.message || e));
  } finally { st.busy = false; }
  try { console.log(d.label + ' 탭 시트 맞추기 ' + jobs.length + '건' + how + ' · ' + (Date.now() - t0) + 'ms'); } catch (eC) { /* 넘어간다 */ }
  return jobs.length;
}
function tvRepDrainLocked_(k) {
  if (!tvRepKeys_(k).length) return 0;
  var l = LockService.getScriptLock();
  if (!bgTryLock_(l, 60000)) return 0;
  lockWhoMark_(tvDefs_()[k].label + ' 탭 시트 맞추기(1분 작업)');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return tvRepDrain_(k); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}

/* ---------- 전체 맞추기(시트 → Supabase) ---------- */

function tvSbFullSync_(k) {
  var d = tvDefs_()[k], st = tvSt_(k), held = bomHoldsLock_(), lk = null;
  if (!held) { lk = LockService.getScriptLock(); if (!bgTryLock_(lk, 30000, 'tvSbFullSync_')) return '잠금을 못 잡아 다음에'; }
  var prev = RB_LOCK_OBJ; if (lk) RB_LOCK_OBJ = lk;
  try {
    var P = PropertiesService.getScriptProperties(), dk = tvP_(k, 'dirty'), dirty0 = P.getProperty(dk), t0 = Date.now(), now = new Date().toISOString();
    if (tvRepKeys_(k).length) tvRepDrain_(k);
    var jobLeft = function () { if (!(k === 'is' || k === 'ql' || k === 'lk')) return false; try { return (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.' + k + '&done_at=is.null&limit=1') || []).length > 0; } catch (eJl) { return true; } };
    if ((k === 'is' || k === 'ql' || k === 'lk') && typeof tabJobDrainIn_ === 'function') {
      // 2026-11-23(샘플 f485 와 같은 틀): 한 번에 60/200개 · 15초까지만 옮겨, 나머지가 빠진 시트로 Supabase 를 덮어 직접 저장한 줄이 지워졌다 — 다 옮길 때까지(10번), 남으면 다음에
      for (var dn = 0; dn < 10; dn++) { tabJobDrainIn_(k); if (!jobLeft()) break; }
      if (jobLeft()) return d.label + ' 시트에 옮길 일이 남아 다음에';
    }
    if (k === 'pd') {      // f466: 발주 DB — 남은 칸 장부(PodbLater) · 발주 수정 대기열부터 시트에, 머리글 · 실행판ID 열을 적어 둔다
      if (typeof podbDrainNow_ === 'function') { try { podbDrainNow_(); } catch (ePd) { return '발주 DB 장부를 먼저 못 옮김: ' + String(ePd.message).slice(0, 120); } }
      // f491: 직접 저장을 먼저 막고(같은 잠금 — 진행 중인 것은 끝난 뒤) 그 시트 맞추기(pdx)를 옮긴 뒤 시트를 읽는다 — 안 그러면 아래 시트 → Supabase 가 직접 저장한 칸을 옛 값으로 덮는다
      if (typeof pdConfPublish_ === 'function' && pdDirectMig_()) {
        try { pdConfPublish_(true, '전체 맞추기 중'); RB_PDX_NONE_SKIP = true; pdxDrainIn_(true); } catch (ePx) { return '발주 DB 직접 저장 시트 맞추기를 먼저 못 옮김: ' + String(ePx.message).slice(0, 120); } finally { RB_PDX_NONE_SKIP = false; }
      }
      var rs0 = ss_().getSheetByName(d.tab), C0 = sheetCols_(rs0), kc0 = statusKeyCols_(rs0, C0.hr), S0 = statusFieldCols_(C0);
      var head0 = rs0.getRange(C0.hr, 1, 1, Math.min(rs0.getLastColumn(), RB.STATUS_COLS)).getValues()[0].map(function (x) { return x == null ? '' : String(x); });
      PropertiesService.getScriptProperties().setProperty('rb.pdHead', JSON.stringify({ hr: C0.hr, head: head0, idc: kc0.id, st: kc0.state, amt: S0.amt >= 0 ? S0.amt : colIdx_(C0.idx, ['발주금액']), qty: S0.qty, price: S0.price, name: S0.name }));      // f491: st = 진행상태 열(직접 저장)
      RB_TV_DEFS = null; d = tvDefs_()[k]; st.on = null;
    }      // f318: Supabase 함수로 저장한 이슈를 먼저 시트에(안 그러면 아래 시트 → Supabase 가 지운다) — 실패하면 맞추기를 멈춘다
    if ((k === 'pg' || k === 'sp') && typeof pgConfPublish_ === 'function' && pgDirectMig_()) {      // f493: 진행 기록 직접 저장을 먼저 막고(같은 잠금) 그 시트 맞추기(pgx)를 옮긴 뒤 시트를 읽는다 — 안 그러면 직접 저장한 줄이 옛 시트 값으로 덮인다
      try { pgConfPublish_(true, k, '전체 맞추기 중'); RB_PGX_NONE_SKIP = true; pgxDrainIn_(true); } catch (ePgx) { return d.label + ' 직접 저장 시트 맞추기를 먼저 못 옮김: ' + String(ePgx.message).slice(0, 120); } finally { RB_PGX_NONE_SKIP = false; }
    }
    dirty0 = P.getProperty(dk) || dirty0;
    var sh = ss_().getSheetByName(d.tab);
    if (!sh) return d.label + ' 탭 없음';
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), rows = [];
    if (lr && lc) sh.getRange(1, 1, lr, lc).getValues().forEach(function (r, i) {
      var cells = lnCells_(r, lc);
      if (cells) rows.push({ tab: d.tab, row: i + 1, cells: cells, synced_at: now });
    });
    if (jobLeft()) return d.label + ' 읽는 사이 직접 저장이 들어와 다음에';      // 2026-11-23: 그사이 화면이 직접 저장한 줄을 옛 시트로 덮지 않게
    var Q = [];
    for (var i = 0; i < rows.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', rows.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
    sbFetchMany_(Q);
    sbFetchMany_([['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(d.tab) + '&synced_at=lt.' + encodeURIComponent(now), undefined, { Prefer: 'return=minimal' }]]);
    P.setProperty(tvP_(k, 'mirror'), now + ' ' + rows.length + ' ' + RB_BUILD);
    if (dirty0 && P.getProperty(dk) === dirty0) { P.deleteProperty(dk); st.dirtyDone = false; }
    if (k === 'pd' && typeof pdConfPublish_ === 'function') { try { pdConfPublish_(true); } catch (ePc) { /* 1분 작업이 */ } }      // f491: 다시 켬(조건이 맞으면)
    if ((k === 'pg' || k === 'sp') && typeof pgConfPublish_ === 'function') { try { pgConfPublish_(true); } catch (ePgc) { /* 1분 작업이 */ } }      // f493: 다시 켬
    return d.label + ' 탭 ' + rows.length + '행 · ' + (Date.now() - t0) + 'ms';
  } finally { if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; } }
}

/* ---------- 1분 작업 ---------- */

/** journalDrain 이 부른다: 탭마다 ① 한 번 저절로 켜기(rb.<탭키>AutoArm 이 '0' 이 아니면) ② 남은 시트 맞추기 ③ 켜져 있고 사본이 없거나 시트가 앞섰으면 전체 맞추기 */
function tvLaterDrain_() {
  var P = PropertiesService.getScriptProperties(), D = tvDefs_();
  Object.keys(D).forEach(function (k) {
    var d = D[k];
    try { if (!d.noAuto && P.getProperty(tvP_(k, 'arm')) !== '0' && !P.getProperty(tvP_(k, 'armOn')) && deployedBuildOk_()) { P.setProperty(tvP_(k, 'armOn'), new Date().toISOString()); P.setProperty(d.flag, '1'); tvSt_(k).on = null; } } catch (eA) { /* 넘어간다 */ }
    try { tvRepDrainLocked_(k); } catch (e) { try { console.log(d.label + ' 탭 시트 맞추기 실패: ' + e.message); } catch (e2) { /* 다음 1분에 */ } }
    try {
      var mir = str_(P.getProperty(tvP_(k, 'mirror')));
      if (tvOn_(k)) {
        if (k === 'pd' && userWaiting_()) return;      // f466: 발주 DB 전체 맞추기(큰 탭)는 사람 저장이 기다리면 다음에
        if ((P.getProperty(tvP_(k, 'dirty')) || !mir || !mirrorBuildOk_(mir.split(' ')[2])) && deployedBuildOk_()) console.log(d.label + ' 탭 전체 맞추기 ' + tvSbFullSync_(k));
      } else if (mir) P.deleteProperty(tvP_(k, 'mirror'));
    } catch (eS) { try { console.log(d.label + ' 탭 전체 맞추기 실패: ' + eS.message); } catch (eS2) { /* 다음 1분에 */ } }
  });
}

/** 10분 전체 사본(sbSyncTab_)이 부른다: 이 탭이면 { tab, sheet } (켜져 있으면 전체 맞추기, 꺼져 있으면 남은 맞추기만 하고 null) */
function tvSbSyncTab_(sh) {
  var k = tvTabOf_(sh.getName());
  if (!k) return null;
  if (tvOn_(k)) { var m = tvSbFullSync_(k); return { tab: tvDefs_()[k].tab, sheet: Number(String(m).replace(/^.* 탭 (\d+)행.*$/, '$1')) || m }; }
  if (tvRepKeys_(k).length) tvRepEnsure_(k);
  return null;
}

function tvVirtualStatus_(k) {
  var P = PropertiesService.getScriptProperties(), keys = tvRepKeys_(k), g = {};
  keys.forEach(function (x) { g[x.split('.').slice(0, 5).join('.')] = 1; });
  return { k: k, label: tvDefs_()[k].label, tab: tvDefs_()[k].tab, flag: tvDefs_()[k].flag, on: tvOn_(k), pending: Object.keys(g).length, dirty: str_(P.getProperty(tvP_(k, 'dirty'))),
    mirror: str_(P.getProperty(tvP_(k, 'mirror'))), err: str_(P.getProperty(tvP_(k, 'err'))), autoArm: str_(P.getProperty(tvP_(k, 'arm'))), autoOn: str_(P.getProperty(tvP_(k, 'armOn'))) };
}
function tvVirtualStatusAll_() { return Object.keys(tvDefs_()).map(tvVirtualStatus_); }
/** 화면(관리자): 탭 하나를 Supabase 먼저로 켜기 · 끄기(k = 'is' 이슈 · 'ql' 품질 · 'lk' 품목 링크). 켜면 바로 전체 맞추기 */
function apiSbTabFirst(k, on) {
  requireAdmin_();
  var d = tvDefs_()[k];
  if (!d) throw new Error('알 수 없는 탭입니다: ' + k);
  var P = PropertiesService.getScriptProperties(), msg = '';
  if (on) { P.setProperty(d.flag, '1'); tvSt_(k).on = null; try { msg = tvSbFullSync_(k); } catch (e) { msg = '전체 맞추기 실패(1분 작업이 다시): ' + e.message; } }
  else { P.deleteProperty(d.flag); P.deleteProperty(tvP_(k, 'mirror')); tvSt_(k).on = null; }
  var st = tvVirtualStatus_(k); st.msg = msg; return st;
}

/* f467: 발주 DB 를 쓰는 저장을 Supabase 흉내 시트로 감싼다(켜져 있고 가상 저장 중이 아닐 때). 흉내 시트가 못 하는 호출이면 예전 길로 한 번 더 */
function pdLock_() { return (typeof tvInTx_ === 'function' && tvInTx_('pd')) ? tvLock_() : LockService.getScriptLock(); }
function pdVirtual_(fn) {
  if (!(typeof tvOn_ === 'function' && tvOn_('pd') === true) || tvInTx_()) return fn();
  try { return tabVirtual_('pd', fn); }
  catch (e) {
    var m = String(e && e.message || e);
    if (e && e.rbTvRan) throw e;      // 2026-11-23: 저장 함수가 이미 돌았다(일부 썼을 수 있다) — 다시 돌리지 않고 알린다
    if (/몰려|잠금/.test(m) || !/is not a function|흉내|가상 저장|Cannot read|undefined|Supabase/.test(m)) throw e;
    try { tvDirty_('pd', '발주 DB 가상 저장 실패 — ' + m.slice(0, 120)); } catch (eD) { /* 넘어간다 */ }
    return fn();
  }
}

/* f480: 잠금을 이미 쥔 실행(1분 작업 장부 옮기기 등)이 그 탭을 Supabase 흉내 시트로 쓴다 — 잠금은 잡지도 놓지도 않는다 */
function tabVirtualHeld_(k, fn) {
  if (RB_TVX || !(tvOn_(k) === true)) return fn();
  var d = tvDefs_()[k], sv;
  try { sv = tvVirtualLoad_(d); } catch (eL) { sv = { off: 'Supabase 읽기 실패: ' + String(eL && eL.message || eL).slice(0, 200) }; }
  if (!sv.sh) { var r1 = fn(); if (!sv.keep) tvDirty_(k, '예전 길로 시트에 씀 — ' + sv.off); return r1; }
  sv.d = d; sv.state = 'tx'; RB_TVX = sv;
  var res, err = null, cerr = null;
  try { res = fn(); } catch (e) { err = e; }
  try { tvVirtualCommit_(sv); } catch (eC) { cerr = eC; }
  finally { sv.state = 'post'; sv.sh.ro = true; RB_TVX = null; }
  if (cerr || err) { try { d.drop(); } catch (eD) { /* 넘어간다 */ } }
  if (cerr) throw cerr;
  if (err) throw err;
  return res;
}
