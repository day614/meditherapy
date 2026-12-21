/**
 * ============================================================
 * f614(mb) 읽기 사본 — 회사용만(개인용에 넣지 않음 · 다른 파일은 typeof 로만 부른다)
 * ------------------------------------------------------------
 * 서버 읽기 함수(일일보고 · BOM · 목록류 28개)의 결과를 1분 작업이 '그 함수 그대로' 계산해 Supabase rb_mb_snap 에 둔다(SQL m210_mb_snap).
 * 화면은 rb_mb_read(fn, args) 한 번으로 묻고, 사본이 지금도 맞으면(아래) 서버(3~10초)를 부르지 않는다. 결과는 서버가 만든 JSON 그대로라
 * 정렬 · 거르기 · 날짜 글자 · 빈칸이 서버와 한 칸도 다르지 않다(계산 로직을 옮기지 않음).
 *  · 맞는지 = 계산 '시작 전' Postgres 스냅숏(rb_mb_vm) 뒤에 그 함수가 읽는 곳의 바뀜 기록(rb_mb_ev)이 없음 + 판(RB_BUILD) 같음 + 수명(ttl) 안
 *    + 시트 맞추기 일(rb_tab_job)을 가져간 뒤 90초 안에 만든 사본이 아님.
 *  · 바뀜 기록: Supabase 트리거(sheet_rows 탭별 · bom_rows/bom_log 품목별 · rb_conf 키별 · rb_tab_job 탭별 · rb_ver · rb_daily · rb_dly_hide)
 *    + 서버 캐시 버리기(cacheDrop_ → mbCdBump_ 'cd:<열쇠>') + 스크립트 속성(1분마다 해시 비교 'pr:<키>').
 *  · 화면이 못 찾은(miss) 인자는 rb_mb_want 에 남고 1분 작업이 다음에 만든다(BOM 품목 · 지난 일일보고 등).
 * 켜기: 자체 시험(mbSnapSelfTest_) → rb.mbSnap=ok → rb_conf 'mbConf' {on:'1', build}. 끄기: 스크립트 속성 rb.mbSnap=0.
 * ============================================================
 */
var RB_MB_FNS = ['apiDailyReport', 'apiDailyList', 'apiDailyFbSync', 'apiBomGet', 'apiBomList', 'apiBomCodes', 'apiBomAllRows', 'apiBomSetXAll',
  'apiBomSemiPins', 'apiBomTypes', 'apiHfAll', 'apiBomSearch', 'apiBomWhereUsed', 'apiPoLastPrices', 'apiItems', 'apiItemDbList', 'apiItemDbRefs',
  'apiVendors', 'apiQualityAll', 'apiPoPendList', 'apiItemLinksMany', 'apiIssueOpen', 'apiIssueList', 'apiIssueAll', 'apiCloseList', 'apiNegoData',
  'apiNotice', 'apiScheduleRows'];      // SQL rb_mb_fns_() 와 같은 목록
var RB_MB_CD = {}, RB_MB_ONM = null;
/** 읽는 곳 무시(로그성 탭 · 켜짐 표시 등 — 결과에 안 들어감) */
var MB_IGN = ['sr:_실행판_속도%', 'sr:_실행판_측정%', 'sr:%GWP%', 'sr:_실행판_메모장%', 'cf:gate:%', 'cf:mbConf', 'cf:%ease%', 'cd:perf:%', 'cd:gwp%'];
var MB_HIST = ['sr:%이력%', 'sr:%변경내역%', 'sr:_실행판_삭제보관%', 'sr:%백업%'];
/** 1분마다 해시를 보는 스크립트 속성(서버 길 쓰기가 캐시를 안 버리는 설정 값) */
var MB_PROPS = ['rb.semipin', 'bom:setx', 'bom:types', 'rb.hfee', 'rb.notice', 'rb:popend'];

