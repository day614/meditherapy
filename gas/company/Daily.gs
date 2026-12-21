/**
 * ============================================================
 * 일일보고(2026-10-27) — 주간보고 계산(apiWeeklyReport)을 하루로 돌린 보고서. 날짜마다 _실행판_일일보고 탭에 그날 보고서를 남겨
 * 날짜를 고르면 그날 상태 그대로 다시 본다(지연 · 대기 같은 '그때 상태'는 지나면 다시 계산해도 같지 않다).
 *  · 2026-10-28 담당자: [저장]을 눌러야 그 시각까지가 그날 보고로 확정되고, 그 뒤 바뀐 건 다음 보고서로 넘어간다.
 *    [새로고침]은 지금 기록으로 다시 계산만(저장 안 함). 18시 자동 저장은 없앴다(누른 저장 시점이 기준이 되게)
 *  · 지난 날짜에 저장본이 없으면 지금 기록으로 다시 계산해 보여 준다([이 날짜로 저장] 가능)
 *  · 병목 · 이슈는 화면에서 적어 날짜별로 저장(엑셀에도)
 * ============================================================
 */
var RB_DAILY_TAB = '_실행판_일일보고';
var RB_DAILY_HEAD = ['날짜', '저장 시각', '저장자', '병목·이슈(JSON)', '보고서1', '보고서2', '보고서3', '보고서4', '보고서5', '보고서6', '보고서7', '보고서8'];
var RB_DAILY_CHUNK = 45000;

function dailyToday_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
/** 다음 보고 날짜(2026-10-29 담당자) — 오늘 보고서를 저장했으면 내일 날짜 보고서를 지금부터 쓸 수 있다(저장 이후 일 · 이월 모음). 아니면 '' */
function dailyShift_(d, n) { var p = d.split('-'); return Utilities.formatDate(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n), 'Asia/Seoul', 'yyyy-MM-dd'); }
function dailyAhead_(fresh) {
  var today = dailyToday_(), hc = cacheGet_('dly:head:' + today), has = hc && hc.hasRep != null ? !!hc.hasRep : null;
  // f741: 사람이 다음 날짜를 열거나 저장할 때(fresh) 캐시가 '저장 안 함'이면 원본을 다시 본다 — 6시간 캐시가 늦어 오늘을 저장했는데도 '앞으로의 날짜'로 막혔다
  if (has === false && fresh) {
    try { if (typeof cfDailyOn_ === 'function' && cfDailyOn_()) { var q = sbFetch_('get', '/rest/v1/rb_daily?select=has_rep&d=eq.' + encodeURIComponent(today)) || []; if (q.length && q[0].has_rep) has = true; } } catch (eS) { /* 시트로 */ }
    if (!has) has = null;
  }
  if (has === null) { var sh = dailyTab_(), at = dailyFind_(sh, today), hd = at ? dailyHead_(sh, at) : null; has = !!(hd && hd.hasRep); cachePut_('dly:head:' + today, hd || { none: 1, hasRep: false }, 21600); }
  return has ? dailyShift_(today, 1) : '';
}
/** 보고서를 계산할 날짜 — 다음 보고(내일 날짜)는 아직 그날이 아니라 오늘 기준으로 센다(향후 7일 · 당일 예정 등) */
function dailyCalcDate_(date) { var t = dailyToday_(); return date > t ? t : date; }
function dailyOkDate_(d) { return /^\d{4}-\d{2}-\d{2}$/.test(str_(d)) ? str_(d) : ''; }
function dailyTab_() { if (typeof cfDailyEnsure_ === 'function') cfDailyEnsure_(); return tab_(RB_DAILY_TAB, RB_DAILY_HEAD); }      // f497: 직접 저장(Supabase 원본)이 남았으면 시트에 먼저
/** f497: 켜져 있으면 서버 길 api 도 Supabase 원본(rb_dly_srv)으로 — 꺼져 있으면 undefined(예전 길). RB_FALLBACK(흔치 않은 인자 모양)도 예전 길 */
function dailyCfTry_(fn, args, admin) {
  if (typeof cfDailyOn_ !== 'function' || !cfDailyOn_()) return undefined;
  try { return cfDailySrv_(fn, args, admin); } catch (e) { if (/RB_FALLBACK/.test(String(e && e.message || ''))) return undefined; throw e; }
}
function dailyCell_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : str_(v).replace(/^'/, ''); }
function dailyFind_(sh, date) {
  var n = sh.getLastRow() - 1; if (n < 1) return 0;
  var v = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < v.length; i++) if (dailyCell_(v[i][0]) === date) return i + 2;
  return 0;
}
/** 보고서 글자: '이번 주' → '당일', '다음 주' → '향후 7일' (표 제목 · 칸 이름 · 요약만 — 내용 칸은 그대로) */
function dailyRelabel_(r) {
  var f = function (t) { return str_(t).replace(/이번 주/g, '당일').replace(/다음 주 예정/g, '향후 7일 예정').replace(/다음 주/g, '향후 7일').replace(/주간/g, '일일'); };
  (r.summary.kpi || []).forEach(function (k) { k.label = f(k.label); k.sub = f(k.sub); });
  (r.summary.rows || []).forEach(function (x) { x.label = f(x.label); x.text = f(x.text); });
  var fixT = function (it) { it.t = f(it.t); it.cols = (it.cols || []).map(f); };
  (r.summary.tables || []).forEach(fixT);
  (r.parts || []).forEach(function (p) { p.h = f(p.h); if (p.note) p.note = f(p.note); (p.subs || []).forEach(function (s) { s.t = f(s.t); (s.items || []).forEach(fixT); }); });
  r.daily = 1;
  return r;
}
/** 저장 시각 칸 → 'yyyy-MM-dd HH:mm'(시트가 날짜로 바꿔 두면 'Wed Oct 28 2026 …' 로 보였다) */
function dailyAtStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : str_(v).replace(/^'/, ''); }
/**
 * 지난 보고 시각(ms) — 이 날짜보다 앞 날짜 보고서 가운데 가장 최근 것이 '담은 끝 시각'. 없으면 null.
 * 보고 시점 기준(2026-10-28 담당자): 당일 = 지난 보고 ~ 이번 보고.
 *  · 끝 시각 = 그 보고서에 적힌 asOf(보고 시각) → 없으면(예전 보고서) 저장 시각
 *  · 지난 날짜 보고서를 나중에 다시 저장했어도 그 날짜 끝(23:59:59)을 넘지 않는다
 *    (예전: 10/27 보고서를 10/28 11:42 에 다시 저장하면 10/28 보고서가 11:42 부터만 담았다)
 */
var RB_DLY_PREV = null;           // dailySince_ 가 찾은 앞 저장본(겹친 줄 빼기용)
function dailySince_(date, asOf) {
  var sh = dailyTab_(), n = sh.getLastRow() - 1; if (n < 1) return null;
  var v = sh.getRange(2, 1, n, 5).getValues(), at = -1, pd = '';
  v.forEach(function (r, i) { var d = dailyCell_(r[0]); if (dailyOkDate_(d) && d < date && d > pd && str_(r[4])) { pd = d; at = i; } });      // 보고서를 저장한 줄만(특이사항만 적은 줄은 기준이 아님)
  if (at < 0) return null;
  var t = null;
  try { var rd = dailyRead_(sh, at + 2); if (rd && rd.rep) { RB_DLY_PREV = rd.rep; if (rd.rep.asOf) t = wkTs_(rd.rep.asOf); } } catch (e) { t = null; }
  if (!t) t = wkTs_(v[at][1]) || wkTs_(dailyAtStr_(v[at][1]));
  var p = pd.split('-'), end = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59, 59).getTime();
  var ms = t ? Math.min(t.getTime(), end) : end;
  return ms < asOf ? ms : null;
}
/** 보고서 계산 — 오늘이면 지금, 지난 날짜면 그날 끝(지금보다 늦으면 지금)까지를 '지난 보고 이후'로 */
var RB_DLY_T = null;
function dailyCompute_(date, keepAsOf) {
  var now = new Date().getTime(), p = date.split('-');
  var end = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59, 59).getTime();
  var asOf = date >= dailyToday_() ? now : Math.min(end, now);
  if (keepAsOf && keepAsOf < asOf) asOf = keepAsOf;          // [덮어쓰기]: 저장본의 기준 시각은 그대로, 내용만 지금 기록으로
  var DT = rbTimer_(); RB_DLY_T = null;      // f709: 구간별 시간 — 화면 속도 기록에 c.* 로
  var since = null; RB_DLY_PREV = null; try { since = dailySince_(date, asOf); } catch (e) { since = null; }
  DT.mark('지난보고');
  var cd = dailyCalcDate_(date);
  var rep = dailyRelabel_(apiWeeklyReport(cd, cd, 'day', { asOf: asOf, since: since }));
  DT.mark('보고계산');
  if (since && RB_DLY_PREV) { try { dailyDedupe_(rep, RB_DLY_PREV); } catch (eD) { /* 넘어간다 */ } }
  DT.mark('겹침빼기');
  try { var o = DT.done(); Object.keys(RB_WK_T || {}).forEach(function (k) { if (k !== 'total') o['w' + k] = RB_WK_T[k]; }); RB_DLY_T = o; } catch (eT) { RB_DLY_T = null; }
  if (cd !== date) { rep.from = rep.to = date; rep.ahead = 1; }          // 다음 보고: 계산은 오늘 기준, 보고서 날짜(제목 · 엑셀)는 그 날짜
  return rep;
}
/**
 * 날짜만 있는 기록(발주 작성일 · 샘플 요청일 · 수신일 · 신규 접수)은 시각으로 자를 수 없어 지난 보고 날짜부터 담는다.
 * 그날 저장한 보고에 이미 나온 줄(같은 표 · 앞 네 칸(날짜 · 업체 · 품목 등)이 같은 줄 — 상태 칸은 바뀔 수 있어 안 봄)은 이번 보고에서 뺀다 — 저장 뒤 같은 날 들어온 것만 넘어온다.
 */
