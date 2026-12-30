/**
 * ============================================================
 * 주간보고(2026-10-19) — 담당자가 정한 양식(1~5) 그대로, 실행판 기록으로 채울 수 있는 칸만 채운다.
 * 기간 기본 = 지난 금요일 ~ 이번 목요일(금요일 오전 보고). 다음 주 = 보고일(금) ~ 다음 목요일.
 * 화면은 받은 표를 그대로 그리고 [엑셀 받기](ExcelJS)로 내려받는다 — 실행판에 없는 칸(노란 줄)은 담당자가 엑셀에서 직접 쓴다.
 * 샘플 드롭 · 탈락은 보고서에 넣지 않는다(담당자 10/19).
 * ============================================================
 */
var RB_WK_TEAM = [['Day', '구매업무 총괄 및 주요 일정·이슈 관리'], ['Jayden', '담당 제조사별 신제품 및 기존제품 구매 진행'],
  ['Nova', '담당 제조사별 신제품 및 기존제품 구매 진행'], ['Becca', '중국 부자재 및 GWP 소싱·구매 진행']];
var RB_WK_NAME = { day: 'Day', jayden: 'Jayden', nova: 'Nova', becca: 'Becca', '데이': 'Day', '제이든': 'Jayden', '노바': 'Nova', '베카': 'Becca' };

function wkDay_(x) {
  if (Object.prototype.toString.call(x) === '[object Date]') return isNaN(x.getTime()) ? null : new Date(x.getFullYear(), x.getMonth(), x.getDate());
  var m = String(x == null ? '' : x).trim().match(/^(\d{2,4})[-\/.]\s*(\d{1,2})[-\/.]\s*(\d{1,2})/);
  if (!m) return null;
  var y = Number(m[1]); if (y < 100) y += 2000;
  var d = new Date(y, Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}
function wkKey_(x) { var d = wkDay_(x); return d ? String(d.getTime() + 1e13) : str_(x); }
function wkMd_(x) { var d = wkDay_(x); return d ? ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2) : str_(x); }
function wkWho_(x) {
  var s = str_(x), k = s.split('@')[0].trim().toLowerCase();
  return RB_WK_NAME[k] || RB_WK_NAME[s] || (s ? s.split('@')[0] : '-');
}
function wkQty_(x) { var n = Number(String(x == null ? '' : x).replace(/,/g, '')); return String(x).trim() !== '' && isFinite(n) ? Math.round(n).toLocaleString('en-US') : str_(x); }
/** 탭 끝 n줄만(머리글 포함) — 변경이력처럼 아래로만 쌓이는 큰 탭에서 최근 것만 볼 때 */
function wkTabTail_(name, n) {
  var sh = sheet_(name); if (!sh || sh.getLastRow() < 2) return { i: {}, rows: [] };
  var last = sh.getLastRow(), lc = sh.getLastColumn(), from = Math.max(2, last - n + 1), i = {};
  sh.getRange(1, 1, 1, lc).getValues()[0].forEach(function (h, k) { h = str_(h); if (h && !(h in i)) i[h] = k; });
  return { i: wkAlias_(i), rows: sh.getRange(from, 1, last - from + 1, lc).getValues() };
}
/** f709: 일일보고 — 끝에서부터 minDay(그날 0시) 전 줄이 나올 때까지만 읽는다(최대 n줄). 보고는 지난 보고 이후 줄만 써서
 *  예전엔 변경이력 4000줄 · 소싱 이력 4000줄을 늘 다 읽었다(2.1초). 시각 칸을 못 찾거나 날짜를 못 읽으면 n줄 그대로 */
function wkTabTailSince_(name, n, minDay) {
  var sh = sheet_(name); if (!sh || sh.getLastRow() < 2) return { i: {}, rows: [] };
  var last = sh.getLastRow(), lc = sh.getLastColumn(), i = {};
  sh.getRange(1, 1, 1, lc).getValues()[0].forEach(function (h, k) { h = str_(h); if (h && !(h in i)) i[h] = k; });
  i = wkAlias_(i);
  var tc = i['시각'], floor = Math.max(2, last - n + 1);
  if (tc == null || !minDay) return { i: i, rows: sh.getRange(floor, 1, last - floor + 1, lc).getValues() };
  var rows = [], top = last + 1, step = 400;
  while (top > floor) {
    var from = Math.max(floor, top - step), blk = sh.getRange(from, 1, top - from, lc).getValues();
    rows = blk.concat(rows); top = from;
    var old = 0; for (var k = 0; k < Math.min(blk.length, 30); k++) { var d = wkDay_(blk[k][tc]); if (d && d < minDay) old++; }
    if (old >= 5) break;          // 맨 앞 30줄 중 5줄 넘게 구간 전 날짜 — 그 앞은 볼 필요 없다(이력은 쓴 차례로 쌓임 · 몇 줄 뒤섞임 감안)
    step = Math.min(step * 2, 1600);
  }
  return { i: i, rows: rows };
}
/** f711: 보고서가 읽는 Supabase 사본 탭(발주 DB · 샘플 · 지급 줄 · 샘플 진행 기록)을 한 번에 — 예전엔 탭마다 차례로 받아 합 3초 */
function wkPrefetch_() {
  if (typeof RB_READ_SB === 'undefined' || !RB_READ_SB || typeof sbPrefetch_ !== 'function') return 0;
  var P = function (tab) { return '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(tab) + '&order=row.asc'; }, L = [];
  try { if (typeof tvOn_ === 'function' && tvOn_('pd') === true) L.push(P(RB.STATUS_TAB)); } catch (e1) { /* 넘어간다 */ }
  try { if (typeof sampleSbFirstOn_ === 'function' && sampleSbFirstOn_()) L.push(P(RB.SAMPLE_TAB)); } catch (e2) { /* 넘어간다 */ }
  try { if (typeof linesSbFirstOn_ === 'function' && linesSbFirstOn_()) L.push(P(RB_LINE.TAB)); } catch (e3) { /* 넘어간다 */ }
  try { if (typeof tvOn_ === 'function' && tvOn_('sp') === true) L.push(P(RB.T_SPROGRESS)); } catch (e4) { /* 넘어간다 */ }
  return L.length > 1 ? sbPrefetch_(L) : 0;
}
/**
 * 보고서가 읽는 이름 ↔ 저장하는 쪽이 받는 이름(2026-10-29) — 시트 머리글이 별칭(담당자 · 입고목표일 · 매입처 …)이거나
 * 띄어쓰기가 달라도 보고서가 같은 칸을 읽게 한다. 저장 쪽 별칭(statusFieldCols_ · sampleCols_)과 같은 목록.
 */
var RB_WK_ALIAS = {
  '구매담당자': ['이', '담당', '담당자'], '입고목표': ['입고목표일'], '업체명': ['매입처', '업체'], '비고': ['메모'],
  '비고/피드백': ['비고'], '견적수신일': ['견적수신', '견적일'], '상태': ['진행상태']
};
function wkAlias_(i) {
  var n = {};
  Object.keys(i).forEach(function (h) { var k = norm_(h); if (k && !(k in n)) n[k] = i[h]; });
  Object.keys(RB_WK_ALIAS).forEach(function (canon) {
    if (canon in i) return;
    var k = colIdx_(n, [canon].concat(RB_WK_ALIAS[canon]));
    if (k >= 0) i[canon] = k;
  });
  return i;
}
function wkTab_(name) {
  var sh = sheet_(name); if (!sh || sh.getLastRow() < 2) return { i: {}, rows: [] };
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), i = {}, hr = 1;
  if (name === RB.SAMPLE_TAB) { try { hr = sampleColsFast_(sh).hr; } catch (eH) { hr = 1; } }   // 샘플 탭은 머리글이 1행이 아닐 수 있다(저장 쪽과 같이 찾는다)
  v[hr - 1].forEach(function (h, k) { h = str_(h); if (h && !(h in i)) i[h] = k; });
  return { i: wkAlias_(i), rows: v.slice(hr) };
}

