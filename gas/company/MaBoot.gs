/**
 * ============================================================
 * f614(안) 첫 화면 · 다시 읽기를 서버 없이 — 화면이 Supabase 사본으로 '서버와 같은 결과'를 만든다(회사만)
 * ------------------------------------------------------------
 * 예전: 첫 화면 · 다시 읽기(apiBootstrap · apiProgressOnly · apiLinesOnly · apiGetLines)는 Apps Script 를 불러 3~8초.
 * 이제: 화면이 rb_ma_boot(SQL m200 · 읽기 JWT)로 발주 DB · 진행 · 지급 · 샘플 사본 줄과 이 파일이 올린 표시(rb_conf 'maConf')를
 *       한 번에(한 스냅숏) 받고, **서버 코드 그대로**(doGet 이 함수 원본을 toString 으로 HTML 에 넣는다 — maBundle_)를
 *       브라우저에서 돌려 같은 결과 객체를 만든다. 손으로 베낀 사본이 없으니 서버 함수를 고치면 화면도 그대로 따라간다.
 *  · 서버 입출력(시트 · 속성 · 캐시 · 잠금 · Supabase)은 화면이 흉내 낸다(maRt): 시트는 Supabase 사본(흉내 탭 — 서버의 첫 화면 읽기 RB_READ_SB 와 같은 길),
 *    스크립트 속성 · 캐시는 이 파일이 올린 목록(MA_PROPS · MA_CACHE)만, 그 밖의 시트 열기 · 잠금 · 쓰기 · 외부 호출을 하려 하면
 *    '서버 길' 표시(MA_FALLBACK) → 화면은 예전처럼 서버를 부른다(그 서버가 정리 쓰기를 한다).
 *  · 서버로 남는 조건(표시 maConf.on · rb_ma_boot 의 off): 그 탭 Supabase 먼저 꺼짐 · 시트 앞섬(dirty) · 사본 없음/다른 판 · 머리글 다름 ·
 *    진행 장부(pgJ)에 그 모드 건 · 설정 · 단계가 방금 바뀜(maMetaGen) · 표시가 10분 넘게 안 올라옴 · 브라우저 시간대가 서울이 아님 ·
 *    정리 쓰기가 필요한 경우(진행 기록 옮기기 · 담당 칸 맞추기 · 실행판ID 겹침/빈칸 · 샘플 ID · 갈라진 샘플 진행 기록).
 *  · 정리 쓰기(진행 기록 옮기기 · 입고일정 변경 초기화 · 품의번호 자동 상신)는 예전엔 화면이 10분마다 부르던 '통째로 다시 읽기'가 했다 →
 *    10분 작업 maDeepTick_ 이 같은 apiBootstrap(1) 을 서버에서 한 번(서버 전체 10분에 한 번 — 예전 rows:deepAt 규칙 그대로).
 * ============================================================
 */

/** 묶음에 넣을 뿌리 함수(화면이 부르는 것) — 여기서 닿는 서버 함수 · 상수를 원본 그대로 넣는다 */
var MA_ROOTS = ['maBootCore_', 'maProgOnly_', 'maLinesOnly_', 'maGetLines_'];
/** 화면이 같은 이름으로 대신 주는 함수(서버 입출력) — 묶음에 넣지 않는다 */
var MA_STUBS = ['sbKey_', 'sbUrl_', 'sbGetAllRaw_', 'sbFetch_', 'sbRpc_', 'sbFetchAllRetry_', 'sbHttp_', 'sbSql_', 'readExtras_', 'slackNewCodeHook_', 'buildAge_',
  'lockWhoMark_', 'appendHist_', 'appendHistRows_', 'writeAudits_', 'bumpVer_', 'flushVer_', 'sbVerPut_', 'pgConfPublish_', 'pdConfPublish_', 'lnGatePublish_',
  'sm2ConfPublish_', 'odConfPublish_', 'maConfPublish_', 'maMetaBump_',
  // 쓰기 길(막이) — 화면은 부르면 '서버 길'(읽기에서 불릴 일이 없지만, 불리면 서버가 하게)
  'drainJournal_', 'tvVirtualCommit_', 'pgxDrainIn_', 'pdxDrainIn_', 'podbDrain_', 'podbDefer_', 'sampleRepDrain_', 'tvRepApply_', 'tvRepDrain_', 'lnPostApply_',
  'syncOrderFromLines_', 'linesRepDrain_', 'lnDbDrainIn_', 'lnDbDrainIn0_', 'smDbDrainIn_', 'smDbDrainIn0_', 'sampleRepApply_', 'linesRepApply_', 'tvMerge3_',
  'lowerStatesLocked_', 'bumpStatesLocked_', 'triggerEnsure_', 'writeOwnerCells_', 'writeProgRows_', 'autoSubmit_', 'etaResets_', 'pjDrainIn_', 'apRebuildLater_', 'tvDirty_'];