var RB_DLY_DEDUPE = { p5: 'poin', s0: 'snew', s3: 'sreq', s2: 'srcv' };
function dailyDedupe_(rep, prev) {
  var key = function (S) { return String(S.id || '').split('-')[0]; };
  var seen = {};
  // 줄 열쇠 = 날짜 · 관리ID · 품목 · 업체 칸(칸 이름으로 — 2026-10-29 브랜드 칸이 앞에 들어와 '앞 네 칸'이면 업체가 빠져 같은 품목 다른 업체가 겹친 줄로 빠졌다)
  var rk = function (S, x) { var c = x.c || [], cols = S.cols || [], out = [c[0]]; cols.forEach(function (h, i) { if (i && h !== '품목코드' && /관리ID|품목|프로젝트|업체/.test(h)) out.push(c[i]); }); return out.join('|'); };
  // f199: 발주번호도 본다 — 같은 날 · 같은 업체 · 같은 품목으로 저장 뒤 새로 등록한 발주가 겹친 줄로 빠졌다(2026-11-04). 저장 때 번호가 없던 줄은 번호 없이 맞춘다
  var no = function (S, x) { var i = (S.cols || []).indexOf('발주번호'); return i > -1 ? String((x.c || [])[i] || '').trim() : ''; };
  ['poS', 'smS'].forEach(function (k) { (prev[k] || []).forEach(function (S) { if (!RB_DLY_DEDUPE[key(S)]) return; (S.rows || []).forEach(function (x) { var n0 = no(S, x); seen[key(S) + '|' + rk(S, x) + (n0 ? '#' + n0 : '#*')] = 1; }); }); });
  var minus = {};
  ['poS', 'smS'].forEach(function (k) { (rep[k] || []).forEach(function (S) {
    var b = key(S); if (!RB_DLY_DEDUPE[b]) return;
    var n0 = S.rows.length; S.rows = S.rows.filter(function (x) { var k0 = b + '|' + rk(S, x), n1 = no(S, x); return !(seen[k0 + '#*'] || (n1 && seen[k0 + '#' + n1])); });
    if (n0 - S.rows.length) minus[RB_DLY_DEDUPE[b]] = (minus[RB_DLY_DEDUPE[b]] || 0) + n0 - S.rows.length;
  }); });
  (rep.kpi || []).forEach(function (q) { if (minus[q.k]) q.v = Math.max(0, (Number(q.v) || 0) - minus[q.k]); });
}
/** view: 화면에 내보낼 때만 샘플 표 칸 순서 · 브랜드 · 요청 내용을 맞춘다(구간 계산 · 겹침 빼기에 쓰는 읽기는 그대로 — 시트를 더 읽지 않게) */
function dailyRead_(sh, at, view) {
  var v = sh.getRange(at, 1, 1, RB_DAILY_HEAD.length).getValues()[0], js = '';
  for (var i = 4; i < v.length; i++) js += str_(v[i]);
  var rep = null, issues = [];
  try { rep = JSON.parse(js); } catch (e) { rep = null; }
  if (view && rep && rep.poS) { try { wkPoCodeFill_(rep.poS, wkPoCodeCache_()); } catch (eP) { /* 넘어간다 */ } }
  if (view && rep && rep.smS) { try { wkSmOrder_(rep.smS); } catch (eO) { /* 넘어간다 */ } try { wkReqFillSaved_(rep.smS); } catch (eF) { /* 넘어간다 */ } wkSmFinal_(rep.smS); }      // 저장본도 샘플 표 칸 순서는 지금 규칙대로(내용은 그대로)
  try { issues = JSON.parse(str_(v[3]) || '[]'); } catch (e2) { issues = []; }
  return { date: dailyCell_(v[0]), savedAt: dailyAtStr_(v[1]), savedBy: str_(v[2]), rep: rep, issues: Array.isArray(issues) ? issues : [] };
}
function dailyWrite_(date, rep, issues, who, onlyNew) {
  if (typeof cfDailyOn_ === 'function' && cfDailyOn_()) { cfDailyWrite_(date, rep, issues, who); return; }      // f497: Supabase 원본(같은 잠금 · 이미 저장 다시 확인) → 시트는 바로 맞춤
  var sh = dailyTab_(), lock = pdLock_(); waitLock_(lock);
  try {
    var at = dailyFind_(sh, date) || (sh.getLastRow() + 1);
    // 2026-11-23: [저장](한 번만)은 잠금 안에서 다시 본다 — 두 사람이 거의 같이 누르면 뒤 사람이 앞 저장본을 덮었다
    if (onlyNew && rep && dailyFind_(sh, date) && dailyHead_(sh, at).hasRep) throw new Error(date + ' 보고서는 방금 다른 사람이 저장했습니다 — 새로고침해 주세요.');
    var js = rep ? JSON.stringify(rep) : '', parts = [];
    for (var i = 0; i < 8; i++) parts.push(js.substr(i * RB_DAILY_CHUNK, RB_DAILY_CHUNK));
    if (js.length > 8 * RB_DAILY_CHUNK) throw new Error('보고서가 너무 커서 저장하지 못했습니다.');
    var row = ["'" + date, "'" + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), who || me_().split('@')[0], JSON.stringify(issues || [])].concat(parts);   // 시각도 글자로(시트가 날짜로 바꾸지 않게)
    if (!rep) { var old = dailyFind_(sh, date) ? sh.getRange(at, 5, 1, 8).getValues()[0] : parts; row = row.slice(0, 4).concat(old); }
    ensureRows_(sh, at);
    sh.getRange(at, 1, 1, RB_DAILY_HEAD.length).setValues([row]);
    cachePut_('dly:head:' + date, { savedAt: dailyAtStr_(row[1]), savedBy: row[2], issues: issues || [], hasRep: !!str_(row[4]) }, 21600);      // 오늘 보고서 열 때 시트 대신
  } finally { lock.releaseLock(); }
  if (rep) dailyDirty_(true);      // 새 보고가 저장됐다 — 오늘 보고서의 '지난 보고 이후' 구간이 바뀐다
}

