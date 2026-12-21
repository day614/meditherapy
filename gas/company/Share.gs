/**
 * ============================================================
 * 배포용 BOM · 원가표(2026-10-20) — 다른 팀이 보는 기존 BOM 파일(RB.BOM_SS_ID)에 값만 적는다.
 * 실행판 시트(구매팀 업무 한판)는 공유하지 않는다. 그 파일의 다른 옛 탭(차수별BOM 등)은 건드리지 않는다.
 *  · '원가검색_자동' 탭: 품목코드가 같은 행의 원가 VAT- · VAT+ 를 실행판 원가표 값으로(등급 · 비고 등 다른 칸은 그대로) · 없는 품목은 맨 아래에 붙인다
 *  · '실행판 최종 BOM' 탭: 품목마다 최종 차수에 쓰는 줄(원가표 · BOM 보기와 같은 규칙 — bomVerEnds_)
 * 원가표를 다시 쓸 때(costTableRefresh_ · BOM 저장 뒤 1분 작업) 같이 다시 쓴다. 처음 한 번은 표시가 없어도 쓴다(스크립트 속성 rb.shareBom).
 * 수식 없이 값만 — 받는 사람이 고쳐도 실행판에는 영향이 없고, 다음 갱신 때 다시 덮인다.
 * ============================================================
 */
var RB_SHARE_PROP = 'rb.shareBom8';   // 8: 구성 완제품 줄 = 줄 값 + 그 완제품 BOM 부자재(2026-12-07 · f657) ·   // 7: 연결한 반제품 줄 = 반제품 BOM 값(2026-11-05) · 6: 차수별 탭 지움(2026-11-01) ·   // 5: 원가반영 칸 다시 · 원가검색_자동 = 이 탭 합계 수식(2026-11-01)
var RB_SHARE_PROP_OLD = 'rb.shareBom4';   // 바꾸면 한 번 다시 쓴다(4: 원가반영 칸 뺌 · 원가는 원가검색_자동 탭에)
var RB_SHARE_OLD_COST_TAB = '실행판 원가표', RB_SHARE_COST_TAB = '원가검색_자동', RB_SHARE_BOM_TAB = '실행판 최종 BOM';
var RB_SHARE_BOM_HEAD = ['브랜드', '제품코드', '제품명', '최종 차수', '구분', '자재코드', '품목명', '업체명', '매입정보', '사양', 'MOQ', '소요량',
  '단가', '통화', '환율', '임가공', '배송비/기타', '소요원가', '반제품 구성', '원가반영'];
var RB_SHARE_COL = { product: 2, cost: 18, costKey: 20 };        // 원가검색_자동 수식이 보는 칸(제품코드 B · 소요원가 R · 원가반영 T)

var RB_SHARE_LIVE = null;      // f628: 품목 DB 에 있는 코드 { 코드: 1 } — 원가검색_자동에서 지운 품목 줄을 빼려고(costTableRefresh_ 가 넣음 · 못 읽었으면 null = 안 지움)
/** 배포용 = 기존 BOM 파일 */
function shareSS_() {
  // 개인용(빈 시트) 판은 회사 BOM 파일을 열지 않고 자기 시트에 적는다 — 회사 공유 탭을 개인 데이터로 덮지 않게(2026-11-23 점검)
  if (RB.BLANK_SETUP) return ss_();
  return SpreadsheetApp.openById(RB.BOM_SS_ID);
}
function shareTab_(ss, name, head, at) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, at || 0);          // 맨 앞에 — 받는 사람이 열면 바로 보이게
    try { sh.protect().setDescription(name + ' — 구매팀 실행판이 자동으로 씁니다').setWarningOnly(true); } catch (eP) { /* 넘어간다 */ }
  } else {
    try { if (sh.getFilter()) sh.getFilter().remove(); } catch (eF) { /* 넘어간다 */ }
    sh.clear();                                   // 칸 구성이 바뀌어도 옛 칸 · 색이 남지 않게(이 탭은 실행판이 통째로 쓴다)
  }
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#d9e1f2');
  sh.setFrozenRows(1);
  return sh;
}
function shareWrite_(sh, rows, W) {
  var lr = sh.getLastRow();
  if (rows.length) { ensureRows_(sh, rows.length + 1); sh.getRange(2, 1, rows.length, W).setValues(rows); }
  if (lr > rows.length + 1) sh.getRange(rows.length + 2, 1, lr - rows.length - 1, W).clearContent();
}

