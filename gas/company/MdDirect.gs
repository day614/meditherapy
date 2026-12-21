/**
 * ============================================================
 * md(f614 안 · 2026-11-30): 아직 서버(Apps Script)로 가던 저장을 Supabase 함수로 그 자리에서 — 회사용만(개인용에 넣지 않음)
 * ------------------------------------------------------------
 * ① 입고 완료 처리(잔량 마감) · 마감 취소(apiCloseRemain) — SQL m230_md_cr `rb_md_cr_save`.
 *    예전: 할 일 대기열(rb_pj_add — 화면이 같은 규칙으로 가짜 응답을 만들고 1분 작업이 서버 apiCloseRemain 을 돌림).
 *    이제: 발주 DB 사본(종결 칸 · 진행상태 · 발주잔량) + 지급 줄 사본(예정 줄 지움)을 한 트랜잭션(잠금 pd → ln)으로 바꾸고 진짜 결과를 준다.
 *    시트는 뒤에서: 'pdx'(발주 DB 칸 · PdDirect pdxDrainIn_) · 'ln'(지급 탭 행 + post → LinesShim lnPostApply_ 가 발주 행 표시 칸 · 이력 · AP).
 *    마감 취소는 post.noAuto — lnPostApply_ 가 건마다 마지막 일로 한 번 syncOrderFromLines_(…, noAuto) (서버 길처럼 잔량 0 이어도 다시 닫지 않음).
 *    켜짐 rb_conf 'mdCrConf'(종결 · 제품입고일 열 · 머리글 이름) — mdCrConfPublish_. 발주 DB 직접(pdConf) · 발주 직접(odConf) · 지급 줄 직접이 켜져 있어야.
 *    자체 시험 mdCrSelfTest_ → rb.mdCrTest=ok → 세션 md.cr=1.
 * ② 공지 메모(apiSaveNotice · apiNotice) — SQL m231_md_notice. 원본 rb_conf 'notice'(판 번호 ver). 화면은 rb_md_notice_save / rb_md_notice_get 로 바로,
 *    서버 길도 켜져 있으면 같은 SQL(rb_md_notice_srv) · 읽기도 rb_conf. 속성 rb.notice 는 1분 작업이 사본으로(끄면 예전 길 그대로 이어짐).
 *    켜기 mdNoticeConfPublish_(처음엔 속성 값으로 채움) · 자체 시험 → rb.mdNoticeTest=ok → 세션 md.nt=1.
 * ③ apiMdKick — 직접 저장이 'RB_FALLBACK 앞선 저장 반영 전'(같은 건의 앞선 저장이 대기열에 남음)일 때 화면 mdRpc 가 부른다:
 *    발주 수정(od) → 할 일(pj) · 진행 기록 시트(pgx) → 지급 줄(ln) → 발주 DB 칸(pdx) 를 지금 옮긴다. 화면은 그 뒤 같은 직접 저장을 다시(3번까지).
 * ============================================================
 */
var RB_MD_MIG = { cr: 'm230_md_cr', nt: 'm231_md_notice' };
function mdMig_(k) { return typeof sbMigDone_ === 'function' && sbMigDone_(RB_MD_MIG[k]); }
function mdOk_(p) { try { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty(p))); } catch (e) { return false; } }

