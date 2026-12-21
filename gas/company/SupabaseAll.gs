/* ------------------------------------------------------------------
   Supabase 전체 사본(2026-11-02 f95): 실행판 시트의 모든 탭을 빠짐없이 Supabase 표 sheet_rows 로 옮긴다(탭 · 행 · 칸 값 그대로).
   원본은 아직 구글 시트 — 10분마다 다시 맞춘다. [설정] → [Supabase] [전체 올리기]가 탭마다 '시트 줄 수 = Supabase 줄 수'를 보여 준다.
   표(Supabase SQL — 한 번):
     create table if not exists sheet_rows (tab text not null, row int not null, cells jsonb not null, synced_at timestamptz not null default now(), primary key (tab, row));
     alter table sheet_rows enable row level security;
   ------------------------------------------------------------------ */
function sbCell_(v) { if (v instanceof Date) return v.toISOString(); if (v === '' || v === null || v === undefined) return null; return v; }
/** 한 탭 → sheet_rows (빈 줄은 뺀다). 돌려줌 { tab, sheet, sb } */
function sbSyncTab_(sh, now) {
  if (typeof RB_NOTE_TAB !== 'undefined' && sh.getName() === RB_NOTE_TAB) return { tab: RB_NOTE_TAB, sheet: 0 };      // f315: 메모는 계정마다 비공개(rb_note) — 옛 메모 탭은 사본에 올리지 않는다
  // 지급 탭 + 지급 줄 가상 저장이 켜져 있으면: 잠금 안에서 시트 맞추기부터 한 뒤 올린다(LinesShim.js — 옛 시트 값으로 Supabase 를 덮지 않게)
  if (sh.getName() === RB_LINE.TAB && linesSbFirstOn_()) { var mL = linesSbFullSync_(); return { tab: RB_LINE.TAB, sheet: Number(String(mL).replace(/^지급 탭 (\d+)행.*$/, '$1')) || mL }; }
  if (sh.getName() === RB_LINE.TAB && linesRepKeys_().length) linesRepEnsure_();     // 꺼진 뒤 남은 맞추기
  // 샘플 탭도 같다(SampleShim.js — 샘플 가상 저장)
  if (sh.getName() === RB.SAMPLE_TAB && sampleSbFirstOn_()) { var mS = sampleSbFullSync_(); return { tab: RB.SAMPLE_TAB, sheet: Number(String(mS).replace(/^샘플 탭 (\d+)행.*$/, '$1')) || mS }; }
  if (sh.getName() === RB.SAMPLE_TAB && sampleRepKeys_().length) sampleRepEnsure_();
  // 마감 탭도 같다(CloseShim.js — 마감 가상 저장)
  if (sh.getName() === RB_CLOSE_TAB && closeSbFirstOn_()) { var mC = closeSbFullSync_(); return { tab: RB_CLOSE_TAB, sheet: Number(String(mC).replace(/^마감 탭 (\d+)행.*$/, '$1')) || mC }; }
  if (sh.getName() === RB_CLOSE_TAB && closeRepKeys_().length) closeRepEnsure_();
  // 이슈 · 품질 · 품목 링크 탭도 같다(TabShim.js)
  var tvR = tvSbSyncTab_(sh); if (tvR) return tvR;
  var name = sh.getName(), lr = sh.getLastRow(), lc = sh.getLastColumn(), rows = [];
  if (lr && lc) {
    sh.getRange(1, 1, lr, lc).getValues().forEach(function (r, i) {
      if (!r.some(function (x) { return x !== '' && x !== null; })) return;
      rows.push({ tab: name, row: i + 1, cells: r.map(sbCell_), synced_at: now });
    });
  }
  for (var i = 0; i < rows.length; i += 500) sbFetch_('post', '/rest/v1/sheet_rows', rows.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
  sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(name) + '&synced_at=lt.' + encodeURIComponent(now), undefined, { Prefer: 'return=minimal' });
  return { tab: name, sheet: rows.length };
}
/** 모든 탭(실행판 시트) — 시간이 모자라면 다음 번에 이어서(속성 rb.sbAllNext) */
function sbSyncAll_(budgetMs) {
  var t0 = Date.now(), now = new Date().toISOString(), out = [];
  var sheets = ss_().getSheets(), P = PropertiesService.getScriptProperties(), start = Number(P.getProperty('rb.sbAllNext') || 0) || 0;
  if (start >= sheets.length) start = 0;
  for (var i = start; i < sheets.length; i++) {
    if (Date.now() - t0 > (budgetMs || 240000)) { P.setProperty('rb.sbAllNext', String(i)); return { done: false, out: out }; }
    try { out.push(sbSyncTab_(sheets[i], now)); } catch (e) { out.push({ tab: sheets[i].getName(), err: String(e.message).slice(0, 200) }); }
  }
  P.setProperty('rb.sbAllNext', '0');
  P.setProperty('rb.sbAllLast', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' 탭 ' + out.length + '개');
  return { done: true, out: out };
}
/** 화면 [전체 올리기] — 모든 탭을 올리고, 탭마다 Supabase 줄 수를 다시 세어 비교 */
function apiSbSyncAll() {
  requireAdmin_();
  PropertiesService.getScriptProperties().setProperty('rb.sbAllNext', '0');
  var r = sbSyncAll_(300000), lines = [];
  r.out.forEach(function (x) {
    if (x.err) { lines.push('✗ ' + x.tab + ': ' + x.err); return; }
    var cnt = sbCountTab_(x.tab);
    lines.push((String(cnt) === String(x.sheet) ? '✓ ' : '✗ ') + x.tab + ' 시트 ' + x.sheet + '줄 · Supabase ' + cnt + '줄');
  });
  return { done: r.done, lines: lines };
}

