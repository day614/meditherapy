/**
 * ============================================================
 * 진행 기록 저장 장부(먼저 받아 적고, 시트에는 모아서 쓴다)
 * ------------------------------------------------------------
 * 체크 · 날짜 · 메모 · 변경 여부 · 통화 저장은 스크립트 속성에 변경 한 줄만 적고 바로 끝난다.
 * 잠금도 시트 쓰기도 없어서 저장끼리 줄을 서지 않는다(예전: 저장마다 잠금 1.5~2.3초).
 * 1분마다 트리거(journalDrain)가 잠금을 한 번 잡고, 모인 변경을 적힌 순서대로 시트에 한꺼번에 쓴다
 * (첫 화면 · BOM · 재고 캐시 채우기는 10분 트리거 warmCaches 가 따로 한다)
 * (측정: 쓰기 10번 + 반영 1번 0.49초 / 쓰기마다 반영 7.7초).
 * 진행 기록을 읽는 곳(첫 화면 · 다른 사람 새로고침)은 아직 시트에 안 들어간 변경을 겹쳐 보여 준다.
 * 진행 기록 탭을 잠금 안에서 직접 고치는 곳(editProgress_ · bulkEditProgress_ · reconcile · 건ID 옮기기)은
 * 고치기 전에 장부부터 비운다 — 순서가 뒤집히지 않게.
 * ============================================================
 */

var RB_J = 'j1:';
var RB_J_TRIGGER = 'journalDrain';
var RB_J_MAX = 400;          // 이만큼 쌓여 있으면(트리거가 멈췄다는 뜻) 예전처럼 바로 시트에 쓴다
var RB_W_TRIGGER = 'warmCaches';
// 스크립트 속성은 모두 합쳐 500KB 까지다. 장부(j1: · h1:)가 이만큼 넘게 쌓이면 장부에 적지 않고
// 예전처럼 바로 시트에 쓴다 — 공지(rb.notice) · 품의번호 대기(rb.docq) 같은 다른 속성 저장이 막히지 않게.
var RB_J_BYTES = 300000;
var RB_ACT = null;
var RB_J_SEQ = 0;            // 한 실행 안에서 장부 줄 순번(같은 시각 줄의 순서 유지)           // 장부 한 줄을 적용하는 동안 { at: Date } — 단계 완료 시각을 저장한 시각으로 찍으려고

/** 장부(j1: 진행 · h1: 이력)가 차지한 글자 수. all 이 없으면 속성을 읽는다. */
function journalBytes_(all) {
  all = all || PropertiesService.getScriptProperties().getProperties();
  var n = 0;
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(RB_J) === 0 || k.indexOf(RB_H) === 0 || k.indexOf(RB_PD) === 0) n += k.length + String(all[k] || '').length;      // jd: 발주 DB 장부(PodbLater.js)
  });
  return n;
}

/** 장부에 더 적어도 되는지(총량 한도 아래인지). 못 읽으면 false(바로 쓰기로). */
function journalRoom_(all, add) {
  try { return journalBytes_(all) + (add || 0) < RB_J_BYTES; } catch (e) { return false; }
}

/** 장부 전체(적힌 순서대로) */
function journalList_(all) {
  all = all || PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all).filter(function (k) { return k.indexOf(RB_J) === 0; }).sort().map(function (k) {
    var op = null;
    try { op = JSON.parse(all[k]); } catch (e) { op = null; }
    return { key: k, op: op };
  }).filter(function (x) { return x.op && x.op.id; });
}

/** 변경 한 줄 적기. 못 적으면 false(부르는 쪽이 예전 방식으로 저장한다). all = 방금 읽은 속성 전체(없으면 읽는다) */
var RB_J_AT = 0;          // f338: 화면이 직접(Supabase) 넣은 진행 기록을 옮길 때 — 누른 때
function journalAdd_(op, all, noLock) {
  op.v = 1;
  op.at = op.at || RB_J_AT || Date.now();
  op.who = op.who || me_();
  var s = JSON.stringify(op);
  if (s.length > 8000) return false;                           // 속성 한 칸은 9KB 까지
  if (!journalRoom_(all, s.length + 40)) return false;        // 장부가 너무 커졌으면 바로 시트에(부르는 쪽 예전 방식)
  // f491: 상태 올리기 · 내리기가 붙은 줄은 적기 전에 Supabase 에 알린다(rb_conf 'pdJ') — 직접 진행상태 저장(rb_od_state)이 그 건은 할 일 길로(차례). 못 알리면 장부에 안 적음(예전 방식)
  if ((op.bump || op.down) && op.mode !== 'sample' && typeof pdJournalPublish_ === 'function') { try { pdJournalPublish_(op.id); } catch (ePj) { return false; } }
  // f493: 진행 기록 직접 저장(rb_pg_save)이 이 건은 할 일 길로(차례) — 적기 전에 Supabase 에 알린다(rb_conf 'pgJ'). 못 알리면 장부에 안 적음(예전 방식)
  if (typeof pgJournalPublish_ === 'function' && pgDirectMig_()) { try { pgJournalPublish_((op.mode === 'sample' ? 'sample' : 'po') + ':' + str_(op.id)); } catch (ePg) { return false; } }
  // 같은 1/1000초에 적힌 줄은 꼬리(무작위)로 정렬돼 순서가 뒤집힐 수 있었다 — 한 실행 안에서는 순번을 붙여 적은 순서대로
  RB_J_SEQ = (RB_J_SEQ + 1) % 10000;
  var key = RB_J + op.at + ':' + ('000' + RB_J_SEQ).slice(-4) + Utilities.getUuid().slice(0, 4);
  var props = PropertiesService.getScriptProperties();
  props.setProperty(key, s);
  if (props.getProperty(key) !== s) return false;              // 정말 적혔는지 확인
  journalTriggerEnsure_(noLock);           // noLock: 바깥이 스크립트 잠금을 쥐고 있다(progLaterEdit_) — 잡았다 놓으면 바깥 잠금까지 풀린다
  // 다른 사람 화면이 '진행 기록 바뀜'을 알아채게(시트 반영 전이라도 겹쳐 보여 준다)
  try { CacheService.getScriptCache().put('rb:ver:p', String(Date.now()) + ':' + op.who, 21600); } catch (e) { /* 넘어간다 */ }
  return key;
}

/**
 * 1분 트리거(장부 옮기기) · 10분 트리거(캐시 채우기)가 없으면 만든다(캐시 표시로 트리거 목록 조회를 아낀다).
 * noLock: 바깥에서 스크립트 잠금을 쥐고 있을 수 있는 곳(이력 장부 등)에서 부를 때 — 잠금 없이 만들고 중복만 정리한다.
 */
function journalTriggerEnsure_(noLock) {
  var c = null;
  try { c = CacheService.getScriptCache(); if (c.get('j:trig2')) return; } catch (e) { c = null; }
  if (!triggerEnsure_(RB_J_TRIGGER, function () { ScriptApp.newTrigger(RB_J_TRIGGER).timeBased().everyMinutes(1).create(); }, !noLock)) return;
  if (!triggerEnsure_(RB_W_TRIGGER, function () { ScriptApp.newTrigger(RB_W_TRIGGER).timeBased().everyMinutes(10).create(); }, !noLock)) return;
  try { if (c) c.put('j:trig2', '1', 21600); } catch (e) { /* 넘어간다 */ }
}

/**
 * 트리거 '확인 후 생성'. 두 실행이 동시에 확인하면 둘 다 만들어 중복이 생기므로
 * useLock 이면 스크립트 잠금을 짧게(1초) 잡고 확인 · 생성한다. 만든 뒤(또는 이미 여럿이면) 중복을 정리해 하나만 남긴다
 * — 고유 번호가 가장 작은 것을 남기므로 두 실행이 동시에 정리해도 같은 하나가 남는다.
 * 같은 실행 안에서 이미 스크립트 잠금을 쥐고 있을 수 있는 곳은 useLock=false(잠금을 다시 잡았다 놓으면 바깥 잠금까지 풀린다).
 * 잠금을 못 잡으면 만들지 않고 false(다음 호출에 다시 본다).
 */
function triggerEnsure_(handler, create, useLock) {
  var lock = null;
  if (useLock) {
    lock = pdLock_();
    if (!lock.tryLock(1000)) return false; lockWhoMark_('triggerEnsure_');
  }
  try {
    var mine = function () { return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === handler; }); };
    var ts = mine();
    if (!ts.length) { create(); ts = mine(); }
    if (ts.length > 1) {
      ts.sort(function (a, b) { var x = String(a.getUniqueId()), y = String(b.getUniqueId()); return x < y ? -1 : (x > y ? 1 : 0); });
      ts.slice(1).forEach(function (t) { try { ScriptApp.deleteTrigger(t); } catch (e) { /* 다른 실행이 이미 지웠다 */ } });
    }
    return true;
  } finally {
    if (lock) lock.releaseLock();
  }
}

/** 장부를 적용할 때 쓰는 단계 · 설정(필요할 때 한 번만 읽는다) */
function journalCtx_(mode, log) {
  var steps, meta;
  return {
    log: !!log,
    steps: function () { if (steps === undefined) { try { steps = stepsFast_(mode); } catch (e) { steps = null; } } return steps; },
    meta: function () { if (meta === undefined) { try { meta = metaFast_(mode); } catch (e) { meta = null; } } return meta; }
  };
}

