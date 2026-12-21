/**
 * f756 1회(2026-12-15 담당자 "BOM 에 사급으로 걸린 건 중국 튜브이고 이건 아이팩 튜브 · 턴키"):
 *  코스맥스 재고파일 7MTR000011600(튜브+캡 · 매입처 (주)아이팩)이 업로드 때 HP0053TB2(중국 · 사급 · 3차부터)로 매칭됐다 — 두 코드 품목명이 같아서.
 *  아이팩 튜브는 HP0053TB1(1~2차 턴키) → 매칭 DB · 재고 줄을 TB1 로. 그사이 사람이 다른 코드로 바꿨으면 건드리지 않음. 결과 속성 rb.fix1215a
 */
function fix1215a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1215a') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1215a', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var d = mstRead_(), cur = '';
  d.maps.forEach(function (m) { if (mstK_(m.mk) === mstK_('코스맥스') && String(m.mc).trim() === '7MTR000011600') cur = m.code; });
  if (cur !== 'HP0053TB2') { P.setProperty('rb.fix1215a', 'skip 지금 ' + (cur || '없음') + ' ' + new Date().toISOString()); return; }
  apiMstMap({ mk: '코스맥스', mc: '7MTR000011600', code: 'HP0053TB1' });
  P.setProperty('rb.fix1215a', 'ok TB2→TB1 ' + new Date().toISOString());
}
/** f758 1회(담당자 "2차 발주건에 쓰는 턴키 자재 — 단상자 · 아웃박스와 같은 발주건"): 코스맥스 HP0053TB1 재고에 H0053AA1 2차 발주(hdrun-20261231-01|h0053aa1)를 건다. 이미 걸린 발주가 있으면 건드리지 않음. 결과 rb.fix1215b */
function fix1215b_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1215b') || !deployedBuildOk_()) return;
  if (!/^ok/.test(P.getProperty('rb.fix1215a') || '') && !/^skip/.test(P.getProperty('rb.fix1215a') || '')) return;
  P.setProperty('rb.fix1215b', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var cur = (mstLinks_() || []).filter(function (x) { return mstK_(x.mk) === mstK_('코스맥스') && String(x.code).toUpperCase() === 'HP0053TB1'; });
  if (cur.length) { P.setProperty('rb.fix1215b', 'skip 이미 ' + cur.length + '건 ' + new Date().toISOString()); return; }
  apiMstLinkSave({ mk: '코스맥스', code: 'HP0053TB1', ids: ['hdrun-20261231-01|h0053aa1'] });
  P.setProperty('rb.fix1215b', 'ok ' + new Date().toISOString());
}
/**
 * f772 1회(담당자 "이 품목 발주는 2차까지밖에 못 가는데 왜 22차 · 25차"): M0208AA1(2P번들 · 발주 1차뿐) BOM 의 공용 자재 5줄과
 *  M0210AA1 유저가이드 1줄이 처음 BOM 옮길 때 M0082AA5 BOM 의 초도(22차 · 25차)를 그대로 달고 들어왔다 → 초도 1차로 정정(apiBomFixMany · 이력 남김).
 *  그 품목 발주 최대 차수보다 초도가 큰 줄만 · 그사이 사람이 고쳤으면 건너뜀. 결과 rb.fix1215c
 */
function fix1215c_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1215c') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1215c', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var want = { M0208AA1: ['MP0082BO3', 'MP0082PC3', 'MP0082BL6', 'MP0082CA6', 'MP0082UG2'], M0210AA1: ['MP0082UG2'] }, out = [];
  Object.keys(want).forEach(function (p) {
    try { CacheService.getScriptCache().remove('bom4:p:' + p); } catch (eC) { /* 넘어간다 */ }
    var rows = bomRowsOf_(p).filter(function (r) { return want[p].indexOf(String(r.code).toUpperCase()) >= 0 && bomRnum_(r.start) > 2; });
    if (!rows.length) { out.push(p + ' 0'); return; }
    var items = rows.map(function (r) { return { row: r.row, code: r.code, start: r.start, end: r.end, id: r.id, fields: { start: '1차' }, prev: { start: r.start } }; });
    try { var res = apiBomFixMany(p, items, '초도 바로잡기 — 처음 BOM 옮길 때 M0082AA5 의 차수(22·25차)가 들어옴 · 이 품목 발주는 1차부터'); out.push(p + ' ' + ((res && res.fixed) || items.length)); }
    catch (e) { out.push(p + ' err ' + String((e && e.message) || e).slice(0, 150)); }
  });
  P.setProperty('rb.fix1215c', 'ok ' + out.join(' / ') + ' ' + new Date().toISOString());
}
