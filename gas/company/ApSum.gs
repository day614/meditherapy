/**
 * f720(2026-12-10 담당자): 분석 — AP 지급월 × 채널 매입금액 요약.
 * AP 탭(지급 줄 → AP 로 만든 시트)을 매입금액 스냅샷(snapshotApPaymentSummary)과 같은 규칙으로 더한다:
 * C 브랜드 · D 채널 · N 지급월(yy-MM) · L 매입금액. 지급월 · 브랜드 없는 줄(지급월 매칭 안됨 · 자재입고)은 빠진다.
 */
function apiApSummary(force) {
  var cache = CacheService.getScriptCache();
  if (!force) { var hit = cache.get('rb:apSum'); if (hit) return JSON.parse(hit); }
  var ss = ss_();
  var sh = null;
  try { sh = RB_AP.sheetByGid(ss, RB_AP.destGid); } catch (eS) { sh = null; }     // f722: ApGen 함수는 RB_AP 안에 있다 — 밖에서는 내보낸 것만
  var num = function (v) { if (typeof v === 'number') return v; var n = Number(String(v == null ? '' : v).replace(/[,\s원₩]/g, '')); return n; };
  var out = { at: Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), sums: {}, apAt: '' };
  if (!sh) { out.err = 'AP 탭이 없습니다.'; return out; }
  var start = 2, last = sh.getLastRow();          // 머리글 1행 · A~R(18칸) — ApGen MAPPING_CONFIG 와 같게
  if (last >= start) {
    var data = sh.getRange(start, 1, last - start + 1, 18).getValues();
    data.forEach(function (r) {
      var brand = String(r[2] || '').trim(), ch = String(r[3] || '').trim(), p = r[13];
      var ym = Object.prototype.toString.call(p) === '[object Date]' ? Utilities.formatDate(p, tz_(), 'yy-MM') : String(p || '').trim();
      var amt = num(r[11]);
      if (!brand || !/^\d{2}-\d{2}$/.test(ym) || isNaN(amt) || !amt) return;
      var k = brand + '|' + ch + '|' + ym;
      out.sums[k] = (out.sums[k] || 0) + amt;
    });
  }
  try { var la = JSON.parse(PropertiesService.getScriptProperties().getProperty('ap.lastAuto') || '{}'); out.apAt = la.at || ''; } catch (e) { /* 넘어간다 */ }
  try { cache.put('rb:apSum', JSON.stringify(out), 300); } catch (e2) { /* 넘어간다 */ }
  return out;
}