/**
 * 변경 한 줄을 진행 상태(st = { checks, notes, dates, ownerSet })에 적용한다.
 * 예전 apiSetChecks · apiSetNote · apiSetChange · apiSetDate · apiSetCur 가 잠금 안에서 하던 것과 같다.
 * ctx.log 면 남길 이력 줄을 돌려준다(시트에 옮길 때만).
 */
function applyOp_(st, op, ctx) {
  var mode = op.mode, hist = [], changed = [], stepsUsed = null;
  var stamp = function (list) {
    if (!list) return;
    stepsUsed = list;
    try { changed = stampSteps_(st.checks, st.dates, list); } catch (e) { changed = []; }
  };
  RB_ACT = { at: new Date(op.at || Date.now()) };
  try {
    if (op.kind === 'checks') {
      var ks = Object.keys(op.changes || {});
      ks.forEach(function (k) { checkSet_(st.checks, k, !!op.changes[k]); });
      var steps = ctx.steps();
      try { checkDayStamp_(st, op.changes, steps, op.at || Date.now(), op.who); } catch (eCd) { /* 날짜는 곁달림 */ }
      stamp(steps);
      if (ctx.log && steps) {
        ks.forEach(function (k) {
          var f = findItemByKey_(steps, k);
          if (f && f.it.chg) { var h = changeHist_(mode, op.id, op.meta, f.st, f.it, k, st); if (h) hist.push(h); }
        });
      }
    } else if (op.kind === 'note') {
      if (op.text) st.notes[op.stepId] = String(op.text).slice(0, 2000); else delete st.notes[op.stepId];
    } else if (op.kind === 'change') {
      var steps2 = ctx.steps() || [];
      var sst = steps2.filter(function (x) { return x.id === op.stepId; })[0];
      var it = sst && (sst.items || [])[Number(op.idx)];
      if (sst && it) {
        var key = itemKey_(sst, Number(op.idx)), c = st.checks, patch = op.patch || {};
        if (patch.dec !== undefined) {
          if (patch.dec === 'Y' || patch.dec === 'N') c['cy:' + key] = patch.dec; else delete c['cy:' + key];
          if (patch.dec !== 'Y') { delete c['cs:' + key]; delete st.notes['c:' + key]; }
        }
        if (patch.types !== undefined) {
          var t = (patch.types || []).map(function (x) { return String(x).trim(); }).filter(String).join(', ');
          if (t) c['cs:' + key] = t; else delete c['cs:' + key];
        }
        if (patch.memo !== undefined) {
          var m = String(patch.memo || '').slice(0, 1000);
          if (m.trim()) st.notes['c:' + key] = m; else delete st.notes['c:' + key];
        }
        stamp(steps2);
        if (ctx.log) { var h2 = changeHist_(mode, op.id, op.meta, sst, it, key, st); if (h2) hist.push(h2); }
      }
    } else if (op.kind === 'date') {
      var field = op.field, v = String(op.value || '').trim();
      var had = !!st.dates[field];
      if (v) st.dates[field] = v.slice(0, 10); else delete st.dates[field];
      var on = v ? true : (had ? false : null);
      var M = /^(req|dv):|^need$/.test(field) ? null : ctx.meta();
      if (M && on !== null && checkByDate_(st.checks, dateSlots_(M.steps, M.cfg, mode), field, on).length) stamp(M.steps);
    } else if (op.kind === 'cur') {
      st.checks._cur = op.cur;
    } else if (op.kind === 'set') {
      progSetApply_(st, op);                // editProgress_ 장부 길(ProgLater.js) — 바뀐 열쇠 값 그대로
    }
    if (ctx.log && changed.length && stepsUsed) {
      hist = stepLogRows_(mode, op.id, op.meta, changed, st.dates, stepsUsed, op.who).map(stepRowToHist_).concat(hist);
    }
  } finally {
    RB_ACT = null;
  }
  hist.forEach(function (h) { h.who = h.who || op.who; h.at = h.at || new Date(op.at); });
  return hist;
}

/** 시트(그 건 한 줄) + 아직 안 옮긴 장부 = 지금 보이는 상태. 잠금 없이 읽는다. */
function progView_(mode, id, list) {
  var p = readProgressOne_(mode, id);
  var rec = findProg_(p, id);
  var st = progState_(rec);
  var ctx = journalCtx_(mode, false);
  (list || journalList_()).forEach(function (x) {
    if (x.op.mode === mode && x.op.id === id) applyOp_(st, x.op, ctx);
  });
  return st;
}

/** 여러 건 지도(map[id] = { checks, notes, dates, ownerSet })에 아직 안 옮긴 장부를 겹친다. */
function journalOverlay_(map, mode, list) {
  list = (list || journalList_()).filter(function (x) { return x.op.mode === mode; });
  if (!list.length || !map) return 0;
  var ctx = journalCtx_(mode, false);
  list.forEach(function (x) {
    var o = map[x.op.id];
    if (!o) o = map[x.op.id] = { checks: {}, notes: {}, dates: {}, ownerSet: '' };
    o.checks = o.checks || {}; o.notes = o.notes || {}; o.dates = o.dates || {};
    applyOp_(o, x.op, ctx);
    if (x.op.kind === 'set' && x.op.who) o.updatedBy = x.op.who;      // 장부 길(ProgLater.js) — 마지막 수정자도 저장한 사람으로(예전 길은 그 자리에서 시트에 씀)
  });
  return list.length;
}

/**
 * 장부 저장 — 적고, 지금 상태를 돌려준다. 못 적으면(장부가 너무 쌓임 · 속성 오류) fallback()(예전 방식).
 * shape(st) 가 화면에 돌려줄 모양을 만든다.
 */
function journalSave_(op, shape, fallback) {
  requireEditor_();
  var pjB0 = typeof RB_PJ_BUDGET !== 'undefined' ? RB_PJ_BUDGET : 0; RB_PJ_BUDGET = 8000;      // f485: 사람 저장 안에서는 8초까지만(잠금을 쥔 채 남의 일까지 40초 처리하던 것)
  try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(); } catch (ePj) { /* 1분 작업이 */ } finally { RB_PJ_BUDGET = pjB0; }      // f338: 화면이 직접 넣은 진행 기록이 남았으면 먼저(차례)
  if (!op.id) throw new Error('건ID가 비어 있습니다.');
  op.mode = op.mode === 'sample' ? 'sample' : 'po';
  op.id = sampleProgIdFix_(op.id, op.mode);
  var list, all;
  try { all = PropertiesService.getScriptProperties().getProperties(); list = journalList_(all); } catch (e) { return fallback(); }
  if (list.length >= RB_J_MAX) return fallback();          // 총량(RB_J_BYTES)은 journalAdd_ 가 본다
  var key;
  try { key = journalAdd_(op, all); } catch (e) { key = false; }
  if (!key) return fallback();
  list.push({ key: key, op: op });
  return shape(progView_(op.mode, op.id, list));
}

/**
 * 한 건만 고치는 저장(editProgress_)용 — 장부를 통째로 비우지 않고 그 건(mode · id) 장부 줄만 돌려준다(적힌 순서).
 * 예전에는 표시 버튼 · 샘플 메모 같은 저장마다 모든 사람의 장부를 시트로 옮기느라(탭 전체 읽기 · 이력 · 반영) 몇 초씩 걸렸다.
 * 상태 올리기 · 되돌리기(bump · down)가 붙은 줄이나 모르는 종류가 있으면 예전처럼 통째로 비우고 null.
 * 잠금은 부르는 쪽이 쥔다. 그 건 장부가 없으면 null.
 */
function journalTakeOne_(mode, id) {
  var mine = journalList_().filter(function (x) { return x.op.mode === mode && x.op.id === id; });
  if (!mine.length) return null;
  if (mine.some(function (x) { return !RB_J_KINDS[x.op.kind] || x.op.bump || x.op.down; })) { drainJournal_(); return null; }
  return mine;
}
/** 장부에 진행상태 올리기 · 되돌리기(상신일 · 승인일 저장이 붙인 bump · down)가 남아 있을 때만 옮긴다 — 상태를 직접 쓰는 저장(apiSetState 등)이
 *  뒤에 옮겨질 옛 상태에 덮이지 않게. 남은 게 체크 · 메모뿐이면 1분 작업에 맡긴다(저장마다 장부 전체를 옮기느라 느렸다). 잠금은 부르는 쪽이 쥔다. */
function drainJournalIfState_() {
  if (journalList_().some(function (x) { return x.op.bump || x.op.down || !RB_J_KINDS[x.op.kind]; })) return drainJournal_();
  return 0;
}
/** journalTakeOne_ 로 받은 줄을 진행 상태에 적용하고 남길 이력 줄을 돌려준다(drainJournal_ 와 같은 규칙) */
function journalApplyOwn_(st, mine, mode) {
  var ctx = journalCtx_(mode, true), hist = [];
  (mine || []).forEach(function (x) {
    try { hist = hist.concat(applyOp_(st, x.op, ctx)); } catch (e) { try { console.warn('장부 한 줄 적용 실패(' + x.key + '): ' + e.message); } catch (eW) { /* 넘어간다 */ } }
  });
  return hist;
}
/** 시트에 쓴 뒤 그 장부 줄만 지운다 */
function journalDropOwn_(mine) {
  if (!mine || !mine.length) return;
  var props = PropertiesService.getScriptProperties();
  mine.forEach(function (x) { try { props.deleteProperty(x.key); } catch (e) { /* 다음 1분 작업이 다시 옮겨도 결과는 같다 */ } });
}

