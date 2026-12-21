/**
 * f778 1회(2026-12-16 담당자 "이 품목코드 잘못됐다 · H0002AA1 로 수정해"): 히디프 트라이얼키트 ver.2 2차(HD457352차 · 2025-03-19 · 한국콜마 · 종결)가
 *  10/01 옛 발주현황 시트를 옮길 때 품목코드 H0020AA1(로얄 판테놀 세럼 80ml)로 들어왔다 — 옛 시트 품의번호 칸부터 'HD45735H0020AA12차'.
 *  트라이얼키트 ver.2 = 지금 H0002AA1(히디프 민감성 7일 체감키트 · 3차부터 같은 코드). 종결 건이라 이 한 번만 잠금을 풀고 품목코드만 바꾼다(이력 남김).
 *  그사이 사람이 다른 코드로 바꿨으면 건드리지 않음. 결과 속성 rb.fix1216a
 */
function fix1216a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1216a') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1216a', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var id = 'hd457352차|h0020aa1', row = null;
  readStatusBase_(readConfig_()).rows.forEach(function (r) { if (r && str_(r.id) === id) row = r; });
  if (!row) { P.setProperty('rb.fix1216a', 'no row ' + new Date().toISOString()); return; }
  if (str_(row.code).toUpperCase() !== 'H0020AA1') { P.setProperty('rb.fix1216a', 'skip 지금 ' + str_(row.code) + ' ' + new Date().toISOString()); return; }
  RB_LOCK_OFF = true;
  try {
    apiEditOrder(Number(row.statusRow) || 0, { id: id, doc: str_(row.doc), code: str_(row.code), batch: str_(row.batch), name: str_(row.name) }, { code: 'H0002AA1' });
  } finally { RB_LOCK_OFF = false; }
  P.setProperty('rb.fix1216a', 'done H0020AA1 → H0002AA1 ' + new Date().toISOString());
}