/** 화면 흉내 서비스(Apps Script 전역) */
var MA_SVC = ['Utilities', 'CacheService', 'PropertiesService', 'LockService', 'SpreadsheetApp', 'Session', 'UrlFetchApp', 'ScriptApp', 'HtmlService',
  'ContentService', 'DriveApp', 'MailApp', 'GmailApp', 'Logger', 'console', 'XmlService', 'Drive', 'DocumentApp'];
/** 화면에 내리는 스크립트 속성(이름 그대로 · 이것만) — 비밀값(SB_KEY · SB_JWT · SB_PAT · 슬랙 주소)은 절대 넣지 않는다 */
var MA_PROPS = ['SB_PODB_FIRST', 'SB_LINES_FIRST', 'SB_SAMPLE_FIRST', 'SB_PG_FIRST', 'SB_SP_FIRST', 'SB_PODB_LATER', 'SB_ISSUE_FIRST', 'SB_QUAL_FIRST', 'SB_BLINK_FIRST',
  'rb.pdHead', 'rb.pddirty', 'rb.pdmirror', 'rb.pgdirty', 'rb.pgmirror', 'rb.spdirty', 'rb.spmirror', 'rb.lndirty', 'rb.lnmirror', 'rb.smdirty', 'rb.smmirror',
  'rb.unadopt2', 'rb.sbMig', 'rb.csetDb', 'rb.buildDeployed', 'rb.buildSeen', 'rb.steps.v2', 'rb.pgDirect', 'rb.pdDirect', 'rb.poPendSb'];
var MA_PROP_DENY = /^(SB_KEY|SB_JWT|SB_PAT|SB_ANON)$|slack|hook|secret|token|key$/i;
/** 화면에 내리는 서버 캐시(열쇠) — 서버 첫 화면이 같은 값을 쓰는 것만(머리글 · 설정) */
function maCacheKeys_() { return [metaKey_('po'), metaKey_('sample'), 'hdr:status:v4', 'keycols:v4:status']; }
/** 묶음 상태 변수 — 실행 중 바뀐 값 대신 처음 값(doGet 이 앞서 무엇을 읽었든) */
var MA_RESET = { RB_SS: 'null', RB_SHEETS: 'null', RB_COLS_MEMO: 'null', RB_KEYCOLS_MEMO: '{}', RB_READ_SB: 'false', RB_READ_SHIMS: '{}', RB_BOOT_CAP: 'false',
  RB_TV_DEFS: 'null', RB_TVS: '{}', RB_TVX: 'null', RB_SBL: 'null', RB_SBS: 'null', RB_PDL: 'null', RB_LV: 'null', RB_SV: 'null', RB_TZ: 'null', RB_EDITOR_OK: 'false',
  RB_ME_AS: "''", RB_SCOL_RUN: 'null', RB_PD_W: 'null', RB_PD_WATCH: '{}', RB_LOCK_OBJ: 'null', RB_IS_BG: 'false', RB_CSET_MEMO: 'null', RB_V2_DONE: 'null', RB_ACT: 'null' };
var MA_SRC_V = 'ma1';
/** JS 내장 전역(묶음에 넣지 않는다 — 브라우저에도 있다) */
var MA_JS_BUILTIN = ('globalThis Infinity NaN undefined eval isFinite isNaN parseFloat parseInt decodeURI decodeURIComponent encodeURI encodeURIComponent escape unescape ' +
  'Object Function Array Number Boolean String Symbol BigInt Date RegExp Error EvalError RangeError ReferenceError SyntaxError TypeError URIError AggregateError ' +
  'Promise Proxy Reflect Map Set WeakMap WeakSet WeakRef FinalizationRegistry JSON Math Intl Atomics ArrayBuffer SharedArrayBuffer DataView ' +
  'Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array ' +
  'WebAssembly arguments this Blob Browser Charts CardService DataStudioApp FormApp GroupsApp LanguageApp Maps SitesApp SlidesApp CalendarApp ContactsApp Jdbc MimeType').split(' ');      // 묶음 모양이 바뀌면 올린다(캐시 열쇠)

