/**
 * ============================================================
 * f497(안): 일일보고 · BOM 설정 저장 — 할 일 대기열 대신 Supabase 함수로 바로(SQL m115_cf_daily · m116_cf_bomconf) — 회사용만
 * ------------------------------------------------------------
 * ① 일일보고([저장] apiDailySaveRep · 병목/이슈 apiDailyIssues · 보고 제외 apiDailyHide · 저장 풀기 apiDailyUnlock)
 *    원본 = Supabase rb_daily(날짜마다 머리 · 직접 저장한 보고서 글) · rb_dly_hide(보고 제외). 시트 '_실행판_일일보고' · 속성 rb.dlyhide.* 는 사본.
 *    화면 rb_once → rb_dly_save 가 규칙(지난 날짜 · 다음 보고 날짜 · 이미 저장 · 잠긴 날짜 · 관리자 · 뒤 보고서 겹침 · 크기)을 보고 그 자리에서 바꾸고 진짜 결과를 준다.
 *    서버 길(같은 api · dailyReportCore_ [저장])도 켜져 있으면 rb_dly_srv · rb_dly_write_srv 로(저장 길 하나 · 같은 잠금).
 *    시트 맞추기: rb_tab_job tab='dly' → cfDailyDrainIn_ 가 그 날짜 줄을 '지금 rb_daily 값'으로 시트에 쓰고(차례가 바뀌어도 시트 = 원본)
 *    뒤처리(변경이력 · 일일보고 바뀜 표시 · 미리 계산본 · 저장 풀기 기준 시각 rb.dlykeep · 머리 캐시)를 한다.
 *    서버가 일일보고 탭 · 보고 제외를 읽기 전에는 늘 cfDailyEnsure_ 가 남은 일을 먼저 옮긴다(f351 교훈 — 서버 쪽 읽기도 원본과 같게).
 *    켜기: cfDailyConfPublish_ 가 (꺼진 상태에서) 시트 → rb_daily 처음 채우기(rb_dly_seed) 뒤 rb_conf 'dlyConf' on. 끄기 rb.cfDaily=0(남은 일은 옮김).
 * ② BOM 설정(반제품 차수 apiSemiPin · 자재 구분 추가 apiBomAddType · 세트 구성 빼기 apiBomSetCompOff) — rb_bom_cfset(BOM 직접 저장과 같은 켜짐 · 잠금).
 *    속성(rb.semipin · bom:types · bom:setx)은 BomDb.js bomDbDrainIn_ 가 같은 바꾸기를 다시 해 맞춘다(cfSemiPin · cfTypeAdd · cfSetx).
 * 자체 시험 cfDirectSelfTest_ → rb.cfDirectTest=ok → 세션 cf=1(화면 직접 저장 켜짐).
 * ============================================================
 */
var RB_CFD_IN = false, RB_CFD_SEEN = false;      // SEEN: 이 실행에서 이미 남은 일을 봤다(실행마다 한 번 — 다른 사람의 직접 저장은 실행 사이에 들어온다)

function cfDailyMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m115_cf_daily'); }
function cfBomMig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m116_cf_bomconf'); }
/** 서버 길도 Supabase 원본으로 가는지(처음 채우고 켠 뒤) */
function cfDailyOn_() {
  try { return !!sbKey_() && cfDailyMig_() && str_(PropertiesService.getScriptProperties().getProperty('rb.cfDailyState')) === 'on'; } catch (e) { return false; }
}

/** 서비스 키로 함수 — 오류는 SQL 문구 그대로(사람이 보는 문구) */
function cfRpc_(fn, args) {
  var k = sbKey_(); if (!k) throw new Error('Supabase 키가 없습니다.');
  var res = sbHttp_(sbUrl_() + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify(args || {}), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) {
    var m = txt; try { m = (JSON.parse(txt) || {}).message || txt; } catch (eJ) { m = txt; }
    throw new Error(String(m || ('Supabase 오류 ' + code)).slice(0, 400));
  }
  return txt ? JSON.parse(txt) : null;
}

