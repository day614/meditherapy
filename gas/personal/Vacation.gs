/* ---------- f665 업체 휴가 일정 (2026-12-08 담당자) ----------
 * 실행판 시트 '업체휴가' 탭 — 업체 한 줄: 구분(제조사 · 부자재) · 업체 · 휴무일(yyyy-MM-dd 쉼표) · 비고 · 고친 사람 · 고친 때.
 * 화면(PageHtml vac*)은 날짜 칸 표로 그리고, 고칠 때는 바꾼 것만 보낸다(같은 업체를 두 사람이 고쳐도 서로 덮지 않게 날짜 더하기/빼기). */
var RB_VAC_DAY = /^\d{4}-\d{2}-\d{2}(@(추석|설|여름))?$/;
var RB_VAC = { TAB: '업체휴가', HEAD: ['구분', '업체', '휴무일', '비고', '고친 사람', '고친 때'] };
var RB_VAC_SEED = {
  '제조사': ['한국콜마', '코스메카', '바이오에프티', '씨아이티', '씨엔에프', '그린코스', '웰코스', '에이바이오', '코리아나', '비엔비코리아', '에코먼트', '씨앤씨', '코스맥스'],
  '부자재': ['성진인쇄', '아림피엔아이', '펌텍코리아', '두보산업', '아이피에스', '승명실업', '두코', '신승테크원', '혁진디앤피', '에이치씨', '신원피엔피', '삼영특수인쇄', '우창이노팩', '장원특수인쇄', '럭스팩', '우창산업', '세종기획', '아이팩']
};
function vacSheet_() {
  var ss = ss_(), sh = ss.getSheetByName(RB_VAC.TAB);
  if (sh) return sh;
  sh = ss.insertSheet(RB_VAC.TAB);
  sh.getRange(1, 1, 1, RB_VAC.HEAD.length).setValues([RB_VAC.HEAD]).setFontWeight('bold').setBackground('#fce5cd');
  sh.setFrozenRows(1);
  sh.getRange('C:D').setNumberFormat('@');
  sh.setColumnWidth(2, 120); sh.setColumnWidth(3, 420); sh.setColumnWidth(4, 220);
  var seed = [];
  if (!RB.BLANK_SETUP) Object.keys(RB_VAC_SEED).forEach(function (g) { RB_VAC_SEED[g].forEach(function (v) { seed.push([g, v, '', '', '', '']); }); });
  if (seed.length) sh.getRange(2, 1, seed.length, RB_VAC.HEAD.length).setValues(seed);
  return sh;
}
function vacRead_(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, RB_VAC.HEAD.length).getDisplayValues().map(function (r, i) {
    return { g: String(r[0] || '').trim() || '제조사', v: String(r[1] || '').trim(),
      days: String(r[2] || '').split(/[,\s]+/).filter(function (d) { return RB_VAC_DAY.test(d); }),
      memo: String(r[3] || ''), by: String(r[4] || ''), at: String(r[5] || ''), row: i + 2 };
  }).filter(function (o) { return o.v; });
}
function vacOut_(list) {
  return { list: list.map(function (o) { return { g: o.g, v: o.v, days: o.days, memo: o.memo, by: o.by, at: o.at }; }), at: Date.now() };
}
/** 읽기 — 표 전체 */
/** f675: Supabase 사본(rb_mc_pub 'vac') — 화면이 읽기 토큰으로 바로 읽는다(회사만 · 개인용은 mcPubPut1_ 없음) */
function vacPub_(out) { try { if (typeof mcPubPut1_ === 'function') mcPubPut1_('vac', out); } catch (e) { /* 화면은 서버 길 */ } }
function apiGetVac() {      // f674: 10분 캐시(앱에서 고치면 바로 새로 · 시트를 손으로 고치면 10분 안) — 시트 열기를 줄임
  var c = CacheService.getScriptCache(), hit = null;
  try { hit = c.get('rb:vac'); } catch (e) { hit = null; }
  if (hit) { try { return JSON.parse(hit); } catch (e) { /* 다시 읽음 */ } }
  var out = vacOut_(vacRead_(vacSheet_()));
  try { c.put('rb:vac', JSON.stringify(out), 600); } catch (e) { /* 너무 크면 캐시 안 함 */ }
  vacPub_(out);
  return out;
}
/**
 * 고치기. op.k:
 *  day  {v, g, add:[날짜], del:[날짜]}  — 없으면 그 구분에 업체 줄을 만든다
 *  memo {v, memo}
 *  add  {v, g}      — 업체 더하기(같은 이름이 있으면 구분만 바꿈)
 *  del  {v}         — 업체 줄 지우기
 *  ren  {v, to}     — 이름 바꾸기
 */
