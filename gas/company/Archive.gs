/* ------------------------------------------------------------------
   기록 보관(2026-10-30 담당자) — 쌓이기만 하는 기록 탭이 실행판 파일을 무겁게 하지 않게.
   · 대상: 변경이력 · BOM변경이력 · 매입금액 스냅샷 로그. 최근 12개월은 실행판 파일에 그대로(분석 · BOM 되돌리기가 쓴다).
   · 12개월 지난 줄은 별도 파일 '실행판 기록 보관'(한 파일 · 탭 3개)의 같은 이름 탭 맨 아래로 옮긴다 — 달마다 탭을 새로 만들지 않는다.
   · 10분 작업(warmCaches)이 한 달에 한 번 돈다(배포판과 같은 코드일 때만). 한 번에 탭마다 5,000줄까지 · 옮긴 뒤 보관 파일 줄 수를 확인하고서 지운다.
   · 보관 파일 ID 는 스크립트 속성 rb.archiveId (없으면 처음 옮길 때 만든다). ?diag=archive 로 미리보기 · 바로 적용.
   ------------------------------------------------------------------ */
var RB_ARCH_PROP = 'rb.archiveId', RB_ARCH_MONTHS = 12, RB_ARCH_MAX = 5000;
function archTargets_() {
  return [
    { tab: RB.T_AUDIT, date: '시각' },
    { tab: RB_BOM_LOG, date: '일시' },
    { tab: typeof SNAPSHOT_LOG_SHEET_NAME !== 'undefined' ? SNAPSHOT_LOG_SHEET_NAME : '매입금액_스냅샷_로그', date: '스냅샷일자' }
  ];
}
/** 보관 파일(없으면 create=true 일 때 만든다) */
function archFile_(create) {
  var P = PropertiesService.getScriptProperties(), id = P.getProperty(RB_ARCH_PROP);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { if (!create) return null; } }
  if (!create) return null;
  var f = SpreadsheetApp.create('실행판 기록 보관 (' + ss_().getName() + ')');
  P.setProperty(RB_ARCH_PROP, f.getId());
  try { var first = f.getSheets()[0]; first.setName('안내'); first.getRange(1, 1, 3, 1).setValues([['실행판 기록 보관 — 실행판 파일의 기록 탭에서 12개월 지난 줄을 옮겨 둔 곳입니다(실행판이 자동으로 씁니다).'], ['원본: ' + ss_().getUrl()], ['고치지 마세요 — 조회용']]); } catch (e2) { /* 넘어간다 */ }
  return f;
}
function archCut_() { var d = new Date(); d.setMonth(d.getMonth() - RB_ARCH_MONTHS); d.setHours(0, 0, 0, 0); return d; }
function archDate_(v) {
  if (v instanceof Date) return v;
  var m = String(v == null ? '' : v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
/** 탭 위에서부터 이어지는 '기준일 전' 줄 수(기록은 시간순으로 붙으므로 맨 위가 가장 오래됨 — 중간에 새 줄이 끼면 거기서 멈춘다) */
function archPlan_(sh, dateHead, cut) {
  var lr = sh.getLastRow(); if (lr < 2) return { n: 0, col: -1 };
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return str_(h); }), c = head.indexOf(dateHead);
  if (c < 0) return { n: 0, col: -1, why: dateHead + ' 칸 없음' };
  var take = Math.min(lr - 1, RB_ARCH_MAX), v = sh.getRange(2, c + 1, take, 1).getValues(), n = 0;
  for (var i = 0; i < v.length; i++) { var d = archDate_(v[i][0]); if (!d || d >= cut) break; n++; }
  return { n: n, col: c, head: head };
}
/** 옮기기 — apply 없으면 미리보기 { 탭: 옮길 줄 수 } */
function archiveRun_(apply) {
  var ss = ss_(), cut = archCut_(), out = { 기준일: Utilities.formatDate(cut, tz_(), 'yyyy-MM-dd') + ' 전', 탭: {} };
  var lock = pdLock_();
  if (apply && !lock.tryLock(20000)) return { 오류: '다른 저장이 진행 중 — 다음에' };
  try {
    var arch = null;
    archTargets_().forEach(function (t) {
      var sh = ss.getSheetByName(t.tab); if (!sh) { out.탭[t.tab] = '탭 없음'; return; }
      var p = archPlan_(sh, t.date, cut);
      if (!apply || !p.n) { out.탭[t.tab] = p.why || (p.n + '줄'); return; }
      arch = arch || archFile_(true);
      var w = sh.getLastColumn(), rows = sh.getRange(2, 1, p.n, w).getValues();
      var ash = arch.getSheetByName(t.tab);
      if (!ash) { ash = arch.insertSheet(t.tab); ash.getRange(1, 1, 1, w).setValues([p.head.concat([]).slice(0, w)]).setFontWeight('bold'); ash.setFrozenRows(1); }
      var at = ash.getLastRow() + 1, need = at + rows.length - 1;
      if (ash.getMaxRows() < need) ash.insertRowsAfter(ash.getMaxRows(), need - ash.getMaxRows());
      if (ash.getMaxColumns() < w) ash.insertColumnsAfter(ash.getMaxColumns(), w - ash.getMaxColumns());
      ash.getRange(at, 1, rows.length, w).setValues(rows);
      SpreadsheetApp.flush();
      if (ash.getLastRow() < need) throw new Error(t.tab + ' 보관 파일에 다 들어가지 않아 원본은 그대로 둡니다');
      sh.deleteRows(2, p.n);                        // 보관 파일에 들어간 것을 확인한 뒤에만 지운다
      try { if (sh.getName() === RB_BOM_LOG) { bomLogGenBump_(); CacheService.getScriptCache().remove('bom4:loglast'); } } catch (eLg) { /* 넘어간다 */ }
      out.탭[t.tab] = p.n + '줄 옮김';
    });
    if (apply) {
      PropertiesService.getScriptProperties().setProperty('rb.archiveAt', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM'));
      var f = archFile_(false); if (f) out.보관파일 = f.getUrl();
      try { appendHist_([{ kind: '설정', item: '기록 보관', after: JSON.stringify(out.탭).slice(0, 300), where: '실행판 기록 보관' }], 'h'); } catch (eH) { /* 넘어간다 */ }
    }
  } finally { if (apply) lock.releaseLock(); }
  return out;
}
/** 10분 작업에서: 이번 달에 아직 안 했으면 한 번 */
function archiveMonthly_() {
  var P = PropertiesService.getScriptProperties(), ym = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
  if (P.getProperty('rb.archiveAt') === ym) return null;
  var h = Number(Utilities.formatDate(new Date(), tz_(), 'H'));
  if (h < 1 || h > 5) return null;                 // 새벽(1~5시)에만 — 일하는 시간에 줄을 지우지 않게
  return archiveRun_(true);
}