/** 서버 길 api(켜져 있을 때) — 같은 SQL 규칙으로 저장하고 시트를 바로 맞춘다 */
function cfDailySrv_(fn, args, admin) {
  var r = cfRpc_('rb_dly_srv', { p_email: me_(), p_fn: fn, p_args: args, p_admin: !!admin });
  try { cfDailyDrainIn_(); } catch (eD) { /* 1분 작업이 */ }
  if (r && typeof r === 'object' && !Array.isArray(r)) delete r.direct;
  return r;
}
/** dailyWrite_ 대신(켜져 있을 때) — chk: 'rep'(보고서 · 이미 저장 막기) · 'lock'(특이사항 · 잠긴 날짜 막기) */
function cfDailyWrite_(date, rep, issues, who) {
  var js = rep ? JSON.stringify(rep) : null;
  cfRpc_('rb_dly_write_srv', { p_email: me_(), p_date: date, p_rep: js, p_issues: rep ? null : (issues || []), p_who: who || '', p_chk: rep ? 'rep' : 'lock' });
  cfDailyDrainIn_();
}

/** 서버가 일일보고 탭 · 보고 제외를 읽기 전에 — 남은 직접 저장을 시트 · 속성에 먼저 */
function cfDailyEnsure_() {
  if (RB_CFD_IN || RB_CFD_SEEN || !cfDailyOn_()) return;
  try { cfDailyDrainIn_(); RB_CFD_SEEN = true; } catch (e) { /* 읽기는 시트 그대로 — 1분 작업이 다시 */ }
}

/**
 * 시트 맞추기 + 뒤처리. 반환: 옮긴 일 수. 잠금은 쥔 채(이 실행이 이미 잡았으면) 또는 여기서 잡는다
 * 일마다 done_at 을 먼저 찍어 가져가고, 실패하면 되돌린다(다음에 다시).
 */