/** 화면: 주간보고 데이터. from · to = 'yyyy-MM-dd'(없으면 지난 금 ~ 이번 목) */
/** 시각까지 있는 값(시트 날짜+시각 · 'yyyy-MM-dd HH:mm')이면 그 시각, 날짜만이면 null */
function wkTs_(x) {
  if (Object.prototype.toString.call(x) === '[object Date]') return isNaN(x.getTime()) || !(x.getHours() || x.getMinutes() || x.getSeconds()) ? null : x;
  var m = String(x == null ? '' : x).trim().match(/^(\d{2,4})[-\/.]\s*(\d{1,2})[-\/.]\s*(\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  var y = Number(m[1]); if (y < 100) y += 2000;
  var d = new Date(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0));
  return isNaN(d.getTime()) ? null : d;
}
/**
 * opt(일일보고 전용, 2026-10-28 담당자 요청 '보고 시점 기준'): { asOf: 보고 시각(ms), since: 지난 보고 저장 시각(ms) }
 *  · 당일 = 지난 보고 ~ 보고 시각. 시각이 있는 기록(변경이력 · 진행 메모)은 그 시각으로 자르고,
 *    날짜만 있는 칸(작성일 · 요청일 · 입고일 등)은 지난 보고 날 ~ 보고일(지난 보고가 18시 이후면 그다음 날부터 — 그날 하루는 그 보고에 다 들어갔다)
 *  · 지연은 보고일 기준(보고일 예정은 아직 지연 아님) — 예전과 같다
 */
var RB_WK_T = null;
function apiWeeklyReport() { var a = arguments; try { return sbReadRun_('apiWeeklyReport', function () { return apiWeeklyReport0_.apply(null, a); }); } finally { if (typeof RB_SB_PREF !== 'undefined') RB_SB_PREF = null; } }      // f479: Supabase 사본에서 읽기
function apiWeeklyReport0_(from, to, kind, opt) {
  var now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var d1 = wkDay_(to), d0 = wkDay_(from);
  if (!d1) { d1 = new Date(t0); d1.setDate(d1.getDate() - 1); while (d1.getDay() !== 4) d1.setDate(d1.getDate() - 1); }   // 어제까지 중 가장 최근 목요일
  if (!d0) { d0 = new Date(d1); d0.setDate(d0.getDate() - 6); }
  var OPT = kind === 'day' && opt && opt.asOf ? opt : null, ASOF = null, SINCE = null, dOnly0 = null;
  if (OPT) {
    ASOF = new Date(Number(OPT.asOf)); SINCE = OPT.since ? new Date(Number(OPT.since)) : null;
    d1 = wkDay_(ASOF);
    if (SINCE && SINCE < ASOF) {
      d0 = wkDay_(SINCE); dOnly0 = new Date(d0);
      // 날짜만 있는 칸은 지난 보고 날부터 — 그 보고에 이미 나온 줄은 dailyDedupe_ 가 뺀다(2026-10-28)
      if (dOnly0 > d1) dOnly0 = new Date(d1);
      if (d1 - d0 > 31 * 864e5) { d0 = new Date(d1); d0.setDate(d0.getDate() - 31); if (dOnly0 < d0) dOnly0 = new Date(d0); }   // 한 달 넘게 보고가 없었으면 한 달까지만
    } else { SINCE = null; d0 = new Date(d1); dOnly0 = new Date(d1); }
  }
  var TODAY = new Date(d1); if (kind !== 'day') TODAY.setDate(TODAY.getDate() + 1);    // 일일보고: 그날 기준(그날 기한은 아직 지연 아님)
  var n0 = new Date(d1); n0.setDate(n0.getDate() + 1); var n1 = new Date(n0); n1.setDate(n1.getDate() + 6);
  var inwk = function (x) {
    if (OPT) {
      var ts = wkTs_(x);
      if (ts) return ts <= ASOF && (SINCE ? ts > SINCE : wkDay_(ts) >= d1);
      var dd = wkDay_(x); return !!dd && dd >= dOnly0 && dd <= d1;
    }
    var d = wkDay_(x); return !!d && d >= d0 && d <= d1;
  };
  var innx = function (x) { var d = wkDay_(x); return !!d && d >= n0 && d <= n1; };
  var ymd = function (d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd'); };

  var WT = rbTimer_(); RB_WK_T = null;      // f709: 구간별 시간(일일보고 계산 20초 — 어디서 쓰는지)
  try { wkPrefetch_(); } catch (ePf) { /* 하나씩 읽는다 */ }
  WT.mark('미리받기');
  var P = wkTab_(RB.STATUS_TAB), pi = P.i, PO = P.rows.filter(function (r) { return str_(r[pi['품목명']]); }), PO_ALL = P.rows;      // PO_ALL[시트 행 - 2] = 그 행(변경이력 '위치'로 찾기)
  var poById = {}; PO.forEach(function (r) { var k = str_(r[pi['실행판ID']]).toLowerCase(); if (k) poById[k] = r; });
  WT.mark('발주읽기');
  var hMin = null; if (OPT) { hMin = new Date(Math.min(d0.getTime(), (dOnly0 || d0).getTime())); hMin.setDate(hMin.getDate() - 4); }      // f709: 보고 구간 시작 4일 전까지만
  var H = kind === 'day' ? (hMin ? wkTabTailSince_(RB.T_AUDIT, d0 < d1 ? 4000 : 1500, hMin) : wkTabTail_(RB.T_AUDIT, d0 < d1 ? 4000 : 1500)) : wkTab_(RB.T_AUDIT), hi = H.i;
  // f526: 소싱(샘플) 변경이력은 따로 탭 — 같은 머리글이라 줄을 이어 붙인다(샘플 진행 · 입고일정 등 같은 규칙으로 읽게)
  try { if (RB.T_AUDIT_SP && ss_().getSheetByName(RB.T_AUDIT_SP)) { var H2 = kind === 'day' ? (hMin ? wkTabTailSince_(RB.T_AUDIT_SP, d0 < d1 ? 4000 : 1500, hMin) : wkTabTail_(RB.T_AUDIT_SP, d0 < d1 ? 4000 : 1500)) : wkTab_(RB.T_AUDIT_SP); if (H2 && H2.rows && H2.rows.length && H2.i && H2.i['시각'] === hi['시각']) H.rows = H.rows.concat(H2.rows); } } catch (eH2) { /* 발주 이력만 */ }       // 일일보고는 변경이력 끝 1500줄만(전일 입고예정 변경용 · 여는 속도)       // 일일보고는 변경이력(수천 줄)을 안 읽는다 — 전주 일정변경 표를 뺀 뒤 쓰는 곳이 없다(여는 속도)
  // f723: 시각 칸이 빈 이력 줄(11/23~ 탭 A칸이 비어 들어감) — Supabase 이력 표에서 시각을 찾아 채운다(못 찾으면 그 줄은 기간 밖으로 본다)
  try { if (typeof histSbTimes_ === 'function') histSbTimes_(H.rows, hi, hMin || new Date(Date.now() - (kind === 'day' ? 40 : 120) * 86400000)); } catch (eHt) { /* 시트 값으로 */ }
  WT.mark('변경이력읽기');
  var SM = wkTab_(RB.SAMPLE_TAB), si = SM.i, SMP = SM.rows.filter(function (r) { return str_(r[si['품목명']]); });
  WT.mark('샘플읽기');
  var Y = wkTab_(RB_LINE.TAB), yi = Y.i, PAY = Y.rows;
  WT.mark('지급줄읽기');
  var G = wkTab_(RB.T_SPROGRESS), gi = G.i;
  RB_SB_PREF = null;      // f711: 미리 받은 것은 이 읽기에서만(같은 실행의 다른 작업이 옛 값을 쓰지 않게)
  WT.mark('진행기록읽기');
  var g = function (r, i, k) { return i[k] == null ? '' : r[i[k]]; };
  var isnew = function (p) { var b = str_(g(p, pi, '발주차수')).replace(/\D/g, ''); return b === '' || b === '1'; };
  var poOfHist = function (r) {
    var p = poById[str_(g(r, hi, '실행판ID')).split('|')[0].toLowerCase()] || poById[str_(g(r, hi, '실행판ID')).toLowerCase()];
    if (p) return p;
    var doc = str_(g(r, hi, '품의번호')), code = str_(g(r, hi, '품목코드'));
    return PO.filter(function (x) { return str_(x[pi['품의번호']]) === doc && str_(x[pi['품목코드']]) === code; })[0] || null;
  };

  // 샘플 진행 메모 — 시트 줄과는 프로젝트(진행 기록 건ID 'p:프로젝트ID')와 업체 열쇠(띄어쓰기 · 괄호 빼고 소문자 — 화면 sampleVKey 와 같게)로 잇는다.
  // 예전엔 품목명 · 업체명 글자 그대로 비교해 GF테크 · 중국(옥시메이) 같은 업체, 이름을 바꾼 프로젝트의 메모가 빠졌다.
  var vk = function (v) { return String(v || '').replace(/[\s()]/g, '').toLowerCase().slice(0, 60); };
  var pjOf = function (r) { var pid = si['프로젝트ID'] == null ? '' : str_(r[si['프로젝트ID']]); return pid ? 'p:' + pid : 'n:' + str_(r[si['품목명']]); };
  var vName = {}, pjName = {}; SMP.forEach(function (r) { var v = str_(r[si['업체명']]) || '미정'; vName[pjOf(r) + '|' + vk(v)] = v; pjName[pjOf(r)] = str_(r[si['품목명']]); });
  var MEMO = [], PDONE = {}, PDROP = {}, PPICK = {}, WAITS = [], QTS = [], RVS = {}, REQS = {};
  G.rows.forEach(function (r) {
    var gid = str_(g(r, gi, '건ID')), pj = /^p:n:/.test(gid) || !gid ? 'n:' + str_(g(r, gi, '품목명')) : gid;
    var ck = {}; try { ck = JSON.parse(str_(g(r, gi, '진행JSON')) || '{}'); } catch (e0) { ck = {}; }
    if (ck && ck._done) PDONE[pj] = 1;
    if (ck && ck._done && ck._drop) PDROP[pj] = 1;      // f576: 드롭한 프로젝트 — 접수 · 요청 목록에서도 뺀다
    var m = {}; try { m = JSON.parse(str_(g(r, gi, '메모JSON')) || '{}'); } catch (e) { m = {}; }
    Object.keys(m).forEach(function (k) {
      if (k.indexOf('tl:') !== 0) return;
      var L = []; try { L = JSON.parse(m[k]); } catch (e2) { L = []; }
      var vkey = vk(k.slice(3));
      L.forEach(function (e) { MEMO.push({ at: str_(e.at), pj: pj, proj: pjName[pj] || str_(g(r, gi, '품목명')), vk: vkey, vendor: vName[pj + '|' + vkey] || k.slice(3), text: str_(e.text), st: str_(e.st), due: str_(e.due), who: wkWho_(e.who), wait: str_(e.wait), waitDone: str_(e.waitDone), waitReply: str_(e.waitReply), rawText: str_(e.text) }); });
    });
    // 견적 비교(구매 소싱 관리 [견적 비교] — 테스트판 · 개인판에만 있음): 업체 · 구성별 단가
    var QJ = {}; try { QJ = JSON.parse(m['i:qt'] || '{}'); } catch (eQ) { QJ = {}; }
    Object.keys(QJ || {}).forEach(function (qk) {
      var q = QJ[qk] || {}; if (!str_(q.unit) && !str_(q.price)) return;
      var ci = qk.indexOf('::'), mk = ci > 0 ? qk.slice(0, ci) : str_(q.make), qv = ci > 0 ? qk.slice(ci + 2).split('~~')[0] : qk;      // 안(~~A)은 업체 키에서 뗀다
      QTS.push({ at: str_(q._at).slice(0, 10), pj: pj, proj: pjName[pj] || str_(g(r, gi, '품목명')), vk: qv, vendor: (str_(q.name) ? str_(q.name) + (str_(q.opt) ? ' · ' + str_(q.opt) : '') : '') || vName[pj + '|' + qv] || qv, make: mk, price: str_(q.unit || q.price), cur: str_(q.cur) || 'KRW', qty: str_(q.qty), by: wkWho_(q._by) });
    });
    try { RVS[pj] = JSON.parse(m['i:rv'] || '{}') || {}; } catch (eR) { RVS[pj] = {}; }
    try { REQS[pj] = JSON.parse(m['i:req'] || '{}') || {}; } catch (eQ2) { REQS[pj] = {}; }      // 소싱 요청서(구성별 사양 · 목표 단가)      // 회차 검토 결과(승인 · 수정 요청 · 재샘플 · 반려)
    // 프로젝트 비고의 역요청 대기(업체와 상관없는 것)
    var PM = []; try { PM = JSON.parse(m.pmemo || '[]'); } catch (eP) { PM = []; }
    (Array.isArray(PM) ? PM : []).forEach(function (x) { if (x && x.wait) WAITS.push({ at: str_(x.at), pj: pj, proj: pjName[pj] || str_(g(r, gi, '품목명')), vendor: '', text: str_(x.t), wait: str_(x.wait), due: str_(x.due), waitDone: str_(x.waitDone), waitReply: str_(x.waitReply), who: wkWho_(x.by), vk: '', rawText: str_(x.t) }); });
  });
  // f711: 프로젝트 · 업체마다 미리 묶음(예전: 샘플 줄마다 메모 전체를 훑어 샘플 수 × 메모 수 — 바쁠 때 '요약' · '목록'이 각 4초). 차례 · 결과는 같다
  var MEMO_BY = {}; MEMO.forEach(function (m) { var k = m.pj + '|' + m.vk; (MEMO_BY[k] = MEMO_BY[k] || []).push(m); });
  var memoOf = function (r) { return (MEMO_BY[pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정')] || []).slice(); };
  // 업체별 마지막 회차 · 프로젝트 채택 여부(받았는데 안 정한 샘플 · 기한 지난 샘플은 업체 단위로 본다)
  var lastOf = {}; SMP.forEach(function (r) { var k = pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정'), q = wkDay_(r[si['요청일']]); if (!lastOf[k] || (q && (!lastOf[k].q || q >= lastOf[k].q))) lastOf[k] = { r: r, q: q }; if (str_(r[si['상태']]) === '채택') PPICK[pjOf(r)] = 1; });
  var isLastQ = function (r) { var x = lastOf[pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정')]; return !!x && x.r === r; };
  var projLive = function (r) { return !PDONE[pjOf(r)]; };
  var drop = function (m) { return m.st === '드롭' || m.st === '탈락' || m.text.indexOf('드롭') > -1; };
  var memoWk = MEMO.filter(function (m) { return inwk(m.at) && !drop(m); });
  var QUOTE = /견적|단가|MOQ|가격|위안|\$|USD|CNY|\d+\s*원|네고|인상|인하|조건|결제|선금|리드타임/;
  var PRICE = /([\d,.]+\s*(원|위안|元|USD|\$|CNY|RMB))|((원|위안|\$|USD)\s*[\d,.]+)/;
  var dmd = function (s) { return s ? s.slice(5).replace('-', '/') : ''; };
  var byAt = function (k, i) { return function (a, b) { var x = wkKey_(a[i[k]]), y = wkKey_(b[i[k]]); return x < y ? -1 : x > y ? 1 : 0; }; };
  // 끝난 발주 — 취소 · 종결 · 종결 칸(잔량 마감) · 발주잔량 0(전량 입고). 목록의 '마감'과 같은 기준(2026-10-27: 잔량 마감한 건이 보고서 입고 지연에 남았다)
  var poShut = function (p) {
    if (['취소', '종결'].indexOf(str_(p[pi['진행상태']])) > -1) return true;
    if (pi['종결'] != null && str_(p[pi['종결']])) return true;
    var rm = pi['발주잔량'] == null ? '' : str_(p[pi['발주잔량']]).replace(/,/g, '');
    return rm !== '' && isFinite(Number(rm)) && Number(rm) <= 0 && Number(String(p[pi['발주수량']]).replace(/,/g, '')) > 0;
  };
  var poDesc = function (x) { return str_(x[pi['발주차수']]) + ' · ' + wkQty_(x[pi['발주수량']]) + '개 · ' + str_(x[pi['진행상태']]); };

  WT.mark('메모풀기');
  // ----- 1. 이번 주 -----
  var S_OFF = function (r) { return /드롭|탈락/.test(str_(r[si['상태']])); };
  var S_REQ = SMP.filter(function (r) { return inwk(r[si['요청일']]) && !PDROP[pjOf(r)]; }).sort(byAt('요청일', si));
  // 드롭 · 탈락 사유: 그 업체 진행 메모 중 드롭/탈락 메모(마지막) → 없으면 시트 비고의 '… 드롭 — 사유'
  var offWhy = function (r) {
    var L = memoOf(r).filter(function (m) { return m.st === '드롭' || m.st === '탈락' || /드롭|탈락/.test(m.text); });
    var t = L.length ? L[L.length - 1].text : '';
    if (!t) { var nt = str_(r[si['비고/피드백']]).split(' / ').filter(function (x) { return /드롭|탈락/.test(x); }); t = nt.length ? nt[nt.length - 1] : ''; }
    t = t.replace(/^\d{2}\.\d{2}\s*/, '').replace(/^(샘플\s*)?(드롭|탈락)\s*(취소)?\s*[—\-:·]?\s*/, '').replace(/^(샘플\s*)?(드롭|탈락)$/, '').trim();
    return t || '사유 안 적힘';
  };
  // 드롭 · 탈락한 날: 그 업체 드롭/탈락 메모 → 없으면 시트 비고의 'MM.DD 드롭 —' · 'MM.DD 탈락 —' 표시(프로젝트 드롭 · 채택 뒤 탈락 · 샘플 드롭은 메모 없이 비고에만 남는다)
  var offAt = function (r) {
    var L = memoOf(r).filter(function (m) { return m.st === '드롭' || m.st === '탈락'; });
    if (L.length) return L[L.length - 1].at;
    var tg = str_(r[si['비고/피드백']]).split(' / ').filter(function (x) { return /^\d{2}\.\d{2}\s*(드롭|탈락)/.test(x.trim()); });
    if (!tg.length) return '';
    var mm = tg[tg.length - 1].trim().match(/^(\d{2})\.(\d{2})/), y = d1.getFullYear();
    var dt = new Date(y, Number(mm[1]) - 1, Number(mm[2]));
    if (dt > TODAY) dt = new Date(y - 1, Number(mm[1]) - 1, Number(mm[2]));      // 연말 · 연초 경계
    return ymd(dt);
  };
  var stTxt = function (r) { var st = str_(r[si['상태']]) || '진행중'; return S_OFF(r) ? st + ' — ' + offWhy(r) : st; };
  // 이 주 전에 요청했지만 아직 진행 중이고 기한(전달예정)이 이 주 시작 이후인 샘플 — 기한까지 매주 보이게
  var S_OPEN = SMP.filter(function (r) {
    var q = wkDay_(r[si['요청일']]);
    if (!q || q >= d0) return false;
    if (S_OFF(r)) return inwk(offAt(r));                   // 앞 주 요청인데 이번 주에 드롭 · 탈락된 것(사유와 같이)
    if (str_(r[si['상태']]) !== '진행중' || str_(r[si['전달일']])) return false;
    var d = wkDay_(r[si['전달예정일']]);
    return !d || d >= d0;
  }).sort(byAt('전달예정일', si));
  var S_RCV = SMP.filter(function (r) { return inwk(r[si['전달일']]); }).sort(byAt('전달일', si));
  // 2026-10-29 담당자: 늦게 등록한 건 — 수신일 · 요청일을 지난 날짜로 뒤늦게 넣었으면(지난 보고 범위 밖 날짜) 넣은 시각 기준으로 이번 보고에
  //   변경이력(_실행판_변경이력)에 남은 '샘플 전달일 · 요청일 · 상태=수신' 칸 변경 중 이번 보고 구간에 한 것 → 그 시트 줄
  var LATE_RCV = [], LATE_REQ = [], LATE_ROW = {};
  if (OPT && hi['시각'] != null && hi['항목'] != null) {
    var hW = hi['위치'], seenL = {};
    H.rows.forEach(function (h) {
      if (!inwk(h[hi['시각']])) return;
      var it = str_(h[hi['항목']]), nv = str_(h[hi['새값']]), wh = hW == null ? '' : str_(h[hW]);
      var m = wh.match(/_실행판_샘플\s+(\d+)행/);
      if (!m && hi['탭'] != null && hi['행'] != null && str_(h[hi['탭']]) === RB.SAMPLE_TAB) m = [0, str_(h[hi['행']])];      // 예전 형식(탭 · 행 칸)
      if (!m) return;
      var isR = /^샘플 전달일/.test(it) && nv || (/^샘플 상태/.test(it) && nv === '수신'), isQ = /^샘플 요청일/.test(it) && nv;
      if (!isR && !isQ) return;
      var r = SM.rows[Number(m[1]) - 2]; if (!r || !str_(r[si['품목명']])) return;
      // f471: 이력의 행 번호는 그때 줄 — 그 뒤 빈 줄 정리 · 줄 지우기로 줄이 밀리면 엉뚱한 샘플이 '늦게 등록'으로 들어왔다(11/13 3-3 에 11/12 요청이 무더기로). 품목명 · 새 값(날짜)이 맞을 때만
      var hNm = hi['품목명'] != null ? str_(h[hi['품목명']]).replace(/\s+/g, '') : (hi['품목'] != null ? str_(h[hi['품목']]).replace(/\s+/g, '') : '');
      if (hNm && hNm.indexOf(str_(r[si['품목명']]).replace(/\s+/g, '')) < 0 && str_(r[si['품목명']]).replace(/\s+/g, '').indexOf(hNm) < 0) return;
      if ((/^샘플 전달일/.test(it) || /^샘플 요청일/.test(it)) && wkDay_(nv) && wkDay_(r[si[/^샘플 전달일/.test(it) ? '전달일' : '요청일']]) !== wkDay_(nv)) return;
      var key = (isR ? 'r' : 'q') + m[1]; if (seenL[key]) return; seenL[key] = 1;
      var dd = wkDay_(r[si[isR ? '전달일' : '요청일']]);
      if (!dd || (dOnly0 && dd >= dOnly0)) return;                 // 이미 날짜로 이번 보고에 든 줄
      (isR ? LATE_RCV : LATE_REQ).push(r); LATE_ROW[key] = 1;
    });
  }
  S_RCV = S_RCV.concat(LATE_RCV);
  S_REQ = S_REQ.concat(LATE_REQ.filter(function (r) { return S_REQ.indexOf(r) < 0 && !PDROP[pjOf(r)]; }));
  var S_SPEC = memoWk.filter(function (m) { return m.text && !QUOTE.test(m.text); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
  var inbound = function (pred) {
    var out = [];
    PAY.forEach(function (r) {
      if (str_(r[yi['종류']]) !== '입고' || !inwk(r[yi['입고일']])) return;
      var p = poById[str_(r[yi['실행판ID']]).toLowerCase()]; if (p && pred(p)) out.push([r, p]);
    });
    return out.sort(function (a, b) { return wkDay_(a[0][yi['입고일']]) - wkDay_(b[0][yi['입고일']]); });
  };
  var schg = function (pred) {
    return H.rows.filter(function (r) { return inwk(r[hi['시각']]) && str_(r[hi['종류']]) === '입고일정'; })
      .map(function (r) { return [r, poOfHist(r)]; }).filter(function (x) { return pred(x[1]); });
  };
  var chgTxt = function (a) { return str_(a[hi['이전값']]) + ' → ' + str_(a[hi['새값']]) + (str_(a[hi['사유']]) ? ' (' + str_(a[hi['사유']]) + ')' : ''); };
  // 발주 표에는 실제 발주만 — 취소 · 계획 · 상신(승인 전) 건은 뺀다
  var poLive = function (r) { return ['취소', '계획', '상신'].indexOf(str_(r[pi['진행상태']])) < 0; };
  // f162: 발주 접수 = 그 구간에 등록한 발주(계획 · 상신 포함, 취소만 뺌) — 예전엔 승인 뒤 건만 넣어, 계획으로 등록한 새 발주가 승인될 때쯤엔 등록 시각이 지난 구간이라 어느 보고서에도 안 나왔다
  var poReg = function (r) { return str_(r[pi['진행상태']]) !== '취소'; };
  var NEW_PO = PO.filter(function (r) { return inwk(r[pi['작성일']]) && isnew(r) && poReg(r); }).sort(byAt('작성일', pi));
  var OLD_PO = PO.filter(function (r) { return inwk(r[pi['작성일']]) && !isnew(r) && poReg(r); }).sort(byAt('작성일', pi));
  var NEW_IN = inbound(isnew), OLD_IN = inbound(function (p) { return !isnew(p); });
  var NEW_CHG = schg(function (p) { return !!p && isnew(p); }), OLD_CHG = schg(function (p) { return !p || !isnew(p); });
  var PROD = H.rows.filter(function (r) { return inwk(r[hi['시각']]) && str_(r[hi['종류']]) === '단계' && str_(r[hi['항목']]).indexOf('생산') > -1; });

  // 업체를 처음 본 날(샘플 요청일 · 발주 작성일)
  var seen = {};
  var see = function (v, d) { if (v && d && (!seen[v] || d < seen[v])) seen[v] = d; };
  SMP.forEach(function (r) { see(str_(r[si['업체명']]), wkDay_(r[si['요청일']])); });
  PO.forEach(function (r) { see(str_(r[pi['업체명']]), wkDay_(r[pi['작성일']]) || wkDay_(r[pi['발주일']])); });
  var CN = function (r) { return str_(r[si['업체명']]).indexOf('중국') > -1 || str_(r[si['구성']]).toLowerCase() === 'gwp' || wkWho_(r[si['담당자']]) === 'Becca'; };
  var OFF = function (r) { var s = str_(r[si['상태']]); return s === '드롭' || s === '탈락'; };
  var MEMO_WK_BY = {}; memoWk.forEach(function (m) { if (!m.text) return; var k = m.pj + '|' + m.vk; (MEMO_WK_BY[k] = MEMO_WK_BY[k] || []).push(m); });      // f711: vMemo 도 미리 묶음
  var vMemo = function (r) { return (MEMO_WK_BY[pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정')] || []).slice(); };
  var touched = function (r) { return inwk(r[si['요청일']]) || inwk(r[si['견적수신일']]) || vMemo(r).length > 0; };
  var oldV = function (r) { var s = seen[str_(r[si['업체명']])]; return !!s && s < d0; };
  // 샘플안은 자유 입력 — 짧은 기호(A · B · 1 …)만 'A안'처럼, 긴 글은 그대로(예전엔 긴 글 뒤에도 '안'이 붙었다)
  var optTxt = function (r) { var op = si['샘플안'] !== undefined ? str_(r[si['샘플안']]) : ''; return op && /^[A-Za-z0-9가-힣]{1,3}$/.test(op) && !/안$/.test(op) ? op + '안' : op; };
  // 소싱 요청 내용(2026-10-29 담당자) — 요청서 i:req (wkReqPart_ · wkReqAll_)
  var reqTxt = function (r) { return wkReqPart_(REQS[pjOf(r)] || {}, str_(r[si['구성']])); };
  var reqAll = function (pj) { return wkReqAll_(REQS[pj] || {}); };
  var brandOf = function (r) { return si['브랜드'] == null ? '' : str_(r[si['브랜드']]); };
  var projCol = function (r, noOpt) { var pj = str_(r[si['품목명']]), mk = str_(r[si['구성']]), op = noOpt ? '' : optTxt(r); return pj + (mk && pj.replace(/\s/g, '').slice(-mk.replace(/\s/g, '').length) !== mk.replace(/\s/g, '') ? ' · ' + mk : '') + (op ? ' · ' + op : ''); };      // 샘플안(A · B …)도
  var vrow = function (r, tag) {
    var ms = vMemo(r), price = ms.filter(function (m) { return PRICE.test(m.text); }).map(function (m) { return m.text; }).join(' / ');
    var note = ms.map(function (m) { return dmd(m.at) + ' ' + m.text; }).join(' / ');
    if (inwk(r[si['견적수신일']])) note = wkMd_(r[si['견적수신일']]) + ' 견적 수신' + (note ? ' / ' + note : '');
    var when = inwk(r[si['요청일']]) ? wkMd_(r[si['요청일']]) : (ms.length ? dmd(ms[0].at) : wkMd_(r[si['견적수신일']]));
    return [when, tag, projCol(r), str_(r[si['업체명']]) || '미정', price, wkMd_(r[si['전달예정일']]), note, wkWho_(r[si['담당자']])];
  };
  var V_OLD = SMP.filter(function (r) {
    return !OFF(r) && touched(r) && oldV(r) && !CN(r) && (inwk(r[si['견적수신일']]) || vMemo(r).some(function (m) { return QUOTE.test(m.text); }));
  }).sort(byAt('품목명', si));
  var grp = {};
  SMP.forEach(function (r) { if (!OFF(r) && touched(r)) { var k = str_(r[si['품목명']]) + '|' + str_(r[si['구성']]); grp[k] = (grp[k] || 0) + 1; } });
  var V_NEW = [];
  SMP.slice().sort(function (a, b) { var x = str_(a[si['품목명']]), y = str_(b[si['품목명']]); return x < y ? -1 : x > y ? 1 : 0; }).forEach(function (r) {
    if (OFF(r) || V_OLD.indexOf(r) > -1 || !touched(r)) return;
    var tags = [], v = str_(r[si['업체명']]);
    if (CN(r)) tags.push('중국 · GWP');
    if (v && v !== '미정' && v !== '업체미정' && !oldV(r)) tags.push('신규 업체');
    if (grp[str_(r[si['품목명']]) + '|' + str_(r[si['구성']])] > 1) tags.push('견적 비교');
    if (tags.length) V_NEW.push(vrow(r, tags.join(' · ')));
  });
  var CN_PO = PO.filter(function (r) { return inwk(r[pi['작성일']]) && poLive(r) && (str_(r[pi['업체명']]).indexOf('중국') > -1 || wkWho_(r[pi['구매담당자']]) === 'Becca'); }).sort(byAt('작성일', pi));

  WT.mark('이번주');
  // ----- 2 · 3 -----
  var lastMemo = function (r) { var L = memoOf(r).filter(function (m) { return m.text && !drop(m); }); return L.length ? dmd(L[L.length - 1].at) + ' ' + L[L.length - 1].text : ''; };
  // 완료 · 드롭한 프로젝트는 빼고, 업체마다 마지막 회차로 본다(받았는데 안 정한 샘플은 채택한 업체가 있는 프로젝트도 뺀다)
  var NX_SMP = SMP.filter(function (r) { return innx(r[si['전달예정일']]) && str_(r[si['상태']]) === '진행중' && !str_(r[si['전달일']]) && projLive(r); }).sort(byAt('전달예정일', si));
  var NX_DEC = SMP.filter(function (r) { return str_(r[si['상태']]) === '수신' && isLastQ(r) && projLive(r) && !PPICK[pjOf(r)]; }).sort(byAt('전달일', si));
  var NX_IN = [];
  PAY.forEach(function (r) {
    if (str_(r[yi['종류']]) !== '예정' || !innx(r[yi['입고일']])) return;
    var p = poById[str_(r[yi['실행판ID']]).toLowerCase()];
    if (p && !poShut(p)) NX_IN.push([r, p]);
  });
  NX_IN.sort(function (a, b) { return wkDay_(a[0][yi['입고일']]) - wkDay_(b[0][yi['입고일']]); });
  var LATE = {}, lateK = [];
  PAY.forEach(function (r) {
    if (str_(r[yi['종류']]) !== '예정') return;
    var t = wkDay_(r[yi['입고일']]); if (!t || t >= TODAY) return;
    var k = str_(r[yi['실행판ID']]).toLowerCase(), p = poById[k];
    if (!p || poShut(p)) return;
    if (!LATE[k]) { LATE[k] = { p: p, t: t, q: 0 }; lateK.push(k); }
    if (t < LATE[k].t) LATE[k].t = t;
    LATE[k].q += Number(String(r[yi['수량']]).replace(/,/g, '')) || 0;
  });
  var late = lateK.map(function (k) { return LATE[k]; }).sort(function (a, b) { return a.t - b.t; });
  var days = function (t) { return Math.round((TODAY - t) / 864e5); };
  var S_LATE = SMP.filter(function (r) { var d = wkDay_(r[si['전달예정일']]); return d && d < TODAY && str_(r[si['상태']]) === '진행중' && !str_(r[si['전달일']]) && projLive(r); }).sort(byAt('전달예정일', si));
  var first = function (s) { return wkDay_(String(s).split(',')[0]); };
  var PUSHED = OLD_CHG.concat(NEW_CHG).filter(function (x) { var a = first(str_(x[0][hi['새값']])), b = first(str_(x[0][hi['이전값']])); return a && b && a > b; });

  WT.mark('다음주');
  // ----- 표 (2026-10-26 개편: 첫 장 요약 → 병목 · 이슈 → 진행 업무 상세 → 다음 주 계획 · 같은 건은 한 번만) -----
  var T = function (t, cols, rows, o) { o = o || {}; return { t: t, cols: cols, rows: rows || [], manual: o.manual == null ? 0 : o.manual, ex: o.ex || null, log: o.log || '', blank: o.blank || 0 }; };
  var pidOf = function (p) { return p ? str_(p[pi['실행판ID']]).toLowerCase() : ''; };
  var who = function (r, i, k) { return wkWho_(r[i[k]]); };
  var nm = function (p) { return str_(p[pi['품목명']]) + ' ' + str_(p[pi['발주차수']]); };
  var proj = function (x) { return projCol(x); };
  var lateIds = {}; late.forEach(function (x) { lateIds[pidOf(x.p)] = 1; });

  // ── 병목 · 이슈: 실행판에서 찾은 막힌 건(지연 · 일정 늦춰짐 · 샘플 지연 · 받았는데 결정 안 한 샘플) — 한 표, 같은 건 한 번
  var B = [];
  late.forEach(function (x) { B.push({ o: 0, d: x.t, row: ['입고 지연 ' + days(x.t) + '일', nm(x.p), str_(x.p[pi['업체명']]), '예정 ' + wkMd_(x.t) + ' · 남은 ' + wkQty_(x.q) + '개', '', '', wkWho_(x.p[pi['구매담당자']])] }); });
  var pushedSeen = {};
  PUSHED.forEach(function (a) {
    var r = a[0], p = a[1], k = pidOf(p) || str_(r[hi['품목명']]);
    if (lateIds[pidOf(p)] || pushedSeen[k]) return; pushedSeen[k] = 1;
    B.push({ o: 1, d: wkDay_(r[hi['시각']]), row: ['입고일정 늦춰짐', p ? nm(p) : str_(r[hi['품목명']]), p ? str_(p[pi['업체명']]) : '', chgTxt(r), '', '', wkWho_(r[hi['바꾼사람']])] });
  });
  S_LATE.forEach(function (x) { var d = wkDay_(x[si['전달예정일']]); B.push({ o: 2, d: d, row: ['샘플 지연 ' + days(d) + '일', proj(x), str_(x[si['업체명']]) || '미정', '전달예정 ' + wkMd_(x[si['전달예정일']]), lastMemo(x), '', who(x, si, '담당자')] }); });
  // 받았는데 결정 안 한 샘플 — 받은 지 7일이 넘은 것만 병목(최근 받은 건 다음 주 계획 '결정 예정')
  var DEC_OLD = NX_DEC.filter(function (x) { var d = wkDay_(x[si['전달일']]); return !d || days(d) >= 7; }), DEC_NEW = NX_DEC.filter(function (x) { return DEC_OLD.indexOf(x) < 0; });
  DEC_OLD.forEach(function (x) { var d = wkDay_(x[si['전달일']]); B.push({ o: 3, d: d, row: ['결정 대기(수신 ' + (d ? days(d) : '?') + '일)', proj(x), str_(x[si['업체명']]) || '미정', '수신 ' + wkMd_(x[si['전달일']]) + ' · 채택/드롭 미정', lastMemo(x), '', who(x, si, '담당자')] }); });
  B.sort(function (a, b) { return a.o - b.o || (a.d && b.d ? a.d - b.d : 0); });
  var BCOL = ['구분', '품목 · 구성', '업체', '상태', '최근 진행 메모', '대응 · 해결 예정일', '담당'];

  // ── 진행 업무 상세 ① 발주 · 입고 · 생산(신제품/기존은 구분 칸으로 — 예전 신제품 · 기존 · 중국 표 셋을 하나로)
  var tagNew = function (p) { return (isnew(p) ? '신제품' : '기존') + (str_(p[pi['업체명']]).indexOf('중국') > -1 ? ' · 중국' : ''); };
  var D1 = [];
  NEW_PO.concat(OLD_PO).forEach(function (x) { D1.push({ d: wkDay_(x[pi['작성일']]), row: [wkMd_(x[pi['작성일']]), '발주 · ' + tagNew(x), nm(x), wkQty_(x[pi['발주수량']]) + '개 · ' + str_(x[pi['진행상태']]) + ((str_(x[pi['단가']]) && str_(x[pi['업체명']]).indexOf('중국') > -1) ? ' · ' + str_(x[pi['단가']]) + ' ' + str_(x[pi['통화']]) : ''), str_(x[pi['업체명']]), '입고목표 ' + wkMd_(x[pi['입고목표']]), wkWho_(x[pi['구매담당자']])] }); });
  NEW_IN.concat(OLD_IN).forEach(function (a) { var r = a[0], p = a[1]; D1.push({ d: wkDay_(r[yi['입고일']]), row: [wkMd_(r[yi['입고일']]), '입고 · ' + tagNew(p), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), '', wkWho_(p[pi['구매담당자']])] }); });
  NEW_CHG.concat(OLD_CHG).forEach(function (a) {
    var r = a[0], p = a[1], k = pidOf(p) || str_(r[hi['품목명']]);
    if (pushedSeen[k] || lateIds[pidOf(p)]) return;                   // 늦춰진 건은 병목 표에
    D1.push({ d: wkDay_(r[hi['시각']]), row: [wkMd_(r[hi['시각']]), '입고일정 변경', p ? nm(p) : str_(r[hi['품목명']]), chgTxt(r), p ? str_(p[pi['업체명']]) : '', '', wkWho_(r[hi['바꾼사람']])] });
  });
  PROD.forEach(function (r) { D1.push({ d: wkDay_(r[hi['시각']]), row: [wkMd_(r[hi['시각']]), '생산 진행', str_(r[hi['품목명']]), str_(r[hi['항목']]) + ' ' + str_(r[hi['새값']]), '', '', wkWho_(r[hi['바꾼사람']])] }); });
  D1.sort(function (a, b) { return (a.d || 0) - (b.d || 0); });

  // ── ② 샘플 · 소싱 — 프로젝트 · 업체마다 한 줄(이번 주 요청 · 수신 · 견적 · 협의 메모 · 드롭/탈락을 한 칸에). 예전 요청 · 진행 중 · 수신 · 사양 협의 · 기존/신규 협력사 표 여섯 개를 하나로
  var lateS = {}; S_LATE.forEach(function (x) { lateS[pjOf(x) + '|' + vk(str_(x[si['업체명']]) || '미정')] = 1; });
  var decS = {}; DEC_OLD.forEach(function (x) { decS[pjOf(x) + '|' + vk(str_(x[si['업체명']]) || '미정')] = 1; });
  var SV = {}, SVK = [];
  var svOf = function (r) {
    var k = pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정');
    if (!SV[k]) { SV[k] = { k: k, r: r, ev: [], d: null }; SVK.push(k); }
    var c = SV[k]; if (wkKey_(r[si['요청일']]) >= wkKey_(c.r[si['요청일']])) c.r = r;
    return c;
  };
  var ev = function (c, d, t) { c.ev.push({ d: d, t: t }); if (d && (!c.d || d > c.d)) c.d = d; };
  SMP.forEach(function (r) {
    if (inwk(r[si['요청일']])) ev(svOf(r), wkDay_(r[si['요청일']]), wkMd_(r[si['요청일']]) + ' ' + str_(r[si['구성']]) + ' 샘플 요청' + (str_(r[si['수량']]) ? ' ' + wkQty_(r[si['수량']]) + '개' : ''));
    if (inwk(r[si['전달일']])) ev(svOf(r), wkDay_(r[si['전달일']]), wkMd_(r[si['전달일']]) + ' 샘플 수신');
    if (inwk(r[si['견적수신일']])) ev(svOf(r), wkDay_(r[si['견적수신일']]), wkMd_(r[si['견적수신일']]) + ' 견적 수신');
    if (S_OFF(r) && inwk(offAt(r))) ev(svOf(r), wkDay_(offAt(r)), wkMd_(offAt(r)) + ' ' + str_(r[si['상태']]) + ' — ' + offWhy(r));
  });
  memoWk.forEach(function (m) {
    var r = SMP.filter(function (x) { return pjOf(x) === m.pj && vk(str_(x[si['업체명']]) || '미정') === m.vk; })[0];
    if (!r || !m.text) return;
    ev(svOf(r), wkDay_(m.at), dmd(m.at) + ' ' + m.text + (m.st && m.st !== '메모' ? ' [' + m.st + ']' : ''));
  });
  var D2 = SVK.map(function (k) { return SV[k]; }).filter(function (c) { return c.ev.length; }).map(function (c) {
    var r = c.r, v = str_(r[si['업체명']]), tags = [];
    if (str_(r[si['구분']])) tags.push(str_(r[si['구분']]));
    if (CN(r)) tags.push('중국 · GWP');
    if (v && v !== '미정' && !oldV(r)) tags.push('신규 업체');
    if (grp[str_(r[si['품목명']]) + '|' + str_(r[si['구성']])] > 1) tags.push('견적 비교');
    c.ev.sort(function (a, b) { return (a.d || 0) - (b.d || 0); });
    var st = str_(r[si['상태']]) || '진행중';
    if (lateS[c.k]) st += ' · 지연(병목 표)'; else if (decS[c.k]) st += ' · 결정 대기(병목 표)';
    else if (st === '진행중' && str_(r[si['전달예정일']])) st += ' · 전달예정 ' + wkMd_(r[si['전달예정일']]);
    return { d: c.d, row: [c.d ? wkMd_(c.d) : '', tags.join(' · '), proj(r), v || '미정', c.ev.map(function (e) { return e.t; }).join(' / '), st, who(r, si, '담당자')] };
  }).sort(function (a, b) { var x = a.row[2], y = b.row[2]; return x < y ? -1 : x > y ? 1 : (a.d || 0) - (b.d || 0); });

  // ── 다음 주 계획 — 입고 예정 · 샘플 전달 예정 한 표(결정 대기 샘플은 병목 표에)
  var N1 = NX_IN.map(function (a) { var r = a[0], p = a[1]; return { d: wkDay_(r[yi['입고일']]), row: [wkMd_(r[yi['입고일']]), '입고 예정 · ' + tagNew(p), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), wkWho_(p[pi['구매담당자']])] }; })
    .concat(NX_SMP.map(function (x) { return { d: wkDay_(x[si['전달예정일']]), row: [wkMd_(x[si['전달예정일']]), '샘플 전달 예정', proj(x), lastMemo(x), str_(x[si['업체명']]) || '미정', who(x, si, '담당자')] }; }))
    .concat(DEC_NEW.map(function (x) { return { d: wkDay_(x[si['전달일']]), row: [wkMd_(x[si['전달일']]) + ' 수신', '채택 · 드롭 결정', proj(x), lastMemo(x), str_(x[si['업체명']]) || '미정', who(x, si, '담당자')] }; }))
    .sort(function (a, b) { return (a.d || 0) - (b.d || 0); }).map(function (x) { return x.row; });

  // ── 2026-10-27 개편: 1. 요약(숫자) → 2. 항목별 리스트(요약과 같은 순서) → 3. 병목 · 이슈(직접 작성 빈칸)
  // 신제품 소싱 접수 = 이번 주에 처음 요청이 들어온 샘플 프로젝트(그 프로젝트의 가장 이른 요청일이 이번 주)
  var pjFirst = {}; SMP.forEach(function (r) { var k = pjOf(r), q = wkDay_(r[si['요청일']]); if (q && (!pjFirst[k] || q < pjFirst[k].q)) pjFirst[k] = { q: q, r: r }; });
  var NEWPJ = Object.keys(pjFirst).filter(function (k) { return inwk(pjFirst[k].q) && !PDROP[k]; }).map(function (k) {
    var rs = SMP.filter(function (x) { return pjOf(x) === k; }), vs = [];
    rs.forEach(function (x) { var v = str_(x[si['업체명']]); if (v && vs.indexOf(v) < 0) vs.push(v); });
    var r = pjFirst[k].r, kinds = []; rs.forEach(function (x) { var t = str_(x[si['구분']]); if (t && kinds.indexOf(t) < 0) kinds.push(t); });
    return { d: pjFirst[k].q, pj: k, row: [wkMd_(pjFirst[k].q), str_(r[si['브랜드']]), str_(r[si['품목명']]), kinds.join(' · '), vs.join(', ') || '미정', wkWho_(r[si['담당자']])] };
  }).sort(function (a, b) { return a.d - b.d; });
  var L_REQ = S_REQ.map(function (x) { return [wkMd_(x[si['요청일']]), proj(x), str_(x[si['업체명']]) || '미정', str_(x[si['수량']]) ? wkQty_(x[si['수량']]) + '개' : '', str_(x[si['구분']]), wkMd_(x[si['전달예정일']]), who(x, si, '담당자')]; });
  var L_RCV = S_RCV.map(function (x) { return [wkMd_(x[si['전달일']]), proj(x), str_(x[si['업체명']]) || '미정', '요청 ' + wkMd_(x[si['요청일']]), str_(x[si['상태']]) || '수신', lastMemo(x), who(x, si, '담당자')]; });
  var L_PO = NEW_PO.concat(OLD_PO).sort(byAt('작성일', pi)).map(function (x) { return [wkMd_(x[pi['작성일']]), tagNew(x), nm(x), wkQty_(x[pi['발주수량']]) + '개', str_(x[pi['업체명']]), '입고목표 ' + wkMd_(x[pi['입고목표']]), wkWho_(x[pi['구매담당자']])]; });
  var L_IN = NEW_IN.concat(OLD_IN).sort(function (a, b) { return wkDay_(a[0][yi['입고일']]) - wkDay_(b[0][yi['입고일']]); }).map(function (a) { var r = a[0], p = a[1]; return [wkMd_(r[yi['입고일']]), tagNew(p), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), str_(p[pi['진행상태']]), wkWho_(p[pi['구매담당자']])]; });
  // 일정 지연 — 입고 지연(예정일 지남 · 잔량) · 입고일정 늦춰짐(이번 주 변경) · 샘플 지연(전달예정 지남). 사유 · 대응은 직접
  var L_LATE = [];
  late.forEach(function (x) { L_LATE.push(['입고 지연', nm(x.p), str_(x.p[pi['업체명']]), '예정 ' + wkMd_(x.t), days(x.t) + '일', '', wkWho_(x.p[pi['구매담당자']])]); });
  var pSeen = {};
  PUSHED.forEach(function (a) { var r = a[0], p = a[1], k = pidOf(p) || str_(r[hi['품목명']]); if (lateIds[pidOf(p)] || pSeen[k]) return; pSeen[k] = 1; L_LATE.push(['입고일정 늦춰짐', p ? nm(p) : str_(r[hi['품목명']]), p ? str_(p[pi['업체명']]) : '', chgTxt(r), '', '', wkWho_(r[hi['바꾼사람']])]); });
  S_LATE.forEach(function (x) { var d = wkDay_(x[si['전달예정일']]); L_LATE.push(['샘플 지연', proj(x), str_(x[si['업체명']]) || '미정', '전달예정 ' + wkMd_(x[si['전달예정일']]), days(d) + '일', lastMemo(x), who(x, si, '담당자')]); });
  var nPushed = Object.keys(pSeen).length;
  // 다음 주 예정 — 입고 예정 · 샘플 전달 예정 · 채택/드롭 결정(받은 지 오래된 것 포함)
  var L_NX = N1.concat(DEC_OLD.map(function (x) { var d = wkDay_(x[si['전달일']]); return [wkMd_(x[si['전달일']]) + ' 수신', '결정 대기 ' + (d ? days(d) : '?') + '일', proj(x), lastMemo(x), str_(x[si['업체명']]) || '미정', who(x, si, '담당자')]; }));
  // 회신 대기(역요청) — 우리가 요청하고 답을 기다리는 일: 아직 대기 중(언제 요청했든) + 이번 주 회신 받은 것
  // f824: 드롭 · 탈락한 업체(그 업체 샘플 줄이 모두 드롭/탈락)의 회신 대기는 빼다 — 화면 업체 카드는 드롭인데 위에 대기로 떠 있었다
  var vLive = {}; SMP.forEach(function (r) { var k = pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정'); if (!(k in vLive)) vLive[k] = false; if (!/드롭|탈락/.test(str_(r[si['상태']]))) vLive[k] = true; });
  MEMO.forEach(function (x) { if (x.wait && vLive[x.pj + '|' + x.vk] !== false) WAITS.push(x); });
  var W_ALL = WAITS.filter(function (x) { return !PDONE[x.pj]; });
  W_ALL.forEach(function (x) { if (x.wait === '디자인팀 회신') x.wait = '요청부서 회신'; });      // f234: 디자인팀 회신 = 요청부서 회신(하나로)
  var W_OPEN = W_ALL.filter(function (x) { return !x.waitDone; }).sort(function (a, b) { return (a.due || '9999') < (b.due || '9999') ? -1 : 1; });
  var W_DONE = W_ALL.filter(function (x) { return x.waitDone && inwk(x.waitDone); });
  var wLate = W_OPEN.filter(function (x) { var d = wkDay_(x.due); return d && d < TODAY; }).length;
  var L_WAIT = W_OPEN.map(function (x) { var d = wkDay_(x.due); return [wkMd_(x.at), x.wait, x.proj + (x.vendor ? ' · ' + x.vendor : ''), x.text, x.due ? wkMd_(x.due) : '', d ? (d < TODAY ? '대기 · ' + days(d) + '일 지남' : '대기 중') : '대기 중', x.who]; })
    .concat(W_DONE.map(function (x) { return [wkMd_(x.at), x.wait, x.proj + (x.vendor ? ' · ' + x.vendor : ''), x.text, x.due ? wkMd_(x.due) : '', wkMd_(x.waitDone) + ' 회신 받음', x.who]; }));
  // ── 견적 수신(이번 주) — 견적 비교 입력 · 시트 견적수신일 · 단가가 적힌 진행 메모
  var ownerOfPV = function (pj, vkey) { var r = SMP.filter(function (x) { return pjOf(x) === pj && vk(str_(x[si['업체명']]) || '미정') === vkey; })[0]; return r ? wkWho_(r[si['담당자']]) : ''; };
  var QW = [];
  QTS.forEach(function (q) { if (!inwk(q.at)) return; QW.push({ d: wkDay_(q.at), who: ownerOfPV(q.pj, q.vk) || q.by, row: [wkMd_(q.at), q.proj + (q.make ? ' · ' + q.make : ''), q.vendor, Number(String(q.price).replace(/,/g, '')).toLocaleString('en-US') + ' ' + q.cur + (q.qty ? ' (' + wkQty_(q.qty) + '개)' : ''), '견적 비교'] }); });
  SMP.forEach(function (r) { if (inwk(r[si['견적수신일']])) QW.push({ d: wkDay_(r[si['견적수신일']]), who: wkWho_(r[si['담당자']]), row: [wkMd_(r[si['견적수신일']]), projCol(r), str_(r[si['업체명']]) || '미정', '견적 수신(시트)', '시트'] }); });
  memoWk.forEach(function (x) { if (!PRICE.test(x.text)) return; QW.push({ d: wkDay_(x.at), who: ownerOfPV(x.pj, x.vk) || x.who, row: [dmd(x.at), x.proj, x.vendor, x.text, '진행 메모'] }); });
  QW.sort(function (a, b) { return (a.d || 0) - (b.d || 0); });
  var L_QT = QW.map(function (x) { return x.row.slice(0, 4).concat([x.row[4], '', x.who]); });
  // ── 담당자별 신제품 소싱 — 진행 중(누적) + 이번 주
  var P = {}, pOf = function (w) { if (!w || w === '-') w = '미지정'; return (P[w] = P[w] || { pj: {}, pv: {}, reqV: {}, rcv: 0, qt: 0, qtx: [], pick: 0, wait: 0, late: 0 }); };
  SMP.forEach(function (r) {
    var w = wkWho_(r[si['담당자']]), o = pOf(w), key = pjOf(r) + '|' + vk(str_(r[si['업체명']]) || '미정');
    if (projLive(r) && !S_OFF(r) && isLastQ(r)) { o.pj[pjOf(r)] = 1; if (str_(r[si['업체명']])) o.pv[key] = 1; }     // 아래 ⑥ 내역 목록과 같은 기준
    if (inwk(r[si['요청일']]) && str_(r[si['업체명']])) o.reqV[key] = 1;
    if (inwk(r[si['전달일']])) o.rcv++;
  });
  QW.forEach(function (x) { var o = pOf(x.who); o.qt++; if (o.qtx.length < 3 && x.row[3] !== '견적 수신(시트)') o.qtx.push(x.row[2] + ' ' + String(x.row[3]).slice(0, 30)); });
  memoWk.forEach(function (x) { if (x.st === '채택') pOf(ownerOfPV(x.pj, x.vk) || x.who).pick++; });
  W_OPEN.forEach(function (x) { pOf(x.who).wait++; });
  S_LATE.forEach(function (x) { pOf(wkWho_(x[si['담당자']])).late++; });
  var order = RB_WK_TEAM.map(function (t) { return t[0]; });
  var PT = Object.keys(P).sort(function (a, b) { var x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || (a < b ? -1 : 1); })
    .filter(function (w) { var o = P[w]; return Object.keys(o.pj).length || Object.keys(o.reqV).length || o.rcv || o.qt; })
    .map(function (w) { var o = P[w]; return [w, Object.keys(o.pj).length + '개', Object.keys(o.pv).length + '곳', Object.keys(o.reqV).length + '곳', o.rcv + '건', o.qt + '건' + (o.qtx.length ? ' — ' + o.qtx.join(' / ') : ''), o.pick + '건', (o.wait ? '대기 ' + o.wait : '') + (o.late ? (o.wait ? ' · ' : '') + '지연 ' + o.late : '')]; });
  WT.mark('목록');
  // ── 금액(원화) — 발주: 수량 × 단가(원화 건만, 외화는 건수) · 입고: 지급 줄 금액
  var num = function (v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  var poKrw = 0, poFx = 0; NEW_PO.concat(OLD_PO).forEach(function (x) { var cur = str_(x[pi['통화']]).toUpperCase(); if (!cur || cur === 'KRW' || cur === '원' || cur === '원화') poKrw += num(x[pi['발주수량']]) * num(x[pi['단가']]); else poFx++; });
  var inKrw = 0; NEW_IN.concat(OLD_IN).forEach(function (a) { inKrw += num(a[0][yi['금액']]); });
  var eok = function (n) { return n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : n >= 1e4 ? Math.round(n / 1e4).toLocaleString('en-US') + '만' : Math.round(n).toLocaleString('en-US'); };
  // ── 2026-10-27 보고서 구조: 1. 요약(항목마다 한 줄 — 건수 · 핵심) → 2. 상세(요약과 같은 번호 · 순서). 0건도 '없음'으로 적는다
  function adoptN() { return memoWk.filter(function (m) { return m.st === '채택'; }).length; }
  var cnt = function (n, u) { return n ? n + (u || '건') : '없음'; };
  // ① 결정 필요 — 받은 샘플 중 채택 · 드롭을 아직 안 정한 것(업체마다 마지막 회차 · 완료 프로젝트 · 채택한 프로젝트 제외)
  var DEC = NX_DEC.slice().sort(function (a, b) { return (wkDay_(a[si['전달일']]) || 0) - (wkDay_(b[si['전달일']]) || 0); });
  var L_DEC = DEC.map(function (x) { var d = wkDay_(x[si['전달일']]); return [wkMd_(x[si['전달일']]), d ? days(d) + '일' : '', proj(x), str_(x[si['업체명']]) || '미정', lastMemo(x), '', who(x, si, '담당자')]; });
  var dec7 = DEC_OLD.length;
  var decTop = DEC.slice(0, 2).map(function (x) { var d = wkDay_(x[si['전달일']]); return str_(x[si['품목명']]) + '(' + (str_(x[si['업체명']]) || '미정') + (d ? ' ' + days(d) + '일' : '') + ')'; });
  // ② 일정 지연
  var L_LATE2 = [];
  late.forEach(function (x) { L_LATE2.push({ n: days(x.t), row: ['입고 지연', nm(x.p), str_(x.p[pi['업체명']]), '예정 ' + wkMd_(x.t) + ' · 남은 ' + wkQty_(x.q) + '개', days(x.t) + '일', memoOfPo(x.p), wkWho_(x.p[pi['구매담당자']])] }); });
  S_LATE.forEach(function (x) { var d = wkDay_(x[si['전달예정일']]); L_LATE2.push({ n: days(d), row: ['샘플 지연', proj(x), str_(x[si['업체명']]) || '미정', '전달예정 ' + wkMd_(x[si['전달예정일']]), days(d) + '일', lastMemo(x), who(x, si, '담당자')] }); });
  L_LATE2.sort(function (a, b) { return b.n - a.n; });
  var L_PUSH = [];
  PUSHED.forEach(function (a) { var r = a[0], p = a[1]; L_PUSH.push([wkMd_(r[hi['시각']]), p ? nm(p) : str_(r[hi['품목명']]), p ? str_(p[pi['업체명']]) : '', chgTxt(r), '', '', wkWho_(r[hi['바꾼사람']])]); });
  function memoOfPo(p) { return str_(p[pi['비고']] || '').slice(0, 80); }
  // ⑤ 향후 7일 예정(결정 대기는 ①에)
  var L_NX2 = NX_IN.map(function (a) { var r = a[0], p = a[1]; return { d: wkDay_(r[yi['입고일']]), row: [wkMd_(r[yi['입고일']]), '입고 예정 · ' + tagNew(p), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), '', wkWho_(p[pi['구매담당자']])] }; })
    .concat(NX_SMP.map(function (x) { return { d: wkDay_(x[si['전달예정일']]), row: [wkMd_(x[si['전달예정일']]), '샘플 전달 예정', proj(x), lastMemo(x), str_(x[si['업체명']]) || '미정', '', who(x, si, '담당자')] }; }))
    .sort(function (a, b) { return (a.d || 0) - (b.d || 0); }).map(function (x) { return x.row; });
  // ④ 실적 금액
  var num = function (v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  var poKrw = 0, poFx = 0; NEW_PO.concat(OLD_PO).forEach(function (x) { var cur = str_(x[pi['통화']]).toUpperCase(); if (!cur || cur === 'KRW' || cur === '원' || cur === '원화') poKrw += num(x[pi['발주수량']]) * num(x[pi['단가']]); else poFx++; });
  var inKrw = 0; NEW_IN.concat(OLD_IN).forEach(function (a) { inKrw += num(a[0][yi['금액']]); });
  var eok = function (n) { return n >= 1e8 ? (n / 1e8).toFixed(1) + '억' : n >= 1e4 ? Math.round(n / 1e4).toLocaleString('en-US') + '만' : Math.round(n).toLocaleString('en-US'); };
  var actN = L_PO.length + L_IN.length + L_REQ.length + L_RCV.length + L_QT.length + NEWPJ.length;
  var actTxt = [L_PO.length ? '발주 ' + L_PO.length + '건' + (poKrw ? '(₩' + eok(poKrw) + (poFx ? ' · 외화 ' + poFx + '건' : '') + ')' : '') : '', L_IN.length ? '입고 ' + L_IN.length + '건' + (inKrw ? '(₩' + eok(inKrw) + ')' : '') : '',
    NEWPJ.length ? '신제품 소싱 접수 ' + NEWPJ.length + '건' : '', L_REQ.length ? '샘플 요청 ' + L_REQ.length + '건' : '', L_RCV.length ? '샘플 수신 ' + L_RCV.length + '건' : '', L_QT.length ? '견적 ' + L_QT.length + '건' : '', adoptN() ? '채택 ' + adoptN() + '건' : '', L_PUSH.length ? '입고일정 변경 ' + L_PUSH.length + '건' : ''].filter(Boolean).join(' · ');
  var lateTop = L_LATE2.slice(0, 2).map(function (x) { return x.row[1].split(' · ')[0].slice(0, 24) + '(' + x.row[2] + ' ' + x.row[4] + ')'; });
  var waitTop = W_OPEN.slice(0, 2).map(function (x) { return x.wait + ' — ' + x.proj.slice(0, 20); });
  var nxTop = L_NX2.slice(0, 2).map(function (r) { return r[0] + ' ' + r[2].slice(0, 22); });
  // ── 2026-10-27 양식(담당자 지정): 1. 요약(1-1 건수 · 1-2 이슈) → 2. 발주건 → 3. 샘플건 → 4. 기타 특이사항(직접)
  // 금주 = 보고일이 든 주(월~일) · 전주 = 그 앞 주. 당일 기록 = 보고일(d1) 하루. 경과 · 지연일은 '마지막 진행 기록'부터 센다(최초 요청일부터 세면 장기 프로젝트가 전부 지연이 된다)
  var w0 = new Date(d1); w0.setDate(w0.getDate() - ((w0.getDay() + 6) % 7)); var w1 = new Date(w0); w1.setDate(w1.getDate() + 6);
  var p0 = new Date(w0); p0.setDate(p0.getDate() - 7); var p1 = new Date(w0); p1.setDate(p1.getDate() - 1);
  var inR = function (x, a, b) { var d = wkDay_(x); return !!d && d >= a && d <= b; };
  var md = function (d) { return wkMd_(d); };
  var IDLE = 7;                                   // 마지막 진행 뒤 7일 넘게 움직임이 없으면 이슈
  // 업체 · 회차의 마지막 진행일 — 요청 · 수신 · 견적 · 진행 메모(보고일까지) 중 가장 늦은 날
  var lastAct = function (r) {
    var c = [r[si['요청일']], r[si['전달일']], r[si['견적수신일']]].map(wkDay_).filter(function (d) { return d && d <= d1; });
    memoOf(r).forEach(function (m) { var d = wkDay_(m.at); if (d && d <= d1) c.push(d); });
    return c.length ? new Date(Math.max.apply(null, c)) : null;
  };
  var lastTxt = function (r) {
    var L = memoOf(r).filter(function (m) { var d = wkDay_(m.at); return m.text && d && d <= d1; });
    return L.length ? dmd(L[L.length - 1].at) + ' ' + L[L.length - 1].text : '';
  };
  var idle = function (r) { var d = lastAct(r); return d ? days(d) : null; };
  // ── 1-1 건수
  var poOpen = PO.filter(function (r) { return ['계획', '상신'].indexOf(str_(r[pi['진행상태']])) < 0 && !poShut(r); });
  var sOpen = SMP.filter(function (r) { return str_(r[si['상태']]) === '진행중' && !str_(r[si['전달일']]) && projLive(r) && isLastQ(r); });
  var T_RCV = S_RCV, T_REQ = S_REQ, T_PO = NEW_PO.concat(OLD_PO).sort(byAt('작성일', pi));       // 당일(보고일) 기준
  var cntW = { rcv: SMP.filter(function (r) { return inR(r[si['전달일']], w0, d1); }).length, req: SMP.filter(function (r) { return inR(r[si['요청일']], w0, d1); }).length,
    po: PO.filter(function (r) { return inR(r[pi['작성일']], w0, d1) && poLive(r); }).length };
  // ── 2. 발주건
  var IN_W = [];                                  // 2-1 금주 입고예정(지난 날짜인데 아직 '예정'이면 지연 표시)
  PAY.forEach(function (r) {
    if (str_(r[yi['종류']]) !== '예정' || !inR(r[yi['입고일']], w0, w1)) return;
    var p = poById[str_(r[yi['실행판ID']]).toLowerCase()];
    if (p && !poShut(p)) IN_W.push([r, p]);
  });
  IN_W.sort(function (a, b) { return wkDay_(a[0][yi['입고일']]) - wkDay_(b[0][yi['입고일']]); });
  var L21 = IN_W.map(function (a) { var r = a[0], p = a[1], t = wkDay_(r[yi['입고일']]); return [md(t), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), t < TODAY ? '지연 ' + days(t) + '일' : (t - TODAY === 0 ? '오늘' : '예정'), memoOfPo(p), wkWho_(p[pi['구매담당자']])]; });
  var IN_P = [];
  PAY.forEach(function (r) { if (str_(r[yi['종류']]) !== '입고' || !inR(r[yi['입고일']], p0, p1)) return; var p = poById[str_(r[yi['실행판ID']]).toLowerCase()]; if (p) IN_P.push([r, p]); });
  IN_P.sort(function (a, b) { return wkDay_(a[0][yi['입고일']]) - wkDay_(b[0][yi['입고일']]); });
  var inPKrw = 0; IN_P.forEach(function (a) { inPKrw += num(a[0][yi['금액']]); });
  var L23 = IN_P.map(function (a) { var r = a[0], p = a[1]; return [wkMd_(r[yi['입고일']]), nm(p), wkQty_(r[yi['수량']]) + '개', str_(p[pi['업체명']]), num(r[yi['금액']]) ? '₩' + eok(num(r[yi['금액']])) : '', str_(p[pi['진행상태']]), wkWho_(p[pi['구매담당자']])]; });
  var L24 = T_PO.map(function (x) { return [wkMd_(x[pi['작성일']]), tagNew(x), nm(x), wkQty_(x[pi['발주수량']]) + '개', str_(x[pi['업체명']]), '입고목표 ' + wkMd_(x[pi['입고목표']]), wkWho_(x[pi['구매담당자']])]; });
  // 2-5 발주건 이슈 — 입고 예정일이 지났는데 잔량이 남은 건(지연일 = 예정일부터)
  var L25 = late.map(function (x) { return [nm(x.p), str_(x.p[pi['업체명']]), '예정 ' + wkMd_(x.t), '남은 ' + wkQty_(x.q) + '개', days(x.t) + '일', memoOfPo(x.p), wkWho_(x.p[pi['구매담당자']])]; });
  // ── 3. 샘플건
  var L31 = T_RCV.map(function (x) { return [wkMd_(x[si['전달일']]), proj(x), str_(x[si['업체명']]) || '미정', '요청 ' + wkMd_(x[si['요청일']]), str_(x[si['상태']]) || '수신', lastTxt(x), who(x, si, '담당자')]; });
  var L32 = T_REQ.map(function (x) { return [wkMd_(x[si['요청일']]), proj(x), str_(x[si['업체명']]) || '미정', str_(x[si['수량']]) ? wkQty_(x[si['수량']]) + '개' : '', str_(x[si['구분']]), wkMd_(x[si['전달예정일']]), who(x, si, '담당자')]; });
  var L33 = L_WAIT;
  // 3-4 당일 진행 업데이트 — 보고일에 남긴 진행 메모만
  var L34 = MEMO.filter(function (m) { return inR(m.at, d1, d1) && m.text && !PDONE[m.pj]; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; })
    .map(function (m) { return [str_(m.at).slice(11, 16) || dmd(m.at), m.proj, m.vendor, m.text, m.st && m.st !== '메모' ? m.st : '', m.wait ? '대기: ' + m.wait : '', ownerOfPV(m.pj, m.vk) || m.who]; });
  // 3-5 샘플진행건 이슈 — 마지막 진행 뒤 7일 넘게 움직임 없는 것: 기한 지남 · 받고 결정 안 함. 회신 대기 기한 지남도
  var SI = [];
  S_LATE.forEach(function (x) { var n = idle(x); if (n == null || n >= IDLE) SI.push({ n: n == null ? 999 : n, row: ['기한 지남', proj(x), str_(x[si['업체명']]) || '미정', '기한 ' + wkMd_(x[si['전달예정일']]) + ' (' + days(wkDay_(x[si['전달예정일']])) + '일 지남)', n == null ? '' : n + '일 전', lastTxt(x), who(x, si, '담당자')] }); });
  NX_DEC.forEach(function (x) { var n = idle(x); if (n != null && n >= IDLE) SI.push({ n: n, row: ['결정 대기', proj(x), str_(x[si['업체명']]) || '미정', '수신 ' + wkMd_(x[si['전달일']]) + ' · 채택/드롭 미정', n + '일 전', lastTxt(x), who(x, si, '담당자')] }); });
  W_OPEN.forEach(function (x) { var d = wkDay_(x.due); if (d && d < TODAY) SI.push({ n: days(d), row: ['회신 기한 지남', x.proj, x.vendor || '', x.wait + ' — ' + x.text, '기한 ' + wkMd_(x.due) + ' (' + days(d) + '일 지남)', '', x.who] }); });
  SI.sort(function (a, b) { return b.n - a.n; });
  var L35 = SI.map(function (x) { return x.row; });
  var nIdleOK = S_LATE.length + NX_DEC.length - SI.filter(function (x) { return x.row[0] !== '회신 기한 지남'; }).length;
  // ── 2026-10-27 v7: 1. 현황 요약(숫자 칸 + 특이사항 요약) → 2. 발주건(표를 항목마다 따로) → 3. 샘플건(표를 항목마다 따로) → 4. 기타 특이사항 및 명일 계획
  // 기간: d0 = d1 이면 일일(당일), d0 < d1 이면 주간 취합(그 주 월 ~ 일 · 오늘까지). 금주 · 전주 = d1 이 든 주와 그 앞 주
  // 이슈 = 담당자가 발주건 · 샘플건에 등록한 것(열림) + 보고서가 찾은 것(입고 지연 · 멈춘 샘플 · 회신 기한 지남). 팀장이 피드백을 쓰면 '확인' → 이슈에서 빠진다
  var WK = !OPT && d0 < d1, PL = WK ? '주간' : '당일';
  var ISSL = []; try { ISSL = issAllCached_(); } catch (eI) { ISSL = []; }
  var ISS_OK = {}; ISSL.forEach(function (x) { if (x.st === '확인') ISS_OK[x.id] = 1; });
  var ISS_OPEN = ISSL.filter(function (x) { return x.st !== '확인'; });
  var sheetRowOf = function (r) { return SM.rows.indexOf(r) + 2; };
  var rvOf = function (r) { var R0 = RVS[pjOf(r)] || {}, sid = si['샘플ID'] == null ? '' : str_(r[si['샘플ID']]); return R0[sid] || R0['r' + sheetRowOf(r)] || null; };
  var pjId = function (r) { return si['프로젝트ID'] == null ? '' : str_(r[si['프로젝트ID']]); };
  var dts = function (v) { return str_(v).split(/\s*,\s*/).filter(String).map(function (x) { return wkMd_(x); }).join(', '); };      // '2026-10-19, 2026-10-23' → '10/19, 10/23'
  var poNo = function (p) { return p ? str_(p[pi['품의번호']]) : ''; };
  var iss = function (id, meta, x) { return { id: id, kind: meta.kind, ref: meta.ref, name: meta.name, vendor: meta.vendor, text: meta.text, by: x ? x.by : '자동', at: x ? x.at : '' }; };
  var regTxt = function (x) { return x.text + ' (' + wkMd_(x.at) + ' ' + x.by + ' 등록)'; };
  // cols 는 표마다 따로(2026-10-30) — 구분별로 나눈 표(완제품 · 부자재 …)가 같은 배열을 같이 써서 품목코드 칸이 첫 표 줄에만 들어가고 나머지 표는 한 칸씩 밀렸다
  var SEC = function (id, t, cols, rows, o) { o = o || {}; return { id: id, t: t, cols: cols.slice(), rows: rows, fb: !!o.fb, hot: !!o.hot }; };
  WT.mark('요약');
  // ── 2. 발주건
  // 구분(완제품 · 부자재 …)별로 표를 나눈다(2026-10-27 담당자) — 완제품 · 부자재 먼저, 그 밖의 구분은 그 이름으로
  // f252: 구분 묶음(화면 필터와 같게) — 제품 = 완제품 · 미품 = 반제품 · 부재료 = 부자재(2026-11-05 담당자)
  var CAT_ONE = { '제품': '완제품', '미품': '반제품', '부재료': '부자재' };
  var catOf = function (p) { var c = p ? str_(p[pi['구분']]).replace(/\s/g, '') : ''; return CAT_ONE[c] || c || '기타'; };
  var CAT_ORD = ['완제품', '부자재'];
  var byCat = function (id, t, cols, rows) {
    var cats = []; rows.forEach(function (x) { if (cats.indexOf(x.cat) < 0) cats.push(x.cat); });
    cats.sort(function (a, b) { var x = CAT_ORD.indexOf(a), y = CAT_ORD.indexOf(b); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y) || (a < b ? -1 : 1); });
    if (!cats.length) return [SEC(id, t, cols, [])];
    return cats.map(function (c, i) { return SEC(id + (i ? '-' + i : ''), t + ' · ' + c, cols, rows.filter(function (x) { return x.cat === c; })); });
  };
  var P_ISS = [];
  ISS_OPEN.filter(function (x) { return x.kind === '발주'; }).forEach(function (x) {
    var p = poById[x.ref.replace(/^po:/, '')];
    P_ISS.push({ warn: 1, c: ['등록 이슈', poNo(p), p ? str_(p[pi['업체명']]) : x.vendor, p ? nm(p) : x.name, p ? wkMd_(p[pi['입고목표']]) : '', regTxt(x)], iss: iss(x.id, x, x) });
  });
  ISS_OPEN.filter(function (x) { return x.kind === 'BOM'; }).forEach(function (x) {      // f325: BOM 관리 화면에서 등록한 이슈(대상키 bom:<품목코드>)
    P_ISS.push({ warn: 1, c: ['BOM 이슈', x.ref.replace(/^bom:/, ''), x.vendor, x.name, '', regTxt(x)], iss: iss(x.id, x, x) });
  });
  late.forEach(function (x) {
    var pid = pidOf(x.p), key = 'auto:late:' + pid + ':' + ymd(x.t); if (ISS_OK[key]) return;
    var tx = '지연 ' + days(x.t) + '일 · 잔량 ' + wkQty_(x.q) + '개' + (memoOfPo(x.p) ? ' — ' + memoOfPo(x.p) : '');
    P_ISS.push({ warn: 1, c: ['입고 지연', poNo(x.p), str_(x.p[pi['업체명']]), nm(x.p), wkMd_(x.t), tx], iss: iss(key, { kind: '발주', ref: 'po:' + pid, name: nm(x.p), vendor: str_(x.p[pi['업체명']]), text: '[입고 지연] 예정 ' + wkMd_(x.t) + ' · ' + tx }) });
  });
  var P_NEW = T_PO.map(function (x) { return { cat: catOf(x), c: [wkMd_(x[pi['작성일']]), poNo(x), str_(x[pi['업체명']]), nm(x), wkQty_(x[pi['발주수량']]), wkMd_(x[pi['입고목표']]), tagNew(x) + ' · ' + str_(x[pi['진행상태']])] }; });
  // 데이터 변경(발주 단계의 [변경 없음/있음] 항목) — 항목: 변경 있음(종류) — 내용 · 표시(18층 …) / 변경 없음
  // f709: 단계 · 진행 기록은 첫 화면 캐시(그 뒤 저장이 없을 때만 — bootCacheFresh_)로 · 없으면 시트(예전엔 보고 계산마다 둘 다 다시 읽어 1초 남짓)
  var CHG_ST = null, CHG_PG = null;
  try { var mC = cacheGet_(metaKey_('po')); if (mC && Array.isArray(mC.steps) && mC.steps.length) CHG_ST = mC.steps; } catch (eSc) { CHG_ST = null; }
  try {
    var pC = cacheGet_('prog:v2:po'), pAt = Number(CacheService.getScriptCache().get('prog:at:po') || 0);
    if (pC && pAt && typeof bootCacheFresh_ === 'function' && bootCacheFresh_(pAt)) { try { journalOverlay_(pC, 'po'); } catch (eJo) { /* 넘어간다 */ } CHG_PG = pC; }
  } catch (ePc) { CHG_PG = null; }
  if (!CHG_ST) { try { CHG_ST = readSteps_('po'); } catch (eS) { CHG_ST = []; } }
  if (!CHG_PG) { try { CHG_PG = readProgress_('po').map; } catch (eP) { CHG_PG = {}; } }
  var chgTxt2 = function (p) {
    var id = str_(p[pi['실행판ID']]), rec = CHG_PG[id] || CHG_PG[id.toLowerCase()]; if (!rec) return '';
    var ck = rec.checks || {}, nt = rec.notes || {}, out = [];
    CHG_ST.forEach(function (st) { (st.items || []).forEach(function (it, i) {
      if (!it || !it.chg) return;
      var k = itemKey_(st, i), d = ck['cy:' + k]; if (d !== 'Y' && d !== 'N') return;
      var fl = (it.f || []).filter(function (f) { return ck['fl:' + k + ':' + f.k]; }).map(function (f) { return f.t; });
      var t = str_(it.t).replace(/\s+/g, ' ');
      if (d === 'N') { out.push(t + ': 변경 없음'); return; }
      var ty = str_(ck['cs:' + k]), memo = str_(nt['c:' + k]);
      out.push(t + ': 변경 있음' + (ty ? '(' + ty + ')' : '') + (memo ? ' — ' + memo : '') + (fl.length ? ' · ' + fl.join(', ') : ''));
    }); });
    return out.join(' / ');
  };
  var P_IN_W = IN_W.map(function (a) { var r = a[0], p = a[1], t = wkDay_(r[yi['입고일']]), lt = t < TODAY;
    return { cat: catOf(p), warn: lt ? 1 : 0, c: [wkMd_(t), poNo(p), str_(p[pi['업체명']]), nm(p), wkQty_(r[yi['수량']]), lt ? '지연 ' + days(t) + '일' : (t - TODAY === 0 ? '오늘' : '예정'), chgTxt2(p), memoOfPo(p)] }; });
  // 전일 입고예정 변경 — 보고일 전날(월요일이면 금~일) 바꾼 입고일정. 주간 취합이면 그 주에 바꾼 것
  var c0 = new Date(d0), c1 = new Date(d1); c0.setDate(c0.getDate() - 1); c1.setDate(c1.getDate() - 1);
  if (!WK && d1.getDay() === 1) c0.setDate(c0.getDate() - 2);
  if (WK) { c0 = new Date(d0); c1 = new Date(d1); }
  if (OPT) { c0 = new Date(d0); c1 = new Date(d1); }        // 보고 시점 기준: 지난 보고 이후 바뀐 입고일정
  // f723(담당자 "사유가 뭐든 다 수집"): 지급 줄의 입고일정 변경 + 발주 칸 입고목표 · 입고예정 · 입고일정을 직접 고친 것도
  var etaRow = function (r) {
    var kd = str_(r[hi['종류']]); if (kd === '입고일정') return true;
    return kd === '칸 변경' && /^(입고목표일?|입고예정|입고일정)$/.test(str_(r[hi['항목']])) && str_(r[hi['구분']] || '발주') === '발주';
  };
  var P_PREV = H.rows.filter(function (r) { return (OPT ? inwk(r[hi['시각']]) : inR(r[hi['시각']], c0, c1)) && etaRow(r); }).sort(function (a, b) { return wkDay_(a[hi['시각']]) - wkDay_(b[hi['시각']]); }).map(function (r) {
    // f449: 바뀐 날짜만(레티날 11/20 하나를 12/18 로 미뤘으면 '11/20 → 12/18' — 예전엔 남은 예정일 전부를 앞뒤로 다 적었다) · 같은 변경이 여러 번 남았으면 한 줄로(아래)
    var p = poOfHist(r), isoD = function (x) { var d = wkDay_(x); return d ? d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) : str_(x); }, L = function (v) { return str_(v).split(/\s*,\s*/).filter(String).map(function (x) { return isoD(x); }).filter(String); };      // f892: 견주기는 연도까지
    if (!p) { var mW = str_(r[hi['위치']]).match(/(?:_실행판_발주|발주현황)\s+(\d+)행/), xW = mW ? PO_ALL[Number(mW[1]) - 2] : null; if (xW && str_(xW[pi['품목명']])) p = xW; }      // f723: 칸 변경 줄은 위치(행)로
    var A = L(r[hi['이전값']]), B = L(r[hi['새값']]), Bl = B.slice(), rem = [];
    A.forEach(function (x) { var k = Bl.indexOf(x); if (k > -1) Bl.splice(k, 1); else rem.push(x); });
    var add = Bl;
    if (!rem.length && !add.length) return null;                     // 날짜는 그대로(순서 · 표기만 다름)
    var a0 = first(str_(r[hi['이전값']])), b0 = first(str_(r[hi['새값']])), ka = rem.length ? rem.slice().sort()[0] : '', kb = add.length ? add.slice().sort()[0] : '';
    var push = rem.length && add.length ? kb > ka : (a0 && b0 && b0 > a0);
    rem = rem.map(function (x) { return wkMd_(x); }); add = add.map(function (x) { return wkMd_(x); });      // f892: 표에는 월/일
    var poK = p ? poNo(p) : str_(r[hi['품의번호']]);
    return { t: wkDay_(r[hi['시각']]), cat: catOf(p), warn: push ? 1 : 0, key: [poK, p ? nm(p) : str_(r[hi['품목명']]), rem.join(','), add.join(','), str_(r[hi['사유']])].join('|'),
      c: [wkMd_(r[hi['시각']]), poK, p ? str_(p[pi['업체명']]) : '', p ? nm(p) : str_(r[hi['품목명']]), rem.length ? rem.join(', ') : '(없음)', (add.length ? add.join(', ') : '빠짐') + (push ? ' (늦춰짐)' : ''), str_(r[hi['사유']]) || (/^입고목표/.test(str_(r[hi['항목']])) ? '입고목표 변경' : ''), wkWho_(r[hi['바꾼사람']])] };
  }).filter(function (x, i, all) { if (!x) return false; for (var j = 0; j < i; j++) if (all[j] && all[j].key === x.key) return false; return true; });
  // 채널 변경도 같은 표에(2026-10-30 담당자) — 발주 건 채널 칸 · 지급 줄 채널. 지급 줄은 저장 전후 줄 요약('… [B2C]')의 채널이 달라진 것만
  var poAtRow = function (r) {
    var m = str_(r[hi['위치']]).match(/(?:_실행판_발주|발주현황)\s+(\d+)행/); if (!m) return null;
    var x = PO_ALL[Number(m[1]) - 2]; return x && str_(x[pi['품목명']]) ? x : null;
  };
  var chOf = function (sum) { var L = []; String(sum || '').split(' / ').forEach(function (t) { var m = t.match(/\[([^\]]+)\]\s*$/); L.push(m ? m[1] : '-'); }); return L; };
  H.rows.forEach(function (r) {
    if (!(OPT ? inwk(r[hi['시각']]) : inR(r[hi['시각']], c0, c1))) return;
    var kd = str_(r[hi['종류']]), it = str_(r[hi['항목']]), a0, b0;
    if (kd === '칸 변경' && it === '채널' && str_(r[hi['구분']] || '발주') === '발주') { a0 = str_(r[hi['이전값']]) || '없음'; b0 = str_(r[hi['새값']]) || '없음'; }
    else if (kd === '지급 줄') {
      var ca = chOf(r[hi['이전값']]), cb = chOf(r[hi['새값']]);
      var uniq = function (L) { var o = []; L.forEach(function (x) { if (x !== '-' && o.indexOf(x) < 0) o.push(x); }); return o.join(', ') || '없음'; };
      a0 = uniq(ca); b0 = uniq(cb);
      if (a0 === b0 || a0 === '없음' || b0 === '없음') return;      // 채널 없는 줄을 넣거나 뺀 것은 채널 변경이 아니다
      a0 = '지급 줄 ' + a0; b0 = '지급 줄 ' + b0;
    } else return;
    if (a0 === b0) return;
    var p = poOfHist(r) || poAtRow(r);
    P_PREV.push({ t: wkDay_(r[hi['시각']]), cat: catOf(p), warn: 0, c: [wkMd_(r[hi['시각']]), p ? poNo(p) : str_(r[hi['품의번호']]), p ? str_(p[pi['업체명']]) : '', p ? nm(p) : str_(r[hi['품목명']]),
      /^지급 줄 /.test(a0) ? a0.replace(/^지급 줄 /, '지급 줄 채널 ') : '채널 ' + a0, /^지급 줄 /.test(b0) ? b0.replace(/^지급 줄 /, '지급 줄 채널 ') : '채널 ' + b0, str_(r[hi['사유']]), wkWho_(r[hi['바꾼사람']])] });
  });
  P_PREV.sort(function (a, b) { return a.t - b.t; });
  // 남은 잔량 — 진행상태 대신(2026-10-27 담당자): 잔량 N개 · 전량 입고 · 잔량 마감
  var remTxt = function (p) {
    if (pi['종결'] != null && str_(p[pi['종결']])) return '잔량 마감';
    var rm = pi['발주잔량'] == null ? '' : str_(p[pi['발주잔량']]).replace(/,/g, '');
    if (rm !== '' && isFinite(Number(rm))) return Number(rm) > 0 ? '잔량 ' + wkQty_(rm) + '개' : '전량 입고';
    return str_(p[pi['진행상태']]) === '종결' ? '완료' : '';
  };
  // 일일보고(2026-10-28 담당자): 금일 입고(보고일 입고 · 아직 안 들어온 보고일 예정) 따로, 입고예정은 보고일 다음 영업일부터 5영업일(토 · 일 뺌 — 공휴일은 안 뺌)
  var bizEnd = new Date(d1), nBiz = 0;
  while (nBiz < 5) { bizEnd.setDate(bizEnd.getDate() + 1); if (bizEnd.getDay() !== 0 && bizEnd.getDay() !== 6) nBiz++; }
  var bizFrom = new Date(d1); bizFrom.setDate(bizFrom.getDate() + 1);
  var P_TODAY = [], P_NEXT = [];
  if (!WK) {
    PAY.forEach(function (r) {
      var ty = str_(r[yi['종류']]), t = wkDay_(r[yi['입고일']]); if (!t || (ty !== '입고' && ty !== '예정')) return;
      var p = poById[str_(r[yi['실행판ID']]).toLowerCase()]; if (!p) return;
      if (t - d1 === 0) P_TODAY.push({ t: t, r: r, p: p, done: ty === '입고' });
      else if (ty === '예정' && t > d1 && t <= bizEnd && !poShut(p)) P_NEXT.push({ t: t, r: r, p: p });
    });
    // f231: 지난 보고를 저장한 뒤에 등록한 지난 날짜 입고(예: 11/04 보고 저장 뒤 11/04 입고 등록) — 그 보고서는 굳었고 다음 보고서는 보고일 입고만 봐서 어디에도 안 나왔다.
    //       이번 보고 구간(지난 저장 ~ 지금)에 변경이력에 남은 입고 중 입고일이 보고일보다 앞인 것도 '입고 완료'로 더한다(입고일 칸에 그 날짜)
    try {
      var seenL = {}; P_TODAY.forEach(function (x) { seenL[str_(x.r[yi['실행판ID']]).toLowerCase() + '|' + x.t] = 1; });
      // f797(담당자 '어제 입고한 게 안 나와 · 어제 보고 저장도 안 했는데'): 이력의 '입고 yyyy-mm-dd'만 봐서, 지급 줄 표에서 예정 → 입고로 바꾼 입고(이력 종류 '지급 줄')는
      //   지난 날짜면 어디에도 안 나왔다. 지급 줄 자체로 — 입고일이 지난 저장 보고 날 다음 ~ 보고일 전이면 넣고, 지난 저장 보고 날과 같으면 그 보고 저장 뒤에 고친 줄만
      if (SINCE && dOnly0) PAY.forEach(function (r) {
        if (str_(r[yi['종류']]) !== '입고') return;
        var t = wkDay_(r[yi['입고일']]); if (!t || !(t < d1) || t < dOnly0) return;
        if (t - dOnly0 === 0) { var mt = yi['수정시각'] != null ? wkTs_(r[yi['수정시각']]) : null; if (!mt || !(mt > SINCE)) return; }
        var id = str_(r[yi['실행판ID']]).toLowerCase(), k = id + '|' + t; if (!id || seenL[k]) return;
        var p = poById[id]; if (!p) return;
        seenL[k] = 1; P_TODAY.push({ t: t, r: r, p: p, done: true, late: true });
      });
      H.rows.forEach(function (h) {
        if (str_(h[hi['종류']]) !== '입고' || !inwk(h[hi['시각']])) return;
        var m = /입고\s+(\d{4}-\d{1,2}-\d{1,2})/.exec(str_(h[hi['항목']])); if (!m) return;
        var t = wkDay_(m[1]); if (!t || !(t < d1)) return;
        var id = str_(h[hi['실행판ID']]).toLowerCase(), k = id + '|' + t; if (!id || seenL[k]) return;
        var p = poById[id] || poById[id.split('|')[0]] || poOfHist(h); if (!p) return;
        var pr = PAY.filter(function (r) { return str_(r[yi['실행판ID']]).toLowerCase() === id && str_(r[yi['종류']]) === '입고' && wkDay_(r[yi['입고일']]) && wkDay_(r[yi['입고일']]) - t === 0; })[0]; if (!pr) return;
        seenL[k] = 1; P_TODAY.push({ t: t, r: pr, p: p, done: true, late: true });
      });
    } catch (eLate) { /* 넘어간다 */ }
    var byT = function (a, b) { return a.t - b.t; };
    P_TODAY = P_TODAY.filter(function (x) { return x.done || !poShut(x.p); }).sort(function (a, b) { return (a.done ? 0 : 1) - (b.done ? 0 : 1); }).map(function (x) {
      return { cat: catOf(x.p), warn: x.done ? 0 : 1, c: [wkMd_(x.t), poNo(x.p), str_(x.p[pi['업체명']]), nm(x.p), wkQty_(x.r[yi['수량']]), x.done ? '입고 완료' : '입고 전', remTxt(x.p), memoOfPo(x.p)] };
    });
    P_NEXT = P_NEXT.sort(byT).map(function (x) { return { cat: catOf(x.p), c: [wkMd_(x.t), poNo(x.p), str_(x.p[pi['업체명']]), nm(x.p), wkQty_(x.r[yi['수량']]), '예정', chgTxt2(x.p), memoOfPo(x.p)] }; });
  }
  var P_IN = IN_P.map(function (a) { var r = a[0], p = a[1]; return { cat: catOf(p), c: [wkMd_(r[yi['입고일']]), poNo(p), str_(p[pi['업체명']]), nm(p), wkQty_(r[yi['수량']]), num(r[yi['금액']]) ? '₩' + eok(num(r[yi['금액']])) : '', remTxt(p)] }; });
  WT.mark('발주표');
  // ── 3. 샘플건
  var brandOf = function (pj) { var r = SMP.filter(function (x) { return pjOf(x) === pj; })[0]; return r ? str_(r[si['브랜드']]) : ''; };
  var wt = function (x) { return { pj: x.pj, vk: x.vk || '', at: x.at, text: x.rawText != null ? x.rawText : x.text, name: x.proj, brand: brandOf(x.pj), by: x.who || '' }; };      // by = 회신을 요청한 사람(보고서 [등록자])
  var smpOfRef = function (ref) {
    var m = ref.match(/^s:(.*)\|([^|]*)$/); if (!m) return null;
    var L = SMP.filter(function (x) { return pjOf(x) === m[1] && (!m[2] || vk(str_(x[si['업체명']]) || '미정') === m[2]); });
    return L.length ? L[L.length - 1] : null;
  };
  var S_ISS = [];
  ISS_OPEN.filter(function (x) { return x.kind === '샘플'; }).forEach(function (x) {
    var r = smpOfRef(x.ref);
    S_ISS.push({ warn: 1, c: ['등록 이슈', r ? pjId(r) : '', x.vendor || (r ? str_(r[si['업체명']]) : '') || '프로젝트 전체', r ? proj(r) : x.name, regTxt(x)], iss: iss(x.id, x, x) });
  });
  // 샘플은 자동 이슈(기한 지남 · 결정 대기 · 회신 기한 지남)를 만들지 않는다 — 담당자가 등록한 이슈만(2026-10-27 담당자). 회신 기한이 지난 건은 3-4 회신 대기에 '기한 지남'으로만
  var rvTxt = function (r) { var v = rvOf(r); return v ? '검토 ' + v.res + (v.note ? '(' + v.note + ')' : '') : ''; };
  // 2026-10-28 담당자: 수신 샘플(3-4)에 나온 건의 보고 구간 진행 메모는 3-4 검토현황에 모으고 3-7 에선 뺀다(같은 건이 두 번 나오지 않게)
  var inP = function (m) { return OPT ? inwk(m.at) : inR(m.at, d0, d1); };
  var RCV_MEMO = [];
  var rcvTxt = function (x) {
    var L = memoOf(x).filter(function (m) { return inP(m) && (m.text || m.due) && !m.wait; });
    if (!L.length) return lastTxt(x);
    RCV_MEMO = RCV_MEMO.concat(L);
    return L.map(function (m) { return (m.st && ['메모', '수신', '요청'].indexOf(m.st) < 0 ? '[' + m.st + '] ' : '') + (m.text || '') + (m.due ? (m.text ? ' · ' : '') + '기한 ' + wkMd_(m.due) : ''); }).join(' / ');
  };
  var lateTag = function () { return ''; };      // f232: 보고서에 '(늦게 등록)' 같은 말은 안 붙인다(2026-11-05 담당자) — 날짜 칸은 그 날짜 그대로
  // f474(2026-11-13 담당자): 샘플 요청 · 수신 표에 차수 칸(업체 오른쪽) — 같은 품목 · 업체가 여러 줄이면 몇 차인지 안 보여 중복처럼 보였다. 보고 제외 열쇠(k0)는 차수 칸 넣기 전 내용 그대로
  var rndOf = function (x) { var v = si['차수'] == null ? '' : str_(x[si['차수']]); var m = /(\d+)/.exec(v); return m ? m[1] + '차' : (v ? v : '1차'); };
  var withRnd = function (c, at, x) { var k0 = c.join('|'), c2 = c.slice(); c2.splice(at, 0, rndOf(x)); return { k0: k0, c: c2 }; };
  var S_RCV2 = T_RCV.map(function (x) { return withRnd([wkMd_(x[si['전달일']]) + lateTag(x, '전달일'), pjId(x), str_(x[si['업체명']]) || '미정', proj(x), wkQty_(x[si['수량']]), [rvTxt(x), rcvTxt(x)].filter(String).join(' · ') || '수신'], 3, x); });
  var S_REQ2 = T_REQ.map(function (x) { return withRnd([wkMd_(x[si['요청일']]) + lateTag(x, '요청일'), pjId(x), brandOf(x), projCol(x, true), str_(x[si['업체명']]) || '미정', wkQty_(x[si['수량']]), wkMd_(x[si['전달예정일']]), str_(x[si['구분']]), optTxt(x), reqTxt(x)], 5, x); });      // 2026-10-29 담당자: 브랜드 · 품목 먼저, 업체는 그 오른쪽 · 샘플안 · 소싱 요청 내용 칸      // 2026-10-29 담당자: 샘플안은 따로 칸(구분 오른쪽)
  var pjIdOf = function (pj) { var r0 = SMP.filter(function (y) { return pjOf(y) === pj; })[0]; return r0 ? pjId(r0) : ''; };
  var S_WAIT = W_OPEN.map(function (x) { var d = wkDay_(x.due); return { c: [wkMd_(x.at), pjIdOf(x.pj), x.vendor || '', x.proj, x.wait + ' — ' + x.text, x.due ? wkMd_(x.due) + (d < TODAY ? ' (지남)' : '') : ''], wt: wt(x) }; });
  var S_DONE = W_DONE.map(function (x) { return { c: [wkMd_(x.waitDone), pjIdOf(x.pj), x.vendor || '', x.proj, x.wait + ' — ' + x.text, x.waitReply || '(내용 없음)'] }; });
  // 진행 업데이트 = 요청(3-3) · 수신(3-4) 말고 진행 중 샘플의 나머지 경과 — 진행 메모 · 기한 · 상태 변경(견적 · 채택 · 탈락 · 드롭 · 보류 등)
  // 2026-10-28 담당자: 예전엔 그날 샘플 요청을 여기에도 붙여 3-3 과 같은 줄이 두 번 나왔다. 3-3 · 3-4 에 나온 업체의 '요청' · '수신' 기록도 뺀다
  var UPD_SEEN = {};
  T_REQ.forEach(function (x) { UPD_SEEN['요청|' + pjOf(x) + '|' + vk(str_(x[si['업체명']]) || '미정')] = 1; });
  T_RCV.forEach(function (x) { UPD_SEEN['수신|' + pjOf(x) + '|' + vk(str_(x[si['업체명']]) || '미정')] = 1; });
  var S_UPD = MEMO.filter(function (m) { return (OPT ? inwk(m.at) : inR(m.at, d0, d1)) && (m.text || m.due) && !PDONE[m.pj] && !m.wait && RCV_MEMO.indexOf(m) < 0 && !UPD_SEEN[str_(m.st) + '|' + m.pj + '|' + (m.vk || vk(m.vendor || '미정'))]; }).map(function (m) {
    var r0 = SMP.filter(function (x) { return pjOf(x) === m.pj; })[0];
    return { k: str_(m.at), c: [WK || (OPT && d0 < d1) ? dmd(m.at) : (str_(m.at).slice(11, 16) || dmd(m.at)), r0 ? pjId(r0) : '', m.vendor, m.proj, (m.text || '') + (m.due ? (m.text ? ' · ' : '') + '기한 ' + wkMd_(m.due) : ''), m.st && m.st !== '메모' ? m.st : '', ownerOfPV(m.pj, m.vk) || m.who] };
  });
  // 샘플 전달예정일 변동(2026-10-30 담당자) — 보고 구간에 바꾼 '샘플 전달예정일'(변경이력). 같은 샘플 줄을 여러 번 바꿨으면 처음 값 → 마지막 값 한 줄
  if (hi['시각'] != null && hi['항목'] != null && hi['위치'] != null) {
    var ETA = {}, ETA_K = [];
    H.rows.forEach(function (h) {
      var at = h[hi['시각']];
      if (!(OPT ? inwk(at) : inR(at, d0, d1)) || !/^샘플 전달예정일/.test(str_(h[hi['항목']]))) return;
      var m = str_(h[hi['위치']]).match(/_실행판_샘플\s+(\d+)행/); if (!m) return;
      var r = SM.rows[Number(m[1]) - 2]; if (!r || !str_(r[si['품목명']]) || PDONE[pjOf(r)]) return;
      var t = at instanceof Date ? at : new Date(wkTs_(at) || at), k = m[1];
      if (!ETA[k]) { ETA[k] = { r: r, t: t, from: str_(h[hi['이전값']]), to: '', who: str_(h[hi['바꾼사람']]).split('@')[0] }; ETA_K.push(k); }
      ETA[k].to = str_(h[hi['새값']]); ETA[k].t = t; ETA[k].who = str_(h[hi['바꾼사람']]).split('@')[0] || ETA[k].who;
    });
    ETA_K.forEach(function (k) {
      var e = ETA[k]; if (e.from === e.to) return;
      var ts = Utilities.formatDate(e.t, 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
      var vd = str_(e.r[si['업체명']]);
      S_UPD.push({ k: ts, c: [WK || (OPT && d0 < d1) ? dmd(ts.slice(0, 10)) : ts.slice(11, 16), pjId(e.r), vd, proj(e.r),
        '전달예정일 변경 ' + (e.from || '없음') + ' → ' + (e.to || '없음'), '', ownerOfPV(pjOf(e.r), vk(vd || '미정')) || e.who] });
    });
  }
  S_UPD.sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : 0; });
  // 샘플 접수 = 그날 새로 등록된 프로젝트(그 프로젝트의 가장 이른 요청일이 그날) — 샘플 요청(업체에 회차 요청)과 다르다
  var S_NEW = NEWPJ.map(function (x) {
    var r = SMP.filter(function (y) { return str_(y[si['품목명']]) === x.row[2]; })[0];
    return { c: [x.row[0], r ? pjId(r) : '', x.row[1] || '', x.row[2], x.row[4], x.row[3], x.row[5], reqAll(x.pj)] };      // 2026-10-29 담당자: 브랜드 칸 · 프로젝트 먼저, 요청 업체는 그 오른쪽
  });
  var nPoIss = P_ISS.length, nSIss = S_ISS.length;
  var KPI = [
    { k: 'po', label: '발주 건수', v: poOpen.length, sub: '진행 중' },
    { k: 'poin', label: '발주 접수건수', v: T_PO.length, sub: WK ? '주간' : '당일 · 금주 ' + cntW.po },
    { k: 'snew', label: '샘플 접수건', v: S_NEW.length, sub: WK ? '주간 · 신규 프로젝트' : '당일 · 신규 프로젝트' },
    { k: 'sreq', label: '샘플 요청건', v: T_REQ.length, sub: WK ? '주간' : '당일 · 금주 ' + cntW.req },
    { k: 'sopen', label: '샘플 진행건수', v: sOpen.length, sub: '받기 전' },
    { k: 'srcv', label: '샘플 수신건수', v: T_RCV.length, sub: WK ? '주간' : '당일 · 금주 ' + cntW.rcv },
    { k: 'poiss', label: '발주 이슈건', v: nPoIss, warn: 1, sub: '피드백 전' },
    { k: 'siss', label: '샘플 이슈건', v: nSIss, warn: 1, sub: '피드백 전' }
  ];
  var issTop = function (L) { return L.slice(0, 2).map(function (x) { return x.c[3].slice(0, 20) + ' ' + x.c[0]; }).join(', '); };
  var NOTE = '[특이사항 요약] ' + (nPoIss ? '발주 이슈 ' + nPoIss + '건(' + issTop(P_ISS) + ')' : '발주 이슈 없음') + ', ' + (nSIss ? '샘플 이슈 ' + nSIss + '건(' + issTop(S_ISS) + ')' : '샘플 이슈 없음');
  var wr = function (a, b) { return md(a) + '~' + md(b); };
  // f158: 생산 진행 상황 — 발주 '생산진행상황' 단계 항목(1차포장 입고완료 등)을 보고 구간에 체크한 것(체크한 시각 ct: 기준, 그 전 체크는 넣지 않음)
  var P_PROD = [], PHIST = {};
  try {
    var stP = (stepsFast_('po') || []).filter(function (s0) { return /생산/.test(str_(s0.title)); })[0], PRM = readProgress_('po').map;
    if (stP) PO.forEach(function (p) {
      var pid = str_(p[pi['실행판ID']]); if (!pid || str_(p[pi['진행상태']]) === '취소') return;
      var rec = PRM[pid] || PRM[pid.toLowerCase()]; if (!rec || !rec.dates) return;
      (stP.items || []).forEach(function (it, ix) {
        var k = itemKey_(stP, ix), ts = str_(rec.dates['ct:' + k]);
        if (!ts || !(rec.checks || {})[k] || rec.checks['sk:' + k] || !inwk(ts)) return;      // 체크만(생략 · 변경 없음은 안 넣음)
        P_PROD.push({ t: ts, cat: catOf(p), c: [md(ts.slice(0, 10)), poNo(p), str_(p[pi['업체명']]), nm(p), str_(it.t), wkWho_(rec.dates['cw:' + k])], pid: pid });
      });
      // f201: 그 건의 생산 진행 이력 전체(그날 체크가 있는 건만 표에 나온다 — 이력은 모음 표에 같이)
      if (P_PROD.length && P_PROD[P_PROD.length - 1].pid === pid) {
        PHIST[pid] = (stP.items || []).map(function (it, ix) {
          var k = itemKey_(stP, ix); if (!(rec.checks || {})[k] || rec.checks['sk:' + k]) return null;
          var ts = str_(rec.dates['ct:' + k]), dd = ts ? ts.slice(0, 10) : str_(rec.dates['c:' + k] || (it.d ? rec.dates[it.d] : '') || '').slice(0, 10);
          return { t: str_(it.t), d: dd, now: !!ts && inwk(ts) };
        }).filter(Boolean);
      }
    });
    P_PROD.sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; });
  } catch (ePr) { P_PROD = []; }
  // f199: 생산 진행 모음(2026-11-04 담당자) — 그날(주간은 그 주) 체크한 생산 진행 항목을 발주 건마다 한 줄로 모은다
  var P_PRODG = [];
  try {
    var gM = {}, gL = [];
    P_PROD.forEach(function (x) {
      var gk = x.c[1] + '|' + x.c[3], g = gM[gk];
      if (!g) { g = gM[gk] = { t: x.t, cat: x.cat, it: [], who: [], c: x.c, pid: x.pid }; gL.push(g); }
      if (g.it.indexOf(x.c[4]) < 0) g.it.push(x.c[4]);
      if (x.c[5] && g.who.indexOf(x.c[5]) < 0) g.who.push(x.c[5]);
      if (x.t > g.t) g.t = x.t;
    });
    var hTxt = function (g) {
      var H = PHIST[g.pid]; if (!H || !H.length) return g.it.join(' · ');
      return H.map(function (h) { return (h.d ? md(h.d) + ' ' : '') + h.t; }).join(' → ');      // f234: '날짜 없음' · '(당일)' 같은 말은 안 붙인다 — 보고 기간 안 날짜는 화면에서 굵게
    };
    P_PRODG = gL.map(function (g) { return { t: g.t, cat: g.cat, c: [g.c[1], g.c[2], g.c[3], hTxt(g), g.who.join(', ')] }; });      // f254: '당일 진행 항목' 칸은 뺐다 — 진행 이력에 같은 것이 굵게 나와 두 번 보였다
  } catch (ePg) { P_PRODG = []; }
  var PO_S = [
    SEC('p1', '2-1. 발주 이슈', ['구분', '발주번호', '협력업체', '품목명 / 차수', '입고예정', '이슈 내용'], P_ISS, { fb: 1, hot: 1 })
  ].concat(byCat('p5', '2-2. ' + PL + ' 발주 접수', ['작성일', '발주번호', '협력업체', '품목명 / 차수', '발주수량', '입고목표', '구분 · 상태'], P_NEW))
    .concat(WK ? byCat('p2', '2-3. 금주 입고예정 (' + wr(w0, w1) + ')', ['입고예정일', '발주번호', '협력업체', '품목명 / 차수', '수량', '상태', '데이터 변경 내용', '비고'], P_IN_W)
      : byCat('p7', '2-3. ' + PL + ' 입고', ['입고일', '발주번호', '협력업체', '품목명 / 차수', '수량', '입고', '잔량', '비고'], P_TODAY)
        .concat(byCat('p9', '2-4. ' + PL + ' 생산 진행 (발주건별)', ['발주번호', '협력업체', '품목명 / 차수', '진행 이력', '등록자'], P_PRODG))      // f252: 체크 한 줄씩이던 생산 진행 상황(p8)은 빼고 발주건별 모음을 이 자리로(2026-11-06 담당자)
        .concat(byCat('p2', '2-5. 입고예정 (' + wr(bizFrom, bizEnd) + ' · 영업일 5일)', ['입고예정일', '발주번호', '협력업체', '품목명 / 차수', '수량', '상태', '데이터 변경 내용', '비고'], P_NEXT)))
    .concat(WK ? byCat('p9', '2-4. 주간 생산 진행 (발주건별)', ['발주번호', '협력업체', '품목명 / 차수', '진행 이력', '등록자'], P_PRODG) : [])
    .concat(byCat('p3', (WK ? '2-5. 주간 입고예정 변경 (' : '2-6. 입고예정 변경 (') + (md(c0) === md(c1) ? md(c1) : wr(c0, c1)) + ')', ['변경일', '발주번호', '협력업체', '품목명 / 차수', '이전 일정', '새 일정', '사유', '변경자'], P_PREV));
  // 품질 이력(2026-10-28 담당자) — 보고 구간에 등록된 품질 기록(등록일 기준) + 그 전에 등록돼 아직 팀장 피드백이 없는 기록(다음 보고서에 다시)
  var ISS_FB = {}; ISSL.forEach(function (x) { if (x.st === '확인') ISS_FB[x.id] = x; });
  var QL = [];
  try {
    QL = qualAll_(false).filter(function (q) {
      if (inwk(q.at)) return true;
      var ts = wkTs_(q.at), dd = wkDay_(q.at);
      if (!dd || dd > d1 || (OPT && ASOF && ts && ts > ASOF)) return false;
      return !ISS_FB['auto:qual:' + q.id];
    }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
  } catch (eQ) { QL = []; }
  var Q_ISS = QL.map(function (q) {
    var id = 'auto:qual:' + q.id, f = ISS_FB[id], it = iss(id, { kind: '발주', ref: 'qual:' + q.id, name: q.name || q.code, vendor: q.vendor, text: '[품질 ' + q.kind + '] ' + q.code + ' ' + q.text.slice(0, 300) });
    if (f) it.done = { fb: f.fb, by: f.fbBy, at: f.fbAt };
    // f229: 상태는 구분 · 조치로 정한다(화면과 같게) — 한도 견본 = 한도 기준 · 조치를 적었으면 조치함 · 비었으면 조치 전
    var stL = q.kind === '한도 견본' ? '한도 기준' : (str_(q.action) ? '조치함' : '조치 전');
    return { warn: stL === '조치 전' ? 1 : 0, c: [wkMd_(q.at), q.kind, q.code, q.name, q.vendor, q.batch, stL, (q.rate ? '[불량률 ' + q.rate + '] ' : '') + q.text, q.cause, q.action, q.by], iss: it, po: q.poId || '' };      // po = 품질이 난 발주 건(보고서에서 자재명을 누르면 그 건을 연다)
  });
  KPI.push({ k: 'qiss', label: '품질 이슈건', v: Q_ISS.filter(function (x) { return !x.iss.done; }).length, warn: 1, sub: '피드백 전' });
  var nQIss = KPI[KPI.length - 1].v; if (nQIss) NOTE += ', 품질 이슈 ' + nQIss + '건';
  PO_S.push(SEC('p6', (WK ? '2-6. ' : '2-7. ') + '품질 이슈', ['등록일', '구분', '자재코드', '자재명', '자재 업체', '발생 차수', '상태', '내용', '원인', '조치 · 재발방지', '등록자'], Q_ISS, { fb: 1, hot: 1 }));
  // f252: 생산 진행 모음은 2-4 자리로 옮겼다(예전 2-8 · 주간 2-7)
  try { wkPoCodeFill_(PO_S, wkPoCodeMap_(pi, PO)); } catch (ePc) { /* 넘어간다 */ }
  var SM_S = [
    SEC('s1', '3-1. 샘플 이슈', ['구분', '샘플관리ID', '업체', '샘플 품목', '이슈 내용'], S_ISS, { fb: 1, hot: 1 }),
    SEC('s0', '3-2. ' + PL + ' 샘플 접수 (신규 프로젝트)', ['접수일', '샘플관리ID', '브랜드', '프로젝트', '요청 업체', '구분', '담당', '소싱 요청 내용'], S_NEW),
    SEC('s3', '3-3. ' + PL + ' 샘플 요청', ['요청일', '샘플관리ID', '브랜드', '샘플 품목', '업체', '차수', '수량', '전달예정', '구분', '샘플안', '소싱 요청 내용'], S_REQ2),
    SEC('s2', '3-4. ' + PL + ' 수신 샘플', ['수신일', '샘플관리ID', '업체', '차수', '샘플 품목', '수량', '검토현황 및 후속조치'], S_RCV2),
    // f254: 3-5 회신 대기 표는 뺐다(2026-11-06 담당자) — 회신 받은 것만 아래 3-5 에
    SEC('s5', '3-5. ' + PL + ' 회신 받음', ['회신일', '샘플관리ID', '업체', '샘플 품목', '대기 대상 · 요청 내용', '회신 내용'], S_DONE),
    SEC('s6', '3-6. ' + PL + ' 진행 업데이트', [WK ? '일자' : '시각', '샘플관리ID', '업체', '샘플 품목', '내용', '상태 변경', '담당'], S_UPD)
  ];
  // 샘플 표에는 샘플관리ID 칸을 안 보인다(2026-10-27 담당자)
  SM_S.forEach(function (S) { var j = S.cols.indexOf('샘플관리ID'); if (j < 0) return; S.cols.splice(j, 1); S.rows.forEach(function (x) { x.c.splice(j, 1); }); });
  wkSmOrder_(SM_S);
  try { wkBrandFill_(SM_S, wkSmIndex_(si, SMP)); } catch (eB) { /* 넘어간다 */ }
  wkSmFinal_(SM_S);
  WT.mark('표마무리'); RB_WK_T = WT.done();
  return { v: 7, week: WK, from: ymd(d0), to: ymd(d1),
    asOf: ASOF ? Utilities.formatDate(ASOF, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : '', since: SINCE ? Utilities.formatDate(SINCE, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : '', nextFrom: ymd(n0), nextTo: ymd(n1), wk: { from: ymd(w0), to: ymd(w1), prevFrom: ymd(p0), prevTo: ymd(p1) },
    kpi: KPI, note: NOTE, poS: PO_S, smS: SM_S,
    summary: { rows: [], kpi: [], hl: [], team: [], tables: [] }, parts: [] };
}

/**
 * 샘플 표 칸 순서(2026-10-29 담당자) — 첫 칸(날짜 · 구분) 다음에 품목 · 프로젝트, 그 오른쪽에 업체, 나머지는 그대로.
 * 브랜드 칸은 품목 앞 [메디]처럼 붙인다. 저장해 둔 지난 보고서도 열 때 이 순서로 보인다(내용은 그대로 · 순서만).
 * 보고 제외 열쇠가 칸 순서로 바뀌지 않게 처음 순서의 내용(k0)을 줄에 남긴다(화면 dlyHk · 서버 dailyRowKey_ 가 쓴다).
 */
function wkSmOrder_(list) {
  (list || []).forEach(function (S) {
    if (!S || !S.cols || S._ord) return;
    (S.rows || []).forEach(function (x) { if (x.k0 == null) x.k0 = (x.c || []).join('|'); });
    var bi = S.cols.indexOf('브랜드'), pi0 = -1;
    S.cols.forEach(function (h, i) { if (pi0 < 0 && /^(샘플 품목|프로젝트)$/.test(h)) pi0 = i; });
    if (bi > -1) {
      if (pi0 > -1) S.rows.forEach(function (x) { var b = String(x.c[bi] || '').trim(), p = String(x.c[pi0] || ''); if (b && p.indexOf('[') !== 0) x.c[pi0] = '[' + b + '] ' + p; });
      S.cols.splice(bi, 1); S.rows.forEach(function (x) { x.c.splice(bi, 1); });
    }
    var pi = -1, vi = -1;
    S.cols.forEach(function (h, i) { if (pi < 0 && /^(샘플 품목|프로젝트)$/.test(h)) pi = i; if (vi < 0 && /업체/.test(h)) vi = i; });
    if (pi < 0) { S._ord = 1; return; }
    var ord = [0, pi].concat(vi > -1 ? [vi] : []);
    S.cols.forEach(function (h, i) { if (ord.indexOf(i) < 0) ord.push(i); });
    S.cols = ord.map(function (i) { return S.cols[i]; });
    S.rows.forEach(function (x) { var c = x.c; x.c = ord.map(function (i) { return c[i]; }); });
    S._ord = 1;
  });
}

/* 소싱 요청서(i:req) 글 — 3-2 샘플 접수(프로젝트 전체) · 3-3 샘플 요청(그 구성) */
var WK_REQ_F = [['size', '규격'], ['material', '소재'], ['color', '색상'], ['pack', '포장'], ['tprice', '목표 단가'], ['spec', '사양']];
function wkReqOne_(v) { return str_(v).replace(/\s*\n\s*/g, ' '); }
/** 그 구성(mk) 사양 + 구성 없는 공통 칸 */
function wkReqPart_(R0, mk) {
  var part = function (suf) { return WK_REQ_F.filter(function (f) { return str_(R0[f[0] + suf]); }).map(function (f) { return f[1] + ' ' + wkReqOne_(R0[f[0] + suf]); }).join(' · '); };
  var mine = mk && mk !== '기본' ? part('@' + mk) : '', base = part('') || part('@기본');      // 공통 칸은 '규격@기본'처럼 저장된다(예전 건은 '@' 없이)
  return [mine, base ? (mine ? '공통: ' : '') + base : ''].filter(String).join(' / ');
}
/** 프로젝트 전체 — 제작 목적 · 목표 수량 · 구성별 사양 · 출시 예정일 · 기타 요청사항 */
function wkReqAll_(R0) {
  var by = {}, order = [], out = [];
  Object.keys(R0).forEach(function (k) {
    var i = k.indexOf('@'), b = i > 0 ? k.slice(0, i) : k, mk = i > 0 ? k.slice(i + 1) : '공통';
    if (!WK_REQ_F.some(function (f) { return f[0] === b; }) || !str_(R0[k])) return;
    if (!by[mk]) { by[mk] = {}; order.push(mk); } by[mk][b] = wkReqOne_(R0[k]);
  });
  if (str_(R0.purpose)) out.push('목적 ' + wkReqOne_(R0.purpose));
  if (str_(R0.tqty)) out.push('목표 수량 ' + wkReqOne_(R0.tqty));
  order.forEach(function (mk) { out.push('[' + mk + '] ' + WK_REQ_F.filter(function (f) { return by[mk][f[0]]; }).map(function (f) { return f[1] + ' ' + by[mk][f[0]]; }).join(' · ')); });
  if (/^\d{4}-\d{2}-\d{2}/.test(str_(R0.launch))) out.push('출시 ' + wkMd_(str_(R0.launch).slice(0, 10)));
  if (str_(R0.etc)) out.push('기타 ' + wkReqOne_(R0.etc));
  return out.join(' / ');
}
/**
 * 저장해 둔 지난 보고서(소싱 요청 내용 칸이 생기기 전)에 요청 내용을 채운다 — 요청서는 '그때 상태'가 아니라 참고 정보라 지금 값으로.
 * 줄의 품목 글자(브랜드 머리 뗀 것)를 샘플 시트 품목명과 맞춰 프로젝트를 찾는다. wkSmOrder_ 뒤에 부른다(보고 제외 열쇠 k0 는 그대로).
 */
function wkReqFillSaved_(list) {
  if (!(list || []).some(function (S) { return S && S.rows && S.rows.length; })) return;
  var C = wkSmCache_(), IX = { by: C.by, names: C.names };
  wkBrandFill_(list, IX);          // 저장본에도 품목 앞 브랜드 · 품목 / 구성 / 샘플안 나누기
  var need = (list || []).filter(function (S) { return S && (S.id === 's0' || S.id === 's3') && S.cols && S.cols.indexOf('소싱 요청 내용') < 0 && (S.rows || []).length; });
  need.forEach(function (S) {
    var pi = wkProdCol_(S);
    if (pi < 0) return;
    var ki = S.cols.indexOf('구성');
    S.cols.push('소싱 요청 내용');
    S.rows.forEach(function (x) {
      var m = wkSmFind_(IX, x.c[pi]), t = '';
      if (m) { var R0 = C.req[m.pj] || {}; t = S.id === 's0' ? wkReqAll_(R0) : wkReqPart_(R0, ki > -1 ? String(x.c[ki] || '') : m.rest.split(' · ')[0]); }
      x.c.push(t);
    });
  });
}
/** 저장본 보기용 샘플 색인(품목명 → 프로젝트 · 브랜드) + 프로젝트별 요청서 — 10분 캐시(보고서 열 때마다 샘플 · 진행 탭을 읽어 1~2초 더 걸렸다) */
function wkSmCache_() {
  var k = 'wk:smix:v1', c = null;
  try { c = cacheGet_(k); } catch (e0) { c = null; }
  if (c && c.by) return c;
  var SM = wkTab_(RB.SAMPLE_TAB), IX = wkSmIndex_(SM.i, SM.rows), PG = {}, req = {};
  try { PG = readProgress_('sample').map; } catch (e) { PG = {}; }
  Object.keys(IX.by).forEach(function (n) {
    var pj = IX.by[n].pj, rec = PG[pj]; if (!rec || req[pj]) return;
    try { var R0 = JSON.parse((rec.notes || {})['i:req'] || '{}') || {}; if (Object.keys(R0).length) req[pj] = R0; } catch (e2) { /* 넘어간다 */ }
  });
  c = { by: IX.by, names: IX.names, req: req };
  try { cachePut_(k, c, 600); } catch (e3) { /* 넘어간다 */ }
  return c;
}
function wkProdCol_(S) { var pi = -1; (S.cols || []).forEach(function (h, i) { if (pi < 0 && /^(샘플 품목|프로젝트)$/.test(h)) pi = i; }); return pi; }
/** 샘플 시트 품목명 → { pj(프로젝트 열쇠), br(브랜드) } · 긴 이름부터(앞부분이 같은 품목을 잘못 잡지 않게) */
function wkSmIndex_(si, rows) {
  var by = {};
  (rows || []).forEach(function (r) {
    var n = str_(r[si['품목명']]); if (!n) return;
    var pid = si['프로젝트ID'] == null ? '' : str_(r[si['프로젝트ID']]), br = si['브랜드'] == null ? '' : str_(r[si['브랜드']]);
    if (!by[n]) by[n] = { pj: pid ? 'p:' + pid : 'n:' + n, br: br };
    else if (!by[n].br && br) by[n].br = br;
  });
  return { by: by, names: Object.keys(by).sort(function (a, b) { return b.length - a.length; }) };
}
/** 표의 품목 글자(브랜드 머리 뗀 것) → 그 품목 · 나머지(구성 · 안) */
function wkSmFind_(IX, p) {
  p = String(p || '').replace(/^\[[^\]]*\]\s*/, '');
  for (var i = 0; i < IX.names.length; i++) { var n = IX.names[i]; if (p === n || p.indexOf(n + ' · ') === 0) return { n: n, pj: IX.by[n].pj, br: IX.by[n].br, rest: p.slice(n.length + 3) }; }
  return null;
}
/** 샘플 표(3-1 ~ 3-7) 품목 앞에 [브랜드] — 이미 붙은 줄 · 못 찾은 줄은 그대로(2026-10-29 담당자: 샘플 표에도 브랜드) */
function wkBrandFill_(list, IX) {
  (list || []).forEach(function (S) {
    var pi = wkProdCol_(S); if (pi < 0) return;
    (S.rows || []).forEach(function (x) {
      var p = String(x.c[pi] || ''); if (!p || p.indexOf('[') === 0) return;
      var m = wkSmFind_(IX, p); if (m && m.br) x.c[pi] = '[' + m.br + '] ' + p;
    });
  });
  wkSmSplit_(list, IX);
}
/**
 * 샘플 품목 칸을 품목 · 구성 · 샘플안으로 나눈다(2026-10-29 담당자) — '포쎄라 … 15mL · 튜브+캡 · 15ml, …타입' → 품목 | 구성 | 샘플안.
 * 품목명은 샘플 시트 이름과 맞춰 자른다(이름 안의 ' · ' 를 잘못 자르지 않게). 못 찾은 줄은 그대로. 3-2(프로젝트 단위)는 안 나눈다.
 */
function wkSmSplit_(list, IX) {
  (list || []).forEach(function (S) {
    if (!S || S.id === 's0' || S._split || !S.cols || S.cols.indexOf('구성') > -1) return;
    var pi = wkProdCol_(S); if (pi < 0) return;
    var parts = (S.rows || []).map(function (x) {
      var p = String(x.c[pi] || ''), hd = (p.match(/^\[[^\]]*\]\s*/) || [''])[0], m = wkSmFind_(IX, p);
      if (!m || !m.rest) return null;
      var rs = m.rest.split(' · ');
      return { name: hd + m.n, mk: rs[0], opt: rs.slice(1).join(' · ').replace(/안$/, '') };
    });
    if (!parts.some(function (q) { return q && q.mk; })) { S._split = 1; return; }          // 구성이 없는 표(프로젝트 단위 메모 등)는 칸을 안 만든다
    var oi = S.cols.indexOf('샘플안'), needOpt = oi < 0 && parts.some(function (q) { return q && q.opt; });
    S.cols.splice(pi + 1, 0, '구성');
    S.rows.forEach(function (x, k) { var q = parts[k]; if (q) x.c[pi] = q.name; x.c.splice(pi + 1, 0, q ? q.mk : ''); });
    if (oi > -1) { oi += oi > pi ? 1 : 0; S.rows.forEach(function (x, k) { var q = parts[k]; if (q && q.opt && !String(x.c[oi] || '')) x.c[oi] = q.opt; }); }
    else if (needOpt) {
      var gi = S.cols.indexOf('구분'), at = gi > -1 ? gi + 1 : S.cols.length;
      S.cols.splice(at, 0, '샘플안');
      S.rows.forEach(function (x, k) { var q = parts[k]; x.c.splice(at, 0, q ? q.opt : ''); });
    }
    S._split = 1;
  });
}

/**
 * 샘플 표 칸 순서(2026-10-29 담당자 — 3-1 ~ 3-7 모두 같게): 첫 칸(날짜 · 구분) / 품목 / 구성 / 구분 / 업체 / 수량 / 전달예정 / 그 밖(진행 · 요청 내용 등, 원래 순서) / 샘플안(맨 끝)
 * 없는 칸은 건너뛴다.
 */
var WK_SM_SHORT = { '상태 변경': 1, '담당': 1, '회신 기한': 1 };
var WK_SM_HEAD = ['샘플 품목', '프로젝트', '구성', '구분', '업체', '요청 업체', '수량', '전달예정'];
function wkSmFinal_(list) {
  (list || []).forEach(function (S) {
    if (!S || !S.cols || !S.cols.length) return;
    var ord = [0];
    WK_SM_HEAD.forEach(function (h) { var i = S.cols.indexOf(h); if (i > 0 && ord.indexOf(i) < 0) ord.push(i); });
    var oi = S.cols.indexOf('샘플안');
    // 짧은 칸(상태 변경 · 담당 · 회신 기한)도 앞으로 당기고, 긴 글 칸(진행 · 요청 · 회신 내용)은 뒤로 — 가운데가 비어 보이지 않게(2026-10-29 담당자)
    S.cols.forEach(function (h, i) { if (ord.indexOf(i) < 0 && i !== oi && WK_SM_SHORT[h]) ord.push(i); });
    S.cols.forEach(function (h, i) { if (ord.indexOf(i) < 0 && i !== oi) ord.push(i); });
    if (oi > 0) ord.push(oi);
    if (ord.every(function (v, i) { return v === i; })) return;
    S.cols = ord.map(function (i) { return S.cols[i]; });
    (S.rows || []).forEach(function (x) { var c = x.c; x.c = ord.map(function (i) { return c[i]; }); });
  });
}

/* 발주 표 품목코드(2026-10-29 담당자) — 품목명 / 차수 앞에 품목코드 칸. 줄에는 발주번호 · 품목명 / 차수 글자만 있어 발주 DB 에서 찾는다 */
function wkPoCodeMap_(pi, rows) {
  var m = {};
  (rows || []).forEach(function (p) {
    var code = str_(p[pi['품목코드']]); if (!code) return;
    var n = str_(p[pi['품목명']]) + ' ' + str_(p[pi['발주차수']]), no = str_(p[pi['품의번호']]);
    m[no + '|' + n] = code; if (!m['|' + n]) m['|' + n] = code;
  });
  return m;
}
function wkPoCodeFill_(list, map) {
  (list || []).forEach(function (S) {
    if (!S || !S.cols || S.id === 'p6') return;
    var ci = S.cols.indexOf('품목코드');
    if (ci > -1) {          // 칸은 있는데 줄에 품목코드 칸이 빠진 표(2026-10-30 전 저장본 — 구분별 표가 칸 목록을 같이 써서 밀렸다) — 그 줄만 채운다
      var bi0 = S.cols.indexOf('발주번호');
      (S.rows || []).forEach(function (x) {
        if (!x.c || x.c.length !== S.cols.length - 1) return;
        var n0 = str_(x.c[ci]), no0 = bi0 > -1 && bi0 < ci ? str_(x.c[bi0]) : '';
        x.c.splice(ci, 0, map[no0 + '|' + n0] || map['|' + n0] || '');
      });
      return;
    }
    var ni = S.cols.indexOf('품목명 / 차수'); if (ni < 0) return;
    var bi = S.cols.indexOf('발주번호');
    (S.rows || []).forEach(function (x) { if (x.k0 == null) x.k0 = (x.c || []).join('|'); });       // 보고 제외 열쇠는 칸을 넣기 전 내용으로
    S.cols.splice(ni, 0, '품목코드');
    (S.rows || []).forEach(function (x) { var n = str_(x.c[ni]), no = bi > -1 ? str_(x.c[bi]) : ''; x.c.splice(ni, 0, map[no + '|' + n] || map['|' + n] || ''); });
  });
}
/** 저장본 보기용 — 발주 DB 품목코드 색인 10분 캐시 */
function wkPoCodeCache_() {
  var k = 'wk:pocode:v1', c = null;
  try { c = cacheGet_(k); } catch (e0) { c = null; }
  if (c) return c;
  var P = wkTab_(RB.STATUS_TAB); c = wkPoCodeMap_(P.i, P.rows);
  try { cachePut_(k, c, 600); } catch (e1) { /* 넘어간다 */ }
  return c;
}
