/* ---------- 작업자 C(f749 안) 설정 목록 · 링크 — Supabase 먼저, 설정 탭(_실행판_설정)은 사본(회사만 · 개인용은 이 파일 없음 → 예전 시트 길) ----------
 * 대상 열쇠(RB_CSET_KEYS): 발주 고르기 목록(list.cat · brand · channel · team · channelByBrand) · 샘플 목록(list.sample.*) · 링크(links.json).
 * 켜지면(rb.csetDb=ok):
 *  · 저장: 화면 rb_cset_save(세션 · rb_once — 목록/링크는 관리자 · 샘플 목록은 저장 권한) · 서버 길 apiSetChoices · apiSetSampleChoices · apiSaveLinks ·
 *    sampleMakeListAdd_ 도 rb_cset_srv(같은 함수 하나). 직접 저장 SQL 들이 쓰는 목록 사본(odLists · lnLists · cats · smLists · poConf.choices)과 maMetaGen 은 같은 트랜잭션.
 *  · 읽기: readConfig_ 가 시트 값 위에 Supabase 값을 덮는다(csetOverlay_ — 한 실행 20초 기억) · 캐시(meta:)는 맞추기가 버린다 ·
 *    checkChoices_ 는 '목록 밖'이면 원본으로 한 번 더 본다(저장 직후 몇 초 옛 캐시).
 *  · 시트: 저장 뒤 화면이 apiCsetKick(기다리지 않음) · 1분 작업 csetDbTick_ 가 sync>0 열쇠를 설정 탭에 쓰고(캐시 버림 · 사본 다시 올림) 이력(rb_cset_hist)을 이력 탭에.
 * 켜기: m301 이주 뒤 1분 작업이 시트 값을 올리고 관리자 목록(csetAdmin) · csetConf 켜고 가짜 토큰 자체 시험(RB_SESSION) → rb.csetDb=ok.
 * 끄개 rb.csetDb=0(그 뒤 시트가 원본 — 끄기 전 맞추기가 끝났는지 rb.csetDbAt/Err 확인) · 오류 rb.csetDbErr.
 * 단계 정의(apiSaveSteps)는 옮기지 않음 — 진행 기록 직접 저장의 단계 사본(pgConf 날짜 칸 · BOM 확인 막기)이 JS(dateSlots_ · bomCheckItem_)로만 만들어진다.
 */
var RB_CSET_KEYS = ['list.cat', 'list.brand', 'list.channel', 'list.team', 'list.channelByBrand', 'list.sample.make', 'list.sample.spec', 'list.sample.kind', 'list.sample.dept', 'links.json'];
var RB_CSET_MEMO = null;

function csetDbOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_('m301_cset_once') && PropertiesService.getScriptProperties().getProperty('rb.csetDb') === 'ok'; } catch (e) { return false; }
}
/** Supabase 오류 글 → 사람이 읽을 문구(RB_FALLBACK 은 그대로 — 부른 곳이 예전 길로) */
function csetErr_(e) {
  var m = String(e && e.message || e), j = m.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (j) { try { m = JSON.parse('"' + j[1] + '"'); } catch (eJ) { m = j[1]; } }
  return new Error(m);
}
/** 서버 길 저장(권한은 부른 곳이 이미 봄). 켜짐(rb.csetDb=ok)인데 SQL 이 꺼짐(RB_FALLBACK)이면 시트에 쓰지 않고 막는다 — 시트에 쓰면 원본(Supabase)이 덮어 저장이 사라진 것처럼 보인다 */
function csetSrv_(op, args) {
  try { return sbRpc_('rb_cset_srv', { p_email: String(me_() || ''), p_op: op, p_args: args == null ? null : args }); }
  catch (e) {
    var x = csetErr_(e);
    if (/RB_FALLBACK/.test(x.message)) { try { PropertiesService.getScriptProperties().setProperty('rb.csetDbErr', new Date().toISOString() + ' 서버 길 ' + x.message.slice(0, 200)); } catch (eP) { /* 넘어간다 */ } throw new Error('설정 저장 길이 잠시 막혀 있습니다(' + x.message.replace(/^.*RB_FALLBACK\s*/, '') + ') — 잠시 뒤 다시 해 주세요.'); }
    throw x;
  }
}
/** readConfig_ 가 부름 — 시트 값 위에 Supabase 원본(켜졌을 때만 · 못 읽으면 시트 그대로) */
function csetOverlay_(map) {
  if (!map || !csetDbOn_()) return map;
  try {
    if (!RB_CSET_MEMO || Date.now() - RB_CSET_MEMO.at > 20000) {
      var L = sbFetch_('get', '/rest/v1/rb_cset?select=k,v') || [], v = {};
      L.forEach(function (o) { if (o && o.k) v[String(o.k)] = String(o.v == null ? '' : o.v); });
      RB_CSET_MEMO = { at: Date.now(), v: v };
    }
    Object.keys(RB_CSET_MEMO.v).forEach(function (k) { map[k] = RB_CSET_MEMO.v[k]; });
  } catch (e) { /* 시트 값 그대로(1분 작업이 맞춘 사본) */ }
  return map;
}
/** 관리자 목록(서버 isAdminFast_ 와 같은 판단 재료) — 바뀌었을 때만 */
function csetAdminPublish_(force, cfg) {
  if (!sbKey_() || !sbMigDone_('m300_cset_db')) return;
  cfg = cfg || readConfig_();
  var mc = null; try { mc = cacheGet_(metaKey_('po')); } catch (eC) { mc = null; }
  var v = { emails: String(cfg['admin.emails'] || '').split(/[,;\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(String),
    owner: String(owner_() || '').toLowerCase(), owner2: String((mc && mc.ownerEmail) || '').toLowerCase() };
  var sig = JSON.stringify(v), c = CacheService.getScriptCache();
  if (!force && c.get('cset:admin') === sig) return;
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'csetAdmin', v: v, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('cset:admin', sig, 3600);
}
function csetConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'csetConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
/** 1분 작업 */
function csetDbTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_('m301_cset_once')) return;
  var st = PropertiesService.getScriptProperties().getProperty('rb.csetDb');
  if (st === '0') return;
  if (st !== 'ok') { csetDbSeed_(); return; }
  try { csetAdminPublish_(false); } catch (eA) { /* 다음 1분 */ }
  csetDbSync_(false);
}
/** 처음: 설정 탭 값 → Supabase(설정 잠금을 쥔 채 — 그사이 시트 길 저장이 끼지 않게) */
function csetDbSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = pdLock_();
  if (!bgTryLock_(lock, 20000, 'csetDbSeed')) return;
  try {
    var cfg = readConfig_(), A = [];      // 아직 꺼짐 — 덮지 않은 시트 값
    RB_CSET_KEYS.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(cfg, k)) A.push({ k: k, v: String(cfg[k]), by: '시트에서 옮김', sync: 0 }); });
    sbFetch_('delete', '/rest/v1/rb_cset?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    if (A.length) sbFetch_('post', '/rest/v1/rb_cset?on_conflict=k', A, { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var got = sbFetch_('get', '/rest/v1/rb_cset?select=k,v') || [], bad = got.length !== A.length;
    got.forEach(function (o) { if (String(cfg[o.k]) !== String(o.v)) bad = true; });
    if (bad) throw new Error('올린 값이 다름 ' + got.length + ' / ' + A.length);
    csetAdminPublish_(true, cfg);
    csetConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_cset_save', { p_token: 'csetselftest', p_op: 'schoices', p_args: {} }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (!t) { try { sbRpcAnon_('rb_cset_do', { e: 'x', p_op: 'schoices', a: {} }); t = '공개 키로 안쪽 함수가 불림'; } catch (eI) { /* 막힘 = 정상 */ } }
    if (t) { csetConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.csetDb', 'ok'); P.setProperty('rb.csetDbAt', new Date().toISOString() + ' 열쇠 ' + A.length);
    P.deleteProperty('rb.csetDbErr');
    RB_CSET_MEMO = null;
  } catch (e) {
    P.setProperty('rb.csetDbErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
/**
 * Supabase 에서 바뀐 열쇠(sync>0)를 설정 탭에 · 이력(rb_cset_hist)을 이력 탭에. wait = 사람이 기다리는 지금 맞추기(잠금을 기다림)
 * writeConfigNoLock_ 가 설정 캐시(meta:)를 버린다 → 캐시 세대 · 첫 화면 직접 읽기 표시(maMetaBump_) · 읽기 사본(mbCdBump_)도 따라감.
 */
function csetDbSync_(wait) {
  if (!csetDbOn_()) return { n: 0 };
  var A = sbFetch_('get', '/rest/v1/rb_cset?select=k,v,sync&sync=gt.0') || [];
  var H = sbFetch_('get', '/rest/v1/rb_cset_hist?select=id,hist&done_at=is.null&order=id&limit=50') || [];
  if (!A.length && !H.length) return { n: 0 };
  var lock = pdLock_();
  if (wait) waitLock_(lock); else if (!bgTryLock_(lock, 5000, 'csetDbSync')) return { n: 0, busy: 1 };
  var patch = {};
  try {
    A.forEach(function (o) { patch[o.k] = String(o.v == null ? '' : o.v); });
    if (A.length) writeConfigNoLock_(patch);
  } finally { lock.releaseLock(); }
  RB_CHOICES_MEMO = null; RB_CSET_MEMO = null;
  if (A.length) sbRpc_('rb_cset_synced', { p_rows: A.map(function (o) { return { k: o.k, sync: o.sync }; }) });
  if (H.length) {
    var rows = [];
    H.forEach(function (h) { (h.hist || []).forEach(function (x) { var y = Object.assign({}, x); if (y.at) { var d = new Date(y.at); y.at = isNaN(d.getTime()) ? undefined : d; } rows.push(y); }); });
    try { if (rows.length) appendHist_(rows); sbRpc_('rb_cset_hist_done', { p_ids: H.map(function (h) { return h.id; }) }); } catch (eH) { try { PropertiesService.getScriptProperties().setProperty('rb.csetDbErr', new Date().toISOString() + ' 이력 ' + String(eH.message).slice(0, 200)); } catch (eP) { /* 넘어간다 */ } }
  }
  // 다른 사본 다시(같은 값 — SQL 이 이미 고쳤지만 서버가 만든 모양으로 한 번 더)
  try { if (typeof odListsPublish_ === 'function') odListsPublish_(true); } catch (e1) { /* 1분 작업이 10분 안에 */ }
  try { if (typeof smConfPublish_ === 'function') smConfPublish_(true); } catch (e2) { /* 넘어간다 */ }
  try { if (typeof poConfPublish_ === 'function') poConfPublish_(true); } catch (e6) { /* 1분 작업이 */ }
  try { CacheService.getScriptCache().remove('ln:confAt'); if (typeof lnConfPublish_ === 'function') lnConfPublish_(); } catch (e3) { /* 넘어간다 */ }
  try { var chs = choicesOf_(null); sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'cats', v: chs.cat || [], at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' }); } catch (e4) { /* 넘어간다 */ }
  try { PropertiesService.getScriptProperties().setProperty('rb.csetDbAt', new Date().toISOString() + ' 맞춤 ' + A.length + ' · 이력 ' + H.length); } catch (e5) { /* 넘어간다 */ }
  return { n: A.length, h: H.length };
}
/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) */
function apiCsetKick() {
  requireEditor_();
  if (!csetDbOn_()) return { n: 0 };
  return csetDbSync_(true);
}
