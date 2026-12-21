/**
 * ============================================================
 * 마감 — Supabase 먼저 저장(2026-11-03 · '가상 마감 탭', 샘플 SampleShim.js · 지급 줄 LinesShim.js 와 같은 틀)
 * ------------------------------------------------------------
 * 마감 저장(apiCloseSave) · 지우기(apiCloseDelete)는 잠금 · 머리글 · ID 칸 · 고칠 줄마다 두 번 읽고 한 번 쓰기 · 반영 · 목록 다시 읽기로
 * 시트 호출이 15~100번(고친 줄 수 × 3) 들었다. 스크립트 속성 SB_CLOSE_FIRST = '1' 이면:
 *  ① 잠금을 잡고 Supabase sheet_rows(tab = _실행판_마감)를 통째로 읽어 메모리 시트(CloseShim_ — SampleShim_ 을 그대로 씀)에 행 번호대로 놓는다.
 *  ② 예전 저장 코드(apiCloseSave0_ · apiCloseDelete0_)를 그대로 돌린다 — closeSheet_() 가 흉내 시트를 준다. 안쪽 잠금은 closeLock_()(아무것도 안 하는 잠금).
 *     저장 뒤 목록(apiCloseList)도 흉내 시트에서 읽어 캐시에 담는다(실제 시트를 읽지 않음).
 *  ③ 끝나면 Supabase 와 달라진 행만 올리고(지운 줄로 밀린 행 포함 · 빈 행은 지움), '시트 맞추기' 일을 대기열(rb.cr.*)에 넣는다.
 *     마감 탭은 줄마다 ID(A칸)가 있어 맞추기는 ID 로 한다: 지운 ID → 그 줄 지움 · 고친 ID → 바뀐 칸만(쓴 값 그대로 — 글자 앞 ' 포함) ·
 *     새 줄 → 맨 아래(예전과 같게 C칸 글자 서식 + 한 번에 쓰기).
 *  ④ 1분 작업(journalDrain → closeLaterDrain_)이 잠금 안에서 실제 탭에 한다. 먼저 ID 칸을 한 번 읽어 Supabase 사본과 줄 순서가 같은지 본다 —
 *     다르면(사람이 정렬 · 줄 끼움) 그래도 ID 로 쓰고 'rb.cldirty' → 전체 맞추기(Supabase 행 번호를 다시).
 *  · 마감 탭을 읽는 다른 길(apiCloseList 캐시가 비었을 때 · 10분 전체 사본)은 closeSheet_() · sbSyncTab_ 에서 대기열부터 비운다.
 *  · 사람이 마감 탭을 고침(편집 트리거) · 예전 탭 옮기기 · 탭을 새로 만듦 · 예전 길로 씀 · Supabase 올리기 실패 →
 *    'rb.cldirty' → 1분 작업이 시트 → Supabase 전체 맞추기(closeSbFullSync_)를 마칠 때까지 예전 길.
 *  · 가상 저장 중 Supabase 쓰기가 실패하면 대기열(앞서 밀린 것 + 이번 것)을 그 자리에서 실제 시트에 쓴다(저장은 실패하지 않는다).
 * 켜기: [설정] → apiSbCloseFirst(true)(바로 전체 맞추기) 또는 스크립트 속성 SB_CLOSE_FIRST = 1(1분 작업이 전체 맞추기를 한 뒤부터).
 *       1분 작업이 한 번 저절로 켠다(rb.clAutoArm 이 '0' 이 아니고 배포판이 이 코드일 때 · 샘플 rb.smAutoArm 과 같은 틀). 저절로 켜지 않으려면 rb.clAutoArm = 0.
 * 끄기: SB_CLOSE_FIRST 를 지운다(이미 저절로 켰으면 rb.clAutoOn 이 남아 다시 켜지 않는다 · 남은 맞추기는 1분 작업 · 다음 읽기가 끝낸다).
 * ============================================================
 */