/**
 * 보고서에서만 뺀 줄(2026-10-28 담당자 — 잘못 등록해 정정한 건 등). 날짜마다 줄 열쇠 목록을 스크립트 속성에 둔다.
 * 실제 발주 · 샘플 · 이슈 데이터는 그대로 — 그 날짜 보고서 화면 · 엑셀에서만 안 보인다.
 */
var RB_DLY_HIDE = 'rb.dlyhide.';
function dailyHideGet_(date) {
  if (typeof cfDailyEnsure_ === 'function') cfDailyEnsure_();      // f497: 직접 저장한 보고 제외를 속성에 먼저
  try { var v = PropertiesService.getScriptProperties().getProperty(RB_DLY_HIDE + date); var L = v ? JSON.parse(v) : []; return Array.isArray(L) ? L : []; } catch (e) { return []; }
}
/** 화면: 고른 줄을 보고서에서 빼기(on) · 되돌리기(!on) — 그 날짜의 뺀 줄 목록을 돌려준다 */
function apiDailyHide(date, keys, on) {
  requireEditor_();
  date = dailyOkDate_(date); if (!date) throw new Error('날짜가 없습니다.');
  if (typeof cfDailyOn_ === 'function' && cfDailyOn_()) return cfDailySrv_('apiDailyHide', [date, (keys || []).map(function (k) { return str_(k).slice(0, 40); }).filter(String), !!on]);      // f497: 보고 제외 원본 = Supabase rb_dly_hide
  dailyLockedCheck_(date);
  keys = (keys || []).map(function (k) { return str_(k).slice(0, 40); }).filter(String);
  var lock = pdLock_(); waitLock_(lock);
  var L;
  try {
    L = dailyHideGet_(date);
    keys.forEach(function (k) { var i = L.indexOf(k); if (on && i < 0) L.push(k); if (!on && i > -1) L.splice(i, 1); });
    while (L.length && JSON.stringify(L).length > 8500) L.shift();                       // 속성 한 칸(9KB) 안에
    if (L.length) PropertiesService.getScriptProperties().setProperty(RB_DLY_HIDE + date, JSON.stringify(L));
    else PropertiesService.getScriptProperties().deleteProperty(RB_DLY_HIDE + date);
  } finally { lock.releaseLock(); }
  try { appendHist_([{ kind: '설정', item: '일일보고 ' + date + ' 보고서에서 ' + (on ? '뺌' : '되돌림'), after: keys.length + '줄', where: RB_DAILY_TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
  return L;
}

/**
 * 화면: 보고서를 열어 둔 동안 15초마다 — 다른 사람이 단 피드백 · 고친 피드백 · 회신 받음을 가져온다(2026-11-02 담당자: 팀장이 단 게 다른 화면에 늦게 보였다).
 * ids = 보고서의 이슈 id 목록, waits = 회신 대기 [{ pj, vk, at, text }] → { iss: { id: { fb, by, at } | 0(확인 안 됨) }, wt: [ { reply, at, by } | null ] }
 * 이슈 캐시는 이슈를 쓸 때마다 버려서 바로 최신이다
 */
function apiDailyFbSync(ids, waits, stamp) {
  // f159: 이슈 · 진행 기록이 그대로면(바뀜 표시가 같으면) 시트 · 캐시를 안 읽고 바로 답한다 — 15초마다 3~6초씩 서버를 잡아 보고서 · 다른 화면이 느렸다
  var cS = CacheService.getScriptCache(), st0 = (cS.get('iss:ver') || '0') + '|' + (cS.get('rb:ver:p') || '0');
  // f351: 이슈를 화면이 Supabase 에 직접 저장하면(속도 B) 시트 · 서버 캐시는 1분 뒤에야 바뀐다 — 그 사이 여기서 '확인 안 됨'으로 답해 방금 누른 확인이 되돌아갔다.
  //   켜져 있으면 Supabase 사본(원본)에서 읽고, 바뀜 표시로 건너뛰지 않는다(이슈 수십 줄 · 0.3초)
  var sbIss = null;
  if (typeof issDbOn_ === 'function' && issDbOn_()) {
    try {
      sbIss = {};
      // f497(읽기 대조): 1000줄 넘게도(Supabase 한 번 1000줄) · 피드백 시각은 서버 issTime_ 과 같게(사본엔 시트 날짜가 ISO 로 — 예전엔 '2026-11-02T02:00:00.000Z' 그대로 보냈다)
      var path = '/rest/v1/sheet_rows?select=cells&tab=eq.' + encodeURIComponent(RB_ISS_TAB) + '&row=gt.1&order=row';
      var tmS = function (v) { var s = str_(v); if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) { var d = new Date(s); if (!isNaN(d.getTime())) return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); } return s; };
      ((typeof sbGetAllRaw_ === 'function' ? sbGetAllRaw_(path) : sbFetch_('get', path + '&limit=1000')) || []).forEach(function (r) {
        var c = r.cells || []; if (str_(c[0])) sbIss[str_(c[0])] = { id: str_(c[0]), st: str_(c[8]) || '열림', fb: str_(c[9]), fbBy: str_(c[10]), fbAt: tmS(c[11]) };
      });
    } catch (eSb) { sbIss = null; }
  }
  if (stamp && stamp === st0 && !sbIss) return { same: 1, stamp: st0 };
  var all = {}, out = { iss: {}, wt: [], stamp: st0 };
  if (sbIss) all = sbIss;
  else { try { issAllCached_().forEach(function (x) { all[x.id] = x; }); } catch (e) { all = {}; } }
  (ids || []).slice(0, 500).forEach(function (id) { id = str_(id); var x = all[id]; if (x) out.iss[id] = x.st === '확인' ? { fb: x.fb, by: x.fbBy, at: x.fbAt } : 0; });
  var W = (waits || []).slice(0, 200).map(function (w) { return { pj: str_(w && w.pj), vk: str_(w && w.vk), at: str_(w && w.at), text: str_(w && w.text) }; });
  if (W.length) { var rep = { kpi: [], s: { id: 'w', rows: W.map(function (w) { return { wt: w }; }) } }; dailyFbOverlay_(rep); out.wt = rep.s.rows.map(function (r) { return r.wt.done || null; }); }
  return out;
}
/**
 * 화면: [저장] — 화면에 떠 있는 보고서를 그대로 확정(2026-11-02 담당자: 모든 처리 2초 안). 화면은 누르는 즉시 '저장됨', 이건 뒤에서 시트에 쓴다.
 * 다시 계산하지 않는다(보이던 것 = 저장되는 것). 저장 뒤 생긴 일은 rep.asOf 이후라 다음 보고서로 간다.
 */
function apiDailySaveRep(date, rep) {
  requireEditor_();
  if (typeof cfDailyOn_ === 'function' && cfDailyOn_()) {      // f497: Supabase 원본(rb_dly_srv — 화면 직접 저장과 같은 규칙 · 같은 잠금)
    var r0 = rep && typeof rep === 'object' ? JSON.parse(JSON.stringify(rep)) : null;
    if (r0 && !Array.isArray(r0)) { delete r0.issues; delete r0.author; delete r0.weekMode; }
    return cfDailySrv_('apiDailySaveRep', [date, r0 ? JSON.stringify(r0) : null]);
  }
  var today = dailyToday_(); date = dailyOkDate_(date) || today;
  if (date < today) throw new Error('지난 날짜는 이 방식으로 저장하지 않습니다 — 새로고침 후 다시 해 주세요.');
  if (date > today && date !== dailyAhead_(true)) throw new Error('앞으로의 날짜는 저장할 수 없습니다 — 오늘(' + today + ') 보고서가 저장돼 있지 않습니다.');
  if (!rep || typeof rep !== 'object' || !(rep.v >= 7) || !rep.asOf) throw new Error('보고서 내용이 없습니다 — 새로고침 후 다시 해 주세요.');
  var sh = dailyTab_(), at = dailyFind_(sh, date), hd = at ? dailyHead_(sh, at) : null;
  if (hd && hd.hasRep) throw new Error(date + ' 보고서는 이미 저장(' + hd.savedAt + ')했습니다.');
  delete rep.issues; delete rep.author; delete rep.weekMode;
  dailyWrite_(date, rep, hd ? hd.issues : [], undefined, true);
  dailyWarmSet_(date, rep);
  return { date: date, saved: true, savedAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), savedBy: me_().split('@')[0] };
}
/** 화면: 그날 보고서 { date, saved, savedAt, savedBy, recomputed, rep, issues, hidden } — refresh = 지금 기록으로 다시 계산해 저장 */
function apiDailyReport() { var a = arguments; return sbReadRun_('apiDailyReport', function () { return apiDailyReport0_.apply(null, a); }); }      // f479: Supabase 사본에서 읽기
function apiDailyReport0_(date, refresh, have) {
  var T = rbTimer_();          // f159: 단계별 시간(3초 넘으면 _실행판_속도에 남는다)
  var out = dailyReportCore_(date, refresh); T.mark(out.cached ? '미리계산본' : out.saved ? '저장본' : '계산');
  out.hidden = dailyHideGet_(out.date || dailyOkDate_(date) || dailyToday_()); T.mark('보고제외');
  if (out.rep) dailyFbOverlay_(out.rep); T.mark('피드백덧입힘');
  // f160: 화면이 같은 저장본을 이미 갖고 있으면(have = 그 저장 시각) 보고서 본문은 안 보내고 피드백 상태만 — 보고서 통째(수백 KB)를 보내느라 화면까지 3초가 더 걸렸다
  if (have && out.saved && out.rep && str_(out.savedAt) === str_(have)) {
    var fb = { iss: {}, wt: {} };
    (function walk(o, d) {
      if (!o || typeof o !== 'object' || d > 8) return;
      if (Array.isArray(o)) { o.forEach(function (x) { walk(x, d + 1); }); return; }
      if (o.iss && o.iss.id) fb.iss[o.iss.id] = o.iss.done || 0;
      if (o.wt && o.wt.pj) fb.wt[[o.wt.pj, o.wt.vk || '', o.wt.at || '', o.wt.text || ''].join('|')] = o.wt.done || 0;
      Object.keys(o).forEach(function (k) { if (k !== 'iss' && k !== 'wt' && o[k] && typeof o[k] === 'object') walk(o[k], d + 1); });
    })(out.rep, 0);
    var kp = (out.rep.kpi || []).map(function (k) { return { k: k.k, v: k.v }; });
    var lite = { same: 1, date: out.date, saved: true, live: out.live, ahead: out.ahead, savedAt: out.savedAt, savedBy: out.savedBy, issues: out.issues, hidden: out.hidden, fb: fb, kpi: kp };
    try { lite.timing = T.done(); } catch (eT0) { /* 넘어간다 */ }
    return lite;
  }
  try { out.timing = T.done(); if (RB_DLY_T) Object.keys(RB_DLY_T).forEach(function (k) { out.timing['c.' + k] = RB_DLY_T[k]; }); } catch (eT) { /* 넘어간다 */ }
  return out;
}
/**
 * 보고서의 이슈 줄에 지금 피드백(확인)을 덧입힌다(2026-10-30 담당자 — 저장한 보고서는 저장 시점 그대로라, 저장 뒤 팀장이 단 피드백 · '.' 패스가 안 보였다).
 * 보고서 내용(줄 · 숫자)은 그대로 두고 피드백 칸만
 */
function dailyFbOverlay_(rep) {
  // 진행 순서(2026-10-30 담당자): 보고서 [저장] → 그 저장본으로 보고 → 보고하면서 팀장 피드백(확인) · 회신 받음 → 다음 보고서엔 피드백 없는 것만 이월.
  // 그래서 저장본을 열 때 이슈 피드백 · 회신 대기 회신 · 맨 위 '피드백 전' 건수를 지금 기록으로 덧입힌다(줄 · 다른 숫자는 저장 그대로)
  var ok = {}, waits = [], secs = [];
  try { issAllCached_().forEach(function (x) { if (x.st === '확인') ok[x.id] = x; }); } catch (e) { ok = {}; }
  var walk = function (o, d) {
    if (!o || typeof o !== 'object' || d > 8) return;
    if (Array.isArray(o)) { o.forEach(function (x) { walk(x, d + 1); }); return; }
    if (o.id && o.rows && Array.isArray(o.rows)) secs.push(o);
    if (o.iss && o.iss.id && ok[o.iss.id]) { var f = ok[o.iss.id]; o.iss.done = { fb: f.fb, by: f.fbBy, at: f.fbAt }; }      // 고친 피드백도 지금 것으로
    if (o.wt && o.wt.pj && !o.wt.done) waits.push(o.wt);
    Object.keys(o).forEach(function (k) { if (k !== 'iss' && k !== 'wt' && o[k] && typeof o[k] === 'object') walk(o[k], d + 1); });
  };
  walk(rep, 0);
  if (waits.length) {
    try {
      var P = null;      // f709: 샘플 진행 기록은 첫 화면 캐시(그 뒤 저장 없을 때) — 열 때마다 탭 전체를 읽어 0.5~1초
      try { var pC = cacheGet_('prog:v2:sample'), pAt = Number(CacheService.getScriptCache().get('prog:at:sample') || 0); if (pC && pAt && typeof bootCacheFresh_ === 'function' && bootCacheFresh_(pAt)) { try { journalOverlay_(pC, 'sample'); } catch (eJo) { /* 넘어간다 */ } P = pC; } } catch (ePc) { P = null; }
      if (!P) P = readProgress_('sample').map;
      var nk = function (v) { return String(v || '').replace(/[\s()]/g, '').toLowerCase().slice(0, 60); };
      waits.forEach(function (w) {
        var id = /^n:/.test(w.pj) ? 'p:' + w.pj : w.pj, rec = P[id] || P[String(id).toLowerCase()], notes = rec && rec.notes || {};
        Object.keys(notes).forEach(function (k) {
          if (w.done || !(w.vk ? k.indexOf('tl:') === 0 && nk(k.slice(3)) === w.vk : k === 'pmemo')) return;
          var L = []; try { L = JSON.parse(notes[k] || '[]'); } catch (e) { L = []; }
          (Array.isArray(L) ? L : []).forEach(function (x) {
            if (!w.done && x && x.wait && x.waitDone && String(x.at) === String(w.at) && String(w.vk ? x.text || '' : x.t || '') === String(w.text || '')) w.done = { reply: str_(x.waitReply), at: str_(x.waitDone), by: str_(x.waitBy) };
          });
        });
      });
    } catch (eW) { /* 회신은 저장 그대로 */ }
  }
  // 맨 위 '피드백 전' 건수 — 이슈 표(발주 2-1 · 품질 · 샘플 3-1)에서 아직 확인 안 된 줄 수로
  var left = function (re) { var n = 0; secs.forEach(function (S) { if (re.test(String(S.id))) S.rows.forEach(function (x) { if (x && x.iss && !x.iss.done) n++; }); }); return n; };
  (rep.kpi || []).forEach(function (k) {
    if (k.k === 'poiss') k.v = left(/^p1(-|$)/); else if (k.k === 'qiss') k.v = left(/^p6(-|$)/); else if (k.k === 'siss') k.v = left(/^s1(-|$)/);
  });
  return rep;
}
/** 저장한 날짜면 막는다(보고서 칸이 든 줄) */
function dailyLockedCheck_(date) {
  var sh = dailyTab_(), at = dailyFind_(sh, date);
  if (at && dailyHead_(sh, at).hasRep) throw new Error(date + ' 보고서는 이미 저장했습니다 — 저장한 보고서는 고칠 수 없습니다(관리자 [저장 풀기]).');
}
/** 관리자: 저장 풀기 — 그 날짜 보고서 칸만 비운다(특이사항은 그대로). 다시 [저장]할 수 있게 */
function apiDailyUnlock(date) {
  requireAdmin_();
  if (typeof cfDailyOn_ === 'function' && cfDailyOn_()) return cfDailySrv_('apiDailyUnlock', [date], true);      // f497: Supabase 원본 — 뒤처리(기준 시각 · 미리 계산본 · 이력)는 시트 맞추기가
  date = dailyOkDate_(date); if (!date) throw new Error('날짜가 없습니다.');
  var sh = dailyTab_(), lock = pdLock_(); waitLock_(lock);
  try {
    var at = dailyFind_(sh, date); if (!at) throw new Error('저장된 보고서가 없습니다.');
    // 뒤 날짜 보고서가 이미 저장돼 있으면 풀지 않는다(이 날짜를 다시 저장하면 구간이 겹친다)
    var n = sh.getLastRow() - 1, later = n > 0 ? sh.getRange(2, 1, n, 5).getValues().filter(function (r) { var d = dailyCell_(r[0]); return dailyOkDate_(d) && d > date && str_(r[4]); }) : [];
    if (later.length) throw new Error(dailyCell_(later[0][0]) + ' 보고서가 이미 저장돼 있어 ' + date + ' 저장을 풀 수 없습니다(뒤 보고서 구간과 겹침).');
    // 지난 날짜는 다시 저장해도 원래 기준 시각 그대로(다음 날 보고 시작점이 안 바뀌게)
    var old0 = dailyRead_(sh, at);
    if (date < dailyToday_() && old0 && old0.rep && old0.rep.asOf) { var t0 = wkTs_(old0.rep.asOf); if (t0) PropertiesService.getScriptProperties().setProperty('rb.dlykeep.' + date, String(t0.getTime())); }
    var blank = []; for (var i = 4; i < RB_DAILY_HEAD.length; i++) blank.push('');
    sh.getRange(at, 5, 1, blank.length).setValues([blank]);
    var hd = dailyHead_(sh, at);
    cachePut_('dly:head:' + date, { savedAt: hd.savedAt, savedBy: hd.savedBy, issues: hd.issues, hasRep: false }, 21600);
  } finally { lock.releaseLock(); }
  var dd0 = 0; try { dd0 = Number(CacheService.getScriptCache().get('daily:datadirty')) || 0; } catch (eD) { dd0 = 0; }
  dailyDirty_(true);
  // 저장 뒤 데이터가 안 바뀌었으면 저장본을 그대로 '지금 보고서'로(풀자마자 다시 계산하느라 20초 넘게 걸렸다 — 2026-11-02 담당자)
  try { var tA = old0 && old0.rep && old0.rep.asOf ? wkTs_(old0.rep.asOf) : null; if (date >= dailyToday_() && tA && dd0 < tA.getTime()) dailyWarmSet_(date, old0.rep); } catch (eW) { /* 넘어간다 */ }
  try { appendHist_([{ kind: '설정', item: '일일보고 ' + date + ' 저장 풀기', after: '다시 저장 가능', where: RB_DAILY_TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
  return { ok: true };
}
function dailyReportCore_(date, refresh) {
  // refresh: 없음 = 열기 · 'live' = [새로고침](지금 기록으로 계산만) · true = [저장](지금 기록으로 계산해 이 날짜 보고로 확정)
  //          'over' = [덮어쓰기](저장본의 기준 시각은 그대로 두고 그 구간 내용만 지금 기록으로 다시 — 저장 뒤 고친 것을 반영할 때. 다음 보고 시작점은 안 바뀜)
  var today = dailyToday_(); date = dailyOkDate_(date) || today;
  var ahead = date > today;
  if (ahead && date !== dailyAhead_(true)) throw new Error('앞으로의 날짜는 볼 수 없습니다 — 오늘(' + today + ') 보고서가 저장돼 있지 않습니다. 오늘 보고서를 저장하면 다음 날 보고서를 쓸 수 있습니다.');
  var md = refresh === 'live' ? 'live' : refresh === 'over' ? 'over' : refresh ? 'save' : 'open';
  if ((md === 'save' || md === 'over') && !canEdit_()) md = 'live';
  if (date === today && md === 'open') {
    // 오늘: 저장본이 있으면 그것(저장한 시점 그대로) · 없으면 1분 작업이 미리 계산해 둔 캐시(저장 줄 머리도 캐시에서 — 시트를 안 열면 1초 남짓 빨라진다)
    var hc = cacheGet_('dly:head:' + today), head = null, sh0 = null, at0 = 0;
    if (hc && hc.hasRep != null) head = hc.none ? null : hc;
    else { sh0 = dailyTab_(); at0 = dailyFind_(sh0, today); head = at0 ? dailyHead_(sh0, at0) : null; cachePut_('dly:head:' + today, head || { none: 1, hasRep: false }, 21600); }
    if (head && head.hasRep) {
      if (!sh0) { sh0 = dailyTab_(); at0 = dailyFind_(sh0, today); }
      var sv = at0 ? dailyReadView_(sh0, at0, today) : null;
      if (sv && sv.rep) return { date: date, saved: true, live: true, savedAt: sv.savedAt, savedBy: sv.savedBy, rep: sv.rep, issues: sv.issues };
    }
    var c = dailyWarmGet_(today), stl = 0; if (!c) { c = dailyWarmGet_(today, true); stl = c ? 1 : 0; } if (!c) c = dailyWarmPut_(today);
    return { date: date, saved: false, rep: c.rep, issues: head ? head.issues : [], live: true, cached: true, calcAt: c.at, stale: stl };
  }
  var sh = dailyTab_(), at = dailyFind_(sh, date);
  var old = at ? (md === 'open' ? dailyReadView_(sh, at, date) : dailyRead_(sh, at, false)) : null;
  if (md === 'open' && old && old.rep) return { date: date, saved: true, live: ahead, ahead: ahead, savedAt: old.savedAt, savedBy: old.savedBy, rep: old.rep, issues: old.issues };
  // 2026-10-29 담당자: [저장]은 한 번 — 저장(보고)한 날짜는 잠근다(다시 저장 · 덮어쓰기 안 됨 · 관리자만 [저장 풀기])
  if ((md === 'save' || md === 'over') && old && old.rep) throw new Error(date + ' 보고서는 이미 저장(' + old.savedAt + ')했습니다 — 저장한 보고서는 고칠 수 없습니다(관리자 [저장 풀기]).');
  // 2026-10-29 담당자: 저장 안 한 지난 날짜는 따로 보고서가 아니다 — 뒤에 저장한 보고서가 그 구간을 이미 담았다(지난 보고 이후 ~ 그 보고).
  // 따로 계산해 보여 주면 같은 일이 두 보고서에 나뉘어 보였다 → 어느 보고서에 합쳐졌는지만 알리고, 그 날짜로는 저장하지 못하게
  var mergedTo = '';
  if (date < today && !(old && old.rep)) {
    var nL = sh.getLastRow() - 1;
    if (nL > 0) sh.getRange(2, 1, nL, 5).getValues().forEach(function (r) { var d = dailyCell_(r[0]); if (dailyOkDate_(d) && d > date && str_(r[4]) && (!mergedTo || d < mergedTo)) mergedTo = d; });
  }
  if (mergedTo && (md === 'save' || md === 'over')) throw new Error(date + ' 는 저장하지 않은 날이라 ' + mergedTo + ' 보고서에 합쳐져 있습니다 — 따로 저장할 수 없습니다.');
  if (mergedTo) return { date: date, saved: false, mergedTo: mergedTo, rep: null, issues: old ? old.issues : [] };
  if (ahead && md === 'open') {          // 다음 보고(내일 날짜)도 오늘처럼 미리 계산해 둔 것(5분)으로 — 열 때마다 새로 계산하면 10초 가까이 걸렸다
    var ca = dailyWarmGet_(date), stA = 0; if (!ca) { ca = dailyWarmGet_(date, true); stA = ca ? 1 : 0; } if (!ca) ca = dailyWarmPut_(date);
    return { date: date, saved: false, rep: ca.rep, issues: old ? old.issues : [], live: true, ahead: true, cached: true, calcAt: ca.at, stale: stA };
  }
  var keep = null;
  if (date < today) { var kp = PropertiesService.getScriptProperties().getProperty('rb.dlykeep.' + date); if (kp) keep = Number(kp) || null; }
  // [저장]: 미리 계산해 둔 오늘 보고서(1분 작업)가 그 뒤 바뀐 게 없으면 그대로 저장 — 다시 계산하느라 20초 넘게 걸렸다(2026-11-02 담당자).
  // 바뀜 표시(daily:dirty)는 발주 · 지급 줄 · 샘플 · 이슈 저장마다 올라가므로(bumpVer_ 등) 화면에 보이던 것과 같은 내용이다
  var wr = md === 'save' && date >= today && !keep ? dailyWarmGet_(date) : null;
  var rep = wr ? wr.rep : dailyCompute_(date, keep), issues = old ? old.issues : [];
  if (md === 'save' && keep) { try { PropertiesService.getScriptProperties().deleteProperty('rb.dlykeep.' + date); } catch (eK) { /* 넘어간다 */ } }
  if (md === 'save') {
    dailyWrite_(date, rep, issues, undefined, true);
    if (date === today) dailyWarmSet_(today, rep);
    return { date: date, saved: true, savedAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), savedBy: me_().split('@')[0], rep: rep, issues: issues, live: date >= today, ahead: ahead };
  }
  if (date >= today) dailyWarmSet_(date, rep);
  var hasRep = !!(old && old.rep);
  return { date: date, saved: false, preview: hasRep, savedAt: hasRep ? old.savedAt : '', savedBy: hasRep ? old.savedBy : '', recomputed: date < today, rep: rep, issues: issues, live: date >= today, ahead: ahead,
    calcAt: Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm') };
}
/** 저장 줄의 앞 네 칸만(날짜 · 시각 · 저장자 · 특이사항) — 보고서 JSON(큰 칸)은 안 읽는다 */
function dailyHead_(sh, at) {
  var v = sh.getRange(at, 1, 1, 5).getValues()[0], issues = [];
  try { issues = JSON.parse(str_(v[3]) || '[]'); } catch (e) { issues = []; }
  return { savedAt: dailyAtStr_(v[1]), savedBy: str_(v[2]), issues: Array.isArray(issues) ? issues : [], hasRep: !!str_(v[4]) };
}
/** 오늘 보고서 캐시(1분 작업이 미리 계산) — 이슈 · 회신이 바뀌면(dirty) 버린다 */
function dailyWarmGet_(date, stale) {
  // f171: stale = 그 뒤 바뀐 게 있어도 지난 계산본을 — 화면이 먼저 띄우고 바로 'live'로 다시 받는다(예전: 누가 뭘 저장할 때마다 다음 보고를 열면 10초 넘게 새로 계산)
  var c = cacheGet_('dly:warm15:' + date); if (!c || !c.rep) return null;
  if (stale) return c;
  var dirty = 0; try { dirty = Number(CacheService.getScriptCache().get('daily:dirty')) || 0; } catch (e) { dirty = 0; }
  return dirty >= c.t ? null : c;
}
function dailyWarmSet_(date, rep) { var o = { t: new Date().getTime(), at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm'), rep: rep }; cachePut_('dly:warm15:' + date, o, 21600); return o; }      // f171: 6시간(지난 계산본을 먼저 띄우는 데 씀 — 새것 여부는 daily:dirty 로 따로 본다)
function dailyWarmPut_(date) {
  var t0 = Date.now(), o = dailyWarmSet_(date, dailyCompute_(date));
  try { dailyProfLog_(date, Date.now() - t0); } catch (eP) { /* 넘어간다 */ }
  return o;
}
/** f709: 1분 작업의 미리 계산마다 구간별 시간을 숨김 탭에(12/13 까지 · 최근 300줄) — 일일보고 계산 20초가 어디서 쓰이는지 */
function dailyProfLog_(date, ms) {
  if (Date.now() > Date.UTC(2026, 11, 13, 15)) return;
  var sh = ss_().getSheetByName('_실행판_보고측정');
  if (!sh) { sh = ss_().insertSheet('_실행판_보고측정'); sh.hideSheet(); sh.getRange(1, 1, 1, 4).setValues([['시각', '날짜', '전체ms', '구간']]); }
  sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), "'" + date, ms, JSON.stringify(RB_DLY_T || {})]);
  if (sh.getLastRow() > 320) sh.deleteRows(2, sh.getLastRow() - 300);
}
/** 1분 작업: 근무 시간(7~21시)에 오늘 보고서를 5분마다 미리 계산(열 때 바로 뜨게) */
function dailyWarm_() {
  try {
    var h = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H')); if (h < 6 || h >= 24) return;
    var today = dailyToday_(), c = cacheGet_('dly:warm15:' + today);
    var dirty = 0; try { dirty = Number(CacheService.getScriptCache().get('daily:dirty')) || 0; } catch (e) { dirty = 0; }
    var age = c && c.t ? new Date().getTime() - c.t : 1e12;
    // 5분마다 · 그 사이 저장이 있었으면 2분마다(저장마다 다시 계산하면 1분 작업 실행 시간을 많이 먹는다 — 여는 사람은 바뀜 표시를 보고 바로 계산한다)
    var ah = dailyAhead_();          // 오늘을 저장했으면 오늘은 저장본을 보므로 미리 계산할 것은 다음 보고(내일 날짜)
    if (!ah && !(c && c.t && age < 5 * 60000 && (dirty < c.t || age < 2 * 60000))) dailyWarmPut_(today);
    try { dailyViewWarm_(); } catch (eV) { /* 넘어간다 */ }
    if (ah) { var ca = cacheGet_('dly:warm15:' + ah), aa = ca && ca.t ? new Date().getTime() - ca.t : 1e12; if (!(ca && ca.t && aa < 5 * 60000 && (dirty < ca.t || aa < 2 * 60000))) dailyWarmPut_(ah); }
  } catch (e) { try { console.log('일일보고 미리 계산 실패: ' + e.message); } catch (e2) { /* 넘어간다 */ } }
}
/** 화면: 병목 · 이슈(직접 작성) 저장 — rows = [[구분, 이슈 내용, 품목 · 업체, 원인, 대응 방안, 해결 예정일, 담당], …] */
function apiDailyIssues(date, rows) {
  requireEditor_();
  var cf = dailyCfTry_('apiDailyIssues', [date, rows]); if (cf !== undefined) return cf;      // f497
  date = dailyOkDate_(date); if (!date) throw new Error('날짜가 없습니다.');
  dailyLockedCheck_(date);
  var clean = (rows || []).map(function (r) { return (r || []).slice(0, 7).map(function (x) { return str_(x).slice(0, 500); }); }).filter(function (r) { return r.some(function (x) { return x; }); }).slice(0, 50);
  var sh = dailyTab_(), at = dailyFind_(sh, date);
  dailyWrite_(date, null, clean);          // 특이사항만 — 보고서 저장(기준 시각)은 [저장]으로만
  return { issues: clean };
}
/** 화면: 저장된 날짜 목록(최근 순) */
function apiDailyList() {
  var sh = dailyTab_(), n = sh.getLastRow() - 1; if (n < 1) return [];
  var v = sh.getRange(2, 1, n, 4).getValues();
  // 보고서를 저장한 날만(특이사항만 적었거나 [저장 풀기]로 비운 날은 보고서가 아니다 — 2026-10-29). 오늘은 저장 전이어도 화면이 따로 연다
  var w = sh.getRange(2, 5, n, 1).getValues();
  return v.map(function (r, i) { var is = []; try { is = JSON.parse(str_(r[3]) || '[]'); } catch (e) { is = []; } return { date: dailyCell_(r[0]), savedAt: dailyAtStr_(r[1]), savedBy: str_(r[2]), issues: is.length, rep: !!str_(w[i][0]) }; })
    .filter(function (x) { return dailyOkDate_(x.date) && x.rep; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 400);
}

/**
 * 화면: 주간 취합 — anyDate 가 든 주(월 ~ 일 · 오늘까지)를 한 보고서로. 저장하지 않는다(그때그때 계산)
 * 4. 기타 특이사항은 그 주 날짜별로 저장된 줄을 '날짜 · 내용'으로 모은다
 */
function apiDailyWeek() { var a = arguments; return sbReadRun_('apiDailyWeek', function () { return apiDailyWeek0_.apply(null, a); }); }      // f479: Supabase 사본에서 읽기
function apiDailyWeek0_(anyDate) {
  var today = dailyToday_(), d = dailyOkDate_(anyDate) || today;
  var p = d.split('-'), dt = new Date(+p[0], +p[1] - 1, +p[2]);
  var mon = new Date(dt); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  var sun = new Date(mon); sun.setDate(sun.getDate() + 6);
  var f = function (x) { return Utilities.formatDate(x, 'Asia/Seoul', 'yyyy-MM-dd'); };
  var from = f(mon), to = f(sun) > today ? today : f(sun);
  if (from > today) throw new Error('앞으로의 주는 볼 수 없습니다.');
  var rep = apiWeeklyReport(from, to, 'day'); rep.daily = 1;
  var sh = dailyTab_(), n = sh.getLastRow() - 1, issues = [];
  if (n > 0) {
    var v = sh.getRange(2, 1, n, 4).getValues();
    v.map(function (r) { return { d: dailyCell_(r[0]), j: str_(r[3]) }; }).filter(function (x) { return x.d >= from && x.d <= to; })
      .sort(function (a, b) { return a.d < b.d ? -1 : 1; }).forEach(function (x) {
        var L = []; try { L = JSON.parse(x.j || '[]'); } catch (e) { L = []; }
        L.forEach(function (r) { var t = (Array.isArray(r) ? r : [r]).filter(function (y) { return str_(y); }).join(' · '); if (t) issues.push([x.d.slice(5).replace('-', '/') + ' ' + t]); });
      });
  }
  return { date: to, from: from, to: to, week: true, saved: false, rep: rep, issues: issues };
}

/** 이슈 · 회신이 바뀌면 오늘 보고서 캐시(10분)를 버린다 */
/** 일일보고 '바뀜' 표시. reportOnly = 보고서 저장 · 저장 풀기(데이터는 안 바뀜) — 'daily:datadirty'(데이터가 바뀐 때)는 그대로 둔다 */
function dailyDirty_(reportOnly) {
  try { var t = String(new Date().getTime()), m = { 'daily:dirty': t }; if (!reportOnly) m['daily:datadirty'] = t; CacheService.getScriptCache().putAll(m, 21600); } catch (e) { /* 넘어간다 */ }
}
/**
 * 저장본 보기(칸 맞춤 · 요청 채움까지 한 것)를 30분 캐시 — 저장한 보고서를 열 때마다 4~5초 걸렸다(2026-11-02 담당자).
 * 열쇠에 저장 시각을 넣어 다시 저장하면 새 열쇠. 피드백 덧입히기(dailyFbOverlay_)는 캐시 뒤에 매번
 */
function dailyReadView_(sh, at, date) {
  var hd = dailyHead_(sh, at), key = 'dly:view:' + date + ':' + hd.savedAt;
  var c = hd.hasRep ? cacheGet_(key) : null; if (c && c.rep) { c.issues = hd.issues; return c; }
  var sv = dailyRead_(sh, at, true);
  if (sv && sv.rep) cachePut_(key, sv, 21600);      // 저장본은 안 바뀐다 — 6시간(캐시 최대)
  return sv;
}
/** 1분 작업: 최근 저장본 보기를 미리 캐시(처음 열 때도 바로 뜨게 — 2026-11-02 담당자). 한 번에 2개까지 */
function dailyViewWarm_() {
  var sh = dailyTab_(), n = sh.getLastRow() - 1; if (n < 1) return;
  var from = Math.max(2, n + 2 - 8), v = sh.getRange(from, 1, n + 2 - from, 5).getValues(), c = CacheService.getScriptCache(), done = 0;
  for (var i = v.length - 1; i >= 0 && done < 2; i--) {
    var d = dailyCell_(v[i][0]); if (!dailyOkDate_(d) || !str_(v[i][4])) continue;
    if (c.get('dly:view:' + d + ':' + dailyAtStr_(v[i][1]) + ':n')) continue;
    dailyReadView_(sh, from + i, d); done++;
  }
}

/** 화면 dlyHk 와 같은 줄 열쇠(보고 제외 목록과 맞추려고) */
function dailyRowKey_(S, x) {
  var s = String((S && S.id) || '') + '|' + (x && x.k0 != null ? x.k0 : ((x && x.c) || []).join('|')), h1 = 5381, h2 = 52711;
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = ((h1 * 33) ^ c) >>> 0; h2 = ((h2 * 31) + c) >>> 0; }
  return 'h' + h1.toString(36) + h2.toString(36) + s.length.toString(36);
}
