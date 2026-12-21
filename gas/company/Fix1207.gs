/**
 * f651 1회(2026-12-07 담당자: "없어진 품의 번호 다시 넣어"): M0207AA2 1차(RB261110-E1817E · B2B) — 11/17 새 품목코드(M0207AA1 → AA2) 발주 따라가기의
 * 자동 기안 원복이 지운 품의번호 MTB2B-20270215-01 을 되살린다. 결재문서번호(지금 2965) · 진행상태(승인)는 그대로. 결과 속성 rb.fix1207Doc
 */
function fix1207Doc_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1207Doc') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1207Doc', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var id = 'RB261110-E1817E', doc = 'MTB2B-20270215-01';
  var row = null;
  readStatusBase_(readConfig_()).rows.forEach(function (r) { if (r && str_(r.id) === id) row = r; });
  if (!row) { P.setProperty('rb.fix1207Doc', 'no row ' + new Date().toISOString()); return; }
  if (str_(row.doc)) { P.setProperty('rb.fix1207Doc', 'already ' + str_(row.doc) + ' ' + new Date().toISOString()); return; }
  var res = apiBulkDoc([{ statusRow: Number(row.statusRow) || 0, expect: { id: id, doc: '', code: str_(row.code), batch: str_(row.batch), name: str_(row.name) } }], doc, false, '2026-11-11');      // 상신일은 원래대로(11/11 — 진행 기록에 남아 있음)
  P.setProperty('rb.fix1207Doc', 'done ' + new Date().toISOString() + ' n=' + (res && res.n) + ' ' + JSON.stringify((res && res.skipped) || []).slice(0, 300));
}

/**
 * f652 1회(2026-12-07 담당자: "결재번호 품의번호 다 되돌려"): 11/17 자동 기안 원복 전 그대로 — 변경 이력에서 확인한 값.
 *  B2B 1차 RB261110-E1817E: 품의번호 MTB2B-20270215-01 · 결재문서번호 2963 · 진행상태 발주(원복 전 값)
 *  D2C 2차 RB261110-972C3F: 결재문서번호 2965(11/23 2963 으로 바뀜). 품의번호 MTD2C-20270115-01 은 그대로.
 * 결과 속성 rb.fix1207b
 */
function fix1207b_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1207b') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1207b', 'start ' + new Date().toISOString());
  P.setProperty('rb.fix1207Doc', 'skip(f652 가 함께) ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var E = 'RB261110-E1817E', D = 'RB261110-972C3F', log = [];
  var rows = function () { var m = {}; readStatusBase_(readConfig_()).rows.forEach(function (r) { if (r && (str_(r.id) === E || str_(r.id) === D)) m[str_(r.id)] = r; }); return m; };
  var ex = function (r) { return { id: str_(r.id), doc: str_(r.doc), code: str_(r.code), batch: str_(r.batch), name: str_(r.name) }; };
  var m = rows();
  if (!m[E] || !m[D]) { P.setProperty('rb.fix1207b', 'no row ' + new Date().toISOString()); return; }
  if (!str_(m[E].doc)) {
    var r1 = apiBulkDoc([{ statusRow: Number(m[E].statusRow) || 0, expect: ex(m[E]) }], 'MTB2B-20270215-01', false, '2026-11-11');
    log.push('doc n=' + (r1 && r1.n) + ' ' + JSON.stringify((r1 && r1.skipped) || []));
    m = rows();
  } else log.push('doc already ' + str_(m[E].doc));
  var r2 = apiBulkApprovalNo([
    { statusRow: Number(m[E].statusRow) || 0, expect: ex(m[E]), approvalNo: '주식회사 메디테라피-2026-2963' },
    { statusRow: Number(m[D].statusRow) || 0, expect: ex(m[D]), approvalNo: '주식회사 메디테라피-2026-2965' }]);
  log.push('appr n=' + (r2 && r2.n) + ' fails=' + JSON.stringify((r2 && r2.fails) || []));
  m = rows();
  if (['계획', '상신', '승인'].indexOf(str_(m[E].state)) > -1) {
    try { apiSetState(Number(m[E].statusRow) || 0, ex(m[E]), '발주'); log.push('state ' + str_(m[E].state) + ' → 발주'); } catch (eS) { log.push('state 실패 ' + eS.message); }
  } else log.push('state 그대로 ' + str_(m[E].state));
  P.setProperty('rb.fix1207b', 'done ' + new Date().toISOString() + ' ' + log.join(' | ').slice(0, 800));
}

/**
 * f653 1회(2026-12-07 담당자 "안됐는대?" — M0246AA1 1차 RB261204-2A7387 '결재 2026-2740 · 품의번호 없음'):
 *  12/04 새로 등록한 다원전자 디바이스 발주에 결재문서번호 2740 만 들어가고 품의번호는 처음부터 없었다.
 *  같은 결재 2740 의 품의번호는 MTB2B-20270131-03(원래 M0246AA1 세트 RB261028-E1D287 · 11/03 상신) — 그 품의번호를 넣는다(상신일 11/03).
 * 결과 속성 rb.fix1207c
 */
