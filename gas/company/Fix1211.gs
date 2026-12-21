/**
 * f725 1회(2026-12-11 담당자 "자재 코드 채번됐는데 아무 BOM 에도 안 쓰인 건 헷갈리니까 지금 다 지워"):
 *  실행판 채번(신규코드 발급 · BOM 채번 · 새 코드)으로 품목 DB 에 생겼는데 어느 BOM 에도 없고 발주 이력도 없는 자재코드 26개를 품목 DB 에서 지운다.
 *  12/11 시트로 뽑은 목록 — 지울 때 [품목 삭제](itemDeletePlan_)와 같은 검사를 다시 해서 그사이 BOM · 발주에 쓰였거나 출처가 채번이 아니면 건너뜀.
 *  옛 품목코드 파일로 들어온 코드(10/02 덮어쓰기 71개 — 쇼핑백 · 엽서 등 BOM 없이 쓰는 품목)는 대상 아님. 결과 속성 rb.fix1211a
 */
var RB_FIX1211A = ["MP0079CA3", "HP0071CA1", "HP0071OB1", "MP0129CA4", "HP0077PH1", "HP0065BO2", "HP0065PC2", "HP0080MS1", "MP0244UG1", "MP0244OB1", "MP0245OB1", "MP0178TB2", "MP0246CA1", "MP0246OB2", "HP0071SL1", "MP0245OB2", "MP0246OB3", "MP0246OB4", "MP0246OB5", "MP0246OB6", "MP0246DV1", "HP0070TB2", "HP0070CA2", "HP0023SL1", "HP0023IB1", "HP0023OB2"];
function fix1211a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1211a') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1211a', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  try { if (typeof pdxDrainIn_ === 'function') pdxDrainIn_(true); } catch (e1) { /* 아래 검사가 시트 기준 */ }
  try { if (typeof itemJobDrainIn_ === 'function') itemJobDrainIn_(); } catch (e2) { P.setProperty('rb.fix1211a', ''); return; }      // 남은 품목 등록 일이 지운 줄을 되살리지 않게 — 못 옮기면 다음 1분에
  try { if (typeof bomDbDrainIn_ === 'function' && typeof bomDbMig_ === 'function' && bomDbMig_()) bomDbDrainIn_(true); } catch (e3) { P.setProperty('rb.fix1211a', ''); return; }      // 방금 직접 저장한 BOM 줄도 시트에 먼저
  var lock = pdLock_();
  waitLock_(lock);
  var del = [], skip = [], rows = [], hist = [];
  try {
    var ish = sheet_(RB_ITEM.TAB), iv = ish.getRange(2, 1, Math.max(1, ish.getLastRow() - 1), 12).getValues();
    RB_FIX1211A.forEach(function (code) {
      var p;
      try { p = itemDeletePlan_(code); } catch (eP) { skip.push(code + ' 오류 ' + eP.message); return; }
      if (p.block) { skip.push(code + ' 막힘: ' + String(p.block).slice(0, 60)); return; }
      if (p.bomRows.length || p.del.length) { skip.push(code + ' BOM 줄 있음'); return; }
      if (!p.itemRows.length) { skip.push(code + ' 품목 DB 에 없음'); return; }
      var bad = p.itemRows.filter(function (r) { return /덮어쓰기/.test(str_(iv[r - 2] && iv[r - 2][11])); });
      if (bad.length) { skip.push(code + ' 출처가 채번 아님'); return; }
      rows = rows.concat(p.itemRows); del.push(code);
      hist.push({ kind: '품목 삭제', code: code, name: p.name, item: '품목 삭제', before: p.name, after: '삭제 — 품목 DB 1줄(채번만 되고 BOM 에 안 쓰인 자재코드 정리)', reason: '담당자 요청 12/11: 채번만 되고 어느 BOM 에도 안 쓰인 자재코드 정리', where: '보관 없음 · 번호는 다음 등록 때 다시 씀' });
    });
    if (rows.length) { deleteRowsDesc_(ish, rows); SpreadsheetApp.flush(); }
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); cacheDrop_(RB_II_REF);
  try { if (hist.length) appendHist_(hist); } catch (eH) { /* 이력은 넘어간다 */ }
  try { costTableMark_(); } catch (eC) { /* 넘어간다 */ }
  P.setProperty('rb.fix1211a', 'done ' + new Date().toISOString() + ' 지움 ' + del.length + ' [' + del.join(' ') + '] 건너뜀 ' + skip.length + ' ' + JSON.stringify(skip).slice(0, 2500));
}