/* ---------------- ① 잔량 마감 ---------------- */
function mdCrConfBuild_(why) {
  var P = PropertiesService.getScriptProperties(), off = why || '', ph = null;
  try { ph = JSON.parse(P.getProperty('rb.pdHead') || 'null'); } catch (e) { ph = null; }
  var pd = typeof pdConfBuild_ === 'function' ? pdConfBuild_() : { on: '0', why: 'PdDirect 없음', tab: RB.STATUS_TAB, hr: 1 };
  if (!off && !mdMig_('cr')) off = 'SQL m230 전';
  if (!off && str_(P.getProperty('rb.mdCr')) === '0') off = '끔(rb.mdCr=0)';
  if (!off && pd.on !== '1') off = '발주 DB 직접 꺼짐: ' + pd.why;
  if (!off && !(typeof lnSaveOn_ === 'function' && lnSaveOn_())) off = '지급 줄 직접 저장 꺼짐';
  var c = { on: '1', why: '', at: new Date().toISOString(), build: RB_BUILD, tab: pd.tab, hr: pd.hr || 1, closed: -1, arr: -1, names: {} };
  if (ph && ph.head) {
    var idx = headerIndex_(ph.head);
    c.closed = colIdx_(idx, ['종결']); c.arr = colIdx_(idx, ['제품입고일']);
    [c.closed, c.arr].forEach(function (i) { if (i >= 0) c.names[String(i)] = i < ph.head.length ? str_(ph.head[i]) : ''; });
  } else if (!off) off = '머리글 정보 없음(전체 맞추기 뒤)';
  if (off) { c.on = '0'; c.why = off; }
  return c;
}
/** rb_conf 'mdCrConf' — 바뀌었거나 force 일 때(1분 작업). SQL 이 같은 잠금(pd → ln)으로 바꾼다 */
function mdCrConfPublish_(force, why) {
  if (!sbKey_() || !mdMig_('cr')) return null;
  var c = mdCrConfBuild_(why), sig = JSON.stringify([c.on, c.why, c.tab, c.hr, c.closed, c.arr, c.names]), cc = CacheService.getScriptCache();
  if (!force && cc.get('md:cr:conf') === sig) return c;
  sbRpc_('rb_md_cr_conf_put', { p_conf: c });
  cc.put('md:cr:conf', sig, 600);
  return c;
}
function mdCrOn_() { return mdMig_('cr') && mdOk_('rb.mdCrTest'); }
/** 자체 시험 — 공개 키로 rb_once → rb_md_cr_save 가 닿고(허용 목록) 세션 검사가 먼저(가짜 토큰 → RB_SESSION · 아무것도 안 바뀜) · 안쪽 함수는 공개 키로 안 불림 */
function mdCrSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (mdOk_('rb.mdCrTest') || !sbKey_() || !mdMig_('cr')) return;
  var cc = CacheService.getScriptCache(); if (cc.get('md:cr:test')) return; cc.put('md:cr:test', '1', 240);
  try {
    var cf = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.mdCrConf') || [])[0];
    if (!cf || !cf.v || str_(cf.v.on) !== '1') { P.setProperty('rb.mdCrTest', '기다림 ' + new Date().toISOString() + ' ' + str_(cf && cf.v && cf.v.why)); return; }
    var m1 = ''; try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'mdcrtest' + Date.now(), p_call: 'rb_md_cr_save', p_body: { p_args: [2, { id: 'selftest' }, true] } }); } catch (e) { m1 = String(e && e.message || e); }
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_md_cr_save 응답이 다름: ' + m1.slice(0, 150));
    var inner = false; try { sbRpcAnon_('rb_md_cr_do', { e: 'x', a: [] }); } catch (e2) { inner = true; }
    if (!inner) throw new Error('공개 키로 rb_md_cr_do 가 불림');
    P.setProperty('rb.mdCrTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.mdCrTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}

/* ---------------- ② 공지 메모 ---------------- */
function mdNoticeOn_() { return !!sbKey_() && mdMig_('nt') && str_(PropertiesService.getScriptProperties().getProperty('rb.mdNoticeState')) === 'on'; }
/** 켜기 · 끄기 — 처음 켤 때 속성 rb.notice 값으로 원본을 채운다(같은 잠금) */
function mdNoticeConfPublish_(force) {
  if (!sbKey_() || !mdMig_('nt')) return null;
  var P = PropertiesService.getScriptProperties(), off = str_(P.getProperty('rb.mdNotice')) === '0' ? '끔(rb.mdNotice=0)' : '';
  var c = { on: off ? '0' : '1', why: off, at: new Date().toISOString(), build: RB_BUILD }, sig = c.on + c.why, cc = CacheService.getScriptCache();
  var want = off ? 'off' : 'on';
  if (!force && cc.get('md:nt:conf') === sig && str_(P.getProperty('rb.mdNoticeState')) === want) return c;
  var seed = null; try { seed = JSON.parse(P.getProperty('rb.notice') || 'null'); } catch (e) { seed = null; }
  if (seed && !Array.isArray(seed.texts)) seed.texts = [seed.text || '', '', ''];
  var cur = sbRpc_('rb_md_notice_conf_put', { p_conf: c, p_seed: seed || { texts: ['', '', ''], by: '', at: 0 } });
  if (off && cur) mdNoticeCopy_(cur);      // 끄기 — 원본 값을 속성으로(예전 길이 이어받음)
  P.setProperty('rb.mdNoticeState', want);
  cc.put('md:nt:conf', sig, 600);
  return c;
}
/** 원본 → 속성 rb.notice(판 번호가 다를 때만) */
function mdNoticeCopy_(v) {
  if (!v || !Array.isArray(v.texts)) return;
  var P = PropertiesService.getScriptProperties(), old = null;
  try { old = JSON.parse(P.getProperty('rb.notice') || 'null'); } catch (e) { old = null; }
  if (old && Number(old.ver) === Number(v.ver) && Number(old.at) === Number(v.at)) return;
  P.setProperty('rb.notice', JSON.stringify({ texts: v.texts.slice(0, 3), by: v.by || '', at: Number(v.at) || 0, ver: Number(v.ver) || 0 }));
}
/** apiNotice(켜져 있으면) — 원본에서. 못 읽으면 null(예전 속성 길) */
function mdNoticeGet_() {
  if (!mdNoticeOn_()) return null;
  try {
    var r = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.notice') || [])[0];
    if (!r || !r.v) return null;
    var v = r.v, t = Array.isArray(v.texts) ? v.texts : [];
    return { texts: [t[0] || '', t[1] || '', t[2] || ''], by: v.by || '', at: Number(v.at) || 0, ver: Number(v.ver) || 0 };
  } catch (e) { return null; }
}
/** apiSaveNotice(켜져 있으면) — 같은 SQL 로(저장 길 하나). 칸 자르기는 서버 규칙(UTF-16 slice) 그대로 여기서 하고 SQL 은 그대로 넣는다 */
function mdNoticeSrv_(texts) {
  if (!mdNoticeOn_()) return null;
  var t = Array.isArray(texts) ? texts : [texts];
  // 2000자에서 자르다 4바이트 글자(이모지)가 반쪽만 남으면 Postgres 가 받지 못한다 — 그 반쪽만 뺀다(예전 속성엔 깨진 글자로 남던 것)
  var arr = [0, 1, 2].map(function (i) { return String(t[i] == null ? '' : t[i]).slice(0, 2000).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1'); });
  var r = sbRpc_('rb_md_notice_srv', { p_email: me_(), p_texts: arr, p_raw: true });
  try { mdNoticeCopy_(r); } catch (eC) { /* 1분 작업이 */ }
  return r ? { texts: r.texts, by: r.by, at: r.at, ver: r.ver } : null;
}
function mdNoticeTick_() {
  try { mdNoticeConfPublish_(false); } catch (e) { /* 다음 1분 */ }
  if (!mdNoticeOn_()) return;
  try { var r = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.notice') || [])[0]; if (r && r.v) mdNoticeCopy_(r.v); } catch (e2) { /* 다음 1분 */ }
}
function mdNoticeSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (mdOk_('rb.mdNoticeTest') || !mdNoticeOn_()) return;
  var cc = CacheService.getScriptCache(); if (cc.get('md:nt:test')) return; cc.put('md:nt:test', '1', 240);
  try {
    var m1 = ''; try { sbRpcAnon_('rb_once', { p_token: 'selftest-no-session', p_rq: 'mdnttest' + Date.now(), p_call: 'rb_md_notice_save', p_body: { p_texts: ['x', '', ''] } }); } catch (e) { m1 = String(e && e.message || e); }
    if (!/RB_SESSION/.test(m1)) throw new Error('rb_md_notice_save 응답이 다름: ' + m1.slice(0, 150));
    var m2 = ''; try { sbRpcAnon_('rb_md_notice_get', { p_token: 'selftest-no-session' }); } catch (e3) { m2 = String(e3 && e3.message || e3); }
    if (!/RB_SESSION/.test(m2)) throw new Error('rb_md_notice_get 응답이 다름: ' + m2.slice(0, 150));
    var inner = false; try { sbRpcAnon_('rb_md_notice_srv', { p_email: 'x', p_texts: ['', '', ''] }); } catch (e2) { inner = true; }
    if (!inner) throw new Error('공개 키로 rb_md_notice_srv 가 불림');
    P.setProperty('rb.mdNoticeTest', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.mdNoticeTest', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 250)); }
}

/* ---------------- 세션 표시 · 1분 작업 ---------------- */
/** 세션(apiNoteSession)에 붙일 md 표시 — cr: 잔량 마감 직접 · nt: 공지 직접 */
function mdSessFlags_() {
  var o = { cr: 0, nt: 0 };
  try { o.cr = mdCrOn_() ? 1 : 0; } catch (e) { o.cr = 0; }
  try { o.nt = mdNoticeOn_() && mdOk_('rb.mdNoticeTest') ? 1 : 0; } catch (e2) { o.nt = 0; }
  return o;
}
function mdDirectTick_() {
  try { mdCrConfPublish_(false); } catch (e) { try { PropertiesService.getScriptProperties().setProperty('rb.mdCrErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 200)); } catch (e1) { /* 넘어간다 */ } }
  try { mdCrSelfTest_(); } catch (e2) { /* 다음 1분 */ }
  try { mdNoticeTick_(); } catch (e3) { /* 다음 1분 */ }
  try { mdNoticeSelfTest_(); } catch (e4) { /* 다음 1분 */ }
}

/* ---------------- ③ 앞선 저장 옮기기 ---------------- */
/** 화면 mdRpc: 직접 저장이 'RB_FALLBACK 앞선 저장 반영 전'이면 — 남은 일을 지금 옮긴다(발주 수정 → 할 일 · 진행 기록 → 지급 줄 → 발주 DB 칸). 돌려줌 { left } */
function apiMdKick() {
  var out = { left: 0 };
  try { if (typeof apiOrderKick === 'function') { var a = apiOrderKick(); out.left += Number(a && a.left) || 0; } } catch (e1) { /* 1분 작업이 */ }
  try { if (typeof apiPgKick === 'function') { var b = apiPgKick(); out.left += Number(b && b.left) || 0; } } catch (e2) { /* 1분 작업이 */ }
  try { if (typeof apiLinesKick === 'function') apiLinesKick(); } catch (e3) { /* 1분 작업이 */ }
  try { if (typeof apiPdKick === 'function') apiPdKick(); } catch (e4) { /* 1분 작업이 */ }
  return out;
}
