/**
 * f893(2026-12-30 담당자): 평일 오후 5시 '오늘 입고 — ERP 입력' 알림 팝업(모든 사용자)
 *  · 입고예정이 오늘인 건은 빼고, 지급 줄(AP 줄)에 오늘 날짜로 '입고' 등록된 줄만 — 종결된 발주도 오늘 입고 줄이 있으면 그 줄만
 *  · [입고 등록]: 진행 중 발주를 찾아 골라 그 발주의 지급 줄에 입고를 반영(화면이 발주 상세 · 지급 줄로 데려간다)
 */
function apiTodayInbound(day) {
  var tz = tz_(), today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  day = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day) : today;
  var lines = readLinesAll_().rows.map(rowToLine_).filter(function (l) { return l.kind === '입고' && l.date === day; });
  var P = wkTab_(RB.STATUS_TAB), pi = P.i, byId = {}, open = [];
  var g = function (r, h) { return pi[h] == null ? '' : r[pi[h]]; };
  P.rows.forEach(function (r) {
    var id = str_(g(r, '실행판ID')); if (!id || !str_(g(r, '품목명'))) return;
    var st = str_(g(r, '진행상태')), o = { id: id, doc: str_(g(r, '품의번호')), vendor: str_(g(r, '업체명')), code: str_(g(r, '품목코드')), name: str_(g(r, '품목명')),
      rev: str_(g(r, '발주차수')), who: str_(g(r, '구매담당자')), st: st, qty: num_(g(r, '발주수량')), remain: num_(g(r, '발주잔량')), cat: str_(g(r, '구분')) };
    byId[id.toLowerCase()] = o;
    if (!/종결|취소/.test(st) && o.remain > 0) open.push(o);
  });
  var rows = lines.map(function (l) {
    var p = byId[str_(l.id).toLowerCase()] || { id: l.id, doc: '', vendor: '', code: '', name: '(발주 DB 에 없음)', rev: '', who: '', st: '', remain: '' };
    return { id: p.id, doc: p.doc, vendor: p.vendor, code: p.code, name: p.name, rev: p.rev, who: p.who, st: p.st, cat: p.cat || '', remain: p.remain,
      qty: l.qty, amt: l.amt, memo: l.memo, ch: l.ch, lineId: l.lineId };
  }).sort(function (a, b) { return (a.vendor + a.name < b.vendor + b.name) ? -1 : 1; });
  open.sort(function (a, b) { return (a.vendor + a.name < b.vendor + b.name) ? -1 : 1; });
  return { day: day, at: Utilities.formatDate(new Date(), tz, 'HH:mm'), rows: rows, open: open };
}
