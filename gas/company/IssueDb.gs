/**
 * ============================================================
 * 이슈 저장 — Supabase 함수 직접(2026-11-11 담당자 · 속도 B ③ 첫 저장) · 회사용만
 * ------------------------------------------------------------
 *  · 이슈 탭(_실행판_이슈)은 이미 Supabase 가 원본(TabShim). 저장(등록 · 고치기 · 피드백 · 다시 열기 · 지우기)을 Supabase 함수 rb_iss_save 하나로 —
 *    화면은 세션 표(rb_session · 저장 권한 editor)로 직접 부르고(서버 3~5초를 건너뜀), 서버 길(apiIssue*)도 같은 함수(rb_iss_save_srv)를 부른다.
 *    → 저장하는 곳이 하나라 순서가 섞이지 않는다(함수 안 advisory lock).
 *  · 규칙은 Issues.js 의 …0_ 함수와 같다(빈 내용 · 대상키 · 확인된 이슈는 못 고침/못 지움 · 자동 이슈 피드백은 줄을 만든다).
 *  · 시트는 보기용 사본 — 함수가 rb_tab_job 에 맞추기 일을 남기고, 1분 작업(issJobDrain_)이 기존 맞추기(tvRepApply_)로 실제 탭에 쓴다.
 *    전체 맞추기(시트 → Supabase · tvSbFullSync_)는 그 전에 남은 일을 먼저 쓴다(안 그러면 시트에 아직 없는 저장을 지운다).
 *  · 켜기: SQL m005_iss_db 뒤 1분 작업 자체 시험(issDbSelfTest_) 통과 → rb.issDb = ok.
 * ============================================================
 */
function issDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.issDb'))) && typeof tvOn_ === 'function' && tvOn_('is'); } catch (e) { return false; } }

/** 서버 길: 같은 Supabase 함수(서비스 키). 오류는 함수가 낸 문구 그대로 */
function issDbRpc_(op, args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/rb_iss_save_srv', { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify({ p_email: str_(me_()).toLowerCase(), p_op: op, p_args: args || {} }), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('이슈 저장 실패(Supabase ' + code + ')')); }
  return txt ? JSON.parse(txt) : null;
}
function issDbDone_() { try { issDrop_(); } catch (e) { /* 넘어간다 */ } try { dailyDirty_(); } catch (e2) { /* 넘어간다 */ } try { journalTriggerEnsure_(true); } catch (e3) { /* 넘어간다 */ } }