function cfDailyDrainIn_() {
  if (RB_CFD_IN || !sbKey_() || !cfDailyMig_()) return 0;
  var cc = CacheService.getScriptCache();
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.dly&done_at=is.null&order=id&limit=100') || [];
  if (!L.length) return 0;
  var lk = LockService.getScriptLock(), mine = false;
  try { mine = lk.hasLock(); } catch (eH) { mine = false; }
  if (!mine && !bgTryLock_(lk, 25000)) return 0;
  RB_CFD_IN = true;
  var ids = L.map(function (J) { return J.id; });
  try {
    var got = sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + ids.join(',') + ')&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
    var gotIds = {}; got.forEach(function (x) { gotIds[x.id] = 1; });
    L = L.filter(function (J) { return gotIds[J.id]; });
    if (!L.length) return 0;
    var sh = dailyTab_(), dates = {}, old = {};
    L.forEach(function (J) { var j = J.job || {}; dates[str_(j.d)] = 1; });
    // 저장 풀기: 시트 보고서 칸을 비우기 전에 옛 보고서(기준 시각 · 미리 계산본에 씀)를 읽어 둔다
    L.forEach(function (J) {
      var j = J.job || {};
      if (j.kind === 'unlock' && !old[j.d]) { var at0 = dailyFind_(sh, str_(j.d)); old[j.d] = at0 ? dailyRead_(sh, at0) : null; }
    });
    var ds = Object.keys(dates).filter(dailyOkDate_);
    var rowsQ = ds.length ? (sbFetch_('get', '/rest/v1/rb_daily?select=d,saved_at,saved_by,issues,has_rep,rep,rep_w,seq&d=in.(' + ds.map(encodeURIComponent).join(',') + ')') || []) : [];
    var hideQ = ds.length ? (sbFetch_('get', '/rest/v1/rb_dly_hide?select=d,keys&d=in.(' + ds.map(encodeURIComponent).join(',') + ')') || []) : [];
    var byD = {}; rowsQ.forEach(function (r) { byD[r.d] = r; });
    var hideD = {}; hideQ.forEach(function (h) { hideD[h.d] = h.keys || []; });
    var kinds = {}; L.forEach(function (J) { var j = J.job || {}; (kinds[j.d] = kinds[j.d] || {})[j.kind] = 1; });
    ds.forEach(function (d) {
      var r = byD[d], kd = kinds[d] || {};
      if (r && (kd.rep || kd.iss || kd.unlock || kd.write)) {
        var at = dailyFind_(sh, d) || (sh.getLastRow() + 1), parts = null;
        if (r.rep_w === 's' && r.rep) { parts = []; for (var i = 0; i < 8; i++) parts.push(String(r.rep).substr(i * RB_DAILY_CHUNK, RB_DAILY_CHUNK)); }
        else if (r.rep_w === 'c') { parts = ['', '', '', '', '', '', '', '']; }
        ensureRows_(sh, at);
        sh.getRange(at, 1, 1, 4).setValues([["'" + d, "'" + str_(r.saved_at), str_(r.saved_by), JSON.stringify(r.issues || [])]]);
        if (parts) sh.getRange(at, 5, 1, 8).setValues([parts]);
        var hasRep = parts ? !!str_(parts[0]) : !!r.has_rep;
        cachePut_('dly:head:' + d, { savedAt: str_(r.saved_at), savedBy: str_(r.saved_by), issues: r.issues || [], hasRep: hasRep }, 21600);
        // 2026-11-23: Supabase 원본의 보고서 글을 지우기 전에 시트에 확실히 쓴다(예전엔 flush 전에 지워, 그사이 끊기면 본문이 어디에도 없었다)
        if (r.rep_w !== 'k') { SpreadsheetApp.flush(); try { sbFetch_('patch', '/rest/v1/rb_daily?d=eq.' + encodeURIComponent(d) + '&seq=eq.' + Number(r.seq), { rep: null, rep_w: 'k' }, { Prefer: 'return=minimal' }); } catch (eP) { /* 다음에 같은 값을 다시 씀 */ } }
      }
      if (kd.hide) {
        var HL = hideD[d] || [], PS = PropertiesService.getScriptProperties();
        if (HL.length) PS.setProperty(RB_DLY_HIDE + d, JSON.stringify(HL)); else PS.deleteProperty(RB_DLY_HIDE + d);
      }
    });
    SpreadsheetApp.flush();
    // 뒤처리 — 일 차례대로(누른 사람 · 누른 때)
    L.forEach(function (J) {
      var j = J.job || {}, d = str_(j.d), prevMe = RB_ME_AS; RB_ME_AS = str_(j.who);
      try {
        if (j.kind === 'rep' || j.kind === 'write') {
          var rr = byD[d];
          if (j.kind === 'rep' && rr && rr.rep && d >= dailyToday_()) { try { dailyWarmSet_(d, JSON.parse(rr.rep)); } catch (eW) { /* 넘어간다 */ } }
          dailyDirty_(true);
        } else if (j.kind === 'hide') {
          try { appendHist_([{ at: new Date(Number(j.at) || Date.now()), kind: '설정', item: '일일보고 ' + d + ' 보고서에서 ' + (j.on ? '뺌' : '되돌림'), after: (Number(j.n) || 0) + '줄', where: RB_DAILY_TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
        } else if (j.kind === 'unlock') {
          var o0 = old[d];
          if (d < dailyToday_() && o0 && o0.rep && o0.rep.asOf) { var t0 = wkTs_(o0.rep.asOf); if (t0) PropertiesService.getScriptProperties().setProperty('rb.dlykeep.' + d, String(t0.getTime())); }
          var dd0 = 0; try { dd0 = Number(cc.get('daily:datadirty')) || 0; } catch (eD) { dd0 = 0; }
          dailyDirty_(true);
          try { var tA = o0 && o0.rep && o0.rep.asOf ? wkTs_(o0.rep.asOf) : null; if (d >= dailyToday_() && tA && dd0 < tA.getTime()) dailyWarmSet_(d, o0.rep); } catch (eW2) { /* 넘어간다 */ }
          try { appendHist_([{ at: new Date(Number(j.at) || Date.now()), kind: '설정', item: '일일보고 ' + d + ' 저장 풀기', after: '다시 저장 가능', where: RB_DAILY_TAB }], 'h'); } catch (eH2) { /* 넘어간다 */ }
        }
      } finally { RB_ME_AS = prevMe; }
    });
    return L.length;
  } catch (e) {
    try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + ids.join(',') + ')', { done_at: null }, { Prefer: 'return=minimal' }); } catch (eU) { /* 다음에 */ }
    try { PropertiesService.getScriptProperties().setProperty('rb.cfDailyErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300)); } catch (eP2) { /* 넘어간다 */ }
    throw e;
  } finally {
    RB_CFD_IN = false;
    if (!mine) { try { lk.releaseLock(); } catch (eL) { /* 넘어간다 */ } }
  }
}

/** 관리자 목록(설정 admin.emails + 배포자) — 저장 풀기 검사용 */
function cfDailyAdmins_() {
  var L = [];
  try { L = String((readConfig_() || {})['admin.emails'] || '').split(/[,;\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(String); } catch (e) { L = []; }
  try { var o = String(owner_() || '').toLowerCase(); if (o && L.indexOf(o) < 0) L.push(o); } catch (eO) { /* 넘어간다 */ }
  return L;
}
/** 시트 → rb_daily 처음 채우기(꺼진 상태 · 잠금 안) */
function cfDailySeed_() {
  var sh = dailyTab_(), n = sh.getLastRow() - 1, rows = [], seen = {};
  if (n > 0) sh.getRange(2, 1, n, 5).getValues().forEach(function (r, i) {
    var d = dailyCell_(r[0]); if (!dailyOkDate_(d) || seen[d]) return; seen[d] = 1;      // dailyFind_ 처럼 첫 줄
    var is = []; try { is = JSON.parse(str_(r[3]) || '[]'); } catch (e) { is = []; }
    rows.push({ d: d, pos: i + 2, savedAt: dailyAtStr_(r[1]), savedBy: str_(r[2]), issues: Array.isArray(is) ? is : [], hasRep: !!str_(r[4]) });
  });
  var props = PropertiesService.getScriptProperties().getProperties(), hide = {};
  Object.keys(props).forEach(function (k) {
    if (k.indexOf(RB_DLY_HIDE) !== 0) return;
    try { var v = JSON.parse(props[k]); if (Array.isArray(v)) hide[k.slice(RB_DLY_HIDE.length)] = v; } catch (e) { /* 넘어간다 */ }
  });
  return cfRpc_('rb_dly_seed', { p_rows: rows, p_hide: hide });
}
/**
 * 1분 작업: 켜기 · 끄기. 켜기 = 잠금 안에서 (남은 일 없음) 처음 채우기 → dlyConf on → 상태 on(서버 길도 원본으로).
 * 끄기 = dlyConf off(같은 SQL 잠금 — 진행 중 직접 저장이 끝난 뒤) → 남은 일 옮김 → 상태 off(서버 길은 시트로).
 */
function cfDailyConfPublish_() {
  if (!sbKey_() || !cfDailyMig_()) return;
  var P = PropertiesService.getScriptProperties(), want = str_(P.getProperty('rb.cfDaily')) !== '0', st = str_(P.getProperty('rb.cfDailyState')) === 'on';
  var cc = CacheService.getScriptCache();
  if (want && st) {
    var adm = cfDailyAdmins_(), sig = adm.join(',');
    if (cc.get('dly:conf') === sig) return;
    cfRpc_('rb_dly_conf_put', { p_conf: { on: '1', why: '', seeded: str_(P.getProperty('rb.cfDailySeedAt')), admins: adm, at: new Date().toISOString(), build: RB_BUILD } });
    cc.put('dly:conf', sig, 600);
    return;
  }
  var lk = LockService.getScriptLock(); if (!bgTryLock_(lk, 20000)) return;
  try {
    if (want && !st) {
      cfDailyDrainIn_();      // 끈 동안 남은 일(있으면)
      var r = cfDailySeed_();
      var at = new Date().toISOString();
      P.setProperty('rb.cfDailySeedAt', at + ' ' + (r && r.rows));
      cfRpc_('rb_dly_conf_put', { p_conf: { on: '1', why: '', seeded: at, admins: cfDailyAdmins_(), at: at, build: RB_BUILD } });
      P.setProperty('rb.cfDailyState', 'on');
      cc.remove('dly:conf');
    } else if (!want && st) {
      cfRpc_('rb_dly_conf_put', { p_conf: { on: '0', why: '끔(rb.cfDaily=0)', seeded: str_(P.getProperty('rb.cfDailySeedAt')), admins: cfDailyAdmins_(), at: new Date().toISOString() } });
      RB_CFD_IN = false; cfDailyDrainIn_();
      P.setProperty('rb.cfDailyState', 'off');
    }
  } catch (e) {
    try { P.setProperty('rb.cfDailyErr', new Date().toISOString() + ' 켜기/끄기 ' + String(e && e.message || e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ }
  } finally { lk.releaseLock(); }
}

/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) — 시트 줄 · 머리 캐시 · 이력. left = 아직 남은 일 */
function apiCfKick() {
  var n = 0, left = 0;
  try { n = cfDailyDrainIn_(); } catch (e) { /* 1분 작업이 */ }
  try { left = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.dly&done_at=is.null&limit=20') || []).length; } catch (eL) { left = 0; }
  return { n: n, left: left };
}

/** 1분 작업(journalDrainRun_) */
function cfDirectTick_() {
  try { cfDailyConfPublish_(); } catch (eC) { /* 다음 1분 */ }
  try { cfDailyDrainIn_(); } catch (eD) { /* 다음 1분 */ }
  try { cfDirectSelfTest_(); } catch (eT) { /* 다음 1분 */ }
}

/**
 * 자체 시험 — ① m115 · m116 끝 ② 일일보고 원본 켜짐(처음 채움) ③ 공개 키로 rb_once → rb_dly_save · rb_bom_cfset 이 닿고(허용 목록) 세션 검사를 먼저(가짜 토큰 → RB_SESSION · 아무것도 안 바뀜)
 * ④ 안쪽 함수(rb_dly_do · rb_dly_srv · rb_bom_semipin_do)는 공개 키로 안 불림. 통과 → rb.cfDirectTest=ok → 세션 cf=1.
 */
function cfDirectSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.cfDirectTest'))) || !sbKey_() || !cfDailyMig_() || !cfBomMig_()) return;
  var cc = CacheService.getScriptCache(); if (cc.get('cf:test')) return; cc.put('cf:test', '1', 240);
  try {
    if (str_(P.getProperty('rb.cfDailyState')) !== 'on') { P.setProperty('rb.cfDirectTest', '기다림 ' + new Date().toISOString() + ' 일일보고 원본 켜기 전'); return; }
    var call = function (fn, body) { try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'cftest' + Date.now() + fn.length, p_call: fn, p_body: body }); return ''; } catch (e) { return String(e && e.message || e); } };
    var m1 = call('rb_dly_save', { p_fn: 'apiDailyIssues', p_args: ['2000-01-01', []] });
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_dly_save 응답이 다름: ' + m1.slice(0, 150));
    var m2 = call('rb_bom_cfset', { p_fn: 'apiSemiPin', p_args: { product: 'M0000AA1', semi: 'HX0000AA1', fromRound: 1, semiRound: 0 } });
    if (!/RB_SESSION/.test(m2)) throw new Error('rb_bom_cfset 응답이 다름: ' + m2.slice(0, 150));
    var inner = function (fn, a) { try { sbRpcAnon_(fn, a); return false; } catch (e) { return true; } };
    if (!inner('rb_dly_do', { e: 'x', p_fn: 'apiDailyIssues', a: [], p_admin: true, p_srv: true })) throw new Error('공개 키로 rb_dly_do 가 불림');
    if (!inner('rb_dly_srv', { p_email: 'x', p_fn: 'apiDailyIssues', p_args: [], p_admin: true })) throw new Error('공개 키로 rb_dly_srv 가 불림');
    if (!inner('rb_bom_semipin_do', { e: 'x', a: {} })) throw new Error('공개 키로 rb_bom_semipin_do 가 불림');
    P.setProperty('rb.cfDirectTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.cfDirectTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}
