/* ------------------------------------------------------------------
   f614(mc · 2026-11-30 담당자 "사람이 기다리는 서버 호출 없애기") — 회사용만(개인용에 이 파일 없음 · 공용 파일은 typeof 로 부른다)
   · 서버가 미리 만든 결과를 Supabase 표 rb_mc_pub(k · v · at — SQL m220) 에 두고, 화면은 읽기 JWT(SB_TOK)로 바로 읽는다.
       stock              재고시트 입고예정(apiStockPlan 과 같은 값) — 10분 작업 warmStock_ 가 만들 때마다
       gwp:linked         GWP 와 연결된 실행판 프로젝트키 목록(apiGwpLinked 와 같은 값)
       gwp:wait           회신 대기별 GWP 상태 전부 { 프로젝트키: { 대기키: {st,sent,rs,rn} } } (apiGwpWaitState 의 M)
       gwp:in             GWP 받기 탭 전부 { 프로젝트키: {code,stage,at,design,pack} } (apiGwpInfo 의 M)
       gwp:files          실행판 파일 → GWP 보낸 상태 { 파일 경로: 'ok' | '오류: …' | '' } (gwpfMark_ 와 같은 규칙)
       gwp:state          GWP 사이트 꺼짐 표시 { down, code, msg, at }
       gwp:att:<프로젝트키> GWP 요청 첨부(apiGwpFiles 와 같은 값 · 주소 6시간) — apiGwpFiles · 1분 작업(gwpAttEnsure_ · gwpInSync_)이 GWP 상세를 읽을 때마다
       gwp:chk:<프로젝트키> 구매팀 확인 상태(apiGwpCheckGet 과 같은 값) — apiGwpCheckGet · apiGwpCheckSave 가 받을 때마다
   · doGet 이 읽기 JWT · 저장 세션을 HTML 에 같이 넣는다(mcSbBoot_) — 화면이 apiSbToken · apiNoteSession 을 따로 기다리지 않게.
   · GWP 꺼짐(Vercel 402 DEPLOYMENT_DISABLED · 5xx · 연결 실패) 차단기 gwpDown_ — 꺼진 동안 1분 작업 · 화면 읽기가 GWP 를 부르지 않는다(10분 뒤 다시 확인).
   ------------------------------------------------------------------ */
var RB_MC_MIG = 'm220_mc_pub';
var RB_MC_RAW = {};      // 이 실행에서 읽은 GWP 상세 { gid: { d } } — gwpAttList_ 가 남긴다(첨부 사본을 다시 부르지 않고 올리려고)

