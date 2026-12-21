/** f798 1회 진단(2026-12-17 담당자 '일일보고 입고 안 잡힘'): 오늘 보고 계산의 2-3 입고 표 · 지난 보고 시각 · 지급 줄 입고(12/14~)를 숨김 탭 _실행판_진단 에. 속성 rb.dbg1217a */
function dbg1217a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.dbg1217a')) return;
  P.setProperty('rb.dbg1217a', 'start ' + new Date().toISOString());
  var out = { at: new Date().toISOString() }, today = dailyToday_();
  try { var now = Date.now(); out.since = dailySince_(today, now); out.sinceTxt = out.since ? new Date(out.since).toISOString() : null; } catch (e1) { out.sinceErr = e1.message; }
  try {
    var Y = wkTab_(RB_LINE.TAB), yi = Y.i; out.yi = yi;
    out.pay = Y.rows.filter(function (r) { var t = wkDay_(r[yi['입고일']]); return str_(r[yi['종류']]) === '입고' && t && t >= new Date(2026, 11, 14); })
      .map(function (r) { return [str_(r[yi['실행판ID']]), String(r[yi['입고일']]), String(wkDay_(r[yi['입고일']])), String(r[yi['수정시각']]), String(wkTs_(r[yi['수정시각']]))]; });
  } catch (e2) { out.payErr = e2.message; }
  try {
    var rep = dailyCompute_(today);
    out.p7 = (rep.poS || []).filter(function (S) { return /^p7/.test(String(S.id)); }).map(function (S) { return { id: S.id, t: S.t, rows: (S.rows || []).map(function (x) { return x.c; }) }; });
    out.secs = (rep.poS || []).map(function (S) { return S.id + ':' + (S.rows || []).length; });
    out.from = rep.from; out.asOf = rep.asOf;
  } catch (e3) { out.repErr = e3.message + ' ' + (e3.stack || '').slice(0, 500); }
  var ss = ss_(), sh = ss.getSheetByName('_실행판_진단') || ss.insertSheet('_실행판_진단'); try { sh.hideSheet(); } catch (eH) { /* 넘어간다 */ }
  var js = JSON.stringify(out), parts = []; for (var i = 0; i < js.length; i += 45000) parts.push([js.substr(i, 45000)]);
  sh.clear(); sh.getRange(1, 1, parts.length, 1).setValues(parts);
  P.setProperty('rb.dbg1217a', 'done ' + new Date().toISOString());
}