/** Supabase sheet_rows 에서 한 탭 줄 수(GET + Prefer: count=exact → Content-Range "0-0/N") */
function sbCountTab_(tab) {
  try {
    var res = rbUf_(sbUrl_() + '/rest/v1/sheet_rows?select=row&tab=eq.' + encodeURIComponent(tab) + '&limit=1',
      { method: 'get', headers: { apikey: sbKey_(), Authorization: 'Bearer ' + sbKey_(), Prefer: 'count=exact' }, muteHttpExceptions: true });
    var h = res.getAllHeaders() || {}, cr = '';
    Object.keys(h).forEach(function (k) { if (k.toLowerCase() === 'content-range') cr = String(h[k]); });
    var n = cr.split('/')[1];
    return n && n !== '*' ? n : '?(' + res.getResponseCode() + ')';
  } catch (e) { return '?(' + String(e.message).slice(0, 60) + ')'; }
}
/** 화면 [줄 수 확인] — 다시 올리지 않고 탭마다 시트 줄 수와 Supabase 줄 수만 비교 */
function apiSbCountAll() {
  requireAdmin_();
  var lines = [], okN = 0, all = 0;
  ss_().getSheets().forEach(function (sh) {
    var lr = sh.getLastRow(), lc = sh.getLastColumn(), n = 0;
    if (lr && lc) sh.getRange(1, 1, lr, lc).getValues().forEach(function (r) { if (r.some(function (x) { return x !== '' && x !== null; })) n++; });
    var c = sbCountTab_(sh.getName()); all++;
    if (String(c) === String(n)) okN++;
    lines.push((String(c) === String(n) ? '✓ ' : '✗ ') + sh.getName() + ' 시트 ' + n + '줄 · Supabase ' + c + '줄');
  });
  return { done: true, lines: ['탭 ' + all + '개 중 ' + okN + '개 일치'].concat(lines) };
}

/** 화면: BOM 저장을 Supabase 먼저로 켜기 · 끄기(f97). 끄면 1분 작업이 남은 시트 맞추기를 끝낸다 */
function apiSbBomFirst(on) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties();
  if (on) P.setProperty('SB_BOM_FIRST', '1'); else P.deleteProperty('SB_BOM_FIRST');
  var msg = '';
  if (on) { try { msg = sbSyncBom_(); } catch (e) { msg = '수식 올리기 실패(10분 작업이 다시): ' + e.message; } }      // 켜면 바로 수식(fml)까지 올린다(f101 — [BOM 올리기]를 따로 누르지 않게)
  var st = apiSbStatus(); st.msg = msg; return st;
}
