/* ---------- f780 하루 외부 호출(UrlFetch) 한도 — 세기 · 1분 작업 헛호출 줄이기(회사만) ----------
 * 2026-12-16 "하루에 premium urlfetch 서비스를 너무 많이 호출했습니다" — 웹앱이 USER_DEPLOYING(배포한 계정으로 실행)이라
 * 모든 사람의 서버 호출 + 1분/10분 작업이 한 계정의 하루 UrlFetch 한도(Workspace 10만 번)를 같이 쓴다.
 *  ① 세기: Supabase 호출(sbHttp_ · sbFetchAllRetry_ 등)마다 ufNote_(n) — 묶음 이름은 호출 스택에서(1분 작업 jd:<하위 작업> · 10분 w10:<…> · 화면 web:<api…>)
 *     → 캐시(시간마다 uf:yyMMddHH) → 1분 작업이 10분마다 숨김 탭 '_실행판_호출수'(시각 · 묶음 · 호출 수 · 7일) 에 맞춤.
 *  ② 1분 작업 헛호출: 처음에 '할 일이 남은 탭'(rb_tab_job 안 끝난 것 1번) · 'sync>0 표'(rb_sync_pend 1번 — SQL m350)를 받아 두고(RB_PEND),
 *     그 실행 안의 '남은 일 있나' GET 은 없으면 호출 없이 [] — 쓰기(GET 아닌 호출)가 한 번이라도 나가면 그 뒤로는 예전처럼 진짜로 묻는다.
 */
