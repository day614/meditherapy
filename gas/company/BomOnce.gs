/**
 * f898(담당자 2026-12-31): 통화 '위안'(중국) 자재 중 배송비/기타가 빈칸(또는 0)인 지금 쓰는 줄(종료 없음)에 배송비 50원 — 한 번만.
 * 화면 [이대로 정정]과 같은 길(apiBomFixMany · BOM변경이력 '정정' · 되돌리기 가능). 품목마다 따로 저장 · 시간이 모자라면 다음 호출에서 이어서.
 * 관리자(day) 화면이 열릴 때 부른다 — 끝나면 스크립트 속성 fix.cny50 에 결과를 남기고 다시는 안 한다.
 */
var RB_CNY50_KEY = 'fix.cny50';
function apiCny50Once() {
  if (String(me_() || '').toLowerCase() !== 'day@meditherapy.co.kr') return null;
  var P = PropertiesService.getScriptProperties(), st = {};
  try { st = JSON.parse(P.getProperty(RB_CNY50_KEY) || '{}') || {}; } catch (e0) { st = {}; }
  if (st.end) return { end: st.end, ok: st.ok || 0, rows: st.rows || 0, fail: st.fail || [], again: true };
  if (st.at && Date.now() - st.at < 6 * 60 * 1000) return { busy: 1 };      // 다른 창이 하는 중
  st.at = Date.now(); st.ok = st.ok || 0; st.rows = st.rows || 0; st.fail = st.fail || []; st.done = st.done || [];
  P.setProperty(RB_CNY50_KEY, JSON.stringify(st));
  var t0 = Date.now();
  var sh = bomSheet_(), C = bomCols_(sh), V = sh.getDataRange().getValues(), F = sh.getRange(1, C.ship + 1, V.length, 1).getFormulas();
  var by = {}, order = [];
  for (var i = 2; i < V.length; i++) {
    var x = V[i];
    if (str_(x[C.cur]) !== '위안' || str_(x[C.end]) || F[i][0] || !str_(x[C.code]) || !str_(x[C.product])) continue;
    if (!(str_(x[C.ship]) === '' || num_(x[C.ship]) === 0)) continue;
    var p = str_(x[C.product]).toUpperCase();
    if (st.done.indexOf(p) > -1) continue;
    if (!by[p]) { by[p] = []; order.push(p); }
    by[p].push({ row: i + 1, code: str_(x[C.code]), start: str_(x[C.start]), end: '', id: C.id >= 0 ? str_(x[C.id]) : '', fields: { ship: 50 }, prev: { ship: x[C.ship] === 0 ? 0 : '' } });
  }
  var left = 0;
  order.forEach(function (p) {
    if (Date.now() - t0 > 270 * 1000) { left++; return; }
    try { apiBomFixMany(p, by[p], '중국(위안) 자재 배송비 빈칸 → 50원 일괄(f898)', false); st.ok++; st.rows += by[p].length; }
    catch (e) { st.fail.push(p + ': ' + String((e && e.message) || e).slice(0, 120)); }
    st.done.push(p);
    P.setProperty(RB_CNY50_KEY, JSON.stringify(st));
  });
  st.at = 0;
  if (!left) st.end = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  P.setProperty(RB_CNY50_KEY, JSON.stringify(st));
  return { end: st.end || '', ok: st.ok, rows: st.rows, fail: st.fail, left: left };
}