function maGlobal_() { return (function () { return this; })(); }      // eslint-disable-line no-invalid-this

/** 이름 찾기용 — 주석 · 글자(따옴표 안) · 정규식 안을 빼고 코드만(주석에 적힌 함수 이름까지 묶음에 넣지 않게). '.이름'(속성)도 뺀다 */
function maCodeOnly_(s) {
  s = String(s); var out = '', i = 0, n = s.length, prev = '';
  while (i < n) {
    var c = s.charAt(i), d = s.charAt(i + 1);
    if (c === '/' && d === '/') { while (i < n && s.charAt(i) !== '\n') i++; continue; }
    if (c === '/' && d === '*') { var e = s.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; out += ' '; continue; }
    if (c === "'" || c === '"' || c === '`') { i++; while (i < n && s.charAt(i) !== c) { if (s.charAt(i) === '\\') i++; i++; } i++; out += ' "" '; prev = '"'; continue; }
    if (c === '/' && /^$|[(,=:[!&|?{};+\-*%<>~^]$/.test(prev)) {      // 정규식
      i++; var cls = false;
      while (i < n) { var x = s.charAt(i); if (x === '\\') { i += 2; continue; } if (x === '[') cls = true; else if (x === ']') cls = false; else if (x === '/' && !cls) break; else if (x === '\n') break; i++; }
      i++; while (i < n && /[a-z]/.test(s.charAt(i))) i++; out += ' /r/ '; prev = '/'; continue;
    }
    if (c === '.' && /[A-Za-z_$]/.test(d)) { i++; while (i < n && /[\w$]/.test(s.charAt(i))) i++; out += '.p'; prev = 'p'; continue; }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}
/** 값 → JS 글자(평범한 자료 · 정규식 · 날짜만). 함수 · 시트 같은 서버 물건이 들어 있으면 null(처음 값으로 본다) */
function maSer_(v, d) {
  d = d || 0;
  if (d > 30) throw new Error('깊음');
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  var t = typeof v;
  if (t === 'number' || t === 'boolean') return String(v);
  if (t === 'string') return JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  if (v instanceof RegExp) return v.toString();
  if (v instanceof Date) return 'new Date(' + v.getTime() + ')';
  if (Array.isArray(v)) return '[' + v.map(function (x) { return maSer_(x, d + 1); }).join(',') + ']';
  if (t === 'object') {
    var pr = Object.getPrototypeOf(v);
    if (pr !== Object.prototype && pr !== null) throw new Error('서버 물건');
    return '{' + Object.keys(v).map(function (k) { return JSON.stringify(k) + ':' + maSer_(v[k], d + 1); }).join(',') + '}';
  }
  throw new Error('함수');
}

/**
 * 화면 묶음 — 뿌리(MA_ROOTS)에서 닿는 사용자 함수 · 상수를 원본 그대로(toString) 모은다.
 * 사용자 선언(전역에 지울 수 없는 칸)만: 내장(JSON · Date …)은 지울 수 있는 칸이라 빠진다. 서비스 · 흉내 함수는 화면이 준다.
 * 돌려줌 { src, fns, vars, n } — 판마다 캐시(첫 doGet 이 만든다)
 */
function maBundle_() {
  var ck = 'ma:src:' + MA_SRC_V + ':' + RB_BUILD;
  try { var hit = cacheGet_(ck); if (hit && hit.src) return hit; } catch (eC) { /* 만든다 */ }
  var G = maGlobal_(), skip = {}, seen = {}, q = MA_ROOTS.slice(), fns = [], vars = [], protos = [], fnNames = [], varNames = [], protoDone = {};
  MA_STUBS.concat(MA_SVC).concat(MA_JS_BUILTIN).forEach(function (n) { skip[n] = 1; });
  var scan = function (s) { (maCodeOnly_(s).match(/[A-Za-z_$][\w$]*/g) || []).forEach(function (w) { if (!seen[w] && !skip[w]) q.push(w); }); };
  var fnText = function (f) { var s = Function.prototype.toString.call(f); return (/\{\s*\[native code\]\s*\}\s*$/.test(s) || !/^function[\s(*]/.test(s)) ? '' : s; };
  var drain = function () {
    while (q.length) {
      var n = q.shift();
      if (seen[n] || skip[n]) continue;
      seen[n] = 1;
      if (!Object.prototype.hasOwnProperty.call(G, n)) continue;      // 전역에 있는 이름만(지역 변수 · 속성 이름은 건너뜀)
      var v = G[n];
      if (typeof v === 'function') {
        var s = fnText(v);
        if (!s) continue;
        fns.push(s); fnNames.push(n); scan(s);
      } else {
        var txt;
        if (Object.prototype.hasOwnProperty.call(MA_RESET, n)) txt = MA_RESET[n];
        else { try { txt = maSer_(v); } catch (eS) { txt = 'null'; } }
        vars.push('var ' + n + ' = ' + txt + ';'); varNames.push(n); scan(txt);
      }
    }
  };
  // 생성자 원형(흉내 시트 SampleShim_ · TabShim_ · LinesShim_ …): 파일 맨 위에서 붙인 메서드 · 원형 잇기도 그대로(toString 은 함수 본문만이라)
  var ctorOf = function (pr) {
    for (var i = 0; i < fnNames.length; i++) { var f = G[fnNames[i]]; if (f && f.prototype === pr) return fnNames[i]; }
    var w = Object.getOwnPropertyNames(G).filter(function (k) { if (skip[k]) return false; try { return typeof G[k] === 'function' && G[k].prototype === pr; } catch (eK) { return false; } })[0];
    if (w) { q.push(w); drain(); }
    return w || '';
  };
  drain();
  for (var round = 0; round < 20; round++) {
    var more = false;
    for (var pi = 0; pi < fnNames.length; pi++) {
      var nm = fnNames[pi];
      if (protoDone[nm]) continue;
      protoDone[nm] = 1; more = true;
      var P0 = G[nm] && G[nm].prototype;
      if (!P0) continue;
      var keys = Object.getOwnPropertyNames(P0).filter(function (k) { return k !== 'constructor'; });
      var par = Object.getPrototypeOf(P0);
      if (par && par !== Object.prototype) { var pn = ctorOf(par); if (pn) protos.push('Object.setPrototypeOf(' + nm + '.prototype, ' + pn + '.prototype);'); }
      keys.forEach(function (k) {
        var v2 = P0[k], t2;
        if (typeof v2 === 'function') { t2 = fnText(v2); if (!t2) return; }
        else { try { t2 = maSer_(v2); } catch (eS2) { return; } }
        protos.push(nm + '.prototype[' + JSON.stringify(k) + '] = ' + t2 + ';'); scan(t2);
      });
      drain();
    }
    if (!more) break;
  }
  var setter = 'function __maSet(n, v) { switch (n) {' + varNames.map(function (n) { return 'case ' + JSON.stringify(n) + ': ' + n + ' = v; return;'; }).join(' ') + '} }';
  var getter = 'function __maGet(n) { switch (n) {' + varNames.map(function (n) { return 'case ' + JSON.stringify(n) + ': return ' + n + ';'; }).join(' ') + '} }';
  var exp = 'return { set: __maSet, get: __maGet, fn: {' + fnNames.map(function (n) { return JSON.stringify(n) + ': ' + n; }).join(',') + '} };';
  var head = MA_STUBS.concat(MA_SVC).map(function (n) { return 'var ' + n + ' = __E.' + n + ';'; }).join('\n');
  var src = '(function (__E) {\n' + head + '\n' + vars.join('\n') + '\n' + fns.join('\n') + '\n' + protos.join('\n') + '\n' + setter + '\n' + getter + '\n' + exp + '\n})';
  var out = { src: src, n: fnNames.length, nv: varNames.length, len: src.length, build: RB_BUILD };
  try { cachePut_(ck, out, 21600); } catch (eP) { /* 다음에 다시 만든다 */ }
  return out;
}

/** doGet 이 </head> 앞에 넣는 글자 — 나(me) · 읽기 열쇠(apiSbToken) · 묶음. 못 만들면 '' (화면은 예전 길) */
function maDocInject_() {
  try {
    if (!sbKey_() || !sbMigDone_('m200_ma_boot')) return '';
    if (str_(PropertiesService.getScriptProperties().getProperty('rb.maBoot')) === '0') return '';      // 끄개
    var b = maBundle_(), tok = null;
    try { var mcB = typeof mcSbBoot_ === 'function' ? mcSbBoot_() : null; tok = (mcB && mcB.tok) || apiSbToken(); } catch (eT) { tok = null; }      // f620: mc(doGet __MC_SB)가 이미 만든 토큰을 같이 씀(두 번 안 만듦)
    var env = { me: str_(me_()), tok: tok && tok.token ? tok : null, at: Date.now(), n: b.n };
    var safe = function (s) { return String(s).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'); };
    return '<script>window.__MA_ENV=' + safe(JSON.stringify(env)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + ';window.__MAF=' + safe(b.src) + ';</script>';
  } catch (e) {
    try { PropertiesService.getScriptProperties().setProperty('rb.maErr', new Date().toISOString() + ' 묶음 ' + String(e && e.message || e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ }
    return '';
  }
}

/* ------------------------------------------------------------
 * 표시(rb_conf 'maConf') — 1분 작업 · 설정/단계 바뀜 · 시트 앞섬이 올린다
 * ------------------------------------------------------------ */
/** 설정 · 단계 사본 — 서버 첫 화면과 같은 곳(캐시 metaKey_, 없으면 시트) */
function maMetaOf_(mode) {
  var m = cacheGet_(metaKey_(mode));
  if (m && m.cfg && m.steps) return m;
  var cfg = readConfig_(), steps = readSteps_(mode);
  return { cfg: cfg, steps: steps, links: linksFromConfig_(cfg), linkDefs: readLinkDefs_(cfg), ownerEmail: owner_(), builtAt: Date.now() };
}
function maConfBuild_() {
  var P = PropertiesService.getScriptProperties(), all = P.getProperties(), props = {}, cache = {}, on = {}, why = {};
  MA_PROPS.forEach(function (k) { if (!MA_PROP_DENY.test(k) && all[k] != null) props[k] = String(all[k]); });
  var meta = { po: maMetaOf_('po'), sample: maMetaOf_('sample') };
  cache[metaKey_('po')] = meta.po; cache[metaKey_('sample')] = meta.sample;
  ['hdr:status:v4', 'keycols:v4:status'].forEach(function (k) { var v = cacheGet_(k); if (v) cache[k] = v; });
  var off = function (m, w) { if (!why[m]) why[m] = w; };
  if (typeof tvOn_ !== 'function' || tvOn_('pd') !== true) off('po', '발주 DB Supabase 먼저 꺼짐');
  if (all['rb.pddirty']) off('po', '발주 DB 시트 앞섬');
  if (!linesSbFirstOn_()) off('po', '지급 줄 Supabase 먼저 꺼짐');
  if (all['rb.lndirty']) off('po', '지급 줄 시트 앞섬');
  if (tvOn_('pg') !== true) off('po', '진행 기록 Supabase 먼저 꺼짐');
  if (all['rb.pgdirty']) off('po', '진행 기록 시트 앞섬');
  if (!sampleSbFirstOn_()) off('sample', '샘플 Supabase 먼저 꺼짐');
  if (all['rb.smdirty']) off('sample', '샘플 시트 앞섬');
  if (tvOn_('sp') !== true) off('sample', '샘플 진행 기록 Supabase 먼저 꺼짐');
  if (all['rb.spdirty']) off('sample', '샘플 진행 기록 시트 앞섬');
  if (typeof poPendSbOn_ !== 'function' || !poPendSbOn_()) off('po', '상신 대기 Supabase 원본 아님');
  if (all['rb.maBoot'] === '0') { off('po', '끔(rb.maBoot=0)'); off('sample', '끔(rb.maBoot=0)'); }
  ['po', 'sample'].forEach(function (m) { on[m] = why[m] ? '0' : '1'; });
  var ex = {}; try { ex = readExtras_(); } catch (eX) { ex = null; }
  if (ex === null || JSON.stringify(ex).length > 300000) { on.po = '0'; why.po = why.po || '부가정보 탭 읽기 실패 · 너무 큼'; ex = {}; }
  var slack = -1; try { slack = typeof slackNewCodeHook_ === 'function' ? (slackNewCodeHook_() ? 1 : 0) : -1; } catch (eS) { slack = -1; }
  var mg = ''; try { mg = cacheGen_('meta'); } catch (eG) { mg = ''; }
  return { at: new Date().toISOString(), build: RB_BUILD, on: on, why: why, props: props, cache: cache, extras: ex, slack: slack, owner: str_(owner_()), mg: mg };
}
/** 바뀌었거나 force 일 때만 올린다(1분 작업은 2분마다는 꼭 — 화면은 10분 넘은 표시를 믿지 않는다) */
function maConfPublish_(force) {
  if (!sbKey_() || !sbMigDone_('m200_ma_boot')) return null;
  var c = maConfBuild_(), cc = CacheService.getScriptCache();
  var sig = pgHash_(JSON.stringify([c.on, c.why, c.props, c.cache, c.extras, c.slack, c.owner, c.mg, c.build]));
  if (!force && cc.get('ma:conf') === sig && cc.get('ma:confAt')) return c;
  // f789(담당자 '저장 · 새로고침 다 느림'): 첫 화면 직접 읽기가 12/11 부터 거의 늘 '설정 · 단계가 바뀐 뒤 새 표시 전'으로 서버 길(8~19초)이었다 —
  //  maMetaGen.g(바꾼 쪽이 쓴 값)와 maConf.mg(이 표시를 만들 때 본 세대)가 다시 맞춰지지 않았다: 세대 캐시(meta:gen · 6시간)가 사라지면 mg '' ·
  //  목록 직접 저장(rb_cset_do)은 'cset:<ms>' 를 써 서버 세대와 영영 다름. → 표시를 올릴 때 지금 세대가 만들 때 본 것과 같으면 maMetaGen 도 그 값으로(같은 요청).
  var rowsUp = [{ k: 'maConf', v: c, at: c.at }];
  if (cacheGen_('meta') === c.mg) rowsUp.push({ k: 'maMetaGen', v: { g: c.mg, at: c.at, by: 'maConf' }, at: c.at });
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', rowsUp, { Prefer: 'resolution=merge-duplicates,return=minimal' });
  cc.put('ma:conf', sig, 600); cc.put('ma:confAt', '1', 120);
  return c;
}
/** 설정 · 단계 캐시를 버릴 때(cacheGenBump_('meta')) — 화면이 옛 설정으로 그리지 않게 바로 알린다. 새 표시는 다음 1분 작업이 */
function maMetaBump_() {
  try {
    if (!sbKey_() || !sbMigDone_('m200_ma_boot')) return;
    sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'maMetaGen', v: { g: cacheGen_('meta'), at: new Date().toISOString() }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    try { CacheService.getScriptCache().remove('ma:conf'); } catch (eC) { /* 넘어간다 */ }
  } catch (e) { /* 1분 작업이 다시 */ }
}
/** 새 판 표시(doGet) — 화면 checkVer 가 apiVer 대신 본다(rb_ma_ver). 판마다 한 번 · 6시간마다 */
function maBuildMark_() {
  try {
    if (!sbKey_() || !sbMigDone_('m200_ma_boot')) return;
    var c = CacheService.getScriptCache(), k = 'ma:bmark:' + RB_BUILD;
    if (c.get(k)) return;
    var seen = str_(PropertiesService.getScriptProperties().getProperty('rb.buildSeen'));
    var at = seen.split('|')[0] === RB_BUILD ? Number(seen.split('|')[1]) || Date.now() : Date.now();
    sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'maBuild', v: { b: RB_BUILD, seen: at, sv: str_(c.get('rb:stepsv')), at: new Date().toISOString() }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    c.put(k, '1', 21600);
  } catch (e) { /* 다음 화면이 */ }
}
/** 1분 작업 — 표시 올리기 */
function maTick_() {
  try { maConfPublish_(false); } catch (e) { try { PropertiesService.getScriptProperties().setProperty('rb.maErr', new Date().toISOString() + ' 표시 ' + String(e && e.message || e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ } }
}
/**
 * 10분 작업 — 예전에 화면이 10분마다 부르던 '시트 통째로 다시 읽기'(apiBootstrap(1))를 서버가 한 번.
 * 정리 쓰기(진행 기록 옮기기 · 입고일정 변경 초기화 · 품의번호 자동 상신 · 담당 칸 맞추기)는 그 길에서만 일어난다. 서버 전체 10분에 한 번(rows:deepAt).
 */
function maDeepTick_() {
  ['po', 'sample'].forEach(function (mode) {
    try {
      var at = Number(CacheService.getScriptCache().get('rows:deepAt:' + mode) || 0);
      if (Date.now() - at < 600000) return;
      apiBootstrap(1, mode);
    } catch (e) { try { console.log('maDeepTick_ ' + mode + ': ' + e.message); } catch (e2) { /* 넘어간다 */ } }
  });
}

/* ------------------------------------------------------------
 * 화면에서 도는 함수(묶음 뿌리) — 서버 함수와 같은 결과. 서버에서도 돌 수 있다(시험 · 비교용)
 * ------------------------------------------------------------ */
/**
 * apiBootstrap0_ 느린 길(시트를 새로 읽음)과 같은 결과 — 시트 대신 Supabase 사본(RB_READ_SB), 설정 · 단계는 서버 캐시 사본(metaKey_).
 * 다른 점: 정리 쓰기가 필요하면 하지 않고 서버 길로(던짐 MA_FALLBACK). 입고일정 초기화 · 자동 상신 검사(fresh)는 서버 캐시 길처럼 하지 않는다(10분 작업이 함).
 */
function maBootCore_(mode) {
  mode = (mode === 'sample') ? 'sample' : 'po';
  var t0 = Date.now(), t = { ma: 1 };
  var prevR = RB_READ_SB;
  RB_READ_SB = true; RB_READ_SHIMS = {};
  try {
    var metaC = cacheGet_(metaKey_(mode));
    if (!metaC || !metaC.cfg || !metaC.steps) throw new Error('MA_FALLBACK 설정 사본 없음');
    var cfg = metaC.cfg, steps = metaC.steps;
    t.metaCached = true;
    var rows = (mode === 'sample') ? readSampleRows_(cfg) : readOrderRows_(cfg, t);
    var canW = RB_EDITOR_OK || editorOk_(cfg, metaC.ownerEmail);
    t.readOnly = !canW;
    if (canW && reconcileNeeded_(readProgress_(mode), rows, steps, mode, false, cfg)) throw new Error('MA_FALLBACK 진행 기록 옮기기');
    var p = readProgress_(mode);
    try { journalOverlay_(p.map, mode); } catch (eO) { /* 넘어간다 */ }
    var metaNew = { cfg: cfg, steps: steps, links: metaC.links, linkDefs: metaC.linkDefs, ownerEmail: metaC.ownerEmail, builtAt: Date.now() };
    rows.forEach(function (r) {
      var rec = findProg_(p, r.id);
      attachProg_(r, rec);
      r.updatedAt = rec ? rec.updatedAt : '';
    });
    if (mode === 'po' && canW && rows.some(function (r) { return r.statusRow >= 2 && r.ownerManual && !r.sheetOwner && r.owner && r.owner !== '미지정'; })) throw new Error('MA_FALLBACK 담당 칸 맞추기');
    t.total = Date.now() - t0;
    return bootResult_(mode, metaNew, rows, isAdmin_(cfg), t);
  } finally { RB_READ_SB = prevR; RB_READ_SHIMS = {}; }
}
/** apiProgressOnly 와 같은 결과(Supabase 사본) */
function maProgOnly_(mode) { var prevR = RB_READ_SB; RB_READ_SB = true; RB_READ_SHIMS = {}; try { return apiProgressOnly(mode); } finally { RB_READ_SB = prevR; RB_READ_SHIMS = {}; } }
/** apiLinesOnly 와 같은 결과 */
function maLinesOnly_() { var prevR = RB_READ_SB; RB_READ_SB = true; RB_READ_SHIMS = {}; try { return apiLinesOnly(); } finally { RB_READ_SB = prevR; RB_READ_SHIMS = {}; } }
/** apiGetLines 와 같은 결과 */
function maGetLines_(id) { var prevR = RB_READ_SB; RB_READ_SB = true; RB_READ_SHIMS = {}; try { return apiGetLines(id); } finally { RB_READ_SB = prevR; RB_READ_SHIMS = {}; } }