/** 품목마다 최종 차수 구성 줄 — bomIdxDone_ 과 같은 규칙(종료 빈 옛 버전 줄은 다음 버전 앞 차수까지 · 단종 줄 제외) */
function shareFinalRows_() {
  var sh = bomSheet_(), C = bomCols_(sh), lr = sh.getLastRow();
  if (lr < 3) return {};
  var by = {};
  sh.getRange(3, 1, lr - 2, C.lc).getValues().forEach(function (r, i) {
    var o = bomRowObj_(r, C, i + 3);
    if (!o.product) return;
    (by[o.product] = by[o.product] || []).push({ o: o, s: bomRnum_(o.start), e: bomRnum_(o.end), done: str_(o.end) === '단종',
      code: o.code, t: str_(o.type), sm: bomSemiKey_(o.semi), ck: !!str_(o.costKey) });
  });
  var out = {};
  Object.keys(by).forEach(function (p) {
    var rs = by[p], max = 0;
    rs.forEach(function (x) { if (x.s > max) max = x.s; if (x.e && x.e > max) max = x.e; });
    bomVerEnds_(rs);
    var pos = function (o) { var n = Number(o.ord); return n > 0 ? n : 1e6 + o.row; };          // 실행판 화면 [순서 바꾸기] 순서(BOM 탭 순서 칸)
    var on = rs.filter(function (x) { return !x.done && (!max || ((x.s || 1) <= max && x.e2 >= max)); }).map(function (x) { return x.o; }).sort(function (a, b) { return pos(a) - pos(b) || a.row - b.row; });
    // 차수별 구성(2026-10-28): 구성이 바뀌는 차수마다 그 차수에 쓰는 줄 — 위 최종 차수와 같은 규칙(종료 빈 옛 버전은 다음 버전 앞 차수까지)
    var pts = {};
    rs.forEach(function (x) { var s = x.s || 1; if (!max || s <= max) pts[s] = 1; if (x.e2 < 1e9 && x.e2 + 1 <= max) pts[x.e2 + 1] = 1; });
    var rounds = [], lastKey = '';
    Object.keys(pts).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
      var at = rs.filter(function (x) { return !x.done && (x.s || 1) <= r && x.e2 >= r; }).map(function (x) { return x.o; }).sort(function (a, b) { return pos(a) - pos(b) || a.row - b.row; });
      var key = at.map(function (o) { return o.row; }).join(',');
      if (!at.length || key === lastKey) return;
      lastKey = key; rounds.push({ r: r, rows: shareOrder_(at) });
    });
    out[p] = { round: max, rows: shareOrder_(on), rounds: rounds };
  });
  return out;
}

/** 보는 사람이 읽기 쉬운 순서 — 세트 줄 → 제품 · 구성제품 줄 → 그 밖 자재 → 반제품 줄(바로 아래 그 반제품 구성 자재) */
function shareOrder_(rows) {
  var top = /^(제품|세트|구성제품)$/, used = {}, out = [];
  var put = function (o) { if (!used[o.row]) { used[o.row] = 1; out.push(o); } };
  var semis = rows.filter(function (o) { return str_(o.type) === '반제품'; });
  var semiOf = function (o) { return str_(o.semi).toUpperCase(); };
  rows.forEach(function (o) { if (str_(o.type) === '세트') put(o); });
  rows.forEach(function (o) { if (top.test(str_(o.type))) put(o); });
  rows.forEach(function (o) { if (str_(o.type) !== '반제품' && !semiOf(o)) put(o); });
  semis.forEach(function (h) {
    put(h);
    var hc = str_(h.code).toUpperCase(), stem = hc.replace(/\d+$/, '');
    rows.forEach(function (o) { var g = semiOf(o); if (str_(o.type) !== '반제품' && g && (g === hc || g === '*' || g.replace(/\d+$/, '') === stem)) put(o); });
  });
  rows.forEach(put);
  return out;
}

