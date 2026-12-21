/**
 * f795 1회(2026-12-17 담당자 "캡은 파일에 단가가 없는데 왜 금액이"): 웰코스 재고파일(웰코스 춘천공장)의 펌프(B3102031)+오버캡(B4103367)은
 *  단가 칸이 합친 칸(350 하나)인데, f794 전에는 엑셀 라이브러리가 아래 줄(오버캡)에도 350 을 줘서 재고금액 3,500,000 이 두 번 잡혔다.
 *  그 묶음(제조사 · 보관처)을 지금 시트 값 그대로 다시 올리되 오버캡 단가만 비운다(매칭 · 수량 · 기준일 그대로). 오버캡 단가가 이미 비었거나
 *  펌프와 단가가 다르면(그사이 다시 올림) 건드리지 않음. 결과 속성 rb.fix1217a
 */
function fix1217a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1217a') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1217a', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var d = mstRead_(), mk = '웰코스', loc = '웰코스 춘천공장';
  var rows = d.rows.filter(function (o) { return mstK_(o.mk) === mstK_(mk) && String(o.loc).trim() === loc; });
  var cap = rows.filter(function (o) { return String(o.mc).trim() === 'B4103367'; })[0], pump = rows.filter(function (o) { return String(o.mc).trim() === 'B3102031'; })[0];
  if (!cap || !pump) { P.setProperty('rb.fix1217a', 'no row ' + rows.length + ' ' + new Date().toISOString()); return; }
  if (cap.price === '' || String(cap.price) !== String(pump.price)) { P.setProperty('rb.fix1217a', 'skip 오버캡 단가 ' + cap.price + ' / 펌프 ' + pump.price + ' ' + new Date().toISOString()); return; }
  var up = rows.map(function (o) {
    return { mc: o.mc, code: o.code, qty: o.qty, buy: o.buy, vendor: o.vendor, price: o === cap ? '' : o.price, inAt: o.inAt, plan: o.plan, mname: o.mname };
  });
  apiMstUpload({ mk: mk, loc: loc, base: rows[0].base, rows: up, maps: [] });
  P.setProperty('rb.fix1217a', 'done ' + up.length + '줄 · 오버캡 단가 ' + cap.price + ' → 빈칸 ' + new Date().toISOString());
}