function apiVacSave(op) {
  requireEditor_();
  op = op || {};
  var v = String(op.v || '').trim();
  if (!v) throw new Error('업체 이름이 없습니다.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var sh = vacSheet_(), list = vacRead_(sh), o = null;
    list.forEach(function (x) { if (!o && x.v === v) o = x; });
    var who = String(me_() || '').split('@')[0], now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    var put = function (x) {
      sh.getRange(x.row, 1, 1, RB_VAC.HEAD.length).setNumberFormat('@')
        .setValues([[x.g, x.v, x.days.slice().sort().join(','), x.memo, who, now]]);
    };
    var make = function (g) {
      var x = { g: String(g || '').trim() || '제조사', v: v, days: [], memo: '', row: 0 };
      var last = 0; list.forEach(function (y) { if (y.g === x.g && y.row > last) last = y.row; });     // 같은 구분 맨 아래에 끼워 넣는다
      if (last) { sh.insertRowAfter(last); x.row = last + 1; list.forEach(function (y) { if (y.row > last) y.row++; }); }
      else x.row = sh.getLastRow() + 1;
      list.push(x); return x;
    };
    if (op.k === 'day') {
      if (!o) o = make(op.g);
      // f669: 날짜 하나에 휴무 한 가지 — '2026-09-24' 휴무 · '2026-09-24@추석' · '@설' · '@여름'. 같은 날짜를 다시 넣으면 종류만 바뀐다
      var set = {}; o.days.forEach(function (d) { set[d.slice(0, 10)] = d; });
      (op.del || []).forEach(function (d) { delete set[String(d).slice(0, 10)]; });
      (op.add || []).forEach(function (d) { if (RB_VAC_DAY.test(d)) set[d.slice(0, 10)] = d; });
      o.days = Object.keys(set).map(function (k) { return set[k]; }); put(o);
    } else if (op.k === 'memo') {
      if (!o) throw new Error('업체를 찾지 못했습니다: ' + v);
      o.memo = String(op.memo || '').slice(0, 500); put(o);
    } else if (op.k === 'add') {
      if (o) { if (op.g && o.g !== op.g) { o.g = op.g; put(o); } }
      else put(make(op.g));
    } else if (op.k === 'del') {
      if (o) sh.deleteRow(o.row);
    } else if (op.k === 'ren') {
      var to = String(op.to || '').trim();
      if (!o) throw new Error('업체를 찾지 못했습니다: ' + v);
      if (!to) throw new Error('새 이름이 없습니다.');
      if (list.some(function (x) { return x.v === to; })) throw new Error('같은 이름이 이미 있습니다: ' + to);
      o.v = to; put(o);
    } else throw new Error('알 수 없는 작업: ' + op.k);
    SpreadsheetApp.flush();
    var out = vacOut_(vacRead_(sh));
    vacPub_(out);
    try { CacheService.getScriptCache().put('rb:vac', JSON.stringify(out), 600); } catch (e) { try { CacheService.getScriptCache().remove('rb:vac'); } catch (e2) {} }
    return out;
  } finally { lock.releaseLock(); }
}