/**
 * 장부를 시트로 옮긴다. 잠금은 부르는 쪽이 쥔다. 옮긴 줄 수를 돌려준다.
 * 진행 기록 탭을 직접 고치는 모든 곳이 고치기 전에 부른다.
 */
var RB_J_KINDS = { checks: 1, note: 1, change: 1, date: 1, cur: 1, set: 1 };   // applyOp_ 가 아는 변경 종류(set = editProgress_ 장부 길 · ProgLater.js)
function drainJournal_() {
  var props = PropertiesService.getScriptProperties();
  var list = journalList_(props.getProperties());
  // 모르는 종류(새 판 코드가 적은 줄 등)는 옮기지도 지우지도 않고 남긴다 — 지우면 그 변경이 말없이 사라졌다
  list = list.filter(function (x) {
    if (RB_J_KINDS[x.op.kind]) return true;
    try { console.warn('장부 모르는 종류 — 남겨 둠(' + x.key + '): ' + x.op.kind); } catch (eW) { /* 넘어간다 */ }
    return false;
  });
  if (!list.length) return 0;
  var outer = deferVer_(), stAll = {}, gone = {};
  // 그 모드를 시트에 다 쓴 직후 그 모드 장부만 지운다 — 다음 모드에서 실패해도 이미 쓴 줄이 다시 옮겨지지 않게
  var dropKeys = function (L) {
    SpreadsheetApp.flush();               // 시트에 확실히 들어간 뒤에 장부를 지운다
    L.forEach(function (x) { gone[x.key] = 1; try { props.deleteProperty(x.key); } catch (e) { /* 다음에 다시 옮겨도 결과는 같다 */ } });
  };
  var modeErr = null;
  try {
    ['po', 'sample'].forEach(function (mode) {
      var L = list.filter(function (x) { return x.op.mode === mode; });
      if (!L.length) return;
      try {
      tabVirtualHeld_(mode === 'sample' ? 'sp' : 'pg', function () {      // f480: 진행 기록은 Supabase 에 먼저(시트는 1분 작업이 바뀐 칸만)
      var p = readProgress_(mode);
      var ctx = journalCtx_(mode, true);
      var states = {}, metas = {}, last = {}, changed = {}, appends = [], appendIdx = {}, hist = [];
      stAll[mode] = states;
      L.forEach(function (x) {
        var op = x.op, id = op.id;
        var rec = findProg_(p, id);
        var st = states[id] || (states[id] = progState_(rec));
        try { hist = hist.concat(applyOp_(st, op, ctx)); } catch (e) { try { console.warn('장부 한 줄 적용 실패(' + x.key + '): ' + e.message); } catch (eW) { /* 넘어간다 */ } }   // 한 줄이 깨져도 나머지는 옮긴다
        metas[id] = op.meta || metas[id] || {};
        last[id] = op;
        var vals = progRowValues_(id, metas[id], st, op.who, new Date(op.at));
        if (rec) changed[rec.row] = vals;
        else if (appendIdx[id] !== undefined) appends[appendIdx[id]] = vals;
        else { appendIdx[id] = appends.length; appends.push(vals); }
      });
      // 이력부터(쓰기 전이라 마지막 행 찾기가 재계산을 기다리지 않는다) → 진행 줄 → 새 줄
      if (hist.length) { try { appendHistRows_(hist); } catch (e) { try { console.warn('장부 이력 쓰기 실패: ' + e.message); } catch (eW) { /* 넘어간다 */ } } }   // 이력 실패가 저장을 막지 않는다
      writeProgRows_(p, changed);
      if (appends.length) {
        var r0 = p.sh.getLastRow() + 1;
        ensureRows_(p.sh, r0 + appends.length - 1);
        p.sh.getRange(r0, 1, appends.length, RB.PROGRESS_HEAD.length).setValues(appends);
        try {
          var hn = cacheGet_(progHintKey_(mode)) || {};
          Object.keys(appendIdx).forEach(function (id) { hn[id] = r0 + appendIdx[id]; });
          cachePut_(progHintKey_(mode), hn, RB_TTL);
        } catch (e) { /* 넘어간다 */ }
      }
      // 첫 화면 캐시도 맞춘다(잠금 안이라 다른 저장과 겹치지 않는다)
      try {
        var ck = 'prog:v2:' + mode, cm = cacheGet_(ck);
        if (cm) {
          Object.keys(states).forEach(function (id) {
            var s = states[id];
            cm[id] = { checks: s.checks, notes: s.notes, dates: s.dates, ownerSet: s.ownerSet || '', updatedBy: last[id].who };
          });
          cachePut_(ck, cm, RB_TTL);
        }
      } catch (e) { /* 넘어간다 */ }
      });
      dropKeys(L);
      } catch (eMode) {        // 이 모드 장부는 남겨 두고(다음에 다시) 다른 모드 · 상태 올리기는 계속한다 — 예전엔 샘플 쪽 실패로 이미 지운 발주 장부의 상태 올리기가 사라졌다
        modeErr = modeErr || eMode;
        try { console.warn('장부 옮기기 실패(' + mode + '): ' + eMode.message); } catch (eW) { /* 넘어간다 */ }
        L.forEach(function (x) { gone[x.key] = 1; });          // 끝에서 지우지 않게(다음에 다시 옮긴다)
        delete stAll[mode];
      }
    });
    // 상신일 · 승인일 장부에 같이 적힌 '진행상태 올리기'(apiSetDate) — 잠금 안이라 여기서 한꺼번에(앞으로만 올린다)
    var bumps = {};
    list.forEach(function (x) {
      // 같은 장부 안에서 뒤에 그 날짜를 지웠거나 바꿨으면(상신일 지움 · 품의 취소) 올리지 않는다
      if (x.op.mode === 'po' && x.op.bump && x.op.meta && stAll.po) {
        var sB = (stAll.po || {})[x.op.id];
        if (sB && sB.dates && String(sB.dates[x.op.field] || '').slice(0, 10) !== String(x.op.value || '').slice(0, 10)) return;
        (bumps[x.op.bump] = bumps[x.op.bump] || []).push({ statusRow: 0, expect: x.op.meta });
      }
    });
    var bumped = 0;
    RB_STATE_ORDER.forEach(function (to) {
      if (!bumps[to]) return;
      try { bumped += bumpStatesLocked_(bumps[to], to); } catch (eB) { try { console.log('상태 올리기 실패: ' + eB.message); } catch (e5) { /* 넘어간다 */ } }
    });
    // 상신일 · 승인일을 지운 장부 — 진행상태도 남은 날짜 상태로 되돌린다(2026-10-29)
    var downs = {};
    list.forEach(function (x) {
      if (!(x.op.mode === 'po' && x.op.down && x.op.meta && stAll.po)) return;
      var sD = (stAll.po || {})[x.op.id];
      if (sD && sD.dates && sD.dates[x.op.field]) return;            // 그 뒤에 다시 넣었다
      var to = stateOfDates_(sD && sD.dates);
      (downs[to] = downs[to] || []).push({ statusRow: 0, expect: x.op.meta });
    });
    Object.keys(downs).forEach(function (to) {
      try { bumped += lowerStatesLocked_(downs[to], to); } catch (eD) { try { console.log('상태 되돌리기 실패: ' + eD.message); } catch (e6) { /* 넘어간다 */ } }
    });
    if (bumped) { cacheDrop_(rowsCacheKey_('po')); try { apRefreshSoon_(); } catch (eAp) { /* 20시에 */ } bumpVer_('r'); }
    bumpVer_('p');
  } finally {
    try { endVer_(outer); } catch (e) { /* 넘어간다 */ }
  }
  SpreadsheetApp.flush();                 // 시트에 확실히 들어간 뒤에 남은 장부(모드가 po · sample 이 아닌 줄)를 지운다
  list.forEach(function (x) { if (gone[x.key]) return; try { props.deleteProperty(x.key); } catch (e) { /* 다음에 다시 옮겨도 결과는 같다 */ } });
  if (list.some(function (x) { return x.op.bump || x.op.down; }) && typeof pdJournalPublish_ === 'function') { try { pdJournalPublish_(); } catch (ePj) { /* 1분 작업이 다시 */ } }      // f491: 남은 상태 올리기 건만
  if (typeof pgJournalPublish_ === 'function') { try { pgJournalPublish_(); } catch (ePg) { /* 1분 작업이 다시 */ } }      // f493: 남은 장부 건만(2분 안에 더한 것은 SQL 이 남김)
  if (modeErr) throw modeErr;          // 남겨 둔 장부는 다음 판에
  return list.length;
}

/**
 * 트리거: 1분마다 — 장부(진행 기록 · 이력)를 시트로 옮긴다(장부가 비었으면 잠금도 잡지 않는다).
 * 캐시 채우기(첫 화면 · BOM · 재고)는 10분 트리거 warmCaches 로 나눴다 — 1분마다 하면 실행 시간 한도를 많이 먹었다.
 */