/** 배포용 파일 다시 쓰기 — list: bomIndex_() (원가표와 같은 품목 · 순서) */
function shareBomRefresh_(list, costRows) {
  var ss = shareSS_(), fin = shareFinalRows_(), stamp = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
  try { shareCostSearchOld_(ss, costRows, stamp); } catch (eOld) { try { console.log('원가검색 탭 맞추기 실패: ' + eOld.message); } catch (eOld2) { /* 넘어간다 */ } }
  var old = ss.getSheetByName(RB_SHARE_OLD_COST_TAB); if (old) { try { ss.deleteSheet(old); } catch (eD) { /* 넘어간다 */ } }   // 잠깐 쓰던 탭 — 원가는 원가검색_자동 으로

  var byCode = {}; (list || []).forEach(function (it) { byCode[it.code] = it; });
  var n = function (v) { var x = Number(String(v == null ? '' : v).replace(/,/g, '')); return String(v == null ? '' : v).trim() === '' || isNaN(x) ? (v == null ? '' : v) : x; };
  var rows = [], noCost = [];
  // f225: [연결]한 반제품 줄은 반제품 BOM 값(고른 차수 · 없으면 최신) × 소요량 — 실행판 BOM 보기 · 원가 목록(bomIdxComp_)과 같게.
  //       예전엔 완제품 BOM 에 적혀 있던 반제품 줄 값을 그대로 써서 원가검색_자동이 BOM 보기와 달랐다(M0214AA1 3,007 ↔ 4,443)
  var byU = {}; (list || []).forEach(function (x) { var k = String(x.code || '').toUpperCase(); if (k && (!byU[k] || byU[k].semi)) byU[k] = x; });
  var semiCost = function (product, o, round) {
    if (str_(o.type) !== '반제품') return null;
    var sc = str_(o.code).toUpperCase(); if (!sc || sc === product) return null;
    var pn = bomSemiLinkAt_(product, sc, round); if (pn === null) return null;
    var c = byU[sc] || byU[bomSemiAliasIn_(sc, byU, str_(o.name))]; if (!c) return null;
    var u = pn && c.rcost && c.rcost[pn] != null ? Number(c.rcost[pn]) : Number(c.cost);
    if (!(u > 0)) return null;
    var q = str_(o.qty) === '' ? 1 : (num_(o.qty) || 0);
    return Math.round(u * q * 100) / 100;
  };
  // f657(담당자 'M0246AA1 실행판 14,187 · 시트 9,771 — 왜 값이 달라'): 세트 안 구성 완제품 줄(M0244JP1 ×2)은 실행판 원가(bomIdxComp_)에서
  //   줄 값(세트에서 정한 제조사 몫) + 그 완제품 BOM 부자재(용기 · 캡 · 스파츌러 …) × 소요량으로 센다. 이 탭은 줄 값만 써 부자재가 빠졌다 → 같은 규칙으로
  var setx = {}; try { setx = bomSetX_(); } catch (eSx) { setx = {}; }
  var compCost = function (product, o) {
    if (!/^(제품|세트|구성제품)$/.test(str_(o.type)) || !str_(o.costKey)) return null;
    var cc = str_(o.code).toUpperCase(); if (!cc || cc === product) return null;
    var it = byU[product], c = byU[cc]; if (!it || !c || c.semi) return null;
    var mine = {}; str_(it.cf).split(' ').forEach(function (f) { if (f) mine[f] = 1; });
    if (str_(c.cf).split(' ').some(function (f) { return f && mine[f]; })) return null;      // 그 완제품 자재를 세트에 직접 적어 둔 세트 — 줄 값 그대로
    var u = Number(c.cost), full = u; if (!(u > 0)) return null;
    (setx[product + '|' + cc] || []).forEach(function (f) { u -= Number((c.fc || {})[f]) || 0; });      // 이 세트에서만 뺀 그 완제품 자재
    var q = str_(o.qty) === '' ? 1 : (num_(o.qty) || 0), rc = num_(o.cost) || 0, pc0 = Number(c.costProd) || 0, r1 = q > 0 ? rc / q : rc;
    var v = rc > 0 && !(Math.abs(r1 - full) <= Math.max(1, full * 0.01)) ? rc + Math.max(0, u - pc0) * q : Math.max(0, u) * q;
    return Math.round(v * 100) / 100;
  };
  costRows.forEach(function (cr) {
    var code = cr[1], f = fin[code], it = byCode[code] || {};
    if (!f) return;
    f.rows.forEach(function (o) {
      var sv = null; try { sv = semiCost(String(code).toUpperCase(), o, f.round); } catch (eSc) { sv = null; }
      if (sv == null) { try { sv = compCost(String(code).toUpperCase(), o); } catch (eCc) { sv = null; } }
      rows.push([cr[0], code, it.name || str_(o.search), f.round ? f.round + '차' : '', str_(o.type), o.code, str_(o.name), str_(o.vendor), str_(o.buy), str_(o.spec),
        n(o.moq), n(o.qty), n(o.unit), str_(o.cur), n(o.fx), n(o.proc), n(o.ship), sv != null ? sv : n(o.cost), str_(o.semi), str_(o.costKey) ? 'Y' : '']);
      noCost.push(!str_(o.costKey));
    });
  });
  var W = RB_SHARE_BOM_HEAD.length, shB = shareTab_(ss, RB_SHARE_BOM_TAB, RB_SHARE_BOM_HEAD, 0);
  rows.forEach(function (r) { if (r[18] && r[4] !== '반제품' && !/^(제품|세트|구성제품)$/.test(r[4])) r[4] = '└ ' + r[4]; });     // 반제품 구성 자재는 구분 앞에 └
  shareWrite_(shB, rows, W);
  shareColor_(shB, rows, W, noCost);
  if (rows.length) { shB.getRange(2, 11, rows.length, 8).setNumberFormat('#,##0.##'); }
  shB.getRange(1, W + 2).setValue('품목마다 최종 차수에 쓰는 BOM 줄 · 초록 줄 = 세트 · 파란 줄 = 제품 · 연한 파란 줄 = 구성제품 · 노란 줄 = 반제품(아래 └ 줄이 그 구성) · 회색 글자 · 원가반영 빈칸 = 원가에 안 들어가는 참고 줄 · 원가검색_자동 탭 원가 = 이 탭 원가반영 Y 줄 소요원가 합계(수식) · 구매팀 실행판에서 자동 · 갱신 ' + stamp);
  try { if (shB.getFilter()) shB.getFilter().remove(); if (rows.length) shB.getRange(1, 1, rows.length + 1, W).createFilter(); } catch (eF) { /* 필터는 없어도 된다 */ }
  shareCostSearch_(ss, costRows, stamp, fin);           // 최종 BOM 탭을 쓴 뒤 — 원가 칸은 그 탭 합계 수식
  // 차수별BOM · 차수별원가합계 탭은 그만 쓴다(2026-11-01 담당자 — 최종 차수 BOM 만 내보냄). 남은 탭은 지운다.
  ['차수별BOM', '차수별원가합계'].forEach(function (nm) { try { var o = ss.getSheetByName(nm); if (o) ss.deleteSheet(o); } catch (eR) { /* 넘어간다 */ } });
  PropertiesService.getScriptProperties().setProperty(RB_SHARE_PROP, stamp);
  return rows.length;
}