var RB_CV = null;                  // 마감 가상 저장 상태 { sh, snap, ids0, h0, state: 'tx' | 'post' }
var RB_SBC = null;                 // SB_CLOSE_FIRST(한 실행에 한 번 읽음)
var RB_CL_NONE = false;            // 잠금 안에서 '맞출 일 없음'을 이미 봤다(그때 쥔 잠금)
var RB_CL_BUSY = false;            // 실제 마감 탭을 맞추는 중
var RB_CL_DIRTY_DONE = false;
var RB_CL_REP = 'rb.cr.';          // 마감 탭 시트 맞추기 대기열(스크립트 속성 · 긴 일은 여러 칸)
var RB_CL_DIRTY = 'rb.cldirty';    // 마감 탭 시트가 Supabase 보다 앞섬
var RB_CL_MIRROR = 'rb.clmirror';  // 전체 맞추기를 마친 때 '시각 줄수 판'
var RB_CL_LASTAT = 0;

function closeSbFirstOn_() {
  if (RB_SBC === null) {
    try { RB_SBC = str_(PropertiesService.getScriptProperties().getProperty('SB_CLOSE_FIRST')) === '1' && !!sbKey_(); } catch (e) { RB_SBC = false; }
  }
  return RB_SBC;
}
function closeSbDirty_(why) {
  if (RB_CL_DIRTY_DONE) return;
  try { PropertiesService.getScriptProperties().setProperty(RB_CL_DIRTY, new Date().toISOString() + ' ' + str_(why).slice(0, 80)); RB_CL_DIRTY_DONE = true; } catch (e) { /* 넘어간다 */ }
}
function closeRepKeys_() {
  try { return PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_CL_REP) === 0; }).sort(); } catch (e) { return []; }
}
function closeInTx_() { return !!(RB_CV && RB_CV.state === 'tx'); }
/** 마감 저장 코드의 잠금: 가상 저장 중이면(이 실행이 이미 쥠) 아무것도 안 하는 잠금, 아니면 예전 그대로 */
function closeLock_() {
  if (closeInTx_()) return { tryLock: function () { return true; }, waitLock: function () { }, releaseLock: function () { }, hasLock: function () { return true; } };
  return pdLock_();
}
/** closeSheet_() 가 부른다: 가상 저장 중이면 흉내 시트. 아니면 남은 시트 맞추기부터(옛 탭을 읽거나 그 위에 쓰지 않게) */
function closeSheetHook_() {
  if (closeInTx_()) return RB_CV.sh;
  if (RB_CL_BUSY) return null;
  closeRepEnsure_();
  return null;
}
function closeRepEnsure_() {
  if (RB_CL_BUSY || closeInTx_()) return;
  var held = bomHoldsLock_();
  if (held && RB_CL_NONE && RB_CL_NONE === RB_LOCK_OBJ) return;
  if (closeRepKeys_().length) {
    if (held) closeRepDrain_();
    else {
      var l = pdLock_();
      if (!repTryLock_(l, '마감')) return;
      var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
      try { closeRepDrain_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
    }
  }
  if (held) RB_CL_NONE = RB_LOCK_OBJ || false;
}
/** 예전 길로 실제 마감 탭에 썼다 — 켜져 있으면 rb.cldirty, 꺼져 있으면 사본 표시를 지운다. 흉내 시트면 아무것도 안 한다 */
function closeRealWroteAll_(sh, why) {
  if (sh && sh.clShim) return;
  try {
    if (closeSbFirstOn_()) closeSbDirty_(why || '마감 탭 시트에 바로 씀');
    else { var P = PropertiesService.getScriptProperties(); if (P.getProperty(RB_CL_MIRROR)) P.deleteProperty(RB_CL_MIRROR); }
  } catch (e) { /* 넘어간다 */ }
}

/* ---------- 흉내 마감 탭: SampleShim_ 을 그대로 쓰고 이름 · 줄 지우기(ID 를 적음)만 바꾼다 ---------- */
function CloseShim_(rows, nc) {
  // f207: 파일 읽는 순서가 SampleShim.js 보다 앞이면 아래 Object.create 가 옛 SampleShim_ 원형을 잡아 _row 가 없었다(실제: 'self._row is not a function' → 마감 Supabase 끔) — 만들 때 원형을 다시 잇는다
  if (Object.getPrototypeOf(CloseShim_.prototype) !== SampleShim_.prototype) Object.setPrototypeOf(CloseShim_.prototype, SampleShim_.prototype);
  SampleShim_.call(this, rows, nc, -4);
  this.smShim = false; this.clShim = true;
  this.R.forEach(function (o) { o.v0 = o.v.slice(); });              // 불러온 때 값(맞추기는 바뀐 칸만 쓴다)
}
CloseShim_.prototype = Object.create(SampleShim_.prototype);
CloseShim_.prototype.constructor = CloseShim_;
CloseShim_.prototype.getName = function () { return RB_CLOSE_TAB; };
CloseShim_.prototype.getSheetName = CloseShim_.prototype.getName;
CloseShim_.prototype._w = function () { if (this.ro) throw new Error('마감 가상 저장이 이미 끝났습니다(내부 순서 오류) — 다시 저장해 주세요.'); };
CloseShim_.prototype.deleteRows = function (r, n) {
  this._w();
  n = n || 1;
  if (!(r >= 1) || !(n >= 1)) throw new Error('흉내 마감 탭: 지울 줄이 올바르지 않습니다(' + r + ',' + n + ')');
  for (var i = 0; i < n; i++) { var o = this.R[r - 1 + i]; this.ops.push(o ? str_(o.v[0]) : ''); }
  if (r <= this.R.length) this.R.splice(r - 1, n);
  this.mr = Math.max(0, this.getMaxRows() - n);
};
CloseShim_.prototype.deleteRow = function (r) { return this.deleteRows(r, 1); };

/* ---------- 가상 저장 껍데기 ---------- */

/**
 * 마감 탭에 쓰는 화면 함수를 감싼다. 꺼져 있으면 fn() 그대로. 켜져 있으면 잠금을 잡고 흉내 시트로 fn 을 돌린다.
 * 못 쓰면(사본 없음 · 시트 앞섬 · Supabase 읽기 실패) 잠금을 놓고 예전 길 + 결과 timing.sbv = '끔: 사유'.
 */
function closeVirtual_(fn) {
  if (RB_CV || (typeof RB_BV !== 'undefined' && RB_BV) || (typeof RB_SV !== 'undefined' && RB_SV) || !closeSbFirstOn_()) {
    var r0 = fn();
    if (!RB_CV) closeRealWroteAll_(null);
    return r0;
  }
  requireEditor_();
  var T = {}, t0 = Date.now(), lock = pdLock_(), prev = RB_LOCK_OBJ;
  waitLock_(lock, 40000);
  T['잠금'] = Date.now() - t0;
  var tR = Date.now(), sv;
  try { sv = closeVirtualLoad_(); } catch (eL) { sv = { off: 'Supabase 읽기 실패: ' + String(eL && eL.message || eL).slice(0, 200) }; }
  T['Supabase읽기'] = Date.now() - tR;
  if (!sv.sh) {
    try { console.log('마감 가상 저장 안 함 — ' + sv.off); } catch (eC) { /* 넘어간다 */ }
    lock.releaseLock(); RB_LOCK_OBJ = prev;
    var r1;
    try { r1 = fn(); }
    finally { if (!sv.keep) closeSbDirty_('예전 길로 시트에 씀 — ' + sv.off); }
    try { if (r1 && typeof r1 === 'object') { r1.timing = r1.timing || {}; r1.timing.sbv = '끔: ' + sv.off; } } catch (eT) { /* 넘어간다 */ }
    return r1;
  }
  sv.state = 'tx'; RB_CV = sv;
  var outer = deferVer_();
  var res, err = null, cm = null, cerr = null, tF = Date.now();
  try { res = fn(); } catch (e) { err = e; }
  T['가상안'] = Date.now() - tF;
  var tC = Date.now();
  try { cm = closeVirtualCommit_(sv); } catch (eC2) { cerr = eC2; }
  finally {
    sv.state = 'post'; sv.sh.ro = true; RB_CV = null;
    T['Supabase쓰기'] = Date.now() - tC;
    try { endVer_(outer); } catch (eV) { /* 넘어간다 */ }
    try { lock.releaseLock(); } catch (eR) { /* 넘어간다 */ }
    RB_LOCK_OBJ = prev;
  }
  if (cerr || err) { try { cacheDrop_(RB_CLOSE_CACHE); } catch (eD) { /* 넘어간다 */ } }      // 흉내 시트로 담은 목록 캐시를 믿지 않는다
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

/** Supabase 에서 흉내 마감 탭을 만든다(잠금 안). 못 쓰면 { off, keep } */
function closeVirtualLoad_() {
  var P = PropertiesService.getScriptProperties();
  var dt = P.getProperty(RB_CL_DIRTY);
  if (dt) return { off: '마감 탭 시트가 Supabase 보다 앞섬(' + dt.slice(0, 19) + ' ' + dt.slice(25, 60) + ')', keep: true };
  var mir = str_(P.getProperty(RB_CL_MIRROR));
  if (!mir) return { off: '마감 탭 Supabase 사본 없음(전체 맞추기 전)', keep: true };
  if (!mirrorBuildOk_(mir.split(' ')[2])) return { off: '마감 탭 사본이 다른 판(' + (mir.split(' ')[2] || '-') + ')에서 만들어짐 — 1분 작업이 다시 맞춘 뒤', keep: true };
  var t0 = Date.now();
  var rows = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(RB_CLOSE_TAB) + '&order=row.asc');
  if (!rows.length) return { off: 'Supabase 에 마감 탭 줄 없음' };
  var nc = RB_CLOSE_HEAD.length, seen = {}, bad = '';
  rows.forEach(function (x) { var r = Number(x.row); if (seen[r]) bad = '행 번호 겹침 ' + r; seen[r] = 1; if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  if (bad) return { off: bad };
  var sh = new CloseShim_(rows, nc);
  var h = sh.R.length ? sh.R[0].v.slice(0, RB_CLOSE_HEAD.length).map(function (x) { return String(x == null ? '' : x).trim(); }) : [];
  var hn = RB_CLOSE_HEAD.length;      // f626: 30번째 '비고' 칸 — 사본 머리글이 아직 29칸(비어 있음)이어도 같은 탭으로 본다
  if (h.slice(0, hn - 1).join('|') !== RB_CLOSE_HEAD.slice(0, hn - 1).join('|') || ((h[hn - 1] || '') !== '' && h[hn - 1] !== RB_CLOSE_HEAD[hn - 1])) return { off: 'Supabase 마감 탭 머리글이 예상과 다름' };
  if (!h[hn - 1] && sh.R[0]) { while (sh.R[0].v.length < hn) sh.R[0].v.push(''); }
  var snap = {};
  rows.forEach(function (x) { var c = lnCells_((x.cells || []).map(lnDec_), nc); if (c) snap[Number(x.row)] = JSON.stringify(c); });
  var ids0 = {};
  sh.R.forEach(function (o, i) { var id = str_(o.v[0]); if (i > 0 && id) ids0[id] = 1; });
  return { sh: sh, snap: snap, ids0: ids0, n: rows.length, ms: Date.now() - t0, h0: sampleSidHash_(sh.R.map(function (o) { return o.v[0]; })) };
}

/**
 * 끝맺기(잠금 안): ① Supabase — 행마다 불러온 때와 다른 행을 올리고 빈 행은 지운다
 * ② 시트 맞추기 일 — { del: [ID…](지운 순서), put: { ID: { 칸: 쓴 값 } }(바뀐 칸만), add: [[쓴 값…]](새 줄 · 위에서부터) }
 */
function closeVirtualCommit_(sv) {
  var t0 = Date.now(), sh = sv.sh, now = new Date().toISOString(), ups = [], dels = [], nc = sh.nc;
  var qAt = 0;
  closeRepKeys_().forEach(function (k) { var x = Number(k.slice(RB_CL_REP.length).split('.')[0]); if (x > qAt) qAt = x; });
  RB_CL_LASTAT = Math.max(Date.now(), RB_CL_LASTAT + 1, qAt + 1);
  var job = { k: 'cl', at: RB_CL_LASTAT, h0: sv.h0, del: sh.ops.filter(function (x) { return x; }), put: {}, add: [] };
  var maxR = Math.max(sh.R.length, Object.keys(sv.snap).reduce(function (a, r) { return Math.max(a, Number(r)); }, 0));
  for (var r = 1; r <= maxR; r++) {
    var o = sh.R[r - 1], cells = o ? lnCells_(o.v, nc) : null, was = sv.snap[r];
    if (cells ? JSON.stringify(cells) === was : !was) continue;
    if (cells) ups.push({ tab: RB_CLOSE_TAB, row: r, cells: cells, synced_at: now }); else dels.push(r);
  }
  var miss = 0;
  sh.R.forEach(function (o, i) {
    if (!o.d || !o.raw) return;
    var id = str_(o.v[0]);
    if (o.v0 && id && sv.ids0[id]) {
      // 있던 줄: 불러온 때와 보이는 값이 다른 칸만(쓴 값 그대로). 같은 값을 다시 쓰면 '02035' 같은 글자가 숫자로 바뀔 수 있다
      var w = {}, any = false;
      o.raw.forEach(function (x, j) {
        if (x === undefined) return;
        if (JSON.stringify(sbCell_(o.v[j])) === JSON.stringify(sbCell_(j < o.v0.length ? o.v0[j] : ''))) return;
        w[j + 1] = lnRawEnc_(x); any = true;
      });
      if (any) job.put[id] = w;
    } else if (id && !sv.ids0[id] && i > 0) {
      var line = [];
      for (var j = 0; j < RB_CLOSE_HEAD.length; j++) line.push(lnRawEnc_(o.raw[j] === undefined ? '' : o.raw[j]));
      job.add.push(line);
    } else miss++;                                                     // ID 없는 줄 · 머리글(마감 저장 길은 쓰지 않는다)
  });
  sv.state = 'post'; sh.ro = true;
  if (miss) closeSbDirty_('마감 가상 저장: ID 없는 줄을 고침');
  var nPut = Object.keys(job.put).length;
  if (!nPut && !job.add.length && !job.del.length && !ups.length && !dels.length) return { msg: '바뀐 행 없음' };
  var keys = [], sbErr = null;
  if (nPut || job.add.length || job.del.length) { try { keys = closeRepPut_(job); } catch (eQ) { sbErr = eQ; } }
  if (!sbErr) {
    try {
      var Q = [];
      for (var i = 0; i < ups.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', ups.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var k = 0; k < dels.length; k += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_CLOSE_TAB) + '&row=in.' + encodeURIComponent('(' + dels.slice(k, k + 100).join(',') + ')'), undefined, { Prefer: 'return=minimal' }]);
      sbFetchMany_(Q);
    } catch (eS) { sbErr = eS; }
  }
  if (sbErr) {
    try {
      closeRepDrain_(keys.length ? null : job);
      closeSbDirty_('마감 Supabase 저장 실패 — 시트에 바로 씀');
      try { console.log('마감 가상 저장: Supabase 실패 → 시트에 바로 씀 ' + String(sbErr.message || sbErr).slice(0, 200)); } catch (eC) { /* 넘어간다 */ }
      return { msg: 'Supabase 실패 → 시트에 바로 씀(' + String(sbErr.message || sbErr).slice(0, 120) + ')', fell: true };
    } catch (eF) {
      throw new Error('마감을 Supabase 에 올리지 못했고(' + String(sbErr.message || sbErr).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다 — 마감 탭을 다시 확인해 주세요: ' + String(eF.message || eF).slice(0, 200));
    }
  }
  if (keys.length) { try { journalTriggerEnsure_(true); } catch (eJ) { /* 10분 작업이 만든다 */ } }
  return { msg: 'Supabase ' + ups.length + '행 올림 · ' + dels.length + '행 지움 · 맞추기 대기(고침 ' + nPut + ' · 새 ' + job.add.length + ' · 지움 ' + job.del.length + ') · ' + (Date.now() - t0) + 'ms' };
}

/* ---------- 시트 맞추기 대기열 ---------- */

function closeRepPut_(job) {
  var s = JSON.stringify(job), P = PropertiesService.getScriptProperties(), keys = [], rnd = ('00000' + Math.floor(Math.random() * 1e6)).slice(-6);
  var n = Math.max(1, Math.ceil(s.length / RB_SM_PART));
  if (n > 400) throw new Error('마감 맞추기 일이 너무 큽니다(' + s.length + '자).');
  var base = RB_CL_REP + job.at + '.' + rnd + '.';
  try {
    for (var i = 0; i < n; i++) {
      var key = base + ('00' + i).slice(-3) + '.' + ('00' + n).slice(-3);
      P.setProperty(key, s.slice(i * RB_SM_PART, (i + 1) * RB_SM_PART));
      keys.push(key);
    }
  } catch (e) {
    keys.forEach(function (k) { try { P.deleteProperty(k); } catch (e2) { /* 넘어간다 */ } });
    throw e;
  }
  RB_CL_NONE = false;
  return keys;
}
/** 대기열 이름 rb.cr.시각.무작위.조각.조각수 → 일 목록(sampleRepRead_ 와 같은 모양 · 앞붙이만 다름) */
function closeRepRead_(keys, all) {
  var tmp = {}, map = {};
  keys.forEach(function (k) { var k2 = RB_SM_REP + k.slice(RB_CL_REP.length); tmp[k2] = all[k]; map[k2] = k; });
  var rd = sampleRepRead_(Object.keys(tmp), tmp);
  return { jobs: rd.jobs, junk: rd.junk.map(function (k) { return map[k]; }) };
}
/**
 * 일들을 실제 마감 탭에(잠금은 부르는 쪽). ID 칸을 한 번 읽어 ID → 행. 지우기가 있는 일 앞에서 모인 고침 · 새 줄을 먼저 쓴다(예전 순서 그대로).
 * 돌려줌 { miss: ID 를 못 찾은 고침 수, order: 줄 순서가 사본과 달랐는지 }
 */
function closeRepApply_(sh, jobs) {
  var lr = sh.getLastRow();
  var ids = lr ? sh.getRange(1, 1, lr, 1).getValues().map(function (x) { return str_(x[0]); }) : [];
  var out = { miss: 0, order: !!(jobs[0] && jobs[0].h0 && sampleSidHash_(ids) !== jobs[0].h0) };
  var find = function (id) { if (!id) return -1; for (var i = 1; i < ids.length; i++) if (ids[i] === id) return i + 1; return -1; };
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
      var r0 = sh.getLastRow() + 1;
      ensureRows_(sh, r0 + adds.length - 1);
      sh.getRange(r0, 3, adds.length, 1).setNumberFormat('@');
      if (typeof closeHeadFix_ === 'function') closeHeadFix_(sh);
      sh.getRange(r0, 1, adds.length, RB_CLOSE_HEAD.length).setValues(adds.map(function (l) { var a = l.map(lnRawDec_); while (a.length < RB_CLOSE_HEAD.length) a.push(''); return a.slice(0, RB_CLOSE_HEAD.length); }));      // f626: 비고 칸 전에 쌓인 일(29칸)도
      while (ids.length < r0 - 1) ids.push('');
      adds.forEach(function (l) { ids.push(str_(lnShown_(lnRawDec_(l[0])))); });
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
      for (var a = 0; a < adds.length; a++) if (str_(lnShown_(lnRawDec_(adds[a][0]))) === id) at = a;
      if (at > -1) { Object.keys(w).forEach(function (c) { adds[at][Number(c) - 1] = w[c]; }); return; }     // 아직 안 쓴 새 줄을 고침
      var p = M[id] || (M[id] = {});
      Object.keys(w).forEach(function (c) { p[c] = w[c]; });
    });
    (j.add || []).forEach(function (l) { adds.push(l.slice()); });
  });
  flush();
  return out;
}
/** 대기열의 맞추기를 한 번에(잠금은 부르는 쪽). extra = 대기열에 못 넣은 이번 일. 실패하면 대기열은 그대로(rb.crErr) */
function closeRepDrain_(extra) {
  var P = PropertiesService.getScriptProperties(), keys = closeRepKeys_();
  if (!keys.length && !extra) return 0;
  var all = keys.length ? P.getProperties() : {}, t0 = Date.now();
  var rd = closeRepRead_(keys, all), jobs = rd.jobs;
  if (extra) jobs.push(extra);
  RB_CL_BUSY = true;
  var how = '';
  try {
    if (jobs.length) {
      var sh = ss_().getSheetByName(RB_CLOSE_TAB);
      if (!sh) throw new Error('마감 탭이 없습니다.');
      var r = closeRepApply_(sh, jobs);
      if (r.order || r.miss) {
        how = (r.order ? ' · 줄 순서가 사본과 달라 ID 로 씀' : '') + (r.miss ? ' · ID 를 못 찾은 줄 ' + r.miss : '');
        closeSbDirty_('마감 탭 줄 순서가 Supabase 사본과 다름' + (r.miss ? '(ID 못 찾음 ' + r.miss + ')' : ''));
      }
      SpreadsheetApp.flush();
    }
    keys.forEach(function (k) { P.deleteProperty(k); });
    try { P.deleteProperty('rb.crErr'); } catch (eD) { /* 넘어간다 */ }
  } catch (e) {
    try { P.setProperty('rb.crErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 400)); } catch (e2) { /* 넘어간다 */ }
    throw new Error('마감 시트를 Supabase 에 맞추지 못했습니다: ' + String(e && e.message || e));
  } finally { RB_CL_BUSY = false; }
  try { cacheDrop_(RB_CLOSE_CACHE); } catch (eCa) { /* 넘어간다 */ }
  try { console.log('마감 탭 시트 맞추기 ' + jobs.length + '건' + how + ' · ' + (Date.now() - t0) + 'ms'); } catch (eC) { /* 넘어간다 */ }
  return jobs.length;
}
function closeRepDrainLocked_() {
  if (!closeRepKeys_().length) return 0;
  var l = pdLock_();
  if (!bgTryLock_(l, 60000)) return 0;
  lockWhoMark_('마감 탭 시트 맞추기(1분 작업)');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return closeRepDrain_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}

/* ---------- 전체 맞추기(시트 → Supabase) ---------- */

function closeSbFullSync_() {
  var held = bomHoldsLock_(), lk = null;
  if (!held) closeSheet_();                                  // 잠금 밖에서: 탭이 없으면 만들고 · 예전 두 탭이 있으면 옮긴다(그 안에서 잠금 · rb.cldirty — 아래에서 함께 지운다)
  if (!held) { lk = pdLock_(); if (!bgTryLock_(lk, 30000, 'closeSbFullSync_')) return '잠금을 못 잡아 다음에'; }
  var prev = RB_LOCK_OBJ; if (lk) RB_LOCK_OBJ = lk;
  try {
    var P = PropertiesService.getScriptProperties(), dirty0 = P.getProperty(RB_CL_DIRTY), t0 = Date.now(), now = new Date().toISOString();
    if (closeRepKeys_().length) closeRepDrain_();
    var clLeft = function () { if (!/^ok/.test(str_(P.getProperty('rb.closeDb')))) return false; try { return (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.cl&done_at=is.null&limit=1') || []).length > 0; } catch (eCl) { return true; } };
    if (typeof tabJobDrainIn_ === 'function' && /^ok/.test(str_(P.getProperty('rb.closeDb')))) {      // 2026-11-23: 다 옮길 때까지(10번), 남으면 다음에
      for (var dn = 0; dn < 10; dn++) { tabJobDrainIn_('cl'); if (!clLeft()) break; }
      if (clLeft()) return '마감 시트에 옮길 일이 남아 다음에';
    }      // f329: Supabase 함수로 저장한 마감을 먼저 시트에(안 그러면 아래 시트 → Supabase 가 지운다)
    dirty0 = P.getProperty(RB_CL_DIRTY) || dirty0;
    var sh = ss_().getSheetByName(RB_CLOSE_TAB);
    if (!sh) return '마감 탭 없음';
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), rows = [];
    if (lr && lc) sh.getRange(1, 1, lr, lc).getValues().forEach(function (r, i) {
      var cells = lnCells_(r, lc);
      if (cells) rows.push({ tab: RB_CLOSE_TAB, row: i + 1, cells: cells, synced_at: now });
    });
    if (clLeft()) return '마감 — 읽는 사이 직접 저장이 들어와 다음에';      // 2026-11-23
    var Q = [];
    for (var i = 0; i < rows.length; i += 500) Q.push(['post', '/rest/v1/sheet_rows', rows.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
    sbFetchMany_(Q);
    sbFetchMany_([['delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_CLOSE_TAB) + '&synced_at=lt.' + encodeURIComponent(now), undefined, { Prefer: 'return=minimal' }]]);
    P.setProperty(RB_CL_MIRROR, now + ' ' + rows.length + ' ' + RB_BUILD);
    if (dirty0 && P.getProperty(RB_CL_DIRTY) === dirty0) { P.deleteProperty(RB_CL_DIRTY); RB_CL_DIRTY_DONE = false; }
    return '마감 탭 ' + rows.length + '행 · ' + (Date.now() - t0) + 'ms';
  } finally { if (lk) { lk.releaseLock(); RB_LOCK_OBJ = prev; } }
}

/* ---------- 1분 작업 ---------- */

/** journalDrain 이 부른다: ① 한 번 저절로 켜기(rb.clAutoArm 이 '0' 이 아니면) ② 남은 시트 맞추기 ③ 켜져 있고 사본이 없거나 시트가 앞섰으면 전체 맞추기 */
function closeLaterDrain_() {
  var P = PropertiesService.getScriptProperties();
  try { if (P.getProperty('rb.clAutoArm') !== '0' && !P.getProperty('rb.clAutoOn') && deployedBuildOk_()) { P.setProperty('rb.clAutoOn', new Date().toISOString()); P.setProperty('SB_CLOSE_FIRST', '1'); RB_SBC = null; } } catch (eA) { /* 넘어간다 */ }
  try { closeRepDrainLocked_(); } catch (e) { try { console.log('마감 탭 시트 맞추기 실패: ' + e.message); } catch (e2) { /* 다음 1분에 */ } }
  try {
    var mir = str_(P.getProperty(RB_CL_MIRROR));
    if (closeSbFirstOn_()) {
      if ((P.getProperty(RB_CL_DIRTY) || !mir || !mirrorBuildOk_(mir.split(' ')[2])) && deployedBuildOk_()) console.log('마감 탭 전체 맞추기 ' + closeSbFullSync_());
    } else if (mir) P.deleteProperty(RB_CL_MIRROR);
  } catch (eS) { try { console.log('마감 탭 전체 맞추기 실패: ' + eS.message); } catch (eS2) { /* 다음 1분에 */ } }
}

function closeVirtualStatus_() {
  var P = PropertiesService.getScriptProperties(), keys = closeRepKeys_(), g = {};
  keys.forEach(function (k) { g[k.split('.').slice(0, 4).join('.')] = 1; });
  return { on: closeSbFirstOn_(), pending: Object.keys(g).length, dirty: str_(P.getProperty(RB_CL_DIRTY)), mirror: str_(P.getProperty(RB_CL_MIRROR)), err: str_(P.getProperty('rb.crErr')),
    autoArm: str_(P.getProperty('rb.clAutoArm')), autoOn: str_(P.getProperty('rb.clAutoOn')) };
}
/** 화면(관리자): 마감 저장을 Supabase 먼저로 켜기 · 끄기. 켜면 바로 전체 맞추기 */
function apiSbCloseFirst(on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties(), msg = '';
  if (on) { P.setProperty('SB_CLOSE_FIRST', '1'); RB_SBC = null; try { msg = closeSbFullSync_(); } catch (e) { msg = '전체 맞추기 실패(1분 작업이 다시): ' + e.message; } }
  else { P.deleteProperty('SB_CLOSE_FIRST'); P.deleteProperty(RB_CL_MIRROR); RB_SBC = null; }
  var st = closeVirtualStatus_(); st.msg = msg; return st;
}