function mcPubOn_() { try { return !!sbKey_() && typeof sbMigDone_ === 'function' && sbMigDone_(RB_MC_MIG); } catch (e) { return false; } }
/** rb_mc_pub 에 올리기(여러 줄) — 실패해도 부른 쪽은 그대로(화면은 서버 길로) */
function mcPubPut_(rows) {
  if (!rows || !rows.length || !mcPubOn_()) return false;
  try {
    var now = new Date().toISOString();
    sbFetch_('post', '/rest/v1/rb_mc_pub?on_conflict=k', rows.map(function (r) { return { k: r.k, v: r.v === undefined ? null : r.v, at: r.at || now }; }), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    return true;
  } catch (e) {
    try { PropertiesService.getScriptProperties().setProperty('rb.mcPubErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 200)); } catch (eP) { /* 넘어간다 */ }
    return false;
  }
}
function mcPubPut1_(k, v) { return mcPubPut_([{ k: k, v: v }]); }
function mcPk_(pk) { return str_(pk).replace(/^'/, ''); }
/** gwpsLinks_ 와 같은 규칙 — 이미 읽은 gwpDone_ 결과(D)로(탭을 다시 안 읽게) */
function mcLinksOf_(D) { var L = {}; Object.keys(D || {}).forEach(function (g) { if (D[g].projKey) L[D[g].projKey] = { gwp: g, code: D[g].code }; }); return L; }

/* ---------------- 읽기 JWT · 저장 세션을 첫 화면 HTML 에 ---------------- */
/**
 * doGet 에서: { tok: apiSbToken() 와 같은 값, sess: apiNoteSession() 와 같은 값 }.
 * 세션은 계정마다 50분 기억(스크립트 캐시 · 열쇠는 계정 해시) — 그 안에 다시 열면 Supabase 왕복 없이 같은 세션(만료 12시간 그대로 · 10시간 넘게 남은 것만).
 * 토큰 · 세션은 그 계정 화면에만 들어간다(doGet 은 로그인한 사람 기준 · 다른 계정 캐시 열쇠를 알 수 없음).
 */
var RB_MC_SB_ONE = null;      // f620: 한 실행(doGet) 안에서 한 번만 — MaBoot 도 같은 토큰을 씀
function mcSbBoot_() {
  if (RB_MC_SB_ONE) return RB_MC_SB_ONE;
  var out = RB_MC_SB_ONE = {};
  if (!sbKey_()) return out;
  try { var t = apiSbToken(); if (t && t.token) out.tok = t; } catch (eT) { /* 화면이 예전처럼 받는다 */ }
  try {
    var me = str_(me_()).toLowerCase(); if (!me) return out;
    var c = CacheService.getScriptCache(), k = 'mc:sess:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, me)).slice(0, 40), s = null;
    var hit = c.get(k); if (hit) { try { s = JSON.parse(hit); } catch (eJ) { s = null; } }
    if (!(s && s.direct && s.me === me && Date.parse(s.exp) - Date.now() > 10 * 3600000)) {
      s = apiNoteSession();
      if (s && s.direct) { try { c.put(k, JSON.stringify(s), 3000); } catch (eC) { /* 넘어간다 */ } }
    }
    if (s) out.sess = s;
  } catch (eS) { /* 화면이 예전처럼 받는다 */ }
  return out;
}

/* ---------------- 재고시트 입고예정 ---------------- */
function mcStockPub_(out) { if (out && out.plan) mcPubPut1_('stock', out); }

/* ---------------- GWP 꺼짐 차단기 ---------------- */
/** 응답 코드 · 본문이 'GWP 사이트가 꺼짐 · 안 열림'인지(내용 오류 4xx 는 아님) */
function gwpDownCode_(code, body) {
  code = Number(code) || 0;
  return code === 0 || code === 402 || code === 502 || code === 503 || code === 504 || /DEPLOYMENT_(DISABLED|NOT_FOUND|PAUSED|BLOCKED)/.test(String(body || '').slice(0, 2000));
}
/** 꺼짐을 적는다 — 402 · 배포 꺼짐은 10분, 그 밖(5xx · 연결)은 3분 동안 GWP 를 부르지 않는다 */
function gwpDownNote_(code, body) {
  if (!gwpDownCode_(code, body)) return false;
  var hard = Number(code) === 402 || /DEPLOYMENT_/.test(String(body || '').slice(0, 2000));
  var m = String(body || '').match(/DEPLOYMENT_[A-Z_]+/), v = { code: Number(code) || 0, msg: m ? m[0] : String(body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120), at: new Date().toISOString() };
  try { CacheService.getScriptCache().put('gwp:down', JSON.stringify(v), hard ? 600 : 180); } catch (e) { /* 넘어간다 */ }
  try { PropertiesService.getScriptProperties().setProperty('rb.gwpDown', v.at + ' ' + v.code + ' ' + v.msg); } catch (eP) { /* 넘어간다 */ }
  return true;
}
/** 지금 꺼짐으로 보는지 — { code, msg, at } | null */
function gwpDown_() {
  try { var s = CacheService.getScriptCache().get('gwp:down'); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}
function gwpDownMsg_(d) {
  d = d || gwpDown_() || {};
  return 'GWP 사이트가 지금 열리지 않습니다(' + (d.code || '연결 안 됨') + (d.msg ? ' ' + d.msg : '') + ') — GWP 가 다시 켜지면 저절로 이어집니다';
}
/** GWP 를 부른 결과(UrlFetch 응답)를 보고 꺼짐을 적는다. 돌려줌 = 꺼짐이면 true */
function gwpDownSeen_(res) {
  try { return gwpDownNote_(res.getResponseCode(), String(res.getContentText() || '').slice(0, 2000)); } catch (e) { return false; }
}

/* ---------------- GWP 결과 올리기 ---------------- */
/** 프로젝트키 → { gid, code } — gwpcOf_ 와 같은 규칙(L = gwpsLinks_() 한 번 읽은 것 · d = 이미 받은 GWP 상세가 있으면 다시 안 부름) */
function mcGwpX_(L, pk, d) {
  pk = mcPk_(pk); if (!pk) return null;
  var x = L[pk]; if (!x) return null;
  var code = str_(x.code);
  if (!/^GWP-/i.test(code)) {
    var c = CacheService.getScriptCache(), k = 'gwpc:code:' + x.gwp, v = c.get(k);
    if (v) code = v;
    else if (d) { var pj = d.project || d; code = str_(pj.code || pj.project_code || pj.projectCode || code); if (code) c.put(k, code, 21600); }
    else return gwpcOf_(pk);
  }
  return { gid: x.gwp, code: code };
}
/** GWP 상세(d)를 이미 받았을 때 그 프로젝트 첨부 사본을 올린다(apiGwpFiles 와 같은 값 · 서버 캐시도 같이) */
function mcGwpAttPub_(L, gid, d) {
  var R = mcGwpAttRows_(L, gid, d);
  return R.length && mcPubPut_(R) ? R.length : 0;
}
/** f781: 올릴 줄만 만든다(부른 쪽이 여러 프로젝트를 모아 한 번에 mcPubPut_) */
function mcGwpAttRows_(L, gid, d) {
  if (!d || !mcPubOn_()) return [];
  var R = [];
  Object.keys(L).forEach(function (pk) {
    if (L[pk].gwp !== gid) return;
    var x = mcGwpX_(L, pk, d); if (!x || x.gid !== gid) return;
    var out = gwpcFilesOut_(x, d);
    try { CacheService.getScriptCache().put('gwpc:att:' + x.gid, JSON.stringify(out), 18000); } catch (e) { /* 넘어간다 */ }
    R.push({ k: 'gwp:att:' + pk, v: out });
  });
  return R;
}
/** 실행판 파일 → GWP 보낸 상태(gwpfMark_ 와 같은 규칙) { 경로: 상태 } — 10분 캐시(gwpfSync_ 가 쓰면 버림) */
function mcGwpFilesMap_() {
  var hit = cacheGet_('mc:gwpf'); if (hit) return hit;
  var sh = ss_().getSheetByName(RB_GWPF_TAB), M = sh ? gwpfSent_(sh) : {}, out = {};
  Object.keys(M).forEach(function (p) { var s = M[p]; out[p] = s.att ? 'ok' : s.err ? '오류: ' + s.err.slice(0, 200) : ''; });
  try { cachePut_('mc:gwpf', out, 600); } catch (e) { /* 넘어간다 */ }
  return out;
}
/**
 * 1분 작업: GWP 화면 읽기 사본(gwp:linked · gwp:wait · gwp:in · gwp:files · gwp:state)을 바뀐 것만 올린다.
 * 서버 함수들과 같은 캐시 · 같은 만들기 함수를 써서 값이 같다(apiGwpLinked · apiGwpWaitState · apiGwpInfo · gwpfMark_).
 */
function mcGwpPublish_() {
  if (!mcPubOn_() || typeof gwpHasKey_ !== 'function' || !gwpHasKey_()) return;
  var c = CacheService.getScriptCache(), P = PropertiesService.getScriptProperties(), H = {};
  try { H = JSON.parse(P.getProperty('rb.mcGwpHash') || '{}') || {}; } catch (e) { H = {}; }
  var rows = [], add = function (k, f) {
    var v; try { v = f(); } catch (eF) { return; }
    var h = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(v))).slice(0, 22);
    var stale = !H['@' + k] || Date.now() - Number(H['@' + k]) > 600000;      // 바뀌지 않아도 10분마다 시각을 새로(화면이 '오래된 사본'으로 보지 않게)
    if (H[k] === h && !stale) return;
    rows.push({ k: k, v: v }); H[k] = h; H['@' + k] = String(Date.now());
  };
  add('gwp:linked', function () { return apiGwpLinked(); });
  add('gwp:wait', function () { return gwprStateAll_(); });
  add('gwp:in', function () { return gwpInAll_(); });
  add('gwp:files', function () { return mcGwpFilesMap_(); });
  add('gwp:state', function () { var d = gwpDown_(); return d ? { down: 1, code: d.code, msg: d.msg, at: d.at } : { down: 0 }; });
  if (rows.length && mcPubPut_(rows)) { try { P.setProperty('rb.mcGwpHash', JSON.stringify(H)); P.setProperty('rb.mcGwpPub', new Date().toISOString() + ' ' + rows.map(function (r) { return r.k; }).join(',')); } catch (eP) { /* 넘어간다 */ } }
}
