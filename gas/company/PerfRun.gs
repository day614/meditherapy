/**
 * 속도 측정
 *  · perfReads_(): ?diag=perf — 화면이 부르는 읽기 함수를 서버 안에서 하나씩 돌려 걸린 시간(ms)을 잰다(시트는 바꾸지 않음).
 *    캐시가 있을 때(평소)와 시트에서 다시 읽을 때(캐시 없음)를 나눠 본다.
 *  · apiPerfReport(list): 화면이 잰 시간(서버 왕복 · 화면 그리기 포함)을 사람별로 캐시에 모아 둔다(6시간). ?diag=perflog 로 본다.
 */

// 시안(사본 시트) ID — 쓰기 측정(perfwrites · perfw · perfsave)은 RB.SS_ID 가 이 값일 때(사본 배포)만 돈다.
var RB_COPY_SS_ID = '16dUjhBKvKb-D1kuS2C9KvUixzEvL1Gt2ZVlktrbVcQE';
function requireCopySS_() {
  if (RB.SS_ID !== RB_COPY_SS_ID) throw new Error('시안(사본 시트)에서만 돕니다. 운영 시트에서는 쓰기 측정을 하지 않습니다.');
}
function perfTime_(label, fn, out) {
  var t0 = Date.now(), ok = true, note = '';
  try { var r = fn(); if (r && r.length !== undefined) note = (r.length || 0) + '건'; else if (r && r.rows) note = r.rows.length + '줄'; if (r && r.timing) note += ' ' + JSON.stringify(r.timing); }
  catch (e) { ok = false; note = '오류 ' + String(e.message || e).slice(0, 80); }
  out.push({ 작업: label, ms: Date.now() - t0, 비고: note + (ok ? '' : ' ✗') });
}

function perfReads_() {
  requireAdmin_();
  var out = [], boot = null;
  perfTime_('첫 화면(캐시 있음) apiBootstrap(0)', function () { boot = apiBootstrap(0, 'po'); return boot; }, out);
  perfTime_('첫 화면(시트 다시 읽기) apiBootstrap(1)', function () { boot = apiBootstrap(1, 'po'); return boot; }, out);
  perfTime_('첫 화면(전부 다시) apiBootstrap(2)', function () { return apiBootstrap(2, 'po'); }, out);
  perfTime_('샘플 탭 첫 화면 apiBootstrap(0, sample)', function () { return apiBootstrap(0, 'sample'); }, out);
  perfTime_('변경 확인(2분마다) apiVer', function () { return apiVer(); }, out);
  perfTime_('진행 기록만 다시 apiProgressOnly', function () { return apiProgressOnly('po'); }, out);
  perfTime_('지급 줄만 다시 apiLinesOnly', function () { return apiLinesOnly(); }, out);
  var row = boot && boot.rows ? boot.rows.filter(function (r) { return r.statusRow && r.code; })[0] : null;
  if (row) perfTime_('건 상세 지급 줄 apiGetLines', function () { return apiGetLines(row.id).lines; }, out);
  perfTime_('품목 DB apiItems', function () { return apiItems(); }, out);
  perfTime_('공지 apiNotice', function () { return apiNotice(); }, out);
  // BOM — 예전에는 캐시를 지우고 '캐시 없음'을 쟀다(그동안 다른 사람이 빈 캐시를 만났다).
  // 이제 지우지 않는다: 캐시 없을 때 하는 일(시트 통째 읽기 → 캐시 다시 채우기, bomBuildCache_)을 직접 재고, 캐시는 새 값으로 채워진 채 둔다.
  perfTime_('BOM 시트 다시 읽기 · 캐시 새로 채움(캐시 없을 때 하는 일) bomBuildCache_', function () { return bomBuildCache_().list; }, out);
  perfTime_('BOM 목록(캐시) apiBomList', function () { return apiBomList(); }, out);
  var code = row ? row.code : 'M0129AA2';
  perfTime_('BOM 보기 한 품목(캐시) apiBomGet ' + code, function () { return apiBomGet(code).rows; }, out);
  perfTime_('BOM 검색 apiBomSearch "크림"', function () { return apiBomSearch('크림'); }, out);
  perfTime_('BOM 두 품목 비교 apiBomCompare', function () { return apiBomCompare('H0002AA3', 'H0002TW1').rows; }, out);
  perfTime_('BOM 검사 apiBomReviewList', function () { return apiBomReviewList(); }, out);
  perfTime_('BOM 구분 목록 apiBomTypes', function () { return apiBomTypes(); }, out);
  perfTime_('새 코드 제안 apiBomNextProductCode', function () { return apiBomNextProductCode('M', '', ['AA'], '제품').codes; }, out);
  perfTime_('설정 AP 상태 apApStatus', function () { return apApStatus(); }, out);
  perfTime_('분석 탭 apiSupplyStats', function () { return apiSupplyStats(); }, out);
  return { 측정: out, 합계ms: out.reduce(function (a, x) { return a + x.ms; }, 0), 안내: '서버 안에서만 잰 시간입니다(화면 · 네트워크 왕복 0.5~1.5초는 빠짐). 화면에서 잰 시간은 ?diag=perflog' };
}

/** 화면이 잰 시간을 모아 둔다(사람별 · 6시간). list = [{ n: 함수, ms, ok, at }] */
function apiPerfReport(list) {
  // 보기만 하는 사람은 조용히 넘긴다 — 저장 권한 없이 숨김 탭(_실행판_속도)에 줄을 붙이지 않게
  var okE = false;
  try { okE = canEdit_(); } catch (eE) { okE = false; }
  if (!okE) return true;
  var who = '';
  try { who = me_(); } catch (e) { who = '?'; }
  // 스크립트 잠금은 잡지 않는다 — 측정 기록이 사용자 저장을 줄 세우지 않게(예전엔 1분마다 사람 수만큼 잠금을 잡았다).
  // 사람마다 칸이 따로라 겹칠 일은 같은 사람이 창 두 개를 띄운 때뿐(그때 몇 건 빠져도 측정용이라 괜찮다).
  var key = 'perf:' + who, c = CacheService.getScriptCache(), have = [], slow = [];
  try { have = JSON.parse(c.get(key) || '[]'); } catch (e) { have = []; }
  (list || []).slice(0, 200).forEach(function (x) {
    var o = { n: String(x.n || '').slice(0, 40), ms: Math.round(Number(x.ms) || 0), ok: x.ok !== false, at: String(x.at || '').slice(0, 19) };
    if (x.t) o.t = String(x.t).slice(0, /^화면 읽기 요약/.test(o.n) ? 2000 : 900);      // f682: 읽기 요약은 길다
    have.push(o);
    if ((o.ms >= 3000 || !o.ok || /^apiBom(Save|FixMany|FixOnly|Undo|CostSetMany|Reorder)$/.test(o.n)) && o.n !== 'apiPerfReport') slow.push(o);      // BOM 저장은 빨라도 남긴다(f102 — Supabase 먼저 저장 확인)      // 실패는 빠르더라도 남긴다(f98 — 오류를 찾아 고치게)
  });
  if (have.length > 500) have = have.slice(have.length - 500);
  try { c.put(key, JSON.stringify(have), 21600); } catch (e) { /* 크면 넘어간다 */ }
  var ks = []; try { ks = JSON.parse(c.get('perf:who') || '[]'); } catch (e) { ks = []; }
  if (ks.indexOf(who) < 0) { ks.push(who); try { c.put('perf:who', JSON.stringify(ks), 21600); } catch (e) { /* 넘어간다 */ } }
  // 3초 넘은 호출은 숨김 탭 _실행판_속도 에도 남긴다(캐시는 6시간이면 사라져서) — appendRow 라 잠금 없이 붙여도 겹치지 않는다
  // 2026-11-23: sbStatusDump_ 는 1분 작업(Journal)에서만 — 화면 호출(사용자 실행) 안에서 시트 전체 · 지급 줄 전체를 읽어 사람 저장과 할당량을 같이 썼다
  if (slow.length) {
    try {
      var sh = tab_(RB_PERF_TAB, ['때', '누가', '작업', 'ms', '성공', '서버 단계별(ms)']);
      slow.slice(0, 30).forEach(function (o) { sh.appendRow([perfKst_(o.at), who.split('@')[0], o.n, o.ms, o.ok ? 'O' : 'X', o.t || '']); });
      try { if (!sh.isSheetHidden()) sh.hideSheet(); } catch (eH) { /* 넘어간다 */ }
      // 끝없이 쌓이지 않게 최근 RB_PERF_KEEP 줄만 남긴다(넘친 게 500줄 넘을 때만 한 번에 — 매번 지우지 않게)
      try {
        var lastP = sh.getLastRow();
        if (lastP - 1 > RB_PERF_KEEP + 500) sh.deleteRows(2, lastP - 1 - RB_PERF_KEEP);
      } catch (eT) { /* 넘어간다 */ }
    } catch (eS) { /* 측정 기록 실패는 넘어간다 */ }
  }
  return true;
}