function mbOn_() {
  if (RB_MB_ONM !== null) return RB_MB_ONM;
  try { RB_MB_ONM = !!sbKey_() && sbMigDone_('m210_mb_snap') && str_(PropertiesService.getScriptProperties().getProperty('rb.mbSnap')) !== '0'; } catch (e) { RB_MB_ONM = false; }
  return RB_MB_ONM;
}
function mbAll_() { return ['sr:%', 'job:%', 'bom', 'bom:%', 'bl', 'bl:%', 'cf:%', 'dly', 'dh', 'v:%', 'cd:%', 'pr:%']; }
/** 함수마다: deps(읽는 곳 · LIKE) · ign · ttl(초) · ok(이 인자면 사본 가능) · run · depsOf(결과에 따라) · warm(미리 만들 인자) */
function mbDefs_() {
  var ALL = mbAll_(), STD_IGN = MB_IGN.concat(MB_HIST, ['dly', 'dh']);
  var BOM = ['bom', 'bom:%', 'job:bom', 'cd:bom%', 'cd:blink%', 'pr:rb.semipin', 'pr:bom:%', 'cf:bomConf'];
  var ISS = ['sr:' + RB_ISS_TAB, 'job:is', 'cd:' + RB_ISS_CACHE];
  var std = function (run, ttl) { return { deps: ALL, ign: STD_IGN, ttl: ttl || 900, run: run }; };
  var bom = function (run) { return { deps: BOM, ign: [], ttl: 1800, run: run }; };
  var prop = function (k, run, ttl) { return { deps: ['pr:' + k, 'cf:bomConf', 'job:bom'], ign: [], ttl: ttl || 1800, run: run }; };
  var iss = function (run) { return { deps: ISS, ign: [], ttl: 1800, run: run }; };
  return {
    apiDailyReport: { deps: ALL, ign: MB_IGN, ttl: 600, ok: function (a) { return !a[1]; }, run: function (a) { return apiDailyReport(a[0], a[1], a[2]); },
      warm: function () { var t = dailyToday_(), L = [[t, false]]; try { var ah = dailyAhead_(); if (ah) L.push([ah, false]); } catch (e) { /* 넘어간다 */ } return L; } },
    apiDailyList: { deps: ['dly', 'job:dly', 'sr:' + RB_DAILY_TAB], ign: [], ttl: 1800, run: function () { return apiDailyList(); }, warm: [[]] },
    apiDailyFbSync: { deps: ISS.concat(['sr:' + RB.T_SPROGRESS, 'job:sp', 'job:pgx', 'cd:prog:%', 'v:p']), ign: [], ttl: 600, run: function (a) { return apiDailyFbSync(a[0], a[1], a[2]); } },
    apiBomGet: { deps: BOM, ign: [], ttl: 1800, run: function (a) { return apiBomGet(a[0]); }, depsOf: mbBomGetDeps_ },
    apiBomList: Object.assign(bom(function () { return apiBomList(); }), { warm: [[]] }),
    apiBomCodes: Object.assign(bom(function () { return apiBomCodes(); }), { warm: [[]] }),
    apiBomAllRows: Object.assign(bom(function () { return apiBomAllRows(); }), { warm: [[]] }),
    apiBomSearch: bom(function (a) { return apiBomSearch(a[0]); }),
    apiBomWhereUsed: bom(function (a) { return apiBomWhereUsed(a[0]); }),
    apiBomSetXAll: Object.assign(prop(RB_BOM_SETX, function () { return apiBomSetXAll(); }), { warm: [[]] }),
    apiBomSemiPins: Object.assign(prop('rb.semipin', function () { return apiBomSemiPins(); }), { warm: [[]] }),
    apiBomTypes: Object.assign(prop('bom:types', function () { return apiBomTypes(); }, 900), { warm: [[]] }),      // BOM 파일 '신규채번_도움' 탭도 읽어 수명 15분
    apiHfAll: Object.assign(prop(RB_HF_PROP, function () { return apiHfAll(); }), { warm: [[]] }),
    apiNotice: { deps: ['v:n', 'pr:rb.notice', 'cf:notice'], ign: [], ttl: 21600, run: function () { return apiNotice(); }, warm: [[]] },
    apiPoPendList: { deps: ['cf:poPend%', 'pr:' + RB_POPEND, 'job:po%'], ign: [], ttl: 1800, run: function () { return apiPoPendList(); }, warm: [[]] },
    apiVendors: { deps: ['cd:' + RB_VENDOR_CACHE], ign: [], ttl: 900, run: function () { return apiVendors(); }, warm: [[]] },      // 서버도 30분 캐시(업체 추가 때만 버림)
    apiIssueOpen: Object.assign(iss(function () { return apiIssueOpen(); }), { warm: [[]] }),
    apiIssueList: iss(function (a) { return apiIssueList(a[0]); }),
    apiIssueAll: Object.assign(iss(function () { return apiIssueAll(); }), { warm: [[]] }),
    apiQualityAll: Object.assign(std(function () { return apiQualityAll(); }), { warm: [[]] }),
    apiCloseList: Object.assign(std(function () { return apiCloseList(); }), { warm: [[]] }),
    apiItems: Object.assign(std(function () { return apiItems(); }), { warm: [[]] }),
    apiItemDbList: Object.assign(std(function (a) { return apiItemDbList(a[0]); }), { warm: [[false]] }),
    apiItemDbRefs: Object.assign(std(function (a) { return apiItemDbRefs(a[0]); }), { warm: [[]] }),
    apiPoLastPrices: Object.assign(std(function () { return apiPoLastPrices(); }), { warm: [[]] }),
    apiItemLinksMany: std(function (a) { return apiItemLinksMany(a[0]); }),
    apiNegoData: Object.assign(std(function () { return apiNegoData(); }), { warm: [[]] }),
    apiScheduleRows: std(function () { return apiScheduleRows(); }, 600)
  };
}
/** apiBomGet: 그 품목 · 구성 품목 BOM/이력만(다른 품목 저장은 안 건드림). 자기 줄이 없거나(반제품 · 이전 코드) 구성 BOM 을 못 찾은 줄이 있으면 BOM 전체 */
function mbBomGetDeps_(res, args) {
  var c = itemCodeKey_(args[0]), L = [c], all = !res || !res.rows || !res.rows.length;
  (res && res.rows || []).forEach(function (v) {
    var cc = itemCodeKey_(v.code);
    if (!/^(제품|세트|구성제품|반제품)$/.test(str_(v.type)) || !cc || cc === c) return;
    L.push(cc); if (!(res.compBom && res.compBom[cc])) all = true;
  });
  Object.keys(res && res.semiAlias || {}).forEach(function (k) { L.push(itemCodeKey_(res.semiAlias[k])); });
  var D = ['job:bom', 'cd:bom%', 'cd:blink%', 'sr:' + RB_BLINK.TAB, 'job:lk', 'pr:rb.semipin', 'pr:' + RB_BOM_SETX, 'cf:bomConf'];
  L.forEach(function (x) { if (x) { D.push('bom:' + x); D.push('bl:' + x); } });
  if (all) D.push('bom', 'bl');
  return D;
}
/** 화면과 같은 인자 정리(끝의 빈 값 · null 빼기) — 열쇠가 같게 */
function mbArgs_(a) { a = (Array.isArray(a) ? a : []).map(function (x) { return x === undefined ? null : x; }); while (a.length && (a[a.length - 1] === null || a[a.length - 1] === '')) a.pop(); return a; }
function mbArgsOk_(fn, a) {
  var s = function (x, n) { return typeof x === 'string' && x.length <= n; };
  if (JSON.stringify(a).length > 4000) return false;
  switch (fn) {
    case 'apiBomGet': case 'apiBomWhereUsed': return a.length === 1 && s(a[0], 60);
    case 'apiBomSearch': return a.length <= 1 && (a.length === 0 || s(a[0], 100));
    case 'apiIssueList': return a.length === 1 && s(a[0], 300);
    case 'apiItemLinksMany': return a.length === 1 && Array.isArray(a[0]) && a[0].every(function (x) { return s(x, 60); });
    case 'apiItemDbRefs': return a.length === 0 || (a.length === 1 && Array.isArray(a[0]) && a[0].every(function (x) { return s(x, 60); }));
    case 'apiItemDbList': return a.length === 0 || (a.length === 1 && typeof a[0] === 'boolean');
    case 'apiDailyReport': return a.length >= 1 && a.length <= 3 && /^\d{4}-\d{2}-\d{2}$/.test(String(a[0])) && !a[1] && (a.length < 3 || s(a[2], 40));
    case 'apiDailyFbSync': return a.length >= 1 && a.length <= 3 && Array.isArray(a[0]) && (a.length < 2 || Array.isArray(a[1]) || a[1] === null);
    default: return a.length === 0;
  }
}
/** 한 함수 · 인자를 계산해 사본으로. 결과에 날짜 객체가 있으면(google.script.run 은 그때 null) 사본으로 두지 않는다 */
function mbSnapOne_(fn, args) {
  var D = mbDefs_()[fn]; args = mbArgs_(args);
  if (!D || !mbArgsOk_(fn, args) || (D.ok && !D.ok(args))) return 'skip';
  var vm = sbRpc_('rb_mb_vm', {});      // 계산 '전에' — 계산 사이 바뀐 것은 사본을 틀리게 만든다(SQL 이 본다)
  if (!vm || !vm.snap) return 'novm';
  var res = D.run(args);
  if (res === undefined) res = null;
  if (typeof batchHasDate_ === 'function' && batchHasDate_(res, 0)) return 'date';
  var o = res;
  if (o && typeof o === 'object' && !Array.isArray(o) && o.timing !== undefined) { o = {}; Object.keys(res).forEach(function (k) { if (k !== 'timing') o[k] = res[k]; }); }      // 단계 시간은 그때 것이라 뺀다(화면은 안 씀)
  var d = JSON.stringify(o);
  if (d === undefined || d.length > 3000000) return 'big';
  var deps = D.depsOf ? D.depsOf(res, args) : D.deps;
  try { CacheService.getScriptCache().put('mb:pubat', String(Date.now()), 21600); } catch (eP) { /* mbCdBump_ 가 늘 알림 */ }      // 넣기 '전에' 표시(캐시 버리기 알림이 이걸 보고 다시 알린다)
  sbRpc_('rb_mb_put', { p_rows: [{ fn: fn, args: args, deps: deps, ign: D.ign || MB_IGN, snap: vm.snap, at: vm.at, ttl: D.ttl, build: RB_BUILD, d: d }] });
  return 'ok';
}
/**
 * cacheDrop_ 가 부름: 서버 캐시를 버린 쓰기 → 'cd:<열쇠>' 바뀜 기록(사본이 서버보다 옛것이 되지 않게).
 * 같은 실행에서 같은 열쇠는, 그 뒤 새 사본이 안 나왔으면 다시 알리지 않는다(mb:pubat 을 못 읽으면 늘 알림)
 */