/* f484: 1분 작업이 60초를 넘기면(11/14 68~117초) 다음 1분 작업이 겹쳐 돌아 잠금을 서로 기다렸다(사용자 저장 3분 대기의 한 원인).
 * 앞 실행이 아직 돌면 이번 1분은 건너뛴다. 표시는 4분 뒤 저절로 사라진다(실행이 6분 제한으로 끊겨 finally 가 안 돌아도). */
function journalDrain(e) {
  var cJd = null; try { cJd = CacheService.getScriptCache(); if (cJd.get('jd:busy')) { try { console.log('journalDrain 건너뜀 — 앞 실행이 아직 돎(' + cJd.get('jd:busy') + ')'); } catch (eL) { /* 넘어간다 */ } return; } cJd.put('jd:busy', new Date().toISOString().slice(11, 19), 240); } catch (eB) { cJd = null; }
  try { return journalDrainRun_(e); } finally { try { if (cJd) cJd.remove('jd:busy'); } catch (eR) { /* 넘어간다 */ } }
}
function journalDrainRun_(e) {
  RB_IS_BG = true;
  var JDT = { t0: Date.now(), last: Date.now(), L: [] }, jdm = function (lb) { var n = Date.now(), d = n - JDT.last; JDT.L.push([lb, d]); JDT.last = n; if (d > 3000) { try { PropertiesService.getScriptProperties().setProperty('rb.jdRun', Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss') + ' 시작 ' + Utilities.formatDate(new Date(JDT.t0), 'Asia/Seoul', 'HH:mm:ss') + ' · ' + JDT.L.filter(function (x) { return x[1] > 1000; }).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · ').slice(0, 800)); } catch (eJr) { /* 넘어간다 */ } } };      // f458: 끝까지 못 가고 잘려도 어디서 오래 걸렸는지      // f454: 단계별 시간
  requireTriggerOrAdmin_(e, RB_J_TRIGGER);
  try { if (typeof ufFlush_ === 'function') ufFlush_(); } catch (eUf) { /* 넘어간다 */ }      // f780: 외부 호출 셈 → 숨김 탭(10분마다)
  try { if (typeof ufPendLoad_ === 'function') ufPendLoad_(); } catch (eUp) { RB_PEND = null; }      // f780: 남은 일 표 — 없는 탭 · 표는 묻지 않음
  jdm('ufPend');
  try { if (typeof slackSampleDueTick_ === 'function') slackSampleDueTick_(); } catch (eSd) { /* 다음 1분에 */ }      // f584 매일 오후 4시 샘플 기한 슬랙
  try { if (typeof pjDbSelfTest_ === 'function') pjDbSelfTest_(); } catch (ePt) { /* 다음 1분에 */ }      // f338 진행 기록 직접
  jdm('pjDbSelfTest_');
  try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(true, true); } catch (ePj) { /* 다음 1분에 */ }
  jdm('pjDrainIn_');
  try { var Pz = PropertiesService.getScriptProperties(); if (!Pz.getProperty('rb.apClosed1113') && deployedBuildOk_()) { Pz.setProperty('rb.apClosed1113', new Date().toISOString()); Pz.setProperty('rb.apWant', '0'); } } catch (eAz) { /* 다음 1분에 */ }      // f443 1회: 종결 건 예정 줄을 뺀 규칙으로 AP 다시 쓰기
  jdm('L6');
  // 판 번호 표시(buildMark_)는 doGet 만 — 트리거는 배포 안 된 코드(HEAD)로 돌 수 있다
  var allKeys = PropertiesService.getScriptProperties().getKeys();
  // f274(2026-11-06): 끝난 1회성 데이터 수정(0086 · 0153 · 브랜드 1028 · GWP 0269)을 뺐다 — 속성 표시가 지워지면 다시 돌아 고친 데이터를 덮을 수 있었다.
  //   새 1회성 정리를 여기 넣을 때는 기한(Date.parse)을 같이 걸고, 끝나면 뺀다.
  // 2026-10-28: 끝난 1회성 정리 묶음(BOM 양식 옮기기 · fix1017~1021 · 품의 되돌림 · 정리 묶음)을 걸던 사슬을 뺐다.
  // 속성 표시가 지워지면 다시 돌아 데이터를 바꿀 수 있었고(품의 되돌림 등), 그 코드를 호출마다 불러왔다. 지금은 원가표만.
  try { costTableRefresh_(); } catch (eC) { try { console.log('원가표 실패: ' + eC.message); } catch (eC2) { /* 넘어간다 */ } }
  jdm('costTableRefresh_');
  try { sbMigrate_(); } catch (eMg) { try { console.log('Supabase SQL 실패: ' + eMg.message); } catch (eMg2) { /* 넘어간다 */ } }
  jdm('sbMigrate_');
  try { if (typeof issJobDrain_ === 'function' && !userWaiting_()) issJobDrain_(); } catch (eIj) { /* 다음 1분에 */ }      // f318 이슈 저장(Supabase 함수) → 시트
  jdm('issJobDrain_');
  try { if (typeof issDbSelfTest_ === 'function') issDbSelfTest_(); } catch (eIt) { /* 다음 1분에 */ }
  jdm('issDbSelfTest_');
  try { if (typeof qualDbSelfTest_ === 'function') qualDbSelfTest_(); } catch (eQt) { /* 다음 1분에 */ }
  jdm('qualDbSelfTest_');
  try { if (typeof linkDbSelfTest_ === 'function') linkDbSelfTest_(); } catch (eLt) { /* 다음 1분에 */ }
  jdm('linkDbSelfTest_');
  try { if (typeof odDbSelfTest_ === 'function') odDbSelfTest_(); } catch (eOt) { /* 다음 1분에 */ }      // f336 발주 수정 직접
  jdm('odDbSelfTest_');
  try { if (typeof odDrainIn_ === 'function') odDrainIn_(true, true); } catch (eOj) { /* 다음 1분에 */ }
  jdm('odDrainIn_');
  try { if (typeof closeDbSelfTest_ === 'function') closeDbSelfTest_(); } catch (eCt) { /* 다음 1분에 */ }      // f329 마감 저장 직접
  jdm('closeDbSelfTest_');
  try { if (typeof itemDbSelfTest_ === 'function') itemDbSelfTest_(); } catch (eIt2) { /* 다음 1분에 */ }      // f325 품목 정보 저장 직접      // f323 품목 링크 저장 직접      // f322 품질 기록 저장 직접
  jdm('itemDbSelfTest_');
  try { if (typeof itemSbSync_ === 'function') itemSbSync_(); } catch (eIs) { /* 다음 1분에 */ }      // f316 품목 DB 사본
  jdm('itemSbSync_');
  try { if (typeof tabReadSelfTest_ === 'function') tabReadSelfTest_(); } catch (eTr) { /* 다음 1분에 */ }      // f315 속도 B ② 탭 직접 읽기 시험
  jdm('tabReadSelfTest_');
  try { if (typeof noteDbSelfTest_ === 'function') noteDbSelfTest_(); } catch (eNt) { try { console.log('메모장 Supabase 시험 실패: ' + eNt.message); } catch (eNt2) { /* 넘어간다 */ } }      // 속도 B 1단계(통과하면 한 번만)
  jdm('noteDbSelfTest_');
  try { sbStatusDump_(); } catch (eSs) { try { console.log('Supabase 상태 실패: ' + eSs.message); } catch (eSs2) { /* 넘어간다 */ } }
  jdm('sbStatusDump_');
  try { if (typeof sampleDelDrain_ === 'function' && !userWaiting_()) sampleDelDrain_(); } catch (eDq) { try { console.log('샘플 지우기 보관 대기열 실패: ' + eDq.message); } catch (eDq2) { /* 넘어간다 */ } }
  jdm('sampleDelDrain_');
  try { if (typeof bomSemiRecodeRun_ === 'function' && deployedBuildOk_()) bomSemiRecodeRun_(); } catch (eRc) { try { console.log('반제품 코드 바꾸기 실패: ' + eRc.message); } catch (eRc2) { /* 넘어간다 */ } }
  jdm('bomSemiRecodeRun_');
  try { if (typeof bomSemiStartFix_ === 'function' && deployedBuildOk_()) bomSemiStartFix_(); } catch (eSs) { try { console.log('반제품 BOM 차수 맞추기 실패: ' + eSs.message); } catch (eSs2) { /* 넘어간다 */ } }
  jdm('bomSemiStartFix_');
  try { if (typeof gwpAttEnsure_ === 'function') gwpAttEnsure_(); } catch (eGa) { /* 결과는 _실행판_GWP첨부점검 */ }      // f380 GWP 첨부 링크
  jdm('gwpAttEnsure_');
  try { if (typeof gwpLinksEnsure_ === 'function' && deployedBuildOk_()) gwpLinksEnsure_(); } catch (eGl) { try { console.log('GWP 링크 채우기 실패: ' + eGl.message); } catch (eGl2) { /* 넘어간다 */ } }
  jdm('gwpLinksEnsure_');
  try { if (typeof poCancelProgDrain_ === 'function') poCancelProgDrain_(); } catch (ePcq) { try { PropertiesService.getScriptProperties().setProperty('rb.pcProgErr', new Date().toISOString() + ' ' + ePcq.message); } catch (ePcq2) { /* 넘어간다 */ } }      // f651: 기안 원복 뒤 남은 상신일 · 승인일
  try { if (typeof qcUiPub_ === 'function' && deployedBuildOk_()) qcUiPub_(false); } catch (eQc) { try { PropertiesService.getScriptProperties().setProperty('rb.qcuiErr', new Date().toISOString() + ' ' + eQc.message); } catch (eQc2) { /* 넘어간다 */ } }      // f687: 견적서 변환기 화면 묶음을 Supabase 에(새 판 한 번)
  try { if (typeof vevImport1209_ === 'function' && deployedBuildOk_()) { vevImport1209_(); if (typeof vevImport1209b_ === 'function') vevImport1209b_(); if (typeof vevFix1209c_ === 'function') vevFix1209c_(); } } catch (eVv) { try { PropertiesService.getScriptProperties().setProperty('rb.vevImp1209err', new Date().toISOString() + ' ' + eVv.message); } catch (eVv2) { /* 넘어간다 */ } }      // f683 1회: 협력사 평가 이전 평가 15건
  try { if (typeof vevDbTick_ === 'function' && deployedBuildOk_()) vevDbTick_(); } catch (eVd) { try { PropertiesService.getScriptProperties().setProperty('rb.vevDbErr', new Date().toISOString() + ' ' + eVd.message); } catch (eVd2) { /* 넘어간다 */ } }      // f687: 협력사 평가 Supabase 원본 · 시트 사본
  try { if (typeof mstDbTick_ === 'function' && deployedBuildOk_()) mstDbTick_(); } catch (eMd) { try { PropertiesService.getScriptProperties().setProperty('rb.mstDbErr', new Date().toISOString() + ' ' + eMd.message); } catch (eMd2) { /* 넘어간다 */ } }      // f747: 부자재 사용 이력 Supabase 원본 · 시트 사본
  try { if (typeof vevTtTick_ === 'function' && deployedBuildOk_()) vevTtTick_(); } catch (eVt) { try { PropertiesService.getScriptProperties().setProperty('rb.vevTtErr', new Date().toISOString() + ' ' + eVt.message); } catch (eVt2) { /* 넘어간다 */ } }      // f749: 협력사 평가표 설정 Supabase 원본 · 시트 사본
  try { if (typeof qcDbTick_ === 'function' && deployedBuildOk_()) qcDbTick_(); } catch (eQd) { try { PropertiesService.getScriptProperties().setProperty('rb.qcDbErr', new Date().toISOString() + ' ' + eQd.message); } catch (eQd2) { /* 넘어간다 */ } }      // 작업자 B: 견적 변환 시트 저장 · 이력 Supabase 원본 · 시트 사본
  try { if (typeof csetDbTick_ === 'function' && deployedBuildOk_()) csetDbTick_(); } catch (eCs) { try { PropertiesService.getScriptProperties().setProperty('rb.csetDbErr', new Date().toISOString() + ' ' + eCs.message); } catch (eCs2) { /* 넘어간다 */ } }      // 작업자 C: 설정 목록 · 링크 Supabase 원본 · 설정 탭 사본
  try { if (typeof mgdDbTick_ === 'function' && deployedBuildOk_()) mgdDbTick_(); } catch (eMg) { try { PropertiesService.getScriptProperties().setProperty('rb.mgdDbErr', new Date().toISOString() + ' ' + eMg.message); } catch (eMg2) { /* 넘어간다 */ } }      // 작업자 D: 품목 삭제 · 회신 받음 · 항목 일괄 처리 Supabase 먼저(m310~m313)
  try { if (typeof mstStkTick_ === 'function' && deployedBuildOk_()) mstStkTick_(); } catch (eMs) { try { PropertiesService.getScriptProperties().setProperty('rb.mstStkErr', new Date().toISOString() + ' ' + eMs.message); } catch (eMs2) { /* 넘어간다 */ } }      // f749: 부자재 재고 줄 Supabase 원본 · 시트 사본
  try { if (typeof mstLnkDbTick_ === 'function' && deployedBuildOk_()) mstLnkDbTick_(); } catch (eMl) { try { PropertiesService.getScriptProperties().setProperty('rb.mstLnkErr', new Date().toISOString() + ' ' + eMl.message); } catch (eMl2) { /* 넘어간다 */ } }      // f753: 부자재 재고 발주 연결 Supabase 원본 · 시트 사본
  try { if (typeof mstDspDbTick_ === 'function' && deployedBuildOk_()) mstDspDbTick_(); } catch (eMp) { try { PropertiesService.getScriptProperties().setProperty('rb.mstDspErr', new Date().toISOString() + ' ' + eMp.message); } catch (eMp2) { /* 넘어간다 */ } }      // f775: 부자재 폐기 Supabase 원본 · 시트 사본
  try { if (typeof fix1216a_ === 'function') fix1216a_(); } catch (eFxJ) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1216a', 'err ' + new Date().toISOString() + ' ' + eFxJ.message); } catch (eFxJ2) { /* 넘어간다 */ } }      // f778 1회: HD457352차 품목코드 H0020AA1 → H0002AA1
  try { if (typeof fix1229b_ === 'function') fix1229b_(); } catch (eFxM) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1229b', 'err ' + new Date().toISOString() + ' ' + eFxM.message); } catch (eFxM2) { /* 넘어간다 */ } }      // f887 1회: 구매 포털에 2027 재고 시트 5개
  try { if (typeof fix1229a_ === 'function') fix1229a_(); } catch (eFxL) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1229a', 'err ' + new Date().toISOString() + ' ' + eFxL.message); } catch (eFxL2) { /* 넘어간다 */ } }      // f886 1회: 샘플 업체명 우성 → 우성플라테크
  try { if (typeof fix1217a_ === 'function') fix1217a_(); } catch (eFxK) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1217a', 'err ' + new Date().toISOString() + ' ' + eFxK.message); } catch (eFxK2) { /* 넘어간다 */ } }      // f795 1회: 웰코스 오버캡 합친 칸 단가 비움
  try { if (typeof dbg1217a_ === 'function') dbg1217a_(); } catch (eDbA) { try { PropertiesService.getScriptProperties().setProperty('rb.dbg1217a', 'err ' + eDbA.message); } catch (eDbA2) { /* 넘어간다 */ } }      // f798 1회 진단: 일일보고 입고
  try { if (typeof fix1215c_ === 'function') fix1215c_(); } catch (eFxI) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1215c', 'err ' + new Date().toISOString() + ' ' + eFxI.message); } catch (eFxI2) { /* 넘어간다 */ } }      // f772 1회: M0208AA1 · M0210AA1 공용 자재 초도 22·25차 → 1차
  try { if (typeof fix1215b_ === 'function') fix1215b_(); } catch (eFxH) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1215b', 'err ' + new Date().toISOString() + ' ' + eFxH.message); } catch (eFxH2) { /* 넘어간다 */ } }      // f758 1회: HP0053TB1 재고에 H0053AA1 2차 발주 걸기
  try { if (typeof fix1215a_ === 'function') fix1215a_(); } catch (eFxG) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1215a', 'err ' + new Date().toISOString() + ' ' + eFxG.message); } catch (eFxG2) { /* 넘어간다 */ } }      // f756 1회: 코스맥스 아이팩 튜브 재고 매칭 HP0053TB2 → TB1
  try { if (typeof fix1211a_ === 'function') fix1211a_(); } catch (eFxF) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1211a', 'err ' + new Date().toISOString() + ' ' + eFxF.message); } catch (eFxF2) { /* 넘어간다 */ } }      // f725 1회: 채번만 되고 BOM 에 안 쓰인 자재코드 26개 품목 DB 에서 지움
  try { if (typeof fix1210c_ === 'function') fix1210c_(); } catch (eFxE) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1210c', 'err ' + new Date().toISOString() + ' ' + eFxE.message); } catch (eFxE2) { /* 넘어간다 */ } }      // f723 1회: 변경이력 시각 칸 빈 줄 채우기(Supabase)
  try { if (typeof fix1210b_ === 'function') fix1210b_(); } catch (eFxD) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1210b', 'err ' + new Date().toISOString() + ' ' + eFxD.message); } catch (eFxD2) { /* 넘어간다 */ } }      // f719 1회: 키로아 튜브 tensoar 견적서 칸에 변환 엑셀
  try { if (typeof fix1210a_ === 'function') fix1210a_(); } catch (eFxC) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1210a', 'err ' + new Date().toISOString() + ' ' + eFxC.message); } catch (eFxC2) { /* 넘어간다 */ } }      // f718 1회: 키로아 튜브 tensoar 1차 → D40 150ml 튜브 안
  try { if (typeof fix1207e_ === 'function') fix1207e_(); } catch (eFxB) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1207e', 'err ' + new Date().toISOString() + ' ' + eFxB.message); } catch (eFxB2) { /* 넘어간다 */ } }      // f659 1회: BOM 파일 원가검색_자동 M0247AA2 옛 줄 지움
  try { if (typeof fix1207d_ === 'function') fix1207d_(); } catch (eFxA) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1207d', 'err ' + new Date().toISOString() + ' ' + eFxA.message); } catch (eFxA2) { /* 넘어간다 */ } }      // f656 1회: HP0085TB1 1차(39E9E5) 품목명 = 품목 DB
  try { if (typeof fix1207c_ === 'function') fix1207c_(); } catch (eFx9) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1207c', 'err ' + new Date().toISOString() + ' ' + eFx9.message); } catch (eFx92) { /* 넘어간다 */ } }      // f653 1회: M0246AA1 1차(2A7387) 품의번호 MTB2B-20270131-03
  try { if (typeof fix1207b_ === 'function') fix1207b_(); } catch (eFx8) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1207b', 'err ' + new Date().toISOString() + ' ' + eFx8.message); } catch (eFx82) { /* 넘어간다 */ } }      // f652 1회: M0207AA2 1차 · 2차 품의번호 · 결재번호 · 진행상태 되돌리기
  try { if (typeof fix1207Doc_ === 'function') fix1207Doc_(); } catch (eFx7) { try { PropertiesService.getScriptProperties().setProperty('rb.fix1207Err', new Date().toISOString() + ' ' + eFx7.message); } catch (eFx72) { /* 넘어간다 */ } }      // f651 1회: M0207AA2 1차 품의번호 되살리기
  try { if (typeof gwpPushOnce_ === 'function') gwpPushOnce_(); } catch (eGpp) { try { console.log('GWP 프로젝트 보내기 실패: ' + eGpp.message); } catch (eGpp2) { /* 넘어간다 */ } }      // f612: 진행 중 실행판 프로젝트 12건 GWP 로(한 번)
  try { if (typeof qcUiPub_ === 'function') qcUiPub_(false); } catch (eQu) { /* f737: 견적서 변환기 화면 묶음을 판마다 한 번 Supabase 에 */ }
  try { gwpPrefetch_(); } catch (eGp) { try { console.log('GWP 미리 받기 실패: ' + eGp.message); } catch (eGp2) { /* 넘어간다 */ } }
  jdm('gwpPrefetch_');
  // f617: gwpDebugDump_(f89 점검 · 판마다 한 번) 뺌 — 배포 직후 1분 작업을 89초 잡았다
  try { sheetAudit_(); } catch (eSa) { try { console.log('시트 점검 실패: ' + eSa.message); } catch (eSa2) { /* 넘어간다 */ } }
  jdm('sheetAudit_');
  try { bomDebugDump_(); } catch (eDd0) { try { console.log('BOM 점검 실패: ' + eDd0.message); } catch (eDd1) { /* 넘어간다 */ } }
  jdm('bomDebugDump_');
  try { if (!userWaiting_()) bomLaterDrain_(); } catch (eBl) { try { console.log('BOM 미룬 일 실패: ' + eBl.message); } catch (eBl2) { /* 넘어간다 */ } }
  jdm('bomLaterDrain_');
  try { var Pa = PropertiesService.getScriptProperties(); if (!Pa.getProperty('rb.lnAutoOn') && deployedBuildOk_()) { Pa.setProperty('rb.lnAutoOn', new Date().toISOString()); Pa.setProperty('SB_LINES_FIRST', '1'); RB_SBL = null; } } catch (eLa) { /* 넘어간다 */ }      // f122: 지급 줄 Supabase 먼저 — 한 번 켠다(끄면 다시 켜지 않음)
  jdm('L46');
  try { if (!userWaiting_()) linesLaterDrain_(); } catch (eLn) { try { console.log('지급 탭 맞추기 실패: ' + eLn.message); } catch (eLn2) { /* 넘어간다 */ } }      // 지급 줄 가상 저장(LinesShim.js)의 시트 맞추기 · 전체 맞추기
  jdm('linesLaterDrain_');
  try { progPoAutoArm_(); } catch (ePg) { /* 넘어간다 */ }      // 진행 기록 장부 먼저(SB_PROG_FIRST) · 발주 DB 지급 줄 가상 저장(SB_PO_FIRST) — 한 번 저절로 켜기(rb.pgAutoArm · rb.poAutoArm = 0 이면 안 켬)
  jdm('progPoAutoArm_');
  // 샘플 가상 저장(SampleShim.js)의 시트 맞추기 · 전체 맞추기. 한 번 저절로 켜기는 rb.smAutoArm = 1 일 때만(기본 안 켬 — 그 안에서)
  try { if (!userWaiting_()) sampleLaterDrain_(); } catch (eSm) { try { console.log('샘플 탭 맞추기 실패: ' + eSm.message); } catch (eSm2) { /* 넘어간다 */ } }
  jdm('sampleLaterDrain_');
  // 마감 가상 저장(CloseShim.js)의 시트 맞추기 · 전체 맞추기 · 한 번 저절로 켜기(rb.clAutoArm 이 '0' 이 아니면)
  try { closeLaterDrain_(); } catch (eCl) { try { console.log('마감 탭 맞추기 실패: ' + eCl.message); } catch (eCl2) { /* 넘어간다 */ } }
  jdm('closeLaterDrain_');
  // 이슈 · 품질 · 품목 링크 가상 저장(TabShim.js)의 시트 맞추기 · 전체 맞추기 · 탭마다 한 번 저절로 켜기(rb.<탭키>AutoArm 이 '0' 이 아니면)
  try { var Pn = PropertiesService.getScriptProperties(); if (!Pn.getProperty('rb.pdHead2') && deployedBuildOk_() && Pn.getProperty('SB_PODB_FIRST') === '1') { Pn.setProperty('rb.pdHead2', new Date().toISOString()); tvDirty_('pd', '머리글에 품목명 열 더함(f469) — 다시 맞춤'); } } catch (ePn) { /* 넘어간다 */ }
  try { var Pg = PropertiesService.getScriptProperties(); if (!Pg.getProperty('rb.pgOn1114') && deployedBuildOk_()) { Pg.setProperty('rb.pgOn1114', new Date().toISOString()); Pg.setProperty('SB_PG_FIRST', '1'); Pg.setProperty('SB_SP_FIRST', '1'); RB_TV_DEFS = null; RB_TVS = {}; } } catch (ePg) { /* 넘어간다 */ }      // f480: 진행 기록 Supabase 먼저 — 한 번 켠다
  try { var Pq = PropertiesService.getScriptProperties(); if (!Pq.getProperty('rb.pdOn1113') && deployedBuildOk_()) { Pq.setProperty('rb.pdOn1113', new Date().toISOString()); Pq.setProperty('SB_PODB_FIRST', '1'); RB_TV_DEFS = null; RB_TVS = {}; } } catch (ePq) { /* 넘어간다 */ }      // f466: 발주 DB Supabase 먼저 — 한 번 켠다(끄려면 SB_PODB_FIRST 를 지움)
  try { if (!userWaiting_()) etaResync_(); } catch (eEr) { /* 다음에 */ }      // f482
  try { if (!userWaiting_() && typeof closeLeftSweep_ === 'function') closeLeftSweep_(); } catch (eCls) { /* 다음에 */ }      // f486 종결 건 남은 예정 줄
  try { if (!userWaiting_()) tvLaterDrain_(); } catch (eTv) { try { console.log('작은 탭 맞추기 실패: ' + eTv.message); } catch (eTv2) { /* 넘어간다 */ } }
  jdm('tvLaterDrain_');
  // f247: 견적 → GWP — 견적을 저장했으면 바로(시트 맞추기 뒤) · 아니어도 15분마다 한 번(회사용)
  try { if (typeof gwpOutTick_ === 'function') gwpOutTick_(); } catch (eGo) { try { console.log('GWP 연동 실패: ' + eGo.message); } catch (eGo2) { /* 넘어간다 */ } }      // f260 켠 뒤 5분마다(회신 · 발주 · 샘플 · 일정 · 부자재 확정 · 받기)
  jdm('gwpOutTick_');
  try { if (typeof gwpqDirtyRun_ === 'function') gwpqDirtyRun_(); } catch (eGq) { try { console.log('GWP 견적 보내기 실패: ' + eGq.message); } catch (eGq2) { /* 넘어간다 */ } }
  jdm('gwpqDirtyRun_');
  try { if (typeof mcGwpPublish_ === 'function') mcGwpPublish_(); } catch (eMc) { /* 다음 1분에 */ }      // f614(mc): GWP 화면 읽기 사본(연결 · 회신 대기 · 받기 · 파일 상태 · 꺼짐) — 바뀐 것만
  jdm('mcGwpPublish_');
  var keys = allKeys.filter(function (k) { return k.indexOf(RB_J) === 0; });
  // 발주 DB 필터 풀기는 누가 저장해 장부가 쌓였을 때만(+ 10분 작업) — 예전엔 아무도 안 써도 1분마다 시트를 열어(하루 1,440번)
  // 트리거 실행 시간을 썼다(개인 Gmail 계정은 하루 90분 한도 — 넘으면 장부 옮기기까지 멈춘다)
  if (keys.length) { try { ordFilterOff_(); } catch (eFo) { try { console.log('발주 DB 필터 풀기 실패: ' + eFo.message); } catch (eFo2) { /* 넘어간다 */ } } }
  jdm('ordFilterOff_');
  // 발주일 지킴도 같이(장부가 있을 때) — 저장 뒤 3일 동안 1분마다 시트를 열던 것을 10분 작업에도 나눠 둔다
  if (keys.length) { try { if (allKeys.indexOf(RB_ORDG_PROP) > -1) ordGuardCheck_(); } catch (eOg) { try { console.log('발주일 지킴 실패: ' + eOg.message); } catch (eOg2) { /* 넘어간다 */ } } }
  jdm('ordGuardCheck_');
  if (allKeys.some(function (k) { return k.indexOf(RB_H) === 0; })) {
    var lockH = pdLock_();
    if (bgTryLock_(lockH, 10000, 'journalDrain')) {      // f503(sf2)
      var tH = Date.now(), nH = 0;
      try { nH = drainHist_(); } catch (eH) { try { console.log('이력 장부 옮기기 실패: ' + eH.message); } catch (e3) { /* 넘어간다 */ } } finally { lockH.releaseLock(); }
      try { console.log('drainHist ' + nH + '줄 ' + (Date.now() - tH) + 'ms'); } catch (e4) { /* 넘어간다 */ }
    }
  }
  jdm('블록 73');
  // 발주 DB 칸 쓰기 장부(PodbLater.js · SB_PODB_LATER) — 한 번 저절로 켜기(rb.pdAutoArm 이 '0' 이 아니면) · 진행 기록 장부보다 먼저 옮긴다
  try { podbAutoArm_(); } catch (ePa) { /* 넘어간다 */ }
  jdm('podbAutoArm_');
  if (allKeys.some(function (k) { return k.indexOf(RB_PD) === 0; })) { try { podbLaterDrain_(); } catch (ePd) { try { console.log('발주 DB 장부 옮기기 실패: ' + ePd.message); } catch (ePd2) { /* 넘어간다 */ } } }
  jdm('podbLaterDrain_');
  if (keys.length) {
    var lock = pdLock_();
    if (bgTryLock_(lock, 60000, 'journalDrain')) {      // f503(sf2)      // f484: 기다리는 저장이 있으면 다음 1분에
      var t0 = Date.now(), n = 0, prevL = RB_LOCK_OBJ, pdOn = podbLaterOn_();
      if (pdOn) RB_LOCK_OBJ = lock;           // 상태 올리기가 발주 DB 장부 걸린 칸을 쓰면 그 자리에서 옮긴다 — 잠금을 다시 잡지 않게(잡았다 놓으면 이 잠금까지 풀린다)
      try { n = drainJournal_(); } finally { lock.releaseLock(); if (pdOn) RB_LOCK_OBJ = prevL; }
      try { console.log('journalDrain ' + n + '줄 ' + (Date.now() - t0) + 'ms'); } catch (e2) { /* 넘어간다 */ }
    }
  }
  jdm('블록 85');
  try { if (typeof pjDrainIn_ === 'function') pjDrainIn_(true, true); } catch (ePj2) { /* 다음 1분에 */ }      // f434: 장부 옮기기로 잠금을 놓은 바로 뒤에 한 번 더(상신 완료 등)
  jdm('pjDrainIn_');
  try { if (typeof lnGatePublish_ === 'function') lnGatePublish_(false); } catch (eLg) { /* 다음 1분에 */ }      // f485
  try { if (typeof pdConfPublish_ === 'function') { pdConfPublish_(false); pdJournalPublish_(); pdxDrainIn_(); pdDirectSelfTest_(); } } catch (ePdx) { try { console.log('발주 DB 직접 저장 맞추기 실패: ' + ePdx.message); } catch (ePdx2) { /* 다음 1분에 */ } }      // f491
  jdm('pdxDrainIn_');
  try { if (typeof poConfPublish_ === 'function') { poConfPublish_(false); poDirectSelfTest_(); } } catch (ePo) { try { console.log('발주 등록 직접 저장 설정 실패: ' + ePo.message); } catch (ePo2) { /* 넘어간다 */ } }      // f497
  try { if (typeof mdDirectTick_ === 'function') mdDirectTick_(); } catch (eMd) { /* 다음 1분에 */ }      // md(f614): 잔량 마감 · 공지 직접 — 켜짐 · 자체 시험 · 공지 사본
  try { if (typeof cfDirectTick_ === 'function') cfDirectTick_(); } catch (eCfx) { try { console.log('일일보고 · BOM 설정 직접 저장 맞추기 실패: ' + eCfx.message); } catch (eCfx2) { /* 넘어간다 */ } }      // f497
  try { if (typeof pgConfPublish_ === 'function') { pgConfPublish_(false); pgJournalPublish_(); pgxDrainIn_(); pgDirectSelfTest_(); } } catch (ePgx) { try { console.log('진행 기록 직접 저장 맞추기 실패: ' + ePgx.message); } catch (ePgx2) { /* 다음 1분에 */ } }      // f493
  try { if (typeof kvSeed_ === 'function') kvSeed_(); } catch (eKv) { /* 다음 1분에 */ }      // f497: 설정 값(옛 코드 그대로 · 네고 · 마감 상신) 원본을 rb_conf 로 한 번
  try { if (typeof odConfPublish_ === 'function') { odConfPublish_(false); odDirectSelfTest_(); } } catch (eOdx) { try { console.log('발주 수정 직접 저장 설정 실패: ' + eOdx.message); } catch (eOdx2) { /* 다음 1분에 */ } }      // f497
  jdm('pgxDrainIn_');
  try { if (typeof sm2Tick_ === 'function') sm2Tick_(); } catch (eSm2) { /* 다음 1분에 */ }
  try { if (typeof maTick_ === 'function') maTick_(); } catch (eMa) { /* 다음 1분에 */ }      // f614: 화면 직접 첫 화면 표시(rb_conf maConf)
  try { if (typeof matDbTick_ === 'function') matDbTick_(); } catch (eMi) { /* 다음 1분에 */ }      // BOM 자재 입고 — 켜기(자체 시험 · 시트에서 옮김) · 시트 사본 맞추기
  jdm('matDbTick_');      // f497: 샘플 직접 저장 2 — 켜짐 · 자체 시험 · 뒤처리(보기 탭 · 보관)
  // 2026-11-02 담당자(전체가 느리다): 첫 화면 목록 · 오늘 보고서 미리 준비를 10분 작업에서 1분 작업으로도 —
  // 누가 저장하면 캐시가 비고, 10분 작업이 돌 때까지 다음에 여는 사람이 첫 화면 6초 · 보고서 20초를 기다렸다.
  // 근무 시간(7~21시) · 배포판과 같은 코드일 때만, 비어 있을 때만 한다(차 있으면 캐시 칸 수만 보고 끝 — 1초 안).
  try {
    var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
    if (hh >= 6 && hh < 24 && deployedBuildOk_()) { RB_EDITOR_OK = true; warmBoot_(); dailyWarm_(); warmMisc_(); }      // f171: 6~24시(예전 7~21시 — 21시 넘어 열면 서버가 식어 첫 화면 10초)
  } catch (eWm) { try { console.log('1분 미리 준비 실패: ' + eWm.message); } catch (eWm2) { /* 넘어간다 */ } }
  jdm('warmBoot_');      // f484: 예전엔 이 시간이 'schedDump_' 로 찍혔다
  try { if (typeof mbSnapTick_ === 'function' && deployedBuildOk_()) mbSnapTick_(); } catch (eMb) { try { PropertiesService.getScriptProperties().setProperty('rb.mbSnapErr', new Date().toISOString() + ' ' + String(eMb && eMb.message || eMb).slice(0, 200)); } catch (eMb2) { /* 넘어간다 */ } }      // f614(mb): 읽기 사본(미리 계산 → Supabase)
  jdm('mbSnapTick_');
  // 데이터 점검(Audit.js · 읽기만) — 1시간에 한 번 · 한 번에 25초 안(남으면 다음 1분에 이어서) → 요약 파일 '데이터 점검' 탭.
  // 맞추기 · 장부 옮기기 뒤에 둔다(대기열이 비어 있어야 Supabase 사본과 시트를 칸 단위로 비교한다)
  // f484: schedDump_(f167 일회성 덤프)는 판이 바뀔 때마다 발주 DB · 지급 줄 전체를 다시 읽어(20초+) 뺐다. 필요하면 편집기에서 schedDump_ 를 직접 실행.
  try { dataAudit_(); } catch (eDa) { try { console.log('데이터 점검 실패: ' + eDa.message); } catch (eDa2) { /* 넘어간다 */ } }
  jdm('dataAudit_');
  // 지급 줄 가상 저장이 미룬 AP 다시 쓰기(apRebuildLater_) — 맨 끝에(오래 걸릴 수 있다)
  try { apWantRun_(0); } catch (eAw) { try { console.log('AP 다시 쓰기(미룸) 실패: ' + eAw.message); } catch (eAw2) { /* 넘어간다 */ } }
  jdm('apWantRun_');
  try {
    var tot = Date.now() - JDT.t0, top = JDT.L.slice().sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5).map(function (x) { return x[0] + ' ' + Math.round(x[1] / 1000) + '초'; }).join(' · ');
    var Pj = PropertiesService.getScriptProperties(), at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss');
    Pj.setProperty('rb.jdLast', at + ' 전체 ' + Math.round(tot / 1000) + '초 · ' + top);
    if (tot > 60000) { var S0 = []; try { S0 = JSON.parse(Pj.getProperty('rb.jdSlow') || '[]'); } catch (eS) { S0 = []; } S0.push(at + ' 전체 ' + Math.round(tot / 1000) + '초 · ' + top); Pj.setProperty('rb.jdSlow', JSON.stringify(S0.slice(-5))); }
  } catch (eJt) { /* 넘어간다 */ }
}