function tabJobDrainIn_(k) {
  if (!sbKey_()) return 0;
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.' + k + '&done_at=is.null&order=id&limit=' + (RB_IS_BG ? 60 : 200)) || [];      // f503(sf2): 1분 작업은 한 번에 60개(잠금을 오래 쥐지 않게 — 남은 일은 다음 1분에)
  if (!L.length) return 0;
  var d = k === 'cl' ? { k: 'cl', tab: RB_CLOSE_TAB, head: RB_CLOSE_HEAD, key: [1], label: '마감' } : tvDefs_()[k], sh = ss_().getSheetByName(d.tab);
  if (!sh) throw new Error(d.label + ' 탭이 없습니다.');
  // 열쇠(이슈 · 품질 = A칸 ID · 품목 링크 = 품목코드 + 주소)로 이미 있는 줄은 다시 넣지 않는다(같은 열쇠 줄이 여럿이면 그 수만큼)
  var lr = sh.getLastRow(), kc = Math.max.apply(null, d.key), have = {};
  if (lr > 1) sh.getRange(2, 1, lr - 1, kc).getValues().forEach(function (x) { var key = tvKey_(d, x); if (tvKeyOk_(d, key)) have[key] = (have[key] || 0) + 1; });
  var lineKey = function (l) { return tvKey_(d, l.map(function (x) { return lnShown_(lnRawDec_(x)); })); };
  var jobs = L.map(function (x) {
    var j = x.job || {}, o = { del: j.del || [], put: j.put || {}, add: [] };
    (j.add || []).forEach(function (l) { var key = lineKey(l); if (have[key] > 0) { have[key]--; return; } o.add.push(l); });
    (j.del || []).forEach(function (key) { if (have[key] > 0) have[key]--; });
    return o;
  });
  // f503(sf2): 20개씩 시트에 쓰고 → 그 일만 끝 표시 → 사람 저장이 기다리면(또는 15초) 멈춤. 예전: 200개를 한 번에(잠금을 쥔 채 수십 초~3분)
  var tJ0 = Date.now(), done = 0, missN = 0;
  for (var c0 = 0; c0 < jobs.length; c0 += 20) {
    if (c0 && bgYield_(tJ0, 15000)) break;
    var r = tvRepApply_(d, sh, jobs.slice(c0, c0 + 20));
    missN += r.miss || 0;
    SpreadsheetApp.flush();
    var idsC = L.slice(c0, c0 + 20).map(function (x) { return x.id; });
    sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + idsC.join(',') + ')', { done_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
    done = Math.min(jobs.length, c0 + 20);
  }
  if (missN) { if (k === 'cl') { if (typeof closeSbDirty_ === 'function') closeSbDirty_('마감 맞추기: 열쇠를 못 찾은 줄 ' + missN); } else tvDirty_(k, d.label + ' 맞추기: 열쇠를 못 찾은 줄 ' + missN); }
  L = L.slice(0, done);
  var H = [];
  L.forEach(function (x) { ((x.job || {}).hist || []).forEach(function (h) { if (h && h.who === 'selftest@rb.local') return; var o = {}; Object.keys(h).forEach(function (q) { o[q] = h[q]; }); if (o.at) { var dt = new Date(o.at); o.at = isNaN(dt.getTime()) ? new Date() : dt; } H.push(o); }); });
  if (H.length) { try { appendHist_(H, 'h'); } catch (eH) { /* 이력은 저장을 막지 않는다 */ } }
  if (k === 'is') issDbDone_();
  else if (k === 'lk') { try { bomLinksDrop_(); } catch (eL) { /* 넘어간다 */ } }
  else if (k === 'cl') { try { cacheDrop_(RB_CLOSE_CACHE); } catch (eCl) { /* 넘어간다 */ } }
  else { try { cacheDrop_(RB_QUAL.CACHE); } catch (eQ) { /* 넘어간다 */ } try { dailyDirty_(); } catch (eD) { /* 넘어간다 */ } }
  try { var c = CacheService.getScriptCache(); if (!c.get('sb:jobClean')) { c.put('sb:jobClean', '1', 21600); sbFetch_('delete', '/rest/v1/rb_tab_job?done_at=lt.' + encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString()), undefined, { Prefer: 'return=minimal' }); } } catch (eC) { /* 넘어간다 */ }
  return L.length;
}
/** 1분 작업: 잠금을 잡고 맞추기(이슈 · 품질) */
function issJobDrain_() {
  var P = PropertiesService.getScriptProperties(), ks = [];
  if (/^ok/.test(str_(P.getProperty('rb.issDb')))) ks.push('is');
  if (/^ok/.test(str_(P.getProperty('rb.qualDb')))) ks.push('ql');
  if (/^ok/.test(str_(P.getProperty('rb.linkDb')))) ks.push('lk');
  if (/^ok/.test(str_(P.getProperty('rb.closeDb')))) ks.push('cl');
  if (!ks.length) return 0;
  // f460: 할 일이 없으면 잠금을 잡지 않는다(예전: 매분 잠금을 30초까지 기다려 잡고 그 안에서 Supabase 를 4번 물었다 — 그동안 다른 저장이 멈춤)
  var anyJob = false;
  try { anyJob = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=in.(' + ks.join(',') + ')&done_at=is.null&limit=1') || []).length > 0; } catch (eQ) { anyJob = true; }
  if (!anyJob) { try { var pk = P.getKeys(); anyJob = pk.some(function (x) { return x.indexOf(RB_CL_REP) === 0 || ks.some(function (k) { return k !== 'cl' && x.indexOf(tvP_(k, 'rep')) === 0; }); }); } catch (eK) { anyJob = true; } }
  if (!anyJob) return 0;
  var l = pdLock_();
  if (!bgTryLock_(l, 10000, 'issJobDrain_')) return 0;      // f503(sf2): 사람 저장이 기다리면 잡지 않는다(11/13 apiSampleAdd 184초 — 잠금을 쥔 곳 issJobDrain_)
  var prev = RB_LOCK_OBJ, n = 0; RB_LOCK_OBJ = l;
  try {
    var tI0 = Date.now(), stop = false;
    ks.forEach(function (k) {
      if (stop || bgYield_(tI0, 15000)) { stop = true; return; }      // f503(sf2): 15초 · 사람 저장이 기다리면 바로      // f484: 잠금을 오래 쥐지 않게 — 남은 탭은 다음 1분에(탭끼리는 서로 상관없음)
      try {
        if (k === 'cl') { if (closeRepKeys_().length) closeRepDrain_(); }
        else if (tvRepKeys_(k).length) tvRepDrain_(k);           // 예전 길로 쌓인 맞추기부터
        n += tabJobDrainIn_(k);
      } catch (e) { try { P.setProperty('rb.issJobErr', new Date().toISOString() + ' ' + k + ' ' + String(e.message).slice(0, 300)); } catch (e2) { /* 넘어간다 */ } }
    });
    return n;
  } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}

/* ---------- 품질 기록 저장(f322) — 이슈와 같은 틀: rb_qual_save(화면) · rb_qual_save_srv(서버 길) · 규칙 = Quality.js …0_ ---------- */
function qualDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.qualDb'))) && typeof tvOn_ === 'function' && tvOn_('ql'); } catch (e) { return false; } }
function qualDbRpc_(op, args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/rb_qual_save_srv', { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify({ p_email: str_(me_()).toLowerCase(), p_op: op, p_args: args || {} }), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('품질 기록 저장 실패(Supabase ' + code + ')')); }
  try { cacheDrop_(RB_QUAL.CACHE); dailyDirty_(); journalTriggerEnsure_(true); } catch (eD) { /* 넘어간다 */ }
  return txt ? JSON.parse(txt) : null;
}
function qualDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.qualDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m006_qual_db') < 0) { P.setProperty('rb.qualDb', '기반 SQL 아직'); return; }
  if (!tvOn_('ql')) { P.setProperty('rb.qualDb', '품질 탭 Supabase 먼저가 꺼져 있음'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:qualTest')) return; c.put('sb:qualTest', '1', 240);
  var T = 'selftest@rb.local', code = 'ZZ0000TEST';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'q', tv = Utilities.getUuid().replace(/-/g, '') + 'w', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, op, a) { return sbRpcAnon_('rb_qual_save', { p_token: t, p_op: op, p_args: a }); };
    var L = call(tok, 'add', { rec: { code: code, name: '자체 시험', vendor: '시험', kind: '개선 요청', text: '시험 기록', batch: '2차', rate: '1' } });
    var it = (L || []).filter(function (x) { return x.code === code; })[0];
    if (!it || !it.id || it.rate !== '1%' || it.batch !== '2차' || it.by !== 'selftest') throw new Error('등록 결과가 다름: ' + JSON.stringify(it).slice(0, 150));
    var L2 = call(tok, 'edit', { id: it.id, rec: { kind: '개선 요청', vendor: '시험', st: '조치 완료', text: '시험 고침', name: '' } });
    var it2 = (L2 || []).filter(function (x) { return x.id === it.id; })[0];
    if (!it2 || it2.st !== '조치 완료' || it2.name !== '자체 시험' || it2.upBy !== 'selftest') throw new Error('고치기 결과가 다름');
    var bk = null; try { call(tok, 'add', { rec: { code: code, kind: '없음', text: 'x' } }); } catch (eK) { bk = eK; }
    if (!bk) throw new Error('없는 구분이 통과');
    call(tok, 'delete', { id: it.id });
    var v = null; try { call(tv, 'add', { rec: { code: code, kind: '클레임', text: 'x' } }); } catch (eV) { v = eV; }
    if (!v) throw new Error('보기 전용 세션이 저장함');
    var s = null; try { sbRpcAnon_('rb_qual_save_srv', { p_email: T, p_op: 'add', p_args: {} }); } catch (eS) { s = eS; }
    if (!s) throw new Error('공개 키로 서버 함수가 불림');
    var left = sbFetch_('get', '/rest/v1/sheet_rows?select=row&tab=eq.' + encodeURIComponent(RB_QUAL.TAB) + '&' + encodeURIComponent('cells->>1') + '=eq.' + encodeURIComponent(code)) || [];
    if (left.length) throw new Error('시험 줄이 남음 ' + left.length);
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.qualDb', 'ok ' + new Date().toISOString());
    issJobDrain_();
  } catch (e) {
    P.setProperty('rb.qualDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/** 1분 작업 자체 시험(통과하면 한 번만): 공개 키 + 세션으로 등록 → 고치기 → 피드백 → 다시 열기 → 지우기 · 보기 전용 세션 · 서버 함수 막힘 */
function issDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.issDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m005_iss_db') < 0) { P.setProperty('rb.issDb', '기반 SQL 아직'); return; }
  if (!tvOn_('is')) { P.setProperty('rb.issDb', '이슈 탭 Supabase 먼저가 꺼져 있음'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:issTest')) return; c.put('sb:issTest', '1', 240);
  var T = 'selftest@rb.local', ref = 'po:__rb_selftest__';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'e', tv = Utilities.getUuid().replace(/-/g, '') + 'v', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, op, a) { return sbRpcAnon_('rb_iss_save', { p_token: t, p_op: op, p_args: a }); };
    var L = call(tok, 'add', { kind: '발주', ref: ref, name: '자체 시험', vendor: '', text: '시험 이슈' });
    var it = (L || []).filter(function (x) { return x.text === '시험 이슈'; })[0];
    if (!it || !it.id || it.st !== '열림' || it.by !== 'selftest') throw new Error('등록 결과가 다름: ' + JSON.stringify(L).slice(0, 150));
    call(tok, 'edit', { id: it.id, text: '시험 이슈 고침' });
    var fb = call(tok, 'feedback', { id: it.id, fb: '시험 확인' });
    if (!fb || !fb.ok || fb.fbBy !== 'selftest') throw new Error('피드백 결과가 다름');
    var bad = null; try { call(tok, 'edit', { id: it.id, text: 'x' }); } catch (eE) { bad = eE; }
    if (!bad) throw new Error('확인된 이슈가 고쳐짐');
    call(tok, 'reopen', { id: it.id });
    call(tok, 'delete', { id: it.id });
    var v = null; try { call(tv, 'add', { kind: '발주', ref: ref, text: 'x' }); } catch (eV) { v = eV; }
    if (!v) throw new Error('보기 전용 세션이 저장함');
    var s = null; try { sbRpcAnon_('rb_iss_save_srv', { p_email: T, p_op: 'add', p_args: { ref: ref, text: 'x' } }); } catch (eS) { s = eS; }
    if (!s) throw new Error('공개 키로 서버 함수가 불림');
    var left = sbFetch_('get', '/rest/v1/sheet_rows?select=row&tab=eq.' + encodeURIComponent(RB_ISS_TAB) + '&' + encodeURIComponent('cells->>2') + '=eq.' + encodeURIComponent(ref)) || [];
    if (left.length) throw new Error('시험 줄이 남음 ' + left.length);
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.issDb', 'ok ' + new Date().toISOString());
    issJobDrain_();                                                  // 시험 줄(넣고 지움)을 시트에도 — 남지 않는다
  } catch (e) {
    P.setProperty('rb.issDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- 품목 링크 저장(f323) — 같은 틀: rb_link_save(화면) · rb_link_save_srv(서버 길) · 규칙 = BomLinks.js …0_ ---------- */
function linkDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.linkDb'))) && typeof tvOn_ === 'function' && tvOn_('lk'); } catch (e) { return false; } }
function linkDbRpc_(op, args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/rb_link_save_srv', { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify({ p_email: str_(me_()).toLowerCase(), p_op: op, p_args: args || {} }), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('링크 저장 실패(Supabase ' + code + ')')); }
  try { bomLinksDrop_(); journalTriggerEnsure_(true); } catch (eD) { /* 넘어간다 */ }
  return txt ? JSON.parse(txt) : null;
}
function linkDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.linkDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m007_link_db') < 0) { P.setProperty('rb.linkDb', '기반 SQL 아직'); return; }
  if (!tvOn_('lk')) { P.setProperty('rb.linkDb', '품목 링크 탭 Supabase 먼저가 꺼져 있음'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:linkTest')) return; c.put('sb:linkTest', '1', 240);
  var T = 'selftest@rb.local', code = 'ZZ0000LINK', url = 'https://rb.local/selftest';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'l', tv = Utilities.getUuid().replace(/-/g, '') + 'm', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, op, a) { return sbRpcAnon_('rb_link_save', { p_token: t, p_op: op, p_args: a }); };
    var r = call(tok, 'add', { code: code, label: '', url: url });
    if (!r || !r.links || !r.links.length || r.links[0].label !== '포장물 사양서' || r.links[0].url !== url) throw new Error('추가 결과가 다름: ' + JSON.stringify(r).slice(0, 150));
    var bu = null; try { call(tok, 'add', { code: code, url: 'ftp://x' }); } catch (eU) { bu = eU; }
    if (!bu) throw new Error('잘못된 주소가 통과');
    var dl = call(tok, 'delete', { code: code, url: url });
    if (!dl || dl.n !== 1 || (dl.links || []).length) throw new Error('지우기 결과가 다름');
    var v = null; try { call(tv, 'add', { code: code, url: url }); } catch (eV) { v = eV; }
    if (!v) throw new Error('보기 전용 세션이 저장함');
    var s = null; try { sbRpcAnon_('rb_link_save_srv', { p_email: T, p_op: 'add', p_args: {} }); } catch (eS) { s = eS; }
    if (!s) throw new Error('공개 키로 서버 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.linkDb', 'ok ' + new Date().toISOString());
    issJobDrain_();
  } catch (e) {
    P.setProperty('rb.linkDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- 품목 정보 저장(f325) — 품목 DB 는 원본이 시트라, Supabase 사본(sheet_rows _실행판_품목)을 고치고 1분 작업이 시트에 같은 칸을 쓴다 ---------- */
function itemDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.itemDb'))); } catch (e) { return false; } }
function itemDbRpc_(args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/rb_item_save_srv', { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify({ p_email: str_(me_()).toLowerCase(), p_args: args || {} }), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('품목 정보 저장 실패(Supabase ' + code + ')')); }
  try { journalTriggerEnsure_(true); } catch (eD) { /* 넘어간다 */ }
  return txt ? JSON.parse(txt) : null;
}
/** 시트에 쓰기(잠금은 부르는 쪽): 칸마다 예전 저장과 같게(단가 = 숫자 · 바코드 = 글자 서식 · 나머지 = 글자 앞 ') */
function itemJobDrainIn_() {
  if (!sbKey_()) return 0;
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.it&done_at=is.null&order=id&limit=200') || [];
  if (!L.length) return 0;
  var sh = sheet_(RB_ITEM.TAB); if (!sh) throw new Error('품목 DB 탭이 없습니다.');
  var lr = sh.getLastRow(), codes = lr > 1 ? sh.getRange(2, 1, lr - 1, 1).getValues().map(function (x) { return itemCodeKey_(x[0]); }) : [];
  var H = [], ns = {}, miss = [];
  L.forEach(function (x) {
    var j = x.job || {}, code = itemCodeKey_(j.code);
    if (j.add) {      // f497: 품목코드 등록 · 발주 등록 직접(rb_item_reg · rb_co_create) — 새 줄은 appendItems_ 그대로(이미 있으면 건너뜀 · 슬랙 신규 코드 알림)
      var prevMeA = RB_ME_AS; if (j.who) RB_ME_AS = str_(j.who);
      try { cacheDrop_(RB_ITEM.CACHE); appendItems_([j.add], str_(j.src)); } finally { RB_ME_AS = prevMeA; }
      lr = sh.getLastRow(); codes = lr > 1 ? sh.getRange(2, 1, lr - 1, 1).getValues().map(function (y) { return itemCodeKey_(y[0]); }) : [];
      return;
    }
    if (j.del) {      // 작업자 D(m310): 품목 삭제 직접(rb_itd_do) — Supabase 사본에서 이미 지운 코드의 시트 줄을 지운다(없으면 넘어감) · 이력 · 캐시 · 원가표 표시
      var dk = {}; (j.del || []).forEach(function (c0) { var k0 = itemCodeKey_(c0); if (k0) dk[k0] = 1; });
      var rowsDel = []; codes.forEach(function (c1, i1) { if (dk[c1]) rowsDel.push(i1 + 2); });
      if (rowsDel.length) deleteRowsDesc_(sh, rowsDel);
      lr = sh.getLastRow(); codes = lr > 1 ? sh.getRange(2, 1, lr - 1, 1).getValues().map(function (y) { return itemCodeKey_(y[0]); }) : [];
      (j.hist || []).forEach(function (h) { if (!h || h.who === 'selftest@rb.local') return; var o = {}; Object.keys(h).forEach(function (q) { o[q] = h[q]; }); var dt = new Date(o.at); o.at = isNaN(dt.getTime()) ? new Date() : dt; H.push(o); });
      try { if (typeof bomDropCache_ === 'function') bomDropCache_([code]); } catch (eBd) { /* 넘어간다 */ }
      try { if (typeof costTableMark_ === 'function') costTableMark_(); } catch (eCm) { /* 넘어간다 */ }
      ns.__del = 1;
      return;
    }
    var i = codes.indexOf(code);
    if (i < 0) { miss.push(code); return; }
    var r = i + 2;
    Object.keys(j.set || {}).forEach(function (k) {
      var c = RB_ITEM_EDIT[k]; if (c == null) return;
      var want = j.set[k], cell = sh.getRange(r, c + 1);
      if (k === 'price') cell.setValue(str_(want) === '' ? '' : Number(want));
      else if (k === 'barcode') { cell.setNumberFormat('@'); cell.setValue(want); }
      else cell.setValue(asText_(want));
    });
    (j.hist || []).forEach(function (h) { if (h && h.who === 'selftest@rb.local') return; var o = {}; Object.keys(h).forEach(function (q) { o[q] = h[q]; }); if (o.at) { var dt = new Date(o.at); o.at = isNaN(dt.getTime()) ? new Date() : dt; } H.push(o); });
    if (j.nsync) ns[code] = 1;
  });
  SpreadsheetApp.flush();
  sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + L.map(function (x) { return x.id; }).join(',') + ')', { done_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
  if (miss.length) { try { PropertiesService.getScriptProperties().setProperty('rb.itemJobErr', new Date().toISOString() + ' 시트에 없는 코드 ' + miss.join(',').slice(0, 200)); } catch (eM) { /* 넘어간다 */ } }
  if (H.length) { try { appendHist_(H); } catch (eH) { /* 넘어간다 */ } }
  try { cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); } catch (eC) { /* 넘어간다 */ }
  if (ns.__del) { delete ns.__del; try { cacheDrop_(RB_II_REF); } catch (eR) { /* 넘어간다 */ } try { bomBuildCache_(); } catch (eB) { /* 다음에 다시 읽는다 */ } }
  var nc = Object.keys(ns); if (nc.length && !bomLater_({ k: 'nsync', codes: nc })) { try { bomNameSync_(ns, true); } catch (eS) { /* 10분 작업이 */ } }      // 같은 코드 BOM 줄(품목명 · 업체 · 사양)
  return L.length;
}
function itemJobDrain_() {
  if (!/^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.itemDb')))) return 0;
  var held = bomHoldsLock_(), l = null;
  if (!held) { l = pdLock_(); if (!bgTryLock_(l, 30000, 'itemJobDrain_')) throw new Error('잠금'); }
  var prev = RB_LOCK_OBJ; if (l) RB_LOCK_OBJ = l;
  try { return itemJobDrainIn_(); }
  catch (e) { try { PropertiesService.getScriptProperties().setProperty('rb.itemJobErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300)); } catch (e2) { /* 넘어간다 */ } throw e; }
  finally { if (l) { l.releaseLock(); RB_LOCK_OBJ = prev; } }
}
function itemDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.itemDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m008_item_db') < 0) { P.setProperty('rb.itemDb', '기반 SQL 아직'); return; }
  if (!str_(P.getProperty('rb.itemSync'))) { P.setProperty('rb.itemDb', '품목 사본 맞추기 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:itemTest')) return; c.put('sb:itemTest', '1', 240);
  var T = 'selftest@rb.local', code = 'ZZ0000ITEM', row = 999999;
  var clean = function () {
    try { sbFetch_('delete', '/rest/v1/sheet_rows?tab=eq.' + encodeURIComponent(RB_ITEM.TAB) + '&row=eq.' + row, undefined, { Prefer: 'return=minimal' }); } catch (e1) { /* 넘어간다 */ }
    try { sbFetch_('delete', '/rest/v1/rb_tab_job?tab=eq.it&' + encodeURIComponent('job->>code') + '=eq.' + code, undefined, { Prefer: 'return=minimal' }); } catch (e2) { /* 넘어간다 */ }
    try { sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' }); } catch (e3) { /* 넘어간다 */ }
  };
  try {
    sbFetch_('post', '/rest/v1/sheet_rows', [{ tab: RB_ITEM.TAB, row: row, cells: [code, '시험 품목', '', '', '시험업체', 100, null, null, null, null, null, '자체 시험', '', ''], synced_at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var tok = Utilities.getUuid().replace(/-/g, '') + 'i', tv = Utilities.getUuid().replace(/-/g, '') + 'j', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_item_save', { p_token: t, p_args: a }); };
    var r = call(tok, { row: row, code: code, fields: { _ui: 1, name: '시험 품목 고침', price: '1,250' } });
    if (!r || r.changed !== 2 || r.name !== '시험 품목 고침' || r.price !== 1250 || !r.later) throw new Error('저장 결과가 다름: ' + JSON.stringify(r).slice(0, 160));
    var bp = null; try { call(tok, { code: code, fields: { price: '12a' } }); } catch (eP) { bp = eP; }
    if (!bp) throw new Error('잘못된 단가가 통과');
    var v = null; try { call(tv, { code: code, fields: { name: 'x' } }); } catch (eV) { v = eV; }
    if (!v) throw new Error('보기 전용 세션이 저장함');
    var s = null; try { sbRpcAnon_('rb_item_save_srv', { p_email: T, p_args: {} }); } catch (eS) { s = eS; }
    if (!s) throw new Error('공개 키로 서버 함수가 불림');
    clean();
    P.setProperty('rb.itemDb', 'ok ' + new Date().toISOString());
  } catch (e) {
    clean();
    P.setProperty('rb.itemDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- 마감 저장 · 지우기(f329) — 마감 탭에 쓰는 길은 이 둘뿐이라 한꺼번에 Supabase 함수로(저장 길 하나) ---------- */
function closeDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.closeDb'))) && typeof closeSbFirstOn_ === 'function' && closeSbFirstOn_(); } catch (e) { return false; } }
function closeDbRpc_(op, args) {
  var k = sbKey_(), res = sbHttp_(sbUrl_() + '/rest/v1/rpc/rb_close_save_srv', { method: 'post', contentType: 'application/json',
    headers: { apikey: k, Authorization: 'Bearer ' + k }, payload: JSON.stringify({ p_email: str_(me_()).toLowerCase(), p_op: op, p_args: args || {} }), muteHttpExceptions: true });
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) { var m = ''; try { m = (JSON.parse(txt) || {}).message || ''; } catch (e) { m = ''; } throw new Error(m || ('마감 저장 실패(Supabase ' + code + ')')); }
  try { cacheDrop_(RB_CLOSE_CACHE); journalTriggerEnsure_(true); } catch (eD) { /* 넘어간다 */ }
  var out = txt ? JSON.parse(txt) : null;
  try { if (out) out.exp = closeExpMap_(); } catch (eX) { /* 넘어간다 */ }
  return out;
}
function closeDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.closeDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m010_close_db') < 0) { P.setProperty('rb.closeDb', '기반 SQL 아직'); return; }
  if (!closeSbFirstOn_()) { P.setProperty('rb.closeDb', '마감 Supabase 먼저가 꺼져 있음'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:closeTest')) return; c.put('sb:closeTest', '1', 240);
  var T = 'selftest@rb.local', V = '자체시험업체ZZ';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'c', tv = Utilities.getUuid().replace(/-/g, '') + 'd', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, op, a) { return sbRpcAnon_('rb_close_save', { p_token: t, p_op: op, p_args: a }); };
    var L = call(tok, 'save', { kind: 'dom', rows: [{ month: '2099-12', cat: '비용', vendor: V, supply: 1000, pre: 300 }] });
    var it = ((L || {}).dom || []).filter(function (x) { return x.vendor === V; })[0];
    if (!it || it.vat !== 100 || it.total !== 1100 || it.pay !== 800 || it.month !== '2099-12') throw new Error('저장 결과가 다름: ' + JSON.stringify(it).slice(0, 160));
    var L2 = call(tok, 'save', { kind: 'dom', rows: [{ id: it.id, vendor: V, cat: '비용', month: '2099-12', supply: 2000, vat: '' }] });
    var it2 = ((L2 || {}).dom || []).filter(function (x) { return x.id === it.id; })[0];
    if (!it2 || it2.vat !== 200 || it2.total !== 2200 || it2.pay !== 1900) throw new Error('고치기 결과가 다름: ' + JSON.stringify(it2).slice(0, 160));
    var bc = null; try { call(tok, 'save', { kind: 'dom', rows: [{ month: '2099-12', cat: '이상', vendor: V }] }); } catch (eC) { bc = eC; }
    if (!bc) throw new Error('없는 구분이 통과');
    call(tok, 'delete', { id: it.id });
    var v = null; try { call(tv, 'delete', { id: 'x' }); } catch (eV) { v = eV; }
    if (!v) throw new Error('보기 전용 세션이 통과');
    var s = null; try { sbRpcAnon_('rb_close_save_srv', { p_email: T, p_op: 'delete', p_args: {} }); } catch (eS) { s = eS; }
    if (!s) throw new Error('공개 키로 서버 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    P.setProperty('rb.closeDb', 'ok ' + new Date().toISOString());
    issJobDrain_();
  } catch (e) {
    P.setProperty('rb.closeDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- f336: 발주 수정(글자 칸) Supabase 함수 직접(rb_od_edit · SQL m015_od_edit) ----------
 * 화면은 이름 · 코드 · 차수 · 구분 · 브랜드 · 채널 · 업체 · 비고 · 담당 · 요청팀 · 요청자 · 링크만 직접 저장한다(수량 · 단가 · 날짜 · 결재번호 · 종결/취소 건은 서버 길).
 * 함수는 규칙(필수 칸 · 목록 · 브랜드별 채널)만 보고 rb_tab_job(tab=od)에 넣는다 → 화면이 바로 apiOrderKick(기다리지 않음) · 1분 작업도.
 * 시트 쓰기는 예전 editOrder_ 그대로(이력 · 감사 · 장부) — 저장한 사람은 RB_ME_AS 로.
 */
function odDbOn_() { try { var P = PropertiesService.getScriptProperties(); return /^ok/.test(str_(P.getProperty('rb.odEdit'))) && !!sbKey_(); } catch (e) { return false; } }
/* f552: 예전 이름 odConfPublish_ 가 OdDirect.js 의 같은 이름 함수에 가려져(파일 순서상 뒤가 이김) odLists · brandAlias 가 f497 뒤로 안 올라갔다 → 이름을 나눔 */
function odListsPublish_(force) {
  if (!sbKey_() || str_(PropertiesService.getScriptProperties().getProperty('rb.sbMig')).split(',').indexOf('m015_od_edit') < 0) return;
  var c = CacheService.getScriptCache(); if (!force && c.get('od:confAt')) return;
  var ch = choicesOf_() || {}, now = new Date().toISOString();
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'odLists', v: { cat: ch.cat || [], brand: ch.brand || [], channel: ch.channel || [], team: ch.team || [], chByBrand: ch.chByBrand || {} }, at: now },
    { k: 'brandAlias', v: RB_BRAND_ALIAS, at: now }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('od:confAt', '1', 600);
}
function odDbJobs_(force) {
  if (!sbKey_() || str_(PropertiesService.getScriptProperties().getProperty('rb.sbMig')).split(',').indexOf('m015_od_edit') < 0) return [];
  var c = CacheService.getScriptCache(); if (!force && c.get('od:jobNone')) return [];
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.od&done_at=is.null&order=id&limit=100') || [];
  if (!L.length) { try { c.put('od:jobNone', '1', 3); } catch (eC) { /* 넘어간다 */ } }
  return L;
}
/** 남은 발주 수정 일을 차례로 시트에(editOrder_ 가 스스로 잠금을 잡으므로 잠금 밖에서 부른다). 일마다 먼저 '가져감' 표시(done_at) — 1분 작업과 지금 맞추기가 같은 일을 두 번 하지 않게 */
var RB_OD_ERRS = [];
/** f400 1회: 잠금 대기로 버려진(err 에 몰려 · 잠금) 진행 기록(pj) · 발주 수정(od) 일을 다시 대기열로 — 시도 횟수 0 · 최근 3일만. key = 한 번만 하려는 속성 이름 */
/**
 * f503(sf2): 1분 작업이 사용자 저장(od · pj 일)을 옮기다 난 오류 중 '사람이 고칠 수 없는 것'은 다시(차례 지키려고 멈추고 다음 1분에).
 *  잠금 몰림 = 300번까지(예전 그대로) · 일시 오류(Supabase 5xx/429/연결/시간 초과 · Apps Script 서버 오류 · 그사이 같은 줄 바뀜) = 30번까지.
 *  그 뒤 · 입력 · 규칙 오류만 예전처럼 그 사람에게 '저장하지 못했습니다'(pjNotePut_ jobErr).
 */
function jobRetryable_(e, j) {
  var m = String(e && e.message || e), t = Number(j && j.tries) || 0;
  if (/몰려|잠금|잠시 뒤 다시/.test(m)) return t < 300;
  if (/Supabase [a-z]+ \S+ 오류 (5\d\d|429)|Address unavailable|DNS|timed? ?out|Timeout|시간 초과|시간이 초과|statement timeout|서버 오류가 발생|Service error|Service invoked too many|Internal error|Exceeded maximum execution|RB_ROW_TAKEN|그사이 다른 사람이 같은 (줄|칸)/i.test(m)) return t < 30;
  return false;
}
/** f457 1회: 반영 실패로 끝난 특정 일을 다시 대기열에(시도 0 · 오류 지움) — 11/13 jayden 샘플 프로젝트 정보(pj 333 · 서버 오류 14번) */
function requeueIds_(key, ids) {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty(key)) return;
  var out = [];
  ids.forEach(function (id) {
    var x = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&id=eq.' + id) || [])[0]; if (!x) { out.push(id + ' 없음'); return; }
    var jj = x.job || {}; delete jj.err; jj.tries = 0;
    sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + id, { done_at: null, job: jj }, { Prefer: 'return=minimal' }); out.push(id + ' ' + str_(jj.fn));
  });
  P.setProperty(key, new Date().toISOString() + ' ' + out.join(', '));
}
function requeueLockErrs_(key) {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty(key)) return;
  P.setProperty(key, new Date().toISOString());
  var since = new Date(Date.now() - 3 * 864e5).toISOString(), n = 0, ids = [];
  ['pj', 'od'].forEach(function (tab) {
    (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job,done_at&tab=eq.' + tab + '&done_at=gt.' + encodeURIComponent(since) + '&order=id&limit=1000') || []).forEach(function (x) {
      var jj = x.job || {};
      if (!/몰려|잠금|잠시 뒤 다시/.test(str_(jj.err))) return;
      delete jj.err; jj.tries = 0;
      sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + x.id, { done_at: null, job: jj }, { Prefer: 'return=minimal' }); n++; ids.push(tab + x.id + ':' + str_(jj.fn || jj.id));
    });
  });
  P.setProperty(key, new Date().toISOString() + ' 다시 ' + n + '건 ' + ids.join(',').slice(0, 400));
  try { CacheService.getScriptCache().remove('pj:jobNone'); CacheService.getScriptCache().remove('od:jobNone'); } catch (eC) { /* 넘어간다 */ }
}
var RB_OD_LEFT = false;      // f485: 발주 수정 일이 남은 채 멈췄다(잠금 · 시간) — 진행 기록 일(pj)은 그 뒤에(차례)
function odDrainIn_(force, longWait) {
  var L = odDbJobs_(force), n = 0, prevMaxO = RB_LOCK_MAX; RB_OD_LEFT = false;
  RB_LOCK_MAX = longWait ? 120000 : 60000;      // f458: 25초로는 다른 1분 작업(샘플 40초 등)에 계속 밀려 발주 수정이 17번 미뤄졌다(11/13 od 368) — 1분 작업 120초 · 화면 60초          // f400: 잠금이 몰리면 3분 기다리지 않고 25초 — 못 잡으면 대기열로 되돌려 다음에(진행 기록 일과 같게)
  try {
  var tOd = Date.now();
  for (var i = 0; i < L.length; i++) {
    if (Date.now() - tOd > 40000 || (i > 0 && RB_IS_BG && userWaiting_())) { RB_OD_LEFT = true; break; }      // f463: 사람 저장이 기다리면 비켜 준다      // f446: 한 번에 40초까지
    var J = L[i], j = J.job || {};
    var got = sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id + '&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
    if (!got.length) continue;                          // 다른 쪽이 가져감
    if (str_(j.who) === 'selftest@rb.local') { n++; continue; }
    var prevMe = RB_ME_AS, prevAtO = RB_J_AT; RB_ME_AS = str_(j.who); RB_J_AT = Number(j.at) || (j.at ? Date.parse(j.at) : 0) || 0;      // f493: 이력 시각 = 누른 때
    // f493: 확인값(expect)을 실행판ID 만 넘기면 이력에 품목명이 빠지고, 담당 바꾸기가 진행 기록의 품의번호 · 품목명 · 차수 · 브랜드 칸을 비웠다 — 지금 행에서 채운다
    var exO = { id: str_(j.id) };
    try { var shO = statusSheet_(), CO = sheetCols_(shO), FO = statusFieldCols_(CO), kO = statusKeyCols_(shO, CO.hr), rO = Number(j.row) || 0;
      if (rO > CO.hr && kO.id >= 0) { var vO = shO.getRange(rO, 1, 1, CO.lc).getValues()[0]; if (str_(vO[kO.id]) === exO.id) ['doc', 'name', 'batch', 'brand', 'code'].forEach(function (k) { if (FO[k] >= 0) exO[k] = str_(vO[FO[k]]); }); } } catch (eEx) { /* 실행판ID 만으로 */ }
    try { editOrder_(Number(j.row) || 0, exO, j.patch || {}, null); n++; }
    catch (e) {
      if (jobRetryable_(e, j)) {      // f503(sf2): 잠금 · 일시 오류 · 그사이 바뀜(다시 돌리면 최신 위에) — 사람에게 '실패'로 알리지 않고 다음에 다시      // f400: 잠금을 못 잡음 — 버리지 않고 대기열로 되돌려 다음에(뒤 일들도 차례 지키려고 멈춤)
        try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { done_at: null, job: Object.assign({}, j, { tries: (Number(j.tries) || 0) + 1 }) }, { Prefer: 'return=minimal' }); } catch (eU) { /* 넘어간다 */ }
        RB_ME_AS = prevMe; RB_OD_LEFT = true; break;
      }
      try { pjNotePut_({ who: j.who, fn: 'apiEditOrder', args: [str_(j.id)] }, { jobErr: String(e && e.message || e).slice(0, 200) }); } catch (eNe) { /* 넘어간다 */ }      // f485: 화면을 닫았어도 다음 저장 때 알린다
      RB_OD_ERRS.push({ id: str_(j.id), who: str_(j.who), err: String(e && e.message || e).slice(0, 200) });
      PropertiesService.getScriptProperties().setProperty('rb.odErr', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + str_(j.id) + ' ' + String(e && e.message || e).slice(0, 200));
      try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { job: Object.assign({}, j, { err: String(e && e.message || e).slice(0, 300) }) }, { Prefer: 'return=minimal' }); } catch (eP) { /* 넘어간다 */ }
    } finally { RB_ME_AS = prevMe; RB_J_AT = prevAtO; }
  }
  } finally { RB_LOCK_MAX = prevMaxO; }
  if (L.length) { try { CacheService.getScriptCache().remove('od:jobNone'); } catch (eC) { /* 넘어간다 */ } }
  return n;
}
/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) */
function apiOrderKick() {
  if (!odDbOn_()) return { n: 0 };
  RB_OD_ERRS = [];
  var me = me_(), n = 0;
  try { n = odDrainIn_(true); } catch (e) { return { n: 0 }; }
  var left = 0; try { left = odDbJobs_(true).filter(function (J) { return str_((J.job || {}).who) === me; }).length; } catch (eL) { left = 0; }      // f458: 내 발주 수정이 아직 대기열에 남았는지(화면이 다시 밀어 넣는다)
  var mine = RB_OD_ERRS.filter(function (x) { return x.who === me; });
  if (mine.length) { try { var Pk = PropertiesService.getScriptProperties(), kk = 'rb.pjNote.' + str_(me).toLowerCase(), LL = JSON.parse(Pk.getProperty(kk) || '[]').filter(function (o) { return !(o.fn === 'apiEditOrder' && o.jobErr); }); if (LL.length) Pk.setProperty(kk, JSON.stringify(LL)); else Pk.deleteProperty(kk); } catch (eDn) { /* 넘어간다 */ } }      // f485: 지금 알리는 것은 다음에 또 알리지 않게
  return { n: n, left: left, errs: mine };      // 내 저장이 시트에 못 들어갔으면 화면이 알린다
}
function odDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  try { odListsPublish_(); } catch (eCp) { /* 다음에 */ }
  if (/^ok/.test(str_(P.getProperty('rb.odEdit'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m015_od_edit') < 0) { P.setProperty('rb.odEdit', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.odEdit', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:odTest')) return; c.put('sb:odTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    odListsPublish_(true);
    var tok = Utilities.getUuid().replace(/-/g, '') + 'o', tv = Utilities.getUuid().replace(/-/g, '') + 'v', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_od_edit', { p_token: t, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    var r = call(tok, { id: 'ZZ-SELFTEST', row: 0, ord: {}, patch: { memo: '시험', vendor: 'B' } });
    if (!r || !r.ok || r.n !== 2) throw new Error('저장 결과가 다름: ' + JSON.stringify(r).slice(0, 120));
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: {}, patch: { vendor: '' } }); }))) throw new Error('필수 칸 비우기가 서버 길로 안 감');
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: {}, patch: { cat: '자체시험구분ZZ' } }); }))) throw new Error('목록 밖 값이 서버 길로 안 감');
    if (!/사유/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: {}, patch: { qty: 1 } }); }))) throw new Error('수량 사유 검사가 다름');
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, { id: 'ZZ-SELFTEST', ord: { state: '종결' }, patch: { memo: 'x' } }); }))) throw new Error('종결 건이 서버 길로 안 감');
    if (!/RB_SESSION/.test(msg(function () { call(tv, { id: 'x', patch: {} }); }))) throw new Error('보기 전용 세션이 통과');
    if (!msg(function () { sbRpcAnon_('rb_od_do', { e: T, a: {} }); })) throw new Error('공개 키로 안쪽 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    odDrainIn_(true);                                      // 시험 일(selftest)은 가져감 표시만
    P.setProperty('rb.odEdit', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.odEdit', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- f338: 진행 기록(체크 · 메모 · 변경 여부) Supabase 직접(rb_pj_add · SQL m017_pj_add) ----------
 * 화면은 이미 먼저 그린다 — 함수는 할 일(rb_tab_job tab=pj · {fn, args, who, at})만 받고, 서버가 예전 api 를 그대로(저장한 사람 · 누른 때로) 불러 진행 기록 장부에 적는다.
 * 지금 맞추기 apiProgKick(화면이 기다리지 않음) · 1분 작업 · 서버 길 장부 저장(journalSave_) 앞에서도 먼저(차례).
 * 품의 상신 체크(BOM 확인 검사)는 화면이 서버 길로.
 */
var RB_PJ_IN = false, RB_PJ_ERRS = [], RB_PJ_BUDGET = 0;
function pjDbOn_() { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.pjDb'))) && !!sbKey_(); } catch (e) { return false; } }
function pjDrainIn_(force, longWait) {
  if (RB_PJ_IN || !sbKey_() || str_(PropertiesService.getScriptProperties().getProperty('rb.sbMig')).split(',').indexOf('m017_pj_add') < 0) return 0;
  var c = CacheService.getScriptCache(); if (!force && c.get('pj:jobNone')) return 0;
  RB_PJ_IN = true;
  var n = 0, prevMax = RB_LOCK_MAX;
  RB_LOCK_MAX = longWait ? 90000 : 25000;      // f434: 1분 작업은 90초까지 — 앞 1분 작업(journalDrain)이 잠금을 25초 넘게 쥐면 상신 완료가 계속 미뤄졌다(11/13 12:41~)
  //          // f363: 잠금이 몰려도 3분 기다리지 않는다 — 25초 안에 못 잡으면 그 일은 다음 반영 때 다시(버리지 않음)
  try {
    // f363 1회: 11/12 잠금 대기로 버려진 일(업체 추가 등)을 다시 대기열로
    try { requeueLockErrs_('rb.requeue1113'); } catch (eRq2) { /* 넘어간다 */ }      // f400 1회: 11/12~13 잠금 대기로 버려진 진행 기록 · 발주 수정 일을 다시(시도 횟수도 0 으로)
    try { var P0 = PropertiesService.getScriptProperties(); if (!P0.getProperty('rb.pjRequeue1112')) { P0.setProperty('rb.pjRequeue1112', new Date().toISOString());
      (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pj&done_at=not.is.null&order=id.desc&limit=300') || []).forEach(function (x) { var jj = x.job || {}; if (/몰려|잠금/.test(str_(jj.err))) { delete jj.err; sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + x.id, { done_at: null, job: jj }, { Prefer: 'return=minimal' }); } }); } } catch (eRq) { /* 넘어간다 */ }
    var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pj&done_at=is.null&order=id&limit=200') || [];
    if (!L.length) { try { c.put('pj:jobNone', '1', 3); } catch (eC) { /* 넘어간다 */ } return 0; }
    // f441: 발주 수정(od 대기열)을 먼저 — 같은 발주 행을 고친 수정이 아직 안 옮겨졌는데 상신 · 잔량 마감(pj)이 먼저 옛 행을 읽어 쓰지 않게(대기열이 둘이라 차례가 뒤바뀌었다)
    try { if (typeof odDbOn_ === 'function' && odDbOn_()) { odDrainIn_(true, longWait); if (RB_OD_LEFT) return 0; } } catch (eOd) { /* 다음에 */ }      // f485: 발주 수정이 남았으면 진행 기록 일은 다음에(잔량 마감 · 취소가 먼저 들어가 수정이 '종결 건' 오류로 버려지던 것)
    var tPj = Date.now();
    for (var i = 0; i < L.length; i++) {
      if (Date.now() - tPj > (RB_PJ_BUDGET || 40000) || (i > 0 && RB_IS_BG && userWaiting_())) break;      // f463      // f446: 한 번에 40초까지 — 남은 일은 다음 반영에(잠금을 몇 분씩 쥐지 않게)
      var J = L[i], j = J.job || {};
      var got = sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id + '&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
      if (!got.length) continue;
      if (str_(j.who) === 'selftest@rb.local') { n++; continue; }
      var fnMap = { apiSaveNotice: apiSaveNotice, apiDailySaveRep: apiDailySaveRep, apiSampleRemap: apiSampleRemap, apiSampleViewsRebuild: function () { return apiSampleViewsRebuild(); }, apiSaveSteps: apiSaveSteps, apiSaveLinks: apiSaveLinks, apiSetChoices: apiSetChoices, apiSetSampleChoices: apiSetSampleChoices, apiItemDelete: apiItemDelete, apiCloseRemain: apiCloseRemain, apiBulkItems: apiBulkItems, apiBulkItemsUndo: apiBulkItemsUndo, apiDailyUnlock: apiDailyUnlock, apiNegoPick: apiNegoPick, apiBomReviewRegAll: apiBomReviewRegAll, apiBomReviewFix: apiBomReviewFix, apiPoPendAdd: apiPoPendAdd, apiPoRedraft: apiPoRedraft, apiWaitReply: apiWaitReply, apiPoSubmit: apiPoSubmit, apiSampleDeleteRow: apiSampleDeleteRow, apiSampleProjEdit: apiSampleProjEdit, apiSetChecks: apiSetChecks, apiSetNote: apiSetNote, apiSetChange: apiSetChange, apiSetDate: apiSetDate, apiSampleLog: apiSampleLog, apiSampleDone: apiSampleDone, apiSampleWaitDone: apiSampleWaitDone, apiSetState: apiSetState, apiSetCur: apiSetCur, apiSetFlag: apiSetFlag, apiSampleStatus: apiSampleStatus, apiBulkHide: apiBulkHide, apiBulkOwner: apiBulkOwner, apiBulkDate: apiBulkDate, apiBulkStep: apiBulkStep, apiPoCancel: apiPoCancel, apiSetCode: apiSetCode, apiBulkDoc: apiBulkDoc, apiBulkApprovalNo: apiBulkApprovalNo, apiBulkOrderDate: apiBulkOrderDate, apiItemRegister: apiItemRegister, apiVendorAdd: apiVendorAdd, apiCreateOrder: apiCreateOrder, apiSampleProjMemo: apiSampleProjMemo, apiSampleProjInfo: apiSampleProjInfo, apiDailyHide: apiDailyHide, apiSampleProject: apiSampleProject, apiCloseExpSet: apiCloseExpSet, apiOldAck: apiOldAck, apiNegoQtySet: apiNegoQtySet, apiPoPendDrop: apiPoPendDrop, apiDailyIssues: apiDailyIssues, apiHfSet: apiHfSet, apiBomSetCompOff: apiBomSetCompOff, apiBomAddType: apiBomAddType, apiSemiPin: apiSemiPin, _pdPost: pdDirectPost_, _pgPost: pgDirectPost_, _odLines: typeof odDirectPost_ === 'function' ? odDirectPost_ : null , _poPost: function (p) { return poDirectPost_(p); } }, fn = fnMap[str_(j.fn)];      // f493: _pgPost = 진행 기록 직접 저장 뒷정리      // f491: _pdPost = 직접 진행상태 · 품의 취소 뒷정리
      var prevMe = RB_ME_AS, prevAt = RB_J_AT; RB_ME_AS = str_(j.who); RB_J_AT = Number(j.at) || 0;
      try { if (!fn) throw new Error('모르는 저장 ' + j.fn); var rvJ = fn.apply(null, j.args || []); n++; try { pjNotePut_(j, rvJ); } catch (eNt) { /* 넘어간다 */ } }
      catch (e) {
        if (jobRetryable_(e, j)) {      // f503(sf2): 잠금 몰림(300번) + 시스템 일시 오류(Supabase 5xx · 연결 · 시간 초과 · Apps Script 서버 오류 · 그사이 바뀜 — 30번)      // f400: 5번 → 300번(잠금이 몇 분 몰려도 버리지 않음 — 11/12 16:26 샘플 진행 메모가 5번 만에 버려졌다)
               // f363: 잠금을 못 잡음 — 버리지 않고 대기열로 되돌려 다음에 다시(이 차례 뒤 일들도 순서 지키려고 여기서 멈춤)
          try { PropertiesService.getScriptProperties().setProperty('rb.pjWait', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm:ss') + ' ' + str_(j.fn) + ' #' + J.id + ' ' + String(e && e.message || e).slice(0, 250)); } catch (eW) { /* 넘어간다 */ }      // f433: 다시 미룬 까닭
          try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { done_at: null, job: Object.assign({}, j, { tries: (Number(j.tries) || 0) + 1, wait: String(e && e.message || e).slice(0, 200) }) }, { Prefer: 'return=minimal' }); } catch (eU) { /* 넘어간다 */ }
          break;
        }
        RB_PJ_ERRS.push({ id: str_((j.args || [])[0]), who: str_(j.who), fn: str_(j.fn), err: String(e && e.message || e).slice(0, 200) });
        try { pjNotePut_(j, { jobErr: String(e && e.message || e).slice(0, 200) }); } catch (eNe) { /* 넘어간다 */ }      // f485: 1분 작업이 옮기다 실패해도 그 사람 다음 저장 때 알린다(예전엔 그 실행 안에서만 — 사용자는 '저장됨'만 봄)
        PropertiesService.getScriptProperties().setProperty('rb.pjErr', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + str_(j.fn) + ' ' + String(e && e.message || e).slice(0, 200));
        try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { job: Object.assign({}, j, { err: String(e && e.message || e).slice(0, 300) }) }, { Prefer: 'return=minimal' }); } catch (eP) { /* 넘어간다 */ }
      } finally { RB_ME_AS = prevMe; RB_J_AT = prevAt; }
    }
  } finally { RB_PJ_IN = false; RB_LOCK_MAX = prevMax; }
  return n;
}
/** 화면: 직접 저장 뒤 '지금 맞추기' — 진행 기록 장부에 바로(다른 사람 화면 · 다시 읽기에 보이게). 내 저장이 실패했으면 알려 준다 */
/**
 * f448: 할 일 길로 미룬 저장의 결과 중 화면이 예전에 알려 주던 것(건너뛴 건 · 경고 · 못 한 건 · 메모 · 다시 연 회차)을 사람마다 남긴다.
 * 화면은 저장 순간 '완료'만 받으므로, 다음 '지금 맞추기'(apiProgKick)가 이것을 돌려줘 예전처럼 알린다(1분 작업이 옮긴 것도).
 */
function pjNotePut_(j, rv) {
  if (!rv || typeof rv !== 'object' || !str_(j.who)) return;
  var pick = function (v) { if (v == null || v === '' || v === false) return null; if (Array.isArray(v)) return v.length ? v.slice(0, 20) : null; return v; };
  var o = {}, any = false;
  ['jobErr', 'skipped', 'fails', 'miss', 'warn', 'warning', 'notes', 'reopened', 'stateDown', 'migNote', 'closedStatus', 'need', 'linesQtyNeed', 'linesError', 'apError'].forEach(function (k) { var v = pick(rv[k]); if (v != null) { o[k] = v; any = true; } });      // f497: miss(apiBulkStep 날짜 없는 항목)
  try { var pm = pick(rv.pay && rv.pay.missed); if (pm != null) { o.payMissed = pm; any = true; } } catch (ePm) { /* 넘어간다 */ }      // f497: 새 발주 지급월에 못 넣은 금액
  if (!any) return;
  var a0 = (j.args || [])[0];
  o.fn = str_(j.fn); o.id = str_(a0 && typeof a0 === 'object' ? (Array.isArray(a0) ? '' : (a0.id || '')) : a0);      o.at = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm');      // f497: 새 발주(apiCreateOrder)는 인자 객체의 id — 화면이 실패한 줄을 빼고 입력을 되살린다
  var P = PropertiesService.getScriptProperties(), key = 'rb.pjNote.' + str_(j.who).toLowerCase();
  var L = []; try { L = JSON.parse(P.getProperty(key) || '[]'); } catch (e) { L = []; }
  L.push(o); while (JSON.stringify(L).length > 8000 && L.length > 1) L.shift();
  P.setProperty(key, JSON.stringify(L));
}
function pjNoteTake_(who) {
  var P = PropertiesService.getScriptProperties(), key = 'rb.pjNote.' + str_(who).toLowerCase(), v = P.getProperty(key);
  if (!v) return [];
  P.deleteProperty(key);
  try { return JSON.parse(v) || []; } catch (e) { return []; }
}
function apiProgKick() {
  if (!pjDbOn_()) return { n: 0 };
  RB_PJ_ERRS = [];
  var me = me_(), n = 0;
  try { n = pjDrainIn_(true); } catch (e) { return { n: 0 }; }
  var notes = []; try { notes = pjNoteTake_(me); } catch (eN) { notes = []; }
  // f490: 내 할 일이 아직 남았으면(잠금 · 시간 한도로 다음 차례) 화면이 '저장 중'을 유지하고 다시 밀어 넣는다 — 풀리자마자 다시 읽어 옛 값(취소 전 등)이 보이던 것
  var left = 0; try { var meL = str_(me).toLowerCase(); left = (sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.pj&done_at=is.null&order=id&limit=200') || []).filter(function (J) { return str_((J.job || {}).who).toLowerCase() === meL; }).length; } catch (eL) { left = 0; }
  return { n: n, errs: [], notes: notes, left: left };      // f485: 이번 실패도 notes(jobErr)에 들어 있다 — 두 번 알리지 않게
}
function pjDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.pjDb'))) || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m017_pj_add') < 0) { P.setProperty('rb.pjDb', '기반 SQL 아직'); return; }
  var hh = Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'H'));
  if (hh < 2 || hh >= 6) { P.setProperty('rb.pjDb', '새벽(2~6시) 전환 기다림'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:pjTest')) return; c.put('sb:pjTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    var tok = Utilities.getUuid().replace(/-/g, '') + 'r', tv = Utilities.getUuid().replace(/-/g, '') + 's', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, fn, a) { return sbRpcAnon_('rb_pj_add', { p_token: t, p_fn: fn, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    var r = call(tok, 'apiSetNote', ['ZZ-SELFTEST', {}, '_memo', '시험', 'po']);
    if (!r || !r.ok) throw new Error('저장 결과가 다름: ' + JSON.stringify(r).slice(0, 120));
    if (!/체크가 없/.test(msg(function () { call(tok, 'apiSetChecks', ['ZZ-SELFTEST', {}, {}, 'po']); }))) throw new Error('빈 체크 검사가 다름');
    if (!/RB_FALLBACK/.test(msg(function () { call(tok, 'apiSetCur', ['ZZ-SELFTEST']); }))) throw new Error('모르는 저장이 서버 길로 안 감');
    if (!/RB_SESSION/.test(msg(function () { call(tv, 'apiSetNote', ['x']); }))) throw new Error('보기 전용 세션이 통과');
    if (!msg(function () { sbRpcAnon_('rb_pj_do', { e: T, p_fn: 'apiSetNote', p_args: ['x'] }); })) throw new Error('공개 키로 안쪽 함수가 불림');
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    pjDrainIn_(true);
    P.setProperty('rb.pjDb', 'ok ' + new Date().toISOString());
  } catch (e) {
    P.setProperty('rb.pjDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