var RB_PEND = null;
function ufTag_() {
  var RB_UF_SKIP = /^(ufNote_|ufTag_|rbUf_|rbUfAll_|sbHttp_|sbFetchAllRetry_|sbFetch0_|sbFetch_|sbRpc_|sbRpc0_|sbGetAllRaw_|sbGetAll_|sbPrefetch_|Object|Array|eval|anonymous|<anonymous>|)$/;
  try {
    var st = String(new Error().stack || '').split('\n'), F = [];
    st.forEach(function (l) { var m = /^\s*at\s+([^\s(]+)/.exec(l); if (m) F.push(m[1].replace(/^.*\./, '')); });
    var at = function (top) { var i = F.indexOf(top); return i > 0 ? i : -1; };
    var j = at('journalDrainRun_'); if (j < 0) j = at('journalDrain');
    var near = ''; for (var a = 0; a < F.length; a++) if (!RB_UF_SKIP.test(F[a])) { near = F[a]; break; }
    if (j > 0) { var sub = ''; for (var b = j - 1; b >= 0; b--) if (!RB_UF_SKIP.test(F[b])) { sub = F[b]; break; } return 'jd:' + (sub || '?') + (near && near !== sub ? '>' + near : ''); }
    var w = at('warmCaches'); if (w > 0) { var s2 = ''; for (var c = w - 1; c >= 0; c--) if (!RB_UF_SKIP.test(F[c])) { s2 = F[c]; break; } return 'w10:' + (s2 || '?') + (near && near !== s2 ? '>' + near : ''); }
    for (var d = F.length - 1; d >= 0; d--) if (/^api[A-Z]/.test(F[d])) return 'web:' + F[d] + (near && near !== F[d] ? '>' + near : '');
    var top = ''; for (var e = F.length - 1; e >= 0; e--) if (!RB_UF_SKIP.test(F[e])) { top = F[e]; break; }
    return 'x:' + (top || '?') + (near && near !== top ? '>' + near : '');
  } catch (eT) { return 'x:?'; }
}
/** 외부 호출 n 번 셈(실패한 호출도 — 한도가 찬 동안 무엇이 부르는지 보려고) */
function ufNote_(n) {
  try {
    var tag = ufTag_().slice(0, 120), hk = 'uf:' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHH'), c = CacheService.getScriptCache();
    var o = {}; try { o = JSON.parse(c.get(hk) || '{}') || {}; } catch (eJ) { o = {}; }
    o[tag] = (o[tag] || 0) + (n || 1);
    var s = JSON.stringify(o); if (s.length < 95000) c.put(hk, s, 21600);
  } catch (e) { /* 세기 실패는 넘어간다 */ }
}
/** 한도 오류 문구인지 */
function ufQuotaErr_(e) { return /urlfetch|UrlFetch/.test(String(e && e.message || e)) && /많이|too many|quota|한도/i.test(String(e && e.message || e)); }
/** 1분 작업 처음 — 남은 일 표(호출 2번) */
function ufPendLoad_() {
  RB_PEND = null;
  if (typeof sbKey_ !== 'function' || !sbKey_()) return;
  var P = { jobs: null, sync: null };
  try { var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=tab&done_at=is.null&limit=5000') || []; P.jobs = {}; L.forEach(function (x) { P.jobs[String(x.tab)] = 1; }); } catch (e) { P.jobs = null; }
  try { if (typeof sbMigDone_ === 'function' && sbMigDone_('m350_sync_pend')) { var o = sbRpc_('rb_sync_pend', {}); if (o && typeof o === 'object') P.sync = o; } } catch (e2) { P.sync = null; }
  RB_PEND = P;
}
/** sbFetch0_ 가 묻기 전에 — 없다고 확실하면 [] (아니면 undefined → 진짜로 묻는다) */
function ufPendShort_(method, path) {
  var P = RB_PEND; if (!P) return undefined;
  if (String(method || 'get').toLowerCase() !== 'get') { RB_PEND = null; return undefined; }      // 쓰기가 나가면 그 뒤로는 진짜로
  var p = String(path || '');
  if (P.jobs && /^\/rest\/v1\/rb_tab_job\?/.test(p) && /done_at=is\.null/.test(p) && !/[?&]id=/.test(p)) {
    var m = /[?&]tab=eq\.([^&]+)/.exec(p), m2 = /[?&]tab=in\.\(([^)]*)\)/.exec(p), ts = m ? [decodeURIComponent(m[1])] : m2 ? m2[1].split(',') : null;
    if (ts && !ts.some(function (t) { return P.jobs[t]; })) return [];
    if (!ts && !Object.keys(P.jobs).length) return [];
  }
  var s = /^\/rest\/v1\/(rb_[a-z0-9_]+)\?/.exec(p);
  if (P.sync && s && /[?&]sync=gt\.0/.test(p) && P.sync[s[1]] === false) return [];
  return undefined;
}
/** 1분 작업 — 10분마다 캐시 셈을 숨김 탭에(시트만 — 외부 호출 없음) */
function ufFlush_() {
  try {
    var c = CacheService.getScriptCache(); if (c.get('uf:flushAt')) return; c.put('uf:flushAt', '1', 540);
    var now = new Date(), keys = [];
    for (var h = 0; h < 6; h++) keys.push('uf:' + Utilities.formatDate(new Date(now.getTime() - h * 3600000), 'Asia/Seoul', 'yyMMddHH'));
    var got = c.getAll(keys), M = {};
    keys.forEach(function (k) { if (!got[k]) return; var o = {}; try { o = JSON.parse(got[k]) || {}; } catch (e) { return; } var hh = k.slice(3); Object.keys(o).forEach(function (t) { M[hh + '|' + t] = o[t]; }); });
    var ss = ss_(), sh = ss.getSheetByName('_실행판_호출수');
    if (!sh) { sh = ss.insertSheet('_실행판_호출수'); sh.hideSheet(); sh.getRange(1, 1, 1, 4).setValues([['시각(서울 yyMMddHH)', '묶음(누가 불렀나)', '호출 수', '맞춘 때']]).setFontWeight('bold'); sh.setFrozenRows(1); }
    var n = sh.getLastRow() - 1, cur = n > 0 ? sh.getRange(2, 1, n, 4).getDisplayValues() : [], R = {};
    var cut = Utilities.formatDate(new Date(now.getTime() - 7 * 86400000), 'Asia/Seoul', 'yyMMddHH');
    cur.forEach(function (r) { if (r[0] && r[0] >= cut) R[r[0] + '|' + r[1]] = [r[0], r[1], Number(r[2]) || 0, r[3]]; });
    var at = Utilities.formatDate(now, 'Asia/Seoul', 'MM-dd HH:mm');
    Object.keys(M).forEach(function (k) { var i = k.indexOf('|'); if (!R[k] || R[k][2] !== M[k]) R[k] = [k.slice(0, i), k.slice(i + 1), M[k], at]; });
    var out = Object.keys(R).map(function (k) { return R[k]; }).sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : b[2] - a[2]; });
    if (n > 0) sh.getRange(2, 1, n, 4).clearContent();
    if (out.length) { if (sh.getMaxRows() < out.length + 1) sh.insertRowsAfter(sh.getMaxRows(), out.length + 1 - sh.getMaxRows()); sh.getRange(2, 1, out.length, 4).setNumberFormat('@').setValues(out.map(function (r) { return [r[0], r[1], String(r[2]), r[3]]; })); }
  } catch (e) { try { PropertiesService.getScriptProperties().setProperty('rb.ufFlushErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 200)); } catch (e2) { /* 넘어간다 */ } }
}
/** UrlFetchApp.fetch · fetchAll 대신(셈) — 회사판 서버 파일 전부가 이걸로 부른다 */
function rbUf_(url, o) { ufNote_(1); return o === undefined ? UrlFetchApp.fetch(url) : UrlFetchApp.fetch(url, o); }
function rbUfAll_(reqs) { ufNote_((reqs && reqs.length) || 1); return UrlFetchApp.fetchAll(reqs); }