/**
 * 트리거: 10분마다
 *  ① 발주 첫 화면 캐시가 비어 있으면 미리 채워 둔다. 지급 줄 저장 · 입고 · 발주 수정 때마다 목록 캐시를 버리고,
 *     6시간 쓰지 않으면 캐시가 사라져서, 다음에 여는 사람이 '최신 값을 불러오는 중'으로 5~8초 기다렸다.
 *  ② BOM · 재고시트 입고예정 캐시도 채운다.
 *  ③ 두 트리거가 겹쳐 만들어졌으면 하나만 남긴다.
 */
function warmCaches(e) {
  requireTriggerOrAdmin_(e, RB_W_TRIGGER);
  RB_IS_BG = true;      // f503(sf2): 트리거 실행 — 사람 저장이 잠금을 기다리면 비켜 준다(bgTryLock_ · bgYield_)
  // 시트를 고치는 정리는 이 코드(HEAD)가 배포판과 같을 때만 — 다르면 캐시 채우기(읽기)만 한다
  var depOk = deployedBuildOk_();
  if (depOk) RB_EDITOR_OK = true;                         // 트리거 · 관리자 — 첫 화면 정리(진행 기록 옮기기 등)까지 한다
  try { CacheService.getScriptCache().remove('j:trig2'); journalTriggerEnsure_(); } catch (eT) { try { console.warn('트리거 확인 실패: ' + eT.message); } catch (e0) { /* 넘어간다 */ } }
  warmBoot_();
  try { bomDebugDump_(); } catch (eDd) { try { console.log('BOM 점검 실패: ' + eDd.message); } catch (eDd2) { /* 넘어간다 */ } }
  try { var cA = CacheService.getScriptCache(); var hhA = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H')); /* f115: 전체 탭 사본은 새벽 2~5시에만 — 낮에 31개 탭을 통째로 읽으면 시트가 몇 분씩 막혔다 */ if (hhA >= 2 && hhA < 5 && sbKey_() && (!cA.get('sb:allAt') || Number(PropertiesService.getScriptProperties().getProperty('rb.sbAllNext') || 0) > 0)) { cA.put('sb:allAt', '1', 3500); sbSyncAll_(120000); } } /* 모든 탭은 1시간에 한 번(f100 — 10분마다 통째로 읽어 시트를 느리게 했다) · 다 못 했으면 다음 10분에 이어서 */ catch (eSbA) { try { console.log('Supabase 전체 사본 실패: ' + eSbA.message); } catch (eSbA2) { /* 넘어간다 */ } }      // 10분마다 모든 탭(f95)
  try { if (sbKey_() && (!bomSbFirstOn_() || PropertiesService.getScriptProperties().getProperty(RB_SB_DIRTY))) sbSyncBom_(); } catch (eSbF) { try { console.log('Supabase 전체 맞추기 실패: ' + eSbF.message); } catch (eSbF2) { /* 넘어간다 */ } }      // 10분마다 BOM 전체(f91)
  try { perfDigest_(); } catch (ePd) { try { console.log('속도 요약 실패: ' + ePd.message); } catch (ePd2) { /* 넘어간다 */ } }
  if (depOk) {
    try { stepsV2bFix_(); } catch (eV2b) { /* 다음에 */ }
    try { if (stepsV2Done_()) CacheService.getScriptCache().put('rb:stepsv', '2', 21600); } catch (eSv) { /* 넘어간다 */ }      // 열어 둔 옛 단계 화면에 새로고침 안내
    try { var v2 = stepsV2Migrate_(); if (v2 && v2.rows !== undefined) console.log('발주 단계 새 순서 옮김 ' + JSON.stringify(v2)); } catch (eV2) { try { console.error('발주 단계 옮기기 실패: ' + eV2.message); } catch (e9) { /* 넘어간다 */ } }
    try { var shS = sheet_(RB.SAMPLE_TAB); if (shS) { sampleIdsEnsure_(shS); sampleProgMergeSplits_(); } } catch (eS) { /* 다음에 */ }   // 시트에 손으로 적은 샘플 줄 · 빈 줄 정리(캐시가 살아 있어도)
    try { statusIdsEnsure_(statusSheet_()); } catch (eO) { /* 다음에 */ }
    try { ordFilterOff_(); } catch (eFo) { /* 다음에 */ }
    try { if (PropertiesService.getScriptProperties().getProperty(RB_ORDG_PROP)) ordGuardCheck_(); } catch (eOg) { /* 다음에 */ }
    try { bomNameSync_(); } catch (eN) { /* 다음에 */ }        // BOM 품목명을 품목 DB 이름으로(10분마다 — 다른 게 없으면 읽기만)
    try { bomStampIds_(); } catch (eI) { /* 다음에 */ }
    try { var cfP = bomCompFollow_(true); if (cfP && cfP.바꿀줄) bomVirtual_(function () { return bomCompFollow_(); }); } catch (eCf) { /* 다음에 */ }      // f403: 바꿀 줄이 있을 때만 · 가상 저장(Supabase 먼저) 안에서 — 시트에 바로 쓰면 BOM 직접 저장이 멈췄다
    // f260: 회신 · 발주 → GWP 는 1분 작업(gwpOutTick_)으로 옮겼다 — 여기선 새 판을 열 때까지 쉬어 한 번도 안 돌았다
    try { archiveMonthly_(); } catch (eAr) { try { console.error('기록 보관 실패: ' + eAr.message); } catch (e9) { /* 넘어간다 */ } }      // 기록 탭 12개월 지난 줄 → 기록 보관 파일(한 달에 한 번 · 새벽)      // 세트 구성 완제품 줄에 통으로 든 단품 합계 → 그 제품 줄 값
  }
  if (depOk && typeof maDeepTick_ === 'function') maDeepTick_();      // f614: 예전 화면의 10분 '통째로 다시 읽기'(정리 쓰기)를 서버가 한 번
  if (typeof warmBom_ === 'function') warmBom_();
  if (typeof warmStock_ === 'function') warmStock_();     // 재고시트 입고예정(25분마다)
  if (typeof dailyWarm_ === 'function') dailyWarm_();             // 일일보고: 근무 시간엔 5분마다 미리 계산(열 때 바로)
}

/**
 * 화면이 처음 부를 때 시트를 통째로 읽는 목록들(2026-11-02 f68 — 업체 목록 6초 · 지난 발주 단가 6~12초 · 이슈 · BOM 품목 목록):
 * 서버 캐시가 비었으면 1분 작업이 미리 채운다. 차 있으면 캐시 칸 수만 보고 끝(1초 안). 한 번에 20초를 넘기면 나머지는 다음 1분에.
 */
function warmMisc_() {
  var t0 = Date.now(), c = CacheService.getScriptCache(), done = [];
  var jobs = [
    ['bom4:idx', function () { bomIndex_(); }],
    [RB_II_REF, function () { itemRefPrices_(); }],
    [RB_VENDOR_CACHE, function () { vendorList_(); }],
    [RB_ISS_CACHE, function () { issAllCached_(); }],
    [RB_II_CACHE, function () { apiItemDbList(false); }],
    ['bom4:logwarm', function () { bomLogWarmAll_(); try { CacheService.getScriptCache().put('bom4:logwarm:n', '1', 600); } catch (eW) { /* 넘어간다 */ } }]      // 2026-11-24: BOM 이력 미리 채우기(10분마다 · 빈 것만)
  ];
  var have = {};
  try { have = c.getAll(jobs.map(function (j) { return j[0] + ':n'; })); } catch (e) { have = {}; }
  jobs.forEach(function (j) {
    if (have[j[0] + ':n'] || Date.now() - t0 > 20000) return;
    var t1 = Date.now();
    try { j[1](); done.push(j[0] + ' ' + (Date.now() - t1) + 'ms'); } catch (e) { try { console.log('미리 준비 실패 ' + j[0] + ': ' + e.message); } catch (e2) { /* 넘어간다 */ } }
  });
  if (done.length) { try { console.log('warmMisc ' + done.join(' · ')); } catch (e3) { /* 넘어간다 */ } }
}
/** 첫 화면 캐시(설정 · 발주 목록 · 진행 기록)가 비었으면 시트를 읽어 채운다. 있는지 보기는 캐시 칸 수만(풀지 않는다). */
function warmBoot_() {
  // 발주 · 샘플 둘 다(샘플 탭도 아침 첫 사람이 4~5초 기다리지 않게 · 10/21) — 캐시가 차 있으면 칸 수만 보고 끝
  ['po', 'sample'].forEach(function (mode) {
    try {
      var c = CacheService.getScriptCache();
      var meta = cacheGet_(metaKey_(mode));
      if (meta && meta.cfg) {
        var have = c.getAll([rowsCacheKey_(mode, meta.cfg) + ':n', 'prog:v2:' + mode + ':n']);
        if (Object.keys(have).length === 2) return;
      }
      var t0 = Date.now();
      apiBootstrap(false, mode);
      console.log('warmBoot ' + mode + ' ' + (Date.now() - t0) + 'ms');
    } catch (err) { try { console.log('warmBoot ' + mode + ' 실패: ' + err.message); } catch (e3) { /* 넘어간다 */ } }
  });
}