/**
 * '차수별BOM' · '차수별원가합계' 탭(2026-10-28) — 예전엔 BOM 파일의 'BOM 도구' 스크립트가 옛 BOM 탭에서 만들었다(그 탭이 실행판으로 옮겨 가 멈춤).
 * 실행판 BOM 보기 · 원가표와 같은 차수 규칙으로, 구성이 바뀌는 차수마다 한 묶음. 합계원가 = 원가 체크한 줄의 소요원가 합(원가표와 같음).
 */
var RB_SHARE_RND_HEAD = ['품목코드', '브랜드', '품목명', '적용차수', '자재구분', '자재코드', '자재명', '업체명', '매입정보', '사양', 'MOQ', '소요량', '내용물/자재단가', '임가공', '배송비/기타', '소요원가', '적용시작', '적용종료', '차수별 BOM 합계원가'];
var RB_SHARE_SUM_HEAD = ['품목코드', '브랜드', '품목명', '적용차수', '자재수', '차수별 합계원가'];

/** 원가검색_자동 탭 — 품목코드가 같은 행의 원가 VAT- · VAT+ 만 바꾼다(등급 · 비고 · 손으로 넣은 다른 칸은 그대로). 없는 품목은 맨 아래에.
 *  머리글 이름(품목코드 · 원가 VAT- · 원가 VAT+ · 브랜드 · 품목명)으로 칸을 찾는다 — 없으면 쓰지 않는다 */