/** 화면이 보낸 때(toISOString 앞 19자 = UTC)를 한국 시간 'yyyy-MM-dd HH:mm:ss' 로 — 예전에는 UTC 그대로 적혀 9시간 이르게 보였다 */
function perfKst_(at) {
  var s = String(at || '');
  try {
    var d = new Date(s + (/Z$|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z'));
    if (!isNaN(d)) return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  } catch (e) { /* 아래로 */ }
  return s.replace('T', ' ');
}

var RB_PERF_TAB = '_실행판_속도';
var RB_PERF_KEEP = 5000;         // 숨김 탭 _실행판_속도 에 남기는 최근 줄 수
/** 화면(설정 · 관리자): 속도 기록 — 함수별 + 느렸던 호출(서버 단계별) */
function apiPerfView() {
  var out = perfLog_();
  var all = out._all || [];
  delete out._all;
  out.느림 = all.filter(function (x) { return x.ms >= 3000 && x.n !== 'apiPerfReport'; }).sort(function (a, b) { return String(b.at) < String(a.at) ? -1 : 1; }).slice(0, 60);
  return out;
}

/** ?diag=perflog — 화면에서 잰 시간 묶어 보기(함수별 횟수 · 평균 · 가운데 · 최대) */
function perfLog_() {
  requireAdmin_();
  var c = CacheService.getScriptCache(), ks = [];
  try { ks = JSON.parse(c.get('perf:who') || '[]'); } catch (e) { ks = []; }
  var all = [];
  ks.forEach(function (k) { try { JSON.parse(c.get('perf:' + k) || '[]').forEach(function (x) { x.who = k.split('@')[0]; all.push(x); }); } catch (e) { /* 넘어간다 */ } });
  var by = {};
  all.forEach(function (x) { (by[x.n] = by[x.n] || []).push(x.ms); });
  var rows = Object.keys(by).map(function (n) {
    var l = by[n].slice().sort(function (a, b) { return a - b; });
    return { 작업: n, 횟수: l.length, 평균ms: Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length), 가운데ms: l[Math.floor(l.length / 2)], 최대ms: l[l.length - 1] };
  }).sort(function (a, b) { return b.평균ms - a.평균ms; });
  return { 사람: ks.map(function (k) { return k.split('@')[0]; }), 기록: all.length, 함수별: rows, 최근: all.slice(-30), _all: all };
}

/**
 * ?diag=perfwrites — 시안(사본 시트)에서만: 저장 동작을 한 번씩 해 보고 걸린 시간을 잰 뒤 시험 건을 지운다
 * (발주 DB 행 · 지급 줄 · 진행 기록 · 변경이력 · 단계이력 · 변경내역 · 입고일정/발주정보/수량단가 기록).
 */
function perfWrites_() {
  requireAdmin_();
  requireCopySS_();
  var out = [], ch = choicesOf_(null), pick = function (k) { return (ch[k] || [])[0] || ''; };
  var id = '', row = 0, expect = null, sh = statusSheet_();
  var meta = function () { return { id: id, doc: '', name: '속도 시험(지움)', batch: '1차', brand: pick('brand'), owner: '시험', code: 'ZTEST0002' }; };
  try {
    perfTime_('새 발주 등록 apiCreateOrder', function () {
      var r = apiCreateOrder({ name: '속도 시험(지움)', code: 'ZTEST0002', qty: 1000, price: 100, vendor: '시험업체', batch: '1차', cat: pick('cat'), brand: pick('brand'),
        channel: ((ch.chByBrand || {})[pick('brand')] || [pick('channel')])[0], team: pick('team'), owner: '시험', due: '2026-12-01', useBy: '2027-01-31', reqOwner: '시험', link: 'https://example.com',
        balAt: '2026-12-31', bal: 100000, cur: 'KRW' });
      id = r.id; row = r.statusRow; expect = { id: id, doc: '', code: 'ZTEST0002', name: '속도 시험(지움)', batch: '1차' };
      return r;
    }, out);
    var st = readSteps_('po'), s0 = st[0], k0 = s0 ? itemKey_(s0, 0) : 'x';
    perfTime_('체크 하나 apiSetCheck', function () { return apiSetCheck(id, meta(), k0, true, 'po'); }, out);
    perfTime_('체크 끄기 apiSetCheck', function () { return apiSetCheck(id, meta(), k0, false, 'po'); }, out);
    perfTime_('메모 apiSetNote', function () { return apiSetNote(id, meta(), s0 ? s0.id : '_memo', '속도 시험', 'po'); }, out);
    perfTime_('날짜 apiSetDate', function () { return apiSetDate(id, meta(), 'ordered', '2026-10-07', 'po'); }, out);
    perfTime_('발주 수정(단가) apiEditOrder', function () { return apiEditOrder(row, expect, { price: '110', reason: '속도 시험' }); }, out);
    perfTime_('입고 등록 apiAddInbound', function () { return apiAddInbound(row, expect, { date: '2026-10-07', qty: 400, payYm: '26-11', unit: 110, memo: '' }); }, out);
    var ls = apiGetLines(id).lines;
    perfTime_('지급 줄 표 저장 apiSaveLines', function () { return apiSaveLines(row, expect, ls.map(function (L) { return { lineId: L.lineId, kind: L.kind, date: L.date, qty: L.qty, amt: L.amt, payYm: L.payYm, memo: L.memo || '', ch: L.ch || '' }; }), ''); }, out);
    perfTime_('잔량 마감 apiCloseRemain', function () { return apiCloseRemain(row, expect, true); }, out);
    perfTime_('마감 취소 apiCloseRemain', function () { return apiCloseRemain(row, expect, false); }, out);
    perfTime_('진행상태 apiSetState', function () { return apiSetState(row, expect, '발주'); }, out);
  } catch (e) {
    out.push({ 작업: '오류', ms: 0, 비고: e.message });
  } finally {
    try {
      if (id) {
        var lock = pdLock_(); waitLock_(lock);
        try {
          RB_COLS_MEMO = null; var C2 = sheetCols_(sh), r2 = checkStatusRow_(sh, C2, row, expect);
          sh.deleteRow(r2);
          var all = readLinesAll_(); writeLinesAll_(all.sh, all.rows.filter(function (r) { return str_(r[0]) !== id; }));
          // 장부(진행 기록 · 이력)에 아직 시트로 안 옮긴 게 있으면 먼저 옮긴다 — 지운 뒤에 다시 써지지 않게
          try { if (typeof drainJournal_ === 'function') drainJournal_(); } catch (eJ) { out.push({ 작업: '정리 경고', ms: 0, 비고: '진행 장부 옮기기 실패 ' + eJ.message }); }
          try { if (typeof drainHist_ === 'function') drainHist_(); } catch (eH) { out.push({ 작업: '정리 경고', ms: 0, 비고: '이력 장부 옮기기 실패 ' + eH.message }); }
          var nm = '속도 시험(지움)', gone = {};
          gone.진행 = perfDropRows_(RB.T_PROGRESS, 0, id);
          gone.변경이력 = perfDropRows_(RB.T_AUDIT, 4, id);
          gone.단계이력 = perfDropRows_(RB.T_STEPLOG, 2, id);
          gone.변경내역 = perfDropRows_(RB.T_CHGLOG, 2, id);
          gone.입고일정변경 = perfDropRows_(RB.T_ETALOG, 5, nm);
          gone.발주정보변경 = perfDropRows_(RB.T_INFOLOG, 5, nm);
          gone.수량단가변경 = perfDropRows_(RB.T_QPLOG, 5, nm);
        } finally { lock.releaseLock(); }
        cacheDrop_(rowsCacheKey_('po')); try { cacheDrop_(RB_LINES_CK); } catch (e3) { /* 넘어간다 */ }
        try { cacheDrop_('prog:v2:po'); cacheDrop_(progHintKey_('po')); CacheService.getScriptCache().remove(progHintKey_('po')); } catch (e4) { /* 넘어간다 */ }
        out.push({ 작업: '(정리) 시험 건 지움', ms: 0, 비고: JSON.stringify(gone) });
      }
    } catch (e2) { out.push({ 작업: '정리 오류', ms: 0, 비고: e2.message }); }
  }
  return { 측정: out, 안내: '시안 시트(사본)에서 서버 안에서만 잰 시간 — 화면 · 네트워크 왕복은 빠짐' };
}

/** 정리용: 탭에서 col(0부터) 값이 key 인 행을 지운다(아래에서 위로, 이어진 구간은 한 번에). 지운 행 수. 잠금 안에서 부른다. */
function perfDropRows_(tabName, col, key) {
  var sh = sheet_(tabName);
  if (!sh || sh.getLastRow() < 2 || !key) return 0;
  var v = sh.getRange(2, col + 1, sh.getLastRow() - 1, 1).getValues(), rows = [];
  v.forEach(function (r, i) { if (str_(r[0]) === key) rows.push(i + 2); });
  for (var k = rows.length - 1; k >= 0; ) {
    var end = rows[k], start = end;
    while (k - 1 >= 0 && rows[k - 1] === start - 1) { k--; start--; }
    sh.deleteRows(start, end - start + 1);
    k--;
  }
  return rows.length;
}

/**
 * 속도 요약(2026-11-02 f73): _실행판_속도(3초 넘은 호출)를 작업별로 묶어 작은 시트 '실행판 속도 요약'에 쓴다 —
 * 큰 실행판 시트를 통째로 받지 않고도 느린 곳을 볼 수 있게. 10분 작업이 1시간에 한 번. 파일 ID 는 스크립트 속성 rb.perfDigestId.
 */
function perfDigest_(force) {
  var c = CacheService.getScriptCache();
  if (!force && c.get('perf:digestAt')) return;
  c.put('perf:digestAt', '1', 3300);
  var sh = sheet_(RB_PERF_TAB);
  if (!sh || sh.getLastRow() < 2) return;
  var n = Math.min(sh.getLastRow() - 1, 4000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getValues();
  var since = new Date(Date.now() - 7 * 864e5), by = {};
  v.forEach(function (r) {
    var at = r[0] instanceof Date ? r[0] : new Date(String(r[0]).replace(' ', 'T') + '+09:00');
    if (isNaN(at) || at < since) return;
    var k = str_(r[2]); if (!k) return;
    var o = by[k] || (by[k] = { ms: [], who: {}, steps: {}, sn: 0, fail: 0 });
    o.ms.push(Number(r[3]) || 0); o.who[str_(r[1])] = 1; if (str_(r[4]) === 'X') o.fail++;
    try { var t = JSON.parse(str_(r[5]) || '{}'); var got = 0; Object.keys(t).forEach(function (s) { if (typeof t[s] === 'number') { o.steps[s] = (o.steps[s] || 0) + t[s]; got = 1; } }); if (got) o.sn++; } catch (e) { /* 넘어간다 */ }
  });
  var q = function (l, p) { return l[Math.min(l.length - 1, Math.floor(l.length * p))]; };
  var rows = Object.keys(by).map(function (k) {
    var o = by[k], l = o.ms.sort(function (a, b) { return a - b; });
    var st = Object.keys(o.steps).map(function (s) { return [s, Math.round(o.steps[s] / Math.max(1, o.sn))]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · ');
    return [k, l.length, q(l, 0.5), q(l, 0.9), l[l.length - 1], o.fail, Object.keys(o.who).join(','), st];
  }).sort(function (a, b) { return b[1] * b[2] - a[1] * a[2]; });
  var P = PropertiesService.getScriptProperties(), id = P.getProperty('rb.perfDigestId'), ss = null;
  try { ss = id ? SpreadsheetApp.openById(id) : null; } catch (e) { ss = null; }
  if (!ss) { ss = SpreadsheetApp.create('실행판 속도 요약'); P.setProperty('rb.perfDigestId', ss.getId()); }
  var out = ss.getSheetByName('시트1') || ss.getSheets()[0]; try { var bq = ss.getSheetByName('BOM 저장 바로'); if (bq && ss.getSheets().length > 1) ss.deleteSheet(bq); } catch (eBq) { /* 넘어간다 */ }
  out.clear();
  out.getRange(1, 1, 1, 8).setValues([['작업(3초 넘은 호출 · 최근 7일 · ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ')', '횟수', '가운데ms', '상위10%ms', '최대ms', '실패', '누가', '서버 단계별 평균(ms, 큰 순)']]);
  if (rows.length) out.getRange(2, 1, rows.length, 8).setValues(rows);
}

/** 점검(2026-11-02 f84): 번호 0153 품목의 BOM 줄 전부 + 그 품목 변경이력 최근 80줄을 '실행판 속도 요약' 파일 'BOM 점검' 탭에 한 번 쓴다(10분 작업) */
function bomDebugDump_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.dump0153') === RB_BUILD) return;
  P.setProperty('rb.dump0153', RB_BUILD);
  var id = P.getProperty('rb.perfDigestId'); if (!id) return;
  var sh = bomSheet_(), C = bomCols_(sh), lr = sh.getLastRow();
  var head = sh.getRange(2, 1, 1, C.lc).getValues()[0];
  var v = lr > 2 ? sh.getRange(3, 1, lr - 2, C.lc).getValues() : [], out = [['행'].concat(head)];
  v.forEach(function (r, i) { if (/^M0086AA1$/.test(str_(r[C.product]))) out.push([i + 3].concat(r.map(function (x) { return x instanceof Date ? Utilities.formatDate(x, tz_(), 'yy/MM/dd') : x; }))); });
  var lg = bomLogTab_(bomSS_()), L = [['행'].concat(RB_BOM_LOG_HEAD.slice(0, 15))];
  if (lg && lg.getLastRow() > 1) {
    var n = lg.getLastRow() - 1, from = Math.max(0, n - 1500), lv = lg.getRange(from + 2, 1, n - from, 15).getValues();
    lv.forEach(function (r, i) { if (/0086/.test(str_(r[2]))) L.push([from + i + 2].concat(r.map(function (x) { return x instanceof Date ? Utilities.formatDate(x, tz_(), 'MM/dd HH:mm') : x; }))); });
    if (L.length > 81) L = [L[0]].concat(L.slice(-80));
  }
  var ss = SpreadsheetApp.openById(id), t = ss.getSheetByName('BOM 점검') || ss.insertSheet('BOM 점검');
  t.clear();
  var w = Math.max(out[0].length, L[0].length);
  var pad = function (r) { r = r.slice(); while (r.length < w) r.push(''); return r.map(function (x) { return x === null || x === undefined ? '' : x; }); };
  var all = out.map(pad).concat([pad(['— 변경이력 —'])]).concat(L.map(pad));
  t.getRange(1, 1, all.length, w).setValues(all);
}


/** 점검(f88): 실행판 시트 탭마다 크기 · 수식 수 · 매번 다시 계산되는 수식(TODAY/NOW/RAND/INDIRECT/OFFSET/IMPORTRANGE/QUERY/ARRAYFORMULA) — 시트 읽기 · 쓰기가 느린 원인 찾기. 1회 */
function sheetAudit_() {
  var P = PropertiesService.getScriptProperties();
  var dayA = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (P.getProperty('rb.sheetAudit') === dayA) return;      // f460: 판마다(배포마다 44초) → 하루 한 번
  P.setProperty('rb.sheetAudit', dayA);
  var id = P.getProperty('rb.perfDigestId'); if (!id) return;
  var out = [['탭', '숨김', '마지막 행', '마지막 열', '전체 행(서식 포함)', '전체 열', '수식 칸', '휘발 수식 칸', '휘발 수식 예', '조건부서식 규칙', '읽기 ms']];
  var VOL = /\b(TODAY|NOW|RAND|RANDBETWEEN|INDIRECT|OFFSET|IMPORTRANGE|IMPORTXML|IMPORTDATA|GOOGLEFINANCE|QUERY|ARRAYFORMULA|FILTER|SORT|UNIQUE|VLOOKUP|XLOOKUP|SUMIFS?|COUNTIFS?)\s*\(/i;
  ss_().getSheets().forEach(function (sh) {
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), t0 = Date.now(), nf = 0, nv = 0, ex = [];
    if (lr && lc) {
      var f = sh.getRange(1, 1, lr, lc).getFormulas();
      f.forEach(function (r) { r.forEach(function (x) { if (!x) return; nf++; if (VOL.test(x)) { nv++; if (ex.length < 3 && ex.indexOf(x.slice(0, 80)) < 0) ex.push(x.slice(0, 80)); } }); });
    }
    var cf = 0; try { cf = sh.getConditionalFormatRules().length; } catch (e) { cf = -1; }
    out.push([sh.getName(), sh.isSheetHidden() ? 'Y' : '', lr, lc, sh.getMaxRows(), sh.getMaxColumns(), nf, nv, ex.join(' | '), cf, Date.now() - t0]);
  });
  var ss = SpreadsheetApp.openById(id), t = ss.getSheetByName('시트 점검') || ss.insertSheet('시트 점검');
  t.clear(); t.getRange(1, 1, out.length, out[0].length).setValues(out);
}

/** 점검(f89): GWP 가져오기 — _실행판_GWP연동 탭 전부 + _실행판_샘플 에서 'GWP' 가 들어간 줄 + 속도 기록의 apiGwp* 줄 → 요약 파일 'GWP 점검'. 1회 */
function gwpDebugDump_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.gwpDump') === RB_BUILD) return;
  P.setProperty('rb.gwpDump', RB_BUILD);
  var id = P.getProperty('rb.perfDigestId'); if (!id) return;
  var rows = [['— _실행판_GWP연동 —']];
  var g = ss_().getSheetByName(RB_GWP_TAB);
  if (g && g.getLastRow() >= 1) g.getRange(1, 1, g.getLastRow(), g.getLastColumn()).getDisplayValues().forEach(function (r) { rows.push(r); });
  rows.push(['— _실행판_샘플 (GWP · 로션) —']);
  var s = ss_().getSheetByName(RB.SAMPLE_TAB);
  if (s && s.getLastRow() >= 1) {
    var v = s.getRange(1, 1, s.getLastRow(), Math.min(30, s.getLastColumn())).getDisplayValues();
    rows.push(['행'].concat(v[0]));
    v.forEach(function (r, i) { if (i && /GWP|로션 123/.test(r.join(' '))) rows.push([i + 1].concat(r)); });
  }
  rows.push(['— 속도 기록 apiGwp* —']);
  var pf = ss_().getSheetByName(RB_PERF_TAB);
  if (pf && pf.getLastRow() >= 2) pf.getRange(Math.max(2, pf.getLastRow() - 800), 1, Math.min(800, pf.getLastRow() - 1), 6).getDisplayValues().forEach(function (r) { if (/Gwp|오류/.test(r[2])) rows.push(r); });
  var w = rows.reduce(function (a, r) { return Math.max(a, r.length); }, 1);
  rows = rows.map(function (r) { r = r.slice(); while (r.length < w) r.push(''); return r.slice(0, w).map(function (x) { return String(x).slice(0, 300); }); });
  var ss = SpreadsheetApp.openById(id), t = ss.getSheetByName('GWP 점검') || ss.insertSheet('GWP 점검');
  t.clear(); t.getRange(1, 1, rows.length, w).setValues(rows);
}

/** 5분마다(1분 작업): Supabase 상태 · 최근 실패 · BOM 저장 시간 → 요약 파일 'Supabase 상태' (f98 — 오류를 바로 찾아 고치려고) */
function sbStatusDump_() {
  var c = CacheService.getScriptCache(); if (c.get('sb:statAt')) return; c.put('sb:statAt', '1', 290);      // f484: 50초라 매분 돌았다(5~53초) — 주석대로 5분
  var P = PropertiesService.getScriptProperties(), id = P.getProperty('rb.perfDigestId'); if (!id) return;
  var st = {}; try { st = bomVirtualStatus_(); } catch (e) { st = { err: 'status ' + e.message }; }
  var rows = [['때(KST)', '항목', '값', '', '', '']];
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm:ss');
  rows.push([now, 'BOM Supabase 먼저', st.on ? '켜짐' : '꺼짐', '맞출 일 ' + (st.pending || 0) + ' · 이력 대기 ' + (st.lgp || 0), '시트 앞섬 ' + (st.dirty || '-'), '오류 ' + (st.err || '-')]);
  try { var lsF = linesVirtualStatus_(); rows.push([now, '지급 줄 Supabase 먼저', lsF.on ? '켜짐' : '꺼짐', '맞출 일 ' + (lsF.pending || 0) + ' · 사본 ' + (lsF.mirror ? '있음' : '없음'), '시트 앞섬 ' + (lsF.dirty || '-'), '오류 ' + (lsF.err || '-')]); } catch (eLs) { /* 넘어간다 */ }
  try { var lkW = CacheService.getScriptCache().get('lk:who') || '-'; rows.push([now, '잠금 마지막으로 잡은 곳', lkW, '샘플 1분 작업 ' + (str_(P.getProperty('rb.srRun')) || '-') + ' · 단계 ' + (str_(P.getProperty('rb.srPhase')) || '-'), '진행 기록 오류 ' + (str_(P.getProperty('rb.pjErr')) || '-'), '미룬 까닭 ' + (str_(P.getProperty('rb.pjWait')) || '-')]); } catch (eLk) { /* 넘어간다 */ }      // f432
  try { var smF = sampleVirtualStatus_(); rows.push([now, '샘플 Supabase 먼저', smF.on ? '켜짐' : '꺼짐', '맞출 일 ' + (smF.pending || 0) + ' · 사본 ' + (smF.mirror ? '있음' : '없음'), '시트 앞섬 ' + (smF.dirty || '-'), '오류 ' + (smF.err || '-') + (smF.autoArm ? ' · 저절로 켜기 ' + (smF.autoOn ? '함 ' + smF.autoOn.slice(0, 16) : '대기') : '')]); } catch (eSm) { /* 넘어간다 */ }
  try { var clF = closeVirtualStatus_(); rows.push([now, '마감 Supabase 먼저', clF.on ? '켜짐' : '꺼짐', '맞출 일 ' + (clF.pending || 0) + ' · 사본 ' + (clF.mirror ? '있음' : '없음'), '시트 앞섬 ' + (clF.dirty || '-'), '오류 ' + (clF.err || '-')]); } catch (eCl) { /* 넘어간다 */ }
  try { tvVirtualStatusAll_().forEach(function (x) { rows.push([now, x.label + ' Supabase 먼저(' + x.tab + ')', x.on ? '켜짐' : '꺼짐', '맞출 일 ' + (x.pending || 0) + ' · 사본 ' + (x.mirror ? '있음' : '없음'), '시트 앞섬 ' + (x.dirty || '-'), '오류 ' + (x.err || '-') + (x.autoArm !== '0' ? ' · 저절로 켜기 ' + (x.autoOn ? '함 ' + x.autoOn.slice(0, 16) : '대기') : ' · 저절로 켜기 안 함')]); }); } catch (eTv) { /* 넘어간다 */ }
  try { var jn = P.getKeys().filter(function (x) { return x.indexOf(RB_J) === 0; }).length; rows.push([now, '진행 기록 장부 먼저 · 발주 지급 줄', (progLaterOn_() ? '켜짐' : '꺼짐') + ' · ' + (poFirstOn_() ? '켜짐' : '꺼짐'), '장부 대기 ' + jn, '', '']); } catch (ePg) { /* 넘어간다 */ }
  try { rows.push([now, '발주 DB 장부 먼저', podbLaterOn_() ? '켜짐' : '꺼짐', '장부 대기 ' + podbPending_().length + ' · 자체 시험 ' + (str_(P.getProperty('rb.pdSelf')) || '-'), '건너뜀 ' + str_(P.getProperty('rb.pdSkip')).slice(0, 200), '']); } catch (ePd) { /* 넘어간다 */ }
  rows.push([now, '0086 리오더 반영', str_(P.getProperty('rb.fix0086res')) || '-', '라벨 바로잡기', str_(P.getProperty('rb.fix0086bl')) || '-', '']);
  str_(P.getProperty('rb.newChk')).split('\n').slice(0, 12).forEach(function (ln, i) { rows.push([now, i ? '' : '최근 등록 건 체크 출처', ln.slice(0, 500), '', '', '']); });
  rows.push([now, '옛 기록 잘못 붙은 새 발주 되돌림', str_(P.getProperty('rb.unadopt')).slice(0, 500) || '아직', '', '', '']);
  rows.push([now, 'Supabase SQL', 'SQL 한 것 ' + (str_(P.getProperty('rb.sbMig')) || '-'), '관리 토큰 ' + (str_(P.getProperty('SB_PAT')) ? '있음' : '없음'), 'SQL 오류 ' + (str_(P.getProperty('rb.sbMigErr')) || '-').slice(0, 200), '']);
  rows.push([now, 'Supabase 직접(속도 B)', '메모장 ' + (str_(P.getProperty('rb.noteDb')) || '-').slice(0, 200) + (function () { try { var L = sbFetch_('get', '/rest/v1/rb_note?select=email,ver,at') || []; return ' · 저장된 메모 ' + L.length + '명(' + L.map(function (x) { return String(x.email).split('@')[0] + ' 판' + x.ver; }).join(', ') + ')'; } catch (eN) { return ''; } })() + ' / 탭 직접 읽기 ' + (str_(P.getProperty('rb.tabRead')) || '-').slice(0, 200) + ' / 이슈 저장 직접 ' + (str_(P.getProperty('rb.issDb')) || '-').slice(0, 200) + ' / 품질 저장 직접 ' + (str_(P.getProperty('rb.qualDb')) || '-').slice(0, 200) + ' / 링크 저장 직접 ' + (str_(P.getProperty('rb.linkDb')) || '-').slice(0, 200) + ' / 품목 정보 저장 직접 ' + (str_(P.getProperty('rb.itemDb')) || '-').slice(0, 200) + ' / 마감 저장 직접 ' + (str_(P.getProperty('rb.closeDb')) || '-').slice(0, 200) + ' / 샘플 끝맺기 함수 ' + (str_(P.getProperty('rb.smDb')) || '-').slice(0, 200) + ' / 샘플 줄 고치기 직접 ' + (str_(P.getProperty('rb.smEdit')) || '-').slice(0, 200) + ' / 지급 줄 끝맺기 함수 ' + (str_(P.getProperty('rb.lnDb')) || '-').slice(0, 200) + ' / 지급 줄 저장 직접 ' + (str_(P.getProperty('rb.lnSave')) || '-').slice(0, 200) + ' / BOM 저장 직접 ' + (str_(P.getProperty('rb.bomDb')) || '-').slice(0, 200) + (typeof RB_BOM_PATHS === 'object' ? Object.keys(RB_BOM_PATHS).map(function (k) { return ' · ' + k + ' ' + (str_(P.getProperty(RB_BOM_PATHS[k].prop)) || '-').slice(0, 60); }).join('') : '') + (str_(P.getProperty('rb.bomJobErr')) ? ' · 반영 오류 ' + str_(P.getProperty('rb.bomJobErr')).slice(0, 150) : '') + ' / 진행 기록 직접 ' + (str_(P.getProperty('rb.pjDb')) || '-').slice(0, 200) + (str_(P.getProperty('rb.pjErr')) ? ' · 반영 오류 ' + str_(P.getProperty('rb.pjErr')).slice(0, 150) : '') + ' / 입고 추가 직접 ' + (str_(P.getProperty('rb.lnInb')) || '-').slice(0, 200) + ' / 발주 수정 직접 ' + (str_(P.getProperty('rb.odEdit')) || '-').slice(0, 200) + (str_(P.getProperty('rb.odErr')) ? ' · 반영 오류 ' + str_(P.getProperty('rb.odErr')).slice(0, 150) : '') + (str_(P.getProperty('rb.lnPostErr')) ? ' · 뒷정리 오류 ' + str_(P.getProperty('rb.lnPostErr')).slice(0, 150) : '') + (str_(P.getProperty('rb.lrErr')) ? ' · 지급 맞추기 오류 ' + str_(P.getProperty('rb.lrErr')).slice(0, 150) : '') + (str_(P.getProperty('rb.srErr')) ? ' · 샘플 맞추기 오류 ' + str_(P.getProperty('rb.srErr')).slice(0, 150) : '') + (str_(P.getProperty('rb.itemJobErr')) ? ' · 맞추기 오류 ' + str_(P.getProperty('rb.itemJobErr')).slice(0, 150) : '') + ' / 슬랙: 주소 ' + (str_(P.getProperty('slack.newCodeHook')) ? '있음' : '없음') + ' · 넣음 ' + (str_(P.getProperty('rb.slackQ')) || '-').slice(0, 160) + ' · 보냄 ' + (str_(P.getProperty('rb.slackLast')) || '-').slice(0, 160) + ' · 오류 ' + (str_(P.getProperty('rb.slackErr')) || '-').slice(0, 200) + (str_(P.getProperty('rb.issJobErr')) ? ' · 맞추기 오류 ' + str_(P.getProperty('rb.issJobErr')).slice(0, 150) : ''), '공개 키 ' + (str_(P.getProperty('SB_ANON')) ? '있음' : '없음 ' + str_(P.getProperty('rb.sbAnonErr')).slice(0, 120)) + ' · 읽기 JWT ' + (str_(P.getProperty('SB_JWT')) ? '있음' : '없음'), 'SQL 오류 ' + (str_(P.getProperty('rb.sbMigErr')).slice(0, 200) || '-'), '']);
  // f400: Supabase → 시트 반영이 실패한 일(최근 3일 · 모든 대기열) — 'Supabase 반영 실패' 탭에 따로(사라진 저장을 바로 찾게)
  try {
    var sinceF = new Date(Date.now() - 3 * 864e5).toISOString();
    var FL = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,tab,job,done_at&done_at=gt.' + encodeURIComponent(sinceF) + '&job-%3E%3Eerr=not.is.null&order=id.desc&limit=200') || [];
    var pendN = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,tab,job&done_at=is.null&order=id&limit=300') || []);
    var fr = [['때(KST)', '대기열', 'id', '누가', '무엇', '오류', '시도']];
    FL.forEach(function (x) { var j = x.job || {}; fr.push([Utilities.formatDate(new Date(x.done_at), 'Asia/Seoul', 'MM/dd HH:mm:ss'), x.tab, x.id, str_(j.who), str_(j.fn || j.k || j.id || j.product).slice(0, 80) + ' ' + JSON.stringify(j.args || j.patch || '').slice(0, 300), str_(j.err).slice(0, 300), str_(j.tries)]); });
    fr.push(['— 아직 안 옮긴 일 ' + pendN.length + '건 —', '', '', '', '', '', '']);
    pendN.slice(0, 50).forEach(function (x) { var j = x.job || {}; fr.push(['', x.tab, x.id, str_(j.who), str_(j.fn || j.k || j.id || j.product).slice(0, 80), str_(j.err || (j.wait ? '미룸: ' + j.wait : '')).slice(0, 200), str_(j.tries)]); });
    var tF = SpreadsheetApp.openById(id), shF = tF.getSheetByName('Supabase 반영 실패') || tF.insertSheet('Supabase 반영 실패');
    shF.clear(); shF.getRange(1, 1, fr.length, 7).setValues(fr);
    rows.push([now, 'Supabase → 시트 반영 실패(3일)', FL.length + '건', '안 옮긴 일 ' + pendN.length + '건', '다시 넣기 ' + (str_(P.getProperty('rb.requeue1113')) || '-').slice(0, 200), '']);
  } catch (eF) { rows.push([now, 'Supabase → 시트 반영 실패(3일)', '읽기 실패 ' + String(eF && eF.message || eF).slice(0, 200), '', '', '']); }
  // f441: 잔량 마감 · 종결한 발주에 예정 지급 줄이 남았는지(남으면 AP 에 들어간다) — 요약 파일 '잔량 마감 점검' 탭(읽기만)
  try {
    var shS = statusSheet_(), CS = sheetCols_(shS), kcS = statusKeyCols_(shS, CS.hr), cCl = colIdx_(CS.idx, ['종결']), cNm = colIdx_(CS.idx, ['품목명']), cCd = colIdx_(CS.idx, ['품목코드']), cBt = colIdx_(CS.idx, ['발주차수']), FS = statusFieldCols_(CS);
    var lrS = shS.getLastRow(), vS = lrS > CS.hr ? shS.getRange(CS.hr + 1, 1, lrS - CS.hr, Math.max(CS.lc || 1, shS.getLastColumn())).getValues() : [];
    var closedOf = {};
    vS.forEach(function (r) { var id = kcS.id >= 0 ? str_(r[kcS.id]) : ''; if (!id) return; var st = kcS.state >= 0 ? str_(r[kcS.state]) : '', cl = cCl >= 0 ? str_(r[cCl]) : '';
      if (st === '종결' || /^잔량 마감/.test(cl)) closedOf[id] = { st: st, cl: cl, name: cNm >= 0 ? str_(r[cNm]) : '', code: cCd >= 0 ? str_(r[cCd]) : '', batch: cBt >= 0 ? str_(r[cBt]) : '', q: FS.qty >= 0 ? num_(r[FS.qty]) : 0, rem: FS.remain >= 0 ? str_(r[FS.remain]) : '', inQ: 0 }; });
    var LA = readLinesAll_(), bad = {};
    LA.rows.forEach(function (r) { var L = rowToLine_(r); if (L.kind === '입고' && closedOf[L.id]) closedOf[L.id].inQ += num_(L.qty) || 0; });      // f486: 지급 줄 입고 합계
    LA.rows.forEach(function (r) { var L = rowToLine_(r); if (L.kind !== '예정' || !closedOf[L.id]) return; var b = bad[L.id] || (bad[L.id] = { n: 0, qty: 0, amt: 0, ym: [] }); b.n++; b.qty += num_(L.qty) || 0; b.amt += num_(L.amt) || 0; if (L.payYm) b.ym.push(L.payYm); });
    var ids = Object.keys(bad), out = [['실행판ID', '품목코드', '품목명 · 차수', '진행상태 · 종결 칸', '남은 예정 줄', '예정 수량', '예정 금액 · 지급월', '발주수량', '입고 합계(지급 줄)', '잔량 칸', '판정(f486)']];
    ids.forEach(function (id) { var o = closedOf[id], b = bad[id]; var dz = (o.rem !== '' && Number(o.rem) <= 0) || (o.q > 0 && o.inQ >= o.q); out.push([id, o.code, o.name + ' ' + o.batch, o.st + ' · ' + o.cl, b.n, b.qty, b.amt + ' · ' + b.ym.join(','), o.q, o.inQ, o.rem, dz ? '다 받음 — 1분 작업이 지움' : '덜 받고 닫음 — 1분 작업이 지움(줄 돈 아님)']); });
    if (!ids.length) out.push(['— 종결 건에 남은 예정 줄 없음 —', '', '', '', '', '', '', '', '', '', '']);
    var tR = SpreadsheetApp.openById(id), shR = tR.getSheetByName('잔량 마감 점검') || tR.insertSheet('잔량 마감 점검');
    shR.clear(); shR.getRange(1, 1, out.length, 11).setValues(out);
    try {      // f621: 이관 f618~f620 켜짐 상태(자체 시험 · 오류)
      var pv = function (k) { return str_(P.getProperty(k)).slice(0, 160) || '-'; }, mcf = '-';
      try { if (typeof maConfBuild_ === 'function') { var mc0 = maConfBuild_(); mcf = ['po', 'sample'].map(function (m) { var o = mc0 && mc0.on && mc0.on[m]; return m + ' ' + (o === '1' ? '켜짐' : '꺼짐 ' + str_(mc0 && mc0.why && mc0.why[m])); }).join(' · '); } } catch (eMc) { mcf = '읽기 실패 ' + String(eMc.message).slice(0, 80); }
      rows.push([now, '첫 화면 직접(f620 ma)', mcf, '끄개 ' + pv('rb.maBoot') + ' · 오류 ' + pv('rb.maErr'), '배포판 ' + pv('rb.buildDeployed') + ' · 이 코드 ' + RB_BUILD, '']);
      var evTop = '-';      // f627: 최근 30분 사본을 낡게 만든 바뀜 기록(많은 순) — 사본이 왜 늘 틀리는지
      try {
        var evs = sbFetch_('get', '/rest/v1/rb_mb_ev?select=k&at=gte.' + encodeURIComponent(new Date(Date.now() - 1800000).toISOString()) + '&limit=5000') || [], evc = {};
        evs.forEach(function (x) { var kk = str_(x.k).replace(/^(bom|bl|cd:bom[^:]*|sr):.*$/, '$1:*'); evc[kk] = (evc[kk] || 0) + 1; });
        evTop = evs.length + '건 · ' + Object.keys(evc).sort(function (a, b) { return evc[b] - evc[a]; }).slice(0, 10).map(function (k) { return k + ' ' + evc[k]; }).join(' · ');
      } catch (eEv) { evTop = '읽기 실패 ' + String(eEv.message).slice(0, 80); }
      rows.push([now, '읽기 사본(f619 mb)', pv('rb.mbSnap'), '마지막 ' + pv('rb.mbSnapLast') + ' · 오류 ' + pv('rb.mbSnapErr'), '30분 바뀜 ' + evTop.slice(0, 400), '']);
      rows.push([now, '잔량 마감 · 공지 직접(f618 md)', '잔량 ' + pv('rb.mdCrTest') + ' · 공지 ' + pv('rb.mdNoticeTest'), '', '', '']);
      rows.push([now, '재고 · GWP 사본(f618 mc)', 'GWP ' + pv('rb.mcGwpPub'), '오류 ' + pv('rb.mcPubErr') + ' · GWP 꺼짐 ' + pv('rb.gwpDown'), '', '']);
    } catch (eMig) { rows.push([now, '이관 f618~f620 상태', '읽기 실패 ' + String(eMig.message).slice(0, 120), '', '', '']); }
    try { var pcf = typeof pdConfBuild_ === 'function' ? pdConfBuild_() : null; rows.push([now, '진행상태 · 품의 취소 직접(f491)', pcf ? (pcf.on === '1' ? '켜짐' : '꺼짐 · ' + pcf.why) : '-', '자체 시험 ' + (str_(P.getProperty('rb.pdDirectTest')) || '-'), '', '']); } catch (ePd) { rows.push([now, '진행상태 · 품의 취소 직접(f491)', '읽기 실패 ' + String(ePd.message).slice(0, 120), '', '', '']); }
    try { var pocf = typeof poConfBuild_ === 'function' && poDirectMig_() ? poConfBuild_() : null; rows.push([now, '발주 등록 · 품의 직접(f497)', pocf ? (pocf.on === '1' ? '켜짐 ' + JSON.stringify(pocf.parts) : '꺼짐 · ' + pocf.why) : '-', '자체 시험 ' + (str_(P.getProperty('rb.poDirectTest')) || '-'), '상신 대기 Supabase ' + (str_(P.getProperty('rb.poPendSb')) || '-')]); } catch (ePo) { /* 넘어간다 */ }
    try { var gcf = typeof pgConfBuild_ === 'function' ? pgConfBuild_() : null; rows.push([now, '진행 기록 직접(f493)', gcf ? ['po', 'sample'].map(function (m) { return m + ' ' + (gcf[m].on === '1' ? '켜짐' : '꺼짐 · ' + gcf[m].why); }).join(' / ') : '-', '자체 시험 ' + (str_(P.getProperty('rb.pgDirectTest')) || '-'), '대조 ' + (str_(P.getProperty('rb.pgDiff')).slice(0, 200) || '다름 없음'), str_(P.getProperty('rb.pgxErr')).slice(0, 200)]); } catch (ePg) { rows.push([now, '진행 기록 직접(f493)', '읽기 실패 ' + String(ePg.message).slice(0, 100), '', '', '']); }      // f493
    try { if (typeof sm2ConfBuild_ === 'function') { var s2c = sm2ConfBuild_(); rows.push([now, '샘플 저장 직접 2(f497)', '샘플 탭 ' + (s2c.on === '1' ? '켜짐' : '꺼짐 · ' + s2c.why), '자체 시험 ' + (str_(P.getProperty('rb.smDirect2Test')) || '-'), '뒤처리 오류 ' + (str_(P.getProperty('rb.sm2Err')).slice(0, 200) || '없음'), '']); } } catch (eS2) { /* 넘어간다 */ }      // f497
    rows.push([now, '종결 건 예정 줄 정리(f486)', str_(P.getProperty('rb.closeLeft')) || '-', str_(P.getProperty('rb.closeLeftErr')) || '오류 -', '', '']);
    rows.push([now, '종결 건에 남은 예정 줄(f443부터 AP 에서 뺌)', ids.length + '건', '요약 파일 [잔량 마감 점검] 탭', '', '']);
  } catch (eR) { rows.push([now, '종결 건에 남은 예정 줄', '점검 실패 ' + String(eR && eR.message || eR).slice(0, 200), '', '', '']); }
  try {      // f455: 1분 작업 시간 · 샘플 작업 단계 — 따로 탭(요약 표가 길어 잘렸다)
    var tJ = SpreadsheetApp.openById(id), shJ = tJ.getSheetByName('1분 작업 시간') || tJ.insertSheet('1분 작업 시간');
    var pdS = ''; try { var xp = tvVirtualStatus_('pd'); pdS = (xp.on ? '켜짐' : '꺼짐') + ' · 사본 ' + (xp.mirror ? xp.mirror.slice(0, 19) : '없음') + ' · 맞출 일 ' + xp.pending + ' · 시트 앞섬 ' + (xp.dirty ? xp.dirty.slice(0, 19) + ' ' + xp.dirty.slice(25, 90) : '-') + ' · 오류 ' + (xp.err || '-') + ' · 마지막 저장 길 ' + (RB_TV_LAST || '-') + ' · 장부 ' + (typeof podbPending_ === 'function' ? podbPending_().length : '-'); } catch (ePs) { pdS = '점검 실패 ' + ePs.message; }
    var JR = [['때', '항목', '값'], [now, '발주 DB Supabase 먼저', pdS], [now, '입고예정 맞춤(지급 줄 기준)', str_(P.getProperty('rb.etaFix')) + ' ' + str_(P.getProperty('rb.etaFixErr'))], [now, '1분 작업 마지막', str_(P.getProperty('rb.jdLast'))], [now, '1분 작업 진행 중(3초+ 단계)', str_(P.getProperty('rb.jdRun'))], [now, '샘플 작업', str_(P.getProperty('rb.srRun'))], [now, '샘플 작업 단계', str_(P.getProperty('rb.srPhase'))], [now, '잠금 마지막으로 잡은 곳', CacheService.getScriptCache().get('lk:who') || '-'], [now, '발주 수정 단계', str_(P.getProperty('rb.odPhase'))], [now, '첫 화면 Supabase 읽기 오류', str_(P.getProperty('rb.sbReadErr')) || '없음'], [now, '다시 넣기 333', str_(P.getProperty('rb.requeue333'))], [now, '변경이력 중복 정리', str_(P.getProperty('rb.histDup1113'))]];
    var SL = []; try { SL = JSON.parse(P.getProperty('rb.jdSlow') || '[]'); } catch (eSl) { SL = []; }
    SL.slice().reverse().forEach(function (x) { JR.push([now, '60초 넘은 실행', x]); });
    shJ.clear(); shJ.getRange(1, 1, JR.length, 3).setValues(JR);
  } catch (eJ) { /* 넘어간다 */ }
  rows.push([now, '1분 작업 마지막(느린 단계 5개)', str_(P.getProperty('rb.jdLast')), '60초 넘은 최근 실행', str_(P.getProperty('rb.jdSlow')).slice(0, 1500), '']);
  rows.push([now, '변경이력 중복 정리(11/13)', str_(P.getProperty('rb.histDup1113')) || '아직', str_(P.getProperty('rb.histDup1113x')), '', '']);
  rows.push([now, 'BOM 올리기 마지막', str_(P.getProperty('rb.sbLast')), '전체 사본 마지막', str_(P.getProperty('rb.sbAllLast')), '']);
  var pf = ss_().getSheetByName(RB_PERF_TAB);
  if (pf && pf.getLastRow() >= 2) {
    var n = Math.min(1500, pf.getLastRow() - 1), v = pf.getRange(pf.getLastRow() - n + 1, 1, n, 6).getDisplayValues();
    var fails = v.filter(function (r) { return r[4] === 'X'; }).slice(-40), boms = v.filter(function (r) { return /^apiBom(Save|FixMany|FixOnly|Undo|CostSetMany|Reorder)$/.test(r[2]); }).slice(-25);
    var others = v.filter(function (r) { return /^api(SaveLines|SampleEditRow|SampleLog|SampleAdd|EditOrder|AddInbound|PoSubmit|CloseSave)$/.test(r[2]); }).slice(-12).reverse();
    rows.push(['— 최근 지급 · 샘플 · 발주 저장(3초 넘은 것 · 최신이 위) —', '', '', '', '', '']);
    others.forEach(function (r) { rows.push([r[0], r[1] + ' ' + r[2], r[3] + 'ms', r[4], String(r[5]).slice(0, 600), '']); });
    rows.push(['— 최근 BOM 저장(최신이 위) —', '', '', '', '', '']);
    boms.slice().reverse().forEach(function (r) { rows.push([r[0], r[1] + ' ' + r[2], r[3] + 'ms', r[4], String(r[5]).slice(0, 900), '']); });
    rows.push(['— 최근 실패(최신이 위) —', '', '', '', '', '']);
    fails.slice().reverse().forEach(function (r) { rows.push([r[0], r[1] + ' ' + r[2], r[3] + 'ms', String(r[5]).slice(0, 300), '', '']); });
  }
  // f136: 저장 오류만 따로 탭(최신이 위) — 요약 읽기 도구가 탭 앞부분만 보여서 아래쪽 실패가 잘렸다
  try {
    var ssE = SpreadsheetApp.openById(id), tE = ssE.getSheetByName('저장 오류') || ssE.insertSheet('저장 오류', 0), eRows = [['때', '누가 · 작업', 'ms', '오류(앞부분)']];
    if (pf && pf.getLastRow() >= 2) {
      var nE = Math.min(1500, pf.getLastRow() - 1), vE = pf.getRange(pf.getLastRow() - nE + 1, 1, nE, 6).getDisplayValues();
      vE.filter(function (r) { return r[4] === 'X'; })      /* f642: 예전 식(화면오류 ? true : X)은 결과가 늘 'X 전부'였다 — 동작 그대로, 식만 정리 */.slice(-40).reverse().forEach(function (r) { eRows.push([r[0], r[1] + ' ' + r[2], r[3], String(r[5]).replace(/^\{"오류":"?/, '').slice(0, 300)]); });
    }
    tE.clearContents(); tE.getRange(1, 1, eRows.length, 4).setValues(eRows);
  } catch (eEr) { /* 넘어간다 */ }
  var ss = SpreadsheetApp.openById(id), t = ss.getSheetByName('Supabase 상태') || ss.insertSheet('Supabase 상태');
  t.clear(); t.getRange(1, 1, rows.length, 6).setValues(rows);
}