function fix1207c_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1207c') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1207c', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var id = 'RB261204-2A7387', doc = 'MTB2B-20270131-03', row = null;
  readStatusBase_(readConfig_()).rows.forEach(function (r) { if (r && str_(r.id) === id) row = r; });
  if (!row) { P.setProperty('rb.fix1207c', 'no row ' + new Date().toISOString()); return; }
  if (str_(row.doc)) { P.setProperty('rb.fix1207c', 'already ' + str_(row.doc) + ' ' + new Date().toISOString()); return; }
  var res = apiBulkDoc([{ statusRow: Number(row.statusRow) || 0, expect: { id: id, doc: '', code: str_(row.code), batch: str_(row.batch), name: str_(row.name) } }], doc, false, '2026-11-03');
  P.setProperty('rb.fix1207c', 'done ' + new Date().toISOString() + ' n=' + (res && res.n) + ' ' + JSON.stringify((res && res.skipped) || []).slice(0, 300));
}

/**
 * f656 1회(2026-12-07 담당자 "BOM 에서 품목명 바꿨는데 발주 수정에는 옛 이름"): HP0085TB1 1차(RB261207-39E9E5 · 12:40 등록)는
 * BOM 품목명 변경(12:43) 전에 BOM 의 옛 이름으로 들어갔다. 품목 DB 이름(히디프 아우라 안티에이징 퍼밍 크림 80ml 튜브+캡)으로 맞춘다. 결과 속성 rb.fix1207d
 */
function fix1207d_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1207d') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1207d', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var id = 'RB261207-39E9E5', row = null, nm = '';
  readStatusBase_(readConfig_()).rows.forEach(function (r) { if (r && str_(r.id) === id) row = r; });
  readItems_().forEach(function (it) { if (itemCodeKey_(it.code) === 'HP0085TB1') nm = str_(it.name).trim(); });
  if (!row || !nm) { P.setProperty('rb.fix1207d', 'no row/name ' + new Date().toISOString()); return; }
  if (str_(row.name).trim() === nm) { P.setProperty('rb.fix1207d', 'already ' + new Date().toISOString()); return; }
  apiEditOrder(Number(row.statusRow) || 0, { id: id, doc: str_(row.doc), code: str_(row.code), batch: str_(row.batch), name: str_(row.name) }, { name: nm });
  P.setProperty('rb.fix1207d', 'done ' + new Date().toISOString() + ' ' + str_(row.name) + ' → ' + nm);
}

/**
 * f659 1회(2026-12-07 담당자 "M0247AA2 는 지워야지"): BOM 파일 원가검색_자동 탭의 M0247AA2 줄(…세트 ver.2 · 5,844 손 입력 값) —
 * ver.2 는 지금 M0246AA2 로 옮겨 겹치는 옛 줄. 그 품목코드 줄만 지운다(품목 DB · 실행판 BOM 에 있으면 안 지움). 결과 속성 rb.fix1207e
 */
function fix1207e_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1207e')) return;
  P.setProperty('rb.fix1207e', 'start ' + new Date().toISOString());
  var code = 'M0247AA2';
  var inDb = false; try { readItems_().forEach(function (it) { if (itemCodeKey_(it.code) === code) inDb = true; }); } catch (eI) { /* 넘어간다 */ }
  var inBom = false; try { bomIndex_().forEach(function (it) { if (str_(it.code).toUpperCase() === code) inBom = true; }); } catch (eB) { /* 넘어간다 */ }
  if (inDb || inBom) { P.setProperty('rb.fix1207e', 'skip — 품목 DB ' + inDb + ' · BOM ' + inBom + ' ' + new Date().toISOString()); return; }
  var sh = SpreadsheetApp.openById(RB.BOM_SS_ID).getSheetByName(RB_SHARE_COST_TAB);
  if (!sh || sh.getLastRow() < 2) { P.setProperty('rb.fix1207e', 'no tab ' + new Date().toISOString()); return; }
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return str_(x); }), cc = head.indexOf('품목코드');
  if (cc < 0) { P.setProperty('rb.fix1207e', 'no col ' + new Date().toISOString()); return; }
  var v = sh.getRange(2, cc + 1, sh.getLastRow() - 1, 1).getValues(), del = [];
  v.forEach(function (r, i) { if (str_(r[0]).toUpperCase() === code) del.push(i + 2); });
  del.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  P.setProperty('rb.fix1207e', 'done ' + new Date().toISOString() + ' ' + del.length + '줄 지움(' + del.join(',') + ')');
}