function shareCostSearch_(ss, costRows, stamp, fin) {
  var sh = ss.getSheetByName(RB_SHARE_COST_TAB);
  if (!sh) { sh = ss.insertSheet(RB_SHARE_COST_TAB, 1); sh.getRange(1, 1, 1, 7).setValues([['등급', '브랜드', '품목코드', '품목명', '원가 VAT-', '원가 VAT+', '비고']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  var lc0 = Math.max(sh.getLastColumn(), 7), head = sh.getRange(1, 1, 1, lc0).getValues()[0].map(function (x) { return str_(x); });
  var noteAt = -1, lc = 0;                       // 안내 칸(실행판이 쓰는 글)은 머리글로 세지 않는다 — 돌 때마다 오른쪽으로 밀리지 않게
  head.forEach(function (h, i) { if (h.indexOf('구매팀 실행판') > -1) noteAt = i; else if (h) lc = i + 1; });
  lc = Math.max(lc, 7);
  var col = function (nm) { return head.indexOf(nm); };
  var cCode = col('품목코드'), cM = col('원가 VAT-'), cP = col('원가 VAT+'), cB = col('브랜드'), cN = col('품목명');
  if (cCode < 0 || cM < 0 || cP < 0) throw new Error(RB_SHARE_COST_TAB + ' 탭 머리글에 품목코드 · 원가 VAT- · 원가 VAT+ 가 없어 원가를 쓰지 않았습니다.');
  var lr = sh.getLastRow(), n = Math.max(lr - 1, 0);
  var codes = n ? sh.getRange(2, cCode + 1, n, 1).getValues() : [], at = {};
  codes.forEach(function (r, i) { var k = str_(r[0]).toUpperCase(); if (k) (at[k] = at[k] || []).push(i); });      // 같은 품목코드 행이 여럿이면 모두
  // 원가 칸 = '실행판 최종 BOM' 탭에서 그 품목코드 · 원가반영 Y 줄 소요원가 합계(수식 — BOM 시트 안에서 계산). VAT+ = ×1.1.
  // 실행판 BOM 에 없는 품목(바코드 · 옛 코드 · 손으로 넣은 줄)은 그 값 그대로 둔다(2026-11-01 담당자).
  var T = "'" + RB_SHARE_BOM_TAB + "'!", L = colLetterRB_, cc = L(cCode + 1);
  var rngC = T + '$' + L(RB_SHARE_COL.cost) + ':$' + L(RB_SHARE_COL.cost), rngP = T + '$' + L(RB_SHARE_COL.product) + ':$' + L(RB_SHARE_COL.product), rngK = T + '$' + L(RB_SHARE_COL.costKey) + ':$' + L(RB_SHARE_COL.costKey);
  var fM = function (r) { return '=ROUND(SUMIFS(' + rngC + ',' + rngP + ',$' + cc + r + ',' + rngK + ',"Y"),0)'; };
  var fP = function (r) { return '=ROUND(SUMIFS(' + rngC + ',' + rngP + ',$' + cc + r + ',' + rngK + ',"Y")*1.1,0)'; };
  var inBom = {}; Object.keys(fin || {}).forEach(function (c) { inBom[String(c).toUpperCase()] = 1; });
  var fmM = n ? sh.getRange(2, cM + 1, n, 1).getFormulas() : [], fmP = n ? sh.getRange(2, cP + 1, n, 1).getFormulas() : [];
  var vm = n ? sh.getRange(2, cM + 1, n, 1).getValues() : [], vp = n ? sh.getRange(2, cP + 1, n, 1).getValues() : [], add = [];
  var outM = vm.map(function (r, i) { return [fmM[i][0] || r[0]]; }), outP = vp.map(function (r, i) { return [fmP[i][0] || r[0]]; });
  codes.forEach(function (r, i) { var k = str_(r[0]).toUpperCase(); if (k && inBom[k]) { outM[i][0] = fM(i + 2); outP[i][0] = fP(i + 2); } });
  // f657: 품목명 칸도 실행판 이름으로(예전엔 처음 붙일 때만 써서 이름을 바꾼 품목 · 코드를 다른 품목에 다시 쓴 줄이 옛 이름 그대로 — M0246AA1 · M0247AA1)
  var nmOf = {}; costRows.forEach(function (cr) { var k = String(cr[1] || '').toUpperCase(); if (k && str_(cr[2])) nmOf[k] = str_(cr[2]); });
  var vn = n && cN >= 0 ? sh.getRange(2, cN + 1, n, 1).getValues() : null, nmCh = 0;
  if (vn) codes.forEach(function (r, i) { var k = str_(r[0]).toUpperCase(); if (k && inBom[k] && nmOf[k] && str_(vn[i][0]) !== nmOf[k]) { vn[i][0] = nmOf[k]; nmCh++; } });
  costRows.forEach(function (cr) {
    if (at[String(cr[1]).toUpperCase()] || !inBom[String(cr[1]).toUpperCase()]) return;
    var r0 = lr + add.length + 1, row = []; for (var k = 0; k < lc; k++) row.push('');
    if (cB >= 0) row[cB] = cr[0]; row[cCode] = cr[1]; if (cN >= 0) row[cN] = cr[2]; row[cM] = fM(r0); row[cP] = fP(r0); add.push(row);
  });
  if (n) { sh.getRange(2, cM + 1, n, 1).setValues(outM); sh.getRange(2, cP + 1, n, 1).setValues(outP); if (nmCh) sh.getRange(2, cN + 1, n, 1).setValues(vn); }
  // f628(담당자: 삭제된 품목이 왜 자꾸 BOM 시트로 나가냐): 예전엔 붙이기만 하고 지운 품목 줄은 안 지워, 원가 수식만 남은 채(0 · 빈칸) 계속 남았다.
  //   지우는 줄 = 품목 DB 에서 지운 코드 · 실행판 BOM 에도 없음 · 원가 칸이 실행판이 쓴 수식(= 실행판이 붙였던 줄). 손으로 넣은 줄(바코드 · 옛 코드 · 값만 있는 줄)은 그대로.
  var gone = [], liveC = RB_SHARE_LIVE;
  if (liveC && Object.keys(liveC).length > 100 && n) {
    codes.forEach(function (r, i) {
      var k = str_(r[0]).toUpperCase();
      if (!k || liveC[k] || inBom[k]) return;
      var f0 = String(fmM[i][0] || '');
      if (f0.indexOf('SUMIFS(') > -1 && f0.indexOf(RB_SHARE_BOM_TAB) > -1) gone.push(i + 2);
    });
    if (gone.length > 50) gone = [];      // 너무 많으면(품목 DB 를 잘못 읽은 경우 등) 지우지 않는다
    gone.slice().sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    if (gone.length) { lr -= gone.length; try { PropertiesService.getScriptProperties().setProperty('rb.shareGone', stamp + ' ' + gone.length + '줄 지움'); } catch (eG) { /* 넘어간다 */ } }
  }
  if (add.length) {
    if (gone.length) add.forEach(function (row, j) { var r0 = lr + j + 1; row[cM] = fM(r0); row[cP] = fP(r0); });      // 줄을 지워 붙일 자리가 올라갔다 — 수식의 행 번호도
    ensureRows_(sh, lr + add.length); sh.getRange(lr + 1, 1, add.length, lc).setValues(add);
  }
  var all = sh.getLastRow() - 1;
  if (all > 0) { sh.getRange(2, cM + 1, all, 1).setNumberFormat('#,##0'); sh.getRange(2, cP + 1, all, 1).setNumberFormat('#,##0'); }
  sh.getRange(1, (noteAt >= 0 ? noteAt : lc + 1) + 1).setValue('구매팀 실행판 자동 — 원가 VAT- · VAT+ = ' + RB_SHARE_BOM_TAB + ' 탭에서 그 품목코드 · 원가반영 Y 줄 소요원가 합계(수식 · VAT+ = ×1.1) · 실행판 BOM 에 없는 품목은 적힌 값 그대로 · BOM 갱신 ' + stamp);
}

/** 줄 색 — 품목이 바뀌는 곳(제품 · 세트 줄)이 한눈에 보이게 */
function shareColor_(sh, rows, W, noCostOf) {
  var lr = Math.max(sh.getLastRow(), rows.length + 1);
  if (lr > 1) sh.getRange(2, 1, lr - 1, W).setBackground(null).setFontWeight('normal').setFontColor(null).setBorder(false, false, false, false, false, false);
  if (!rows.length) return;
  var bg = [], fw = [], fc = [], fill = function (v) { var a = []; for (var k = 0; k < W; k++) a.push(v); return a; };
  rows.forEach(function (r) {
    var t = String(r[4]).replace(/^└ /, ''), isTop = /^(제품|세트|구성제품)$/.test(t), isSemi = t === '반제품', noCost = !!(noCostOf && noCostOf[bg.length]);
    var SC = { '세트': '#d9ead3', '제품': '#cfe2f3', '구성제품': '#e8f0fb', '반제품': '#fff2cc' };     // 세트 초록 · 제품 파랑 · 구성제품 연한 파랑 · 반제품 노랑
    bg.push(fill(SC[t] || null));
    fw.push(fill(isTop || isSemi ? 'bold' : 'normal'));
    fc.push(fill(noCost && !isTop ? '#999999' : null));
  });
  sh.getRange(2, 1, rows.length, W).setBackgrounds(bg).setFontWeights(fw).setFontColors(fc);
  // 품목이 바뀌는 줄 위에 굵은 선
  for (var i = 1; i < rows.length; i++) {
    if (rows[i][1] !== rows[i - 1][1]) sh.getRange(i + 2, 1, 1, W).setBorder(true, null, null, null, null, null, '#6d9eeb', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  }
}

/** 배포용 탭 주소(아직 안 썼으면 한 번 채운다) — 열 수 있는지는 BOM 파일 공유 설정이 정한다 */
function apiShareBomUrl() {
  requireEditor_();
  if (!PropertiesService.getScriptProperties().getProperty(RB_SHARE_PROP)) costTableRefresh_(true);
  var ss = shareSS_(), sh = ss.getSheetByName(RB_SHARE_BOM_TAB);
  return ss.getUrl() + (sh ? '#gid=' + sh.getSheetId() : '');
}

/**
 * 예전 '원가검색' 탭(손으로 쓰던 표 · 품목코드 칸에 바코드 · 옛 코드가 섞임)도 실행판 원가로 맞춘다(2026-10-21 담당자 요청 — 연동 안 돼 옛 원가가 남아 있었다).
 * 품목코드 칸 값 → 품목 DB(품목코드 · 바코드 · 구코드1 · 구코드2)로 실행판 품목코드를 찾고, 그 품목 원가가 있으면 원가 VAT- 칸만 바꾼다.
 * VAT+ 칸은 그대로(=E*1.1 수식) · 등급 · 비고 · 찾지 못한 줄은 손대지 않는다. 바뀐 칸 수를 돌려준다.
 */
function shareCostSearchOld_(ss, costRows, stamp) {
  var sh = ss.getSheetByName('원가검색');
  if (!sh || sh.getLastRow() < 3) return 0;
  var lc = sh.getLastColumn(), top = sh.getRange(1, 1, Math.min(3, sh.getLastRow()), lc).getValues(), hr = -1, head = null;
  top.forEach(function (r, i) { if (hr < 0 && r.map(function (x) { return str_(x); }).indexOf('원가 VAT-') > -1) { hr = i + 1; head = r.map(function (x) { return str_(x); }); } });
  if (hr < 0) return 0;
  var cCode = head.indexOf('품목코드'), cM = head.indexOf('원가 VAT-'), cP = head.indexOf('원가 VAT+');
  if (cCode < 0 || cM < 0) return 0;
  var key = function (v) { var t = str_(v).toUpperCase(); return /^\d+\.0$/.test(t) ? t.slice(0, -2) : t; };
  var cost = {}; costRows.forEach(function (cr) { cost[key(cr[1])] = cr[4]; });
  // 바코드 · 옛 코드 → 실행판 품목코드(품목 DB)
  var alias = {};
  try {
    var it = sheet_(RB_ITEM.TAB), iv = it ? it.getDataRange().getValues() : [], ih = (iv[0] || []).map(function (x) { return str_(x); });
    var ic = ih.indexOf('품목코드'), cols = ['바코드', '구코드1', '구코드2'].map(function (h) { return ih.indexOf(h); }).filter(function (c) { return c >= 0; });
    if (ic >= 0) iv.slice(1).forEach(function (r) { var code = key(r[ic]); if (!code) return; cols.forEach(function (c) { var k = key(r[c]); if (k && !alias[k]) alias[k] = code; }); });
  } catch (eA) { /* 품목코드 그대로만 */ }
  var n = sh.getLastRow() - hr, codes = sh.getRange(hr + 1, cCode + 1, n, 1).getValues(), vm = sh.getRange(hr + 1, cM + 1, n, 1).getValues();
  var fp = cP >= 0 ? sh.getRange(hr + 1, cP + 1, n, 1).getFormulas() : null, cells = {}, pcells = {}, ch = 0;
  codes.forEach(function (r, i) {
    var k = key(r[0]); if (!k) return;
    var code = cost[k] !== undefined ? k : alias[k];
    if (!code || cost[code] === undefined) return;
    var want = Number(cost[code]) || 0;
    if (!(want > 0)) return;                                // BOM 원가 0(원가 체크 줄 없음)은 손으로 넣은 원가를 지우지 않게 건너뛴다
    if (Math.round(Number(vm[i][0]) || 0) !== Math.round(want) || str_(vm[i][0]) === '') { cells[hr + 1 + i] = want; ch++; }
    if (fp && !fp[i][0]) pcells[hr + 1 + i] = '=' + colLetterRB_(cM + 1) + (hr + 1 + i) + '*1.1';          // VAT+ 가 값으로 적힌 줄은 수식으로
  });
  if (ch) setColCells_(sh, cM + 1, cells);
  if (fp && Object.keys(pcells).length) setColCells_(sh, cP + 1, pcells);
  var noteAt = -1, last = 0; head.forEach(function (h, i) { if (h.indexOf('구매팀 실행판') > -1) noteAt = i; else if (h) last = i + 1; });        // 안내 칸은 한 곳(돌 때마다 오른쪽으로 밀리지 않게)
  try { sh.getRange(hr, (noteAt >= 0 ? noteAt : Math.max(last, 8)) + 1).setValue('원가 VAT- = 구매팀 실행판 BOM 최종 차수 원가(품목코드 · 바코드로 찾은 줄만 · 등급 · 비고는 그대로) · 자동 · 갱신 ' + stamp); } catch (eN) { /* 넘어간다 */ }
  return ch;
}