function mbCdBump_(key) {
  key = String(key == null ? '' : key);
  if (!key || /^(perf:|gwp)/.test(key) || !mbOn_()) return;
  var last = RB_MB_CD[key] || 0;
  if (last) { var pub = null; try { pub = CacheService.getScriptCache().get('mb:pubat'); } catch (e) { pub = null; } if (pub !== null && Number(pub) < last) return; }
  try { sbRpc_('rb_mb_ev_add', { p_keys: ['cd:' + key] }); RB_MB_CD[key] = Date.now(); } catch (e2) { RB_MB_CD[key] = 0; }
}
/** 설정 속성 해시가 바뀌었으면 'pr:<키>'(서버 길 쓰기는 캐시를 안 버린다 — 1분 늦을 수 있음) */
function mbPropTick_() {
  var P = PropertiesService.getScriptProperties(), old = {}, cur = {}, ch = [];
  try { old = JSON.parse(P.getProperty('rb.mbPr') || '{}') || {}; } catch (e) { old = {}; }
  MB_PROPS.forEach(function (k) {
    var v = str_(P.getProperty(k));
    if (k === RB_POPEND) { try { var o = JSON.parse(v || '{}'); if (o && o.__chunks > 0) for (var i = 0; i < o.__chunks; i++) v += str_(P.getProperty(k + '#' + i)); } catch (eC) { /* 그대로 */ } }
    cur[k] = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, v, Utilities.Charset.UTF_8));
    if (old[k] !== cur[k]) ch.push('pr:' + k);
  });
  if (!ch.length) return 0;
  sbRpc_('rb_mb_ev_add', { p_keys: ch });
  P.setProperty('rb.mbPr', JSON.stringify(cur));
  return ch.length;
}
/** rb_conf 'mbConf' — 켜짐 · 지금 판(바뀌면 옛 판 사본은 모두 안 씀) */
function mbConfPublish_(on) {
  var want = { on: on ? '1' : '0', build: RB_BUILD }, sig = JSON.stringify(want), c = CacheService.getScriptCache();
  if (c.get('mb:conf') === sig) return;
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mbConf', v: want, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('mb:conf', sig, 600);
}
/** 자체 시험: ① 서비스 키로 사본 넣기 ② 화면과 같은 읽기 JWT 로 rb_mb_read — 꺼진 동안은 'off', 켠 뒤엔 넣은 JSON 그대로 ③ JWT 로 넣기 함수는 막힘 */
function mbSnapSelfTest_() {
  var P = PropertiesService.getScriptProperties(), st = str_(P.getProperty('rb.mbSnap'));
  if (/^ok /.test(st)) return true;
  var c = CacheService.getScriptCache(); if (c.get('mb:test')) return false; c.put('mb:test', '1', 240);
  try {
    var t = apiSbToken(); if (!t || !t.token || !t.key) throw new Error('읽기 JWT 없음');
    var call = function (fn, body) { var r = rbUf_(t.url + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', headers: { apikey: t.key, Authorization: 'Bearer ' + t.token }, payload: JSON.stringify(body), muteHttpExceptions: true }); return { code: r.getResponseCode(), body: String(r.getContentText() || '') }; };
    var r0 = mbSnapOne_('apiNotice', []); if (r0 !== 'ok') throw new Error('넣기 ' + r0);
    var a = JSON.parse(call('rb_mb_read', { p_fn: 'apiNotice', p_args: [] }).body || '{}');
    if (st !== 'on1') {
      if (a.miss !== 'off') throw new Error('꺼진 동안 읽기가 off 가 아님: ' + JSON.stringify(a).slice(0, 100));
      var bad = call('rb_mb_put', { p_rows: [] }); if (bad.code >= 200 && bad.code < 300) throw new Error('읽기 JWT 로 rb_mb_put 이 됨');
      mbConfPublish_(true); P.setProperty('rb.mbSnap', 'on1'); return false;      // 다음 1분에 켜진 채 같은 JSON 인지 본다
    }
    var want = JSON.stringify(apiNotice());
    if (typeof a.d !== 'string' || a.d !== want) { mbConfPublish_(false); throw new Error('켠 뒤 읽은 사본이 서버 결과와 다름: ' + JSON.stringify(a).slice(0, 120)); }
    P.setProperty('rb.mbSnap', 'ok ' + new Date().toISOString());
    return true;
  } catch (e) {
    P.setProperty('rb.mbSnap', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
    try { mbConfPublish_(false); } catch (eC) { /* 넘어간다 */ }
    return false;
  }
}
/**
 * 1분 작업(맞추기 · 장부 옮기기 뒤): 판 · 켜짐 올리기 → 속성 해시 → 6~24시에 '틀린' 사본만 다시(기본 목록 + 화면이 못 찾은 인자) · 20초 안
 */
function mbSnapTick_() {
  if (!sbKey_() || !sbMigDone_('m210_mb_snap')) return;
  var P = PropertiesService.getScriptProperties(), st = str_(P.getProperty('rb.mbSnap'));
  if (st === '0') { try { mbConfPublish_(false); } catch (eO) { /* 다음에 */ } return; }
  if (/^ok /.test(st)) mbConfPublish_(true);
  try { mbPropTick_(); } catch (ePr) { /* 다음 1분에 */ }
  if (!mbSnapSelfTest_()) return;
  var cT = CacheService.getScriptCache(); if (cT.get('mb:tick')) return; cT.put('mb:tick', '1', 110);      // f781: 사본 만들기는 2분마다(UrlFetch 하루 한도 — 12/16 시간당 450번)
  var h = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H')); if (h < 6) return;
  var t0 = Date.now(), D = mbDefs_(), L = [], seen = {};
  var add = function (fn, args) { args = mbArgs_(args); var k = fn + JSON.stringify(args); if (seen[k] || !D[fn] || !mbArgsOk_(fn, args)) return; seen[k] = 1; L.push({ fn: fn, args: args }); };
  RB_MB_FNS.forEach(function (fn) { var w = D[fn] && D[fn].warm; (typeof w === 'function' ? w() : (w || [])).forEach(function (a) { add(fn, a); }); });
  try { (sbRpc_('rb_mb_wants', { p_hours: 36, p_lim: 60 }) || []).forEach(function (x) { add(x.fn, x.args); }); } catch (eW) { /* 기본 목록만 */ }
  var stale = []; try { stale = sbRpc_('rb_mb_stale', { p_list: L }) || []; } catch (eS) { return; }
  var n = 0, err = [];
  for (var i = 0; i < stale.length; i++) {
    if (Date.now() - t0 > 20000 || (typeof userWaiting_ === 'function' && userWaiting_())) break;
    var x = L[stale[i].i]; if (!x) continue;
    try { if (mbSnapOne_(x.fn, x.args) === 'ok') n++; } catch (e) { err.push(x.fn + ' ' + String(e && e.message || e).slice(0, 80)); }
  }
  var c = CacheService.getScriptCache();
  if (!c.get('mb:gc')) { c.put('mb:gc', '1', 3600); try { sbRpc_('rb_mb_gc', {}); } catch (eG) { /* 다음에 */ } }
  P.setProperty('rb.mbSnapLast', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' 틀림 ' + stale.length + ' · 만듦 ' + n + ' · ' + (Date.now() - t0) + 'ms' + (err.length ? ' · 오류 ' + err.slice(0, 3).join(' / ') : ''));
}
