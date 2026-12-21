/**
 * ============================================================
 * f497(안): 샘플 저장 — Supabase 함수로 바로 + 진짜 응답(SQL m105_sm_direct2 · rb_sm2_save) — 회사용만
 * ------------------------------------------------------------
 * 예전엔 화면이 할 일 대기열(rb_pj_add)에 넣고 1분 작업이 서버 api 를 돌렸다(화면은 가짜 응답).
 * 이제 화면이 rb_sm2_save(p_fn = apiSampleLog · apiSampleDone · apiSampleWaitDone · apiSampleStatus · apiSampleProject · apiSampleProjMemo
 *   · apiSampleProjInfo · apiSampleProjEdit · apiSampleDeleteRow, p_argj = 예전 인자 JSON 글자 그대로)를 부르면
 *   진행 기록 사본(sheet_rows '_실행판_샘플진행') · 샘플 사본(sheet_rows '_실행판_샘플')이 그 자리에서 바뀌고 예전 서버와 같은 응답(__j 글자)이 온다.
 * 시트 · 이력 · 보기 탭은 뒤에서:
 *  · 진행 기록 → pgx(PgDirect.js pgxDrainIn_) + _pgPost(kind 'set' — 실제 progSetApply_ 로 다시 돌려 대조)
 *  · 샘플 탭 → rb_tab_job tab='sm'(smDbDrainIn_ — 칸 · 줄 지우기 · 이력)
 *  · 그 밖 → rb_tab_job tab='sm2'(여기 sm2DrainIn_): views(요청서 · 견적 보기 탭 sampleViewsSync_ — 지금 사본 메모로) · gwpq(gwpqMark_) · daily(dailyDirty_) · del(지운 회차 보관 sampleDelQueue_)
 * 켜짐: 진행 기록 쪽 = pgConf.sample(PgDirect.js) · 샘플 탭 쪽 = rb_conf 'sm2Conf'(sm2ConfPublish_ — 샘플 줄 고치기 켜짐 · 시트 앞섬 없음 · 사본 있음 · rb.smDirect2 ≠ 0).
 * 세션 표시 sm2 = SQL m105 + 자체 시험(rb.smDirect2Test=ok). 끄기: rb.smDirect2=0(샘플 탭 쪽) · rb.pgDirect=0(진행 기록 쪽).
 * ============================================================
 */
function sm2Mig_() { return typeof sbMigDone_ === 'function' && sbMigDone_('m105_sm_direct2'); }
function sm2On_() { try { return sm2Mig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.smDirect2Test'))); } catch (e) { return false; } }

/** 샘플 탭 직접 저장 켜짐(why = 억지로 끔) */
function sm2ConfBuild_(why) {
  var P = PropertiesService.getScriptProperties(), off = why || '';
  if (!off && !sm2Mig_()) off = 'SQL m105 전';
  if (!off && str_(P.getProperty('rb.smDirect2')) === '0') off = '끔(rb.smDirect2=0)';
  if (!off && !(typeof smEditOn_ === 'function' && smEditOn_())) off = '샘플 줄 고치기 직접 꺼짐';
  if (!off && P.getProperty('rb.smdirty')) off = '샘플 탭 시트가 Supabase 보다 앞섬';
  var mir = str_(P.getProperty('rb.smmirror'));
  if (!off && !mir) off = '샘플 사본 없음';
  if (!off && !mirrorBuildOk_(mir.split(' ')[2])) off = '샘플 사본이 다른 판';
  return { on: off ? '0' : '1', why: off, at: new Date().toISOString(), build: RB_BUILD };
}
/** rb_conf 'sm2Conf' 올리기 — 바뀌었거나 force(SQL 이 같은 잠금 rb_tab_sm — 진행 중인 직접 저장이 끝난 뒤 바뀜) */
function sm2ConfPublish_(force, why) {
  if (!sbKey_() || !sm2Mig_()) return null;
  var c = sm2ConfBuild_(why), sig = c.on + '|' + c.why, cc = CacheService.getScriptCache();
  if (!force && cc.get('sm2:conf') === sig) return c;
  sbRpc_('rb_sm2_conf_put', { p_conf: c });
  cc.put('sm2:conf', sig, 600);
  return c;
}

/** 지운 회차 보관 줄(apiSampleDeleteRow0_ 의 rec 와 같은 모양) */
function sm2DelRec_(j) {
  var cells = j.cells || [], w = Math.max(Number(j.lc) || 0, cells.length), v = [];
  for (var i = 0; i < w; i++) { var x = lnDec_(i < cells.length ? cells[i] : null); v.push(x instanceof Date ? fmtDate_(x) : x); }
  while (v.length && v[v.length - 1] === '') v.pop();
  return [new Date(Number(j.at) || Date.now()).toISOString(), str_(j.who), '샘플 회차 ' + str_(j.info), RB.SAMPLE_TAB, Number(j.row) || 0, '', JSON.stringify(v)];
}
/** 그 프로젝트 진행 기록 메모(지금 사본 · 마지막 줄) */
function sm2NotesOf_(projKey) {
  var q = sbFetch_('get', '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(RB.T_SPROGRESS) + '&' + encodeURIComponent('cells->>0') + '=eq.' + encodeURIComponent('p:' + projKey) + '&order=row.desc&limit=1') || [];
  var c = q.length ? (q[0].cells || []) : [];
  try { var o = JSON.parse(c[7] || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}

var RB_SM2_IN = false;
/** 뒤처리 일(tab sm2) — 1분 작업 · kick. 끝 표시를 먼저 하고, 실패한 일은 되돌려 다음에(5번까지) */
function sm2DrainIn_() {
  if (RB_SM2_IN || !sbKey_() || !sm2Mig_()) return 0;
  var cc = CacheService.getScriptCache();
  if (cc.get('sm2:none')) return 0;
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.sm2&done_at=is.null&order=id&limit=100') || [];
  if (!L.length) { cc.put('sm2:none', '1', 5); return 0; }
  RB_SM2_IN = true;
  try {
    // 2026-11-23: 내가 가져온 일만 처리한다(return=representation) — 화면 kick 과 1분 작업이 같은 일을 함께 읽으면 삭제 보관 · 이력이 두 번 쌓였다
    var gotS = sbFetch_('patch', '/rest/v1/rb_tab_job?id=in.(' + L.map(function (x) { return x.id; }).join(',') + ')&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
    var gotSIds = {}; gotS.forEach(function (x) { gotSIds[x.id] = 1; });
    L = L.filter(function (J) { return gotSIds[J.id]; });
    if (!L.length) return 0;
    var views = {}, bad = [];
    L.forEach(function (J) {
      var j = J.job || {};
      try {
        if (j.kind === 'views') views[str_(j.projKey)] = { J: J, j: j };
        else if (j.kind === 'gwpq') { if (typeof gwpqMark_ === 'function') gwpqMark_(); }
        else if (j.kind === 'daily') { if (typeof dailyDirty_ === 'function') dailyDirty_(); }
        else if (j.kind === 'del') sampleDelQueue_(sm2DelRec_(j), str_(j.info));
      } catch (e) { bad.push({ J: J, e: e }); }
    });
    Object.keys(views).forEach(function (k) {
      var x = views[k];
      try { sampleViewsSync_([{ projKey: k, name: str_(x.j.name), brand: str_(x.j.brand), notes: sm2NotesOf_(k) }]); } catch (e) { bad.push({ J: x.J, e: e }); }
    });
    bad.forEach(function (b) {
      var t = (Number((b.J.job || {}).tries) || 0) + 1;
      try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + b.J.id, t < 5 ? { done_at: null, job: Object.assign({}, b.J.job, { tries: t, err: String(b.e && b.e.message || b.e).slice(0, 200) }) } : { job: Object.assign({}, b.J.job, { tries: t, err: String(b.e && b.e.message || b.e).slice(0, 200) }) }, { Prefer: 'return=minimal' }); } catch (eU) { /* 다음에 */ }
      try { PropertiesService.getScriptProperties().setProperty('rb.sm2Err', new Date().toISOString() + ' ' + str_((b.J.job || {}).kind) + ' ' + String(b.e && b.e.message || b.e).slice(0, 300)); } catch (eP) { /* 넘어간다 */ }
    });
    if (bad.length) cc.remove('sm2:none');
    return L.length;
  } finally { RB_SM2_IN = false; }
}

/** 화면: 직접 저장 뒤 '지금 맞추기'(진행 기록 시트 · 뒷정리 · 보기 탭) — left = 내 남은 뒷정리 */
function apiSm2Kick() {
  var r = { n: 0, left: 0 };
  try { r = apiPgKick(); } catch (e) { /* 1분 작업이 */ }
  try { sm2DrainIn_(); } catch (e2) { /* 1분 작업이 */ }
  return r;
}

/** 자체 시험(1분 작업) — 세션 없음/보기 전용 = RB_SESSION · 없는 샘플ID = 같은 문구 · 옛 건ID = RB_FALLBACK · 안쪽 함수는 공개 키로 못 부름 → rb.smDirect2Test=ok */
function sm2SelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (/^ok/.test(str_(P.getProperty('rb.smDirect2Test'))) || !sm2Mig_()) return;
  var c0 = CacheService.getScriptCache(); if (c0.get('sm2:test')) return; c0.put('sm2:test', '1', 240);
  var T = 'selftest@rb.local';
  try {
    var conf = sm2ConfPublish_(true);
    if (!conf || conf.on !== '1') { P.setProperty('rb.smDirect2Test', '기다림 ' + new Date().toISOString() + ' ' + str_(conf && conf.why)); return; }
    var tok = Utilities.getUuid().replace(/-/g, '') + 's', tv = Utilities.getUuid().replace(/-/g, '') + 't', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, fn, a) { return sbRpcAnon_('rb_sm2_save', { p_token: t, p_fn: fn, p_argj: JSON.stringify(a) }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    try {
      var m1 = msg(function () { call('selftest-no-session', 'apiSampleDone', ['p:P00000000', {}, true]); });
      if (!/RB_SESSION/.test(m1)) throw new Error('세션 없는 호출이 통과: ' + m1.slice(0, 120));
      var m2 = msg(function () { call(tv, 'apiSampleDone', ['p:P00000000', {}, true]); });
      if (!/RB_SESSION/.test(m2)) throw new Error('보기 전용 세션이 통과: ' + m2.slice(0, 120));
      var m3 = msg(function () { call(tok, 'apiSampleStatus', [5, '수신', 'PZZ', { sid: 'ZZ-SELFTEST-NONE', v: '시험' }]); });
      if (!/지워졌거나 바뀐 회차/.test(m3)) throw new Error('없는 샘플ID 처리가 다름: ' + m3.slice(0, 160));
      var m4 = msg(function () { call(tok, 'apiSampleProjMemo', ['old-key', {}, { add: 'x' }]); });
      if (!/RB_FALLBACK/.test(m4)) throw new Error('옛 건ID 가 서버 길로 안 감: ' + m4.slice(0, 120));
      var m5 = msg(function () { call(tok, 'apiSampleStatus', [5, '이상한', 'PZZ', { sid: 'x' }]); });
      if (!/알 수 없는 상태입니다: 이상한/.test(m5)) throw new Error('상태 검사가 다름: ' + m5.slice(0, 120));
      var m6 = msg(function () { sbRpcAnon_('rb_sm2_do', { e: T, p_fn: 'apiSampleDone', a: [] }); });
      if (!m6) throw new Error('공개 키로 안쪽 함수가 불림');
    } finally { try { sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' }); } catch (eD) { /* 넘어간다 */ } }
    P.setProperty('rb.smDirect2Test', 'ok ' + new Date().toISOString());
  } catch (e) { P.setProperty('rb.smDirect2Test', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300)); }
}

/** 1분 작업(journalDrainRun_) */
function sm2Tick_() {
  try { sm2ConfPublish_(false); } catch (e) { try { console.log('샘플 직접 2 켜짐 올리기 실패: ' + e.message); } catch (e1) { /* 다음에 */ } }
  try { sm2SelfTest_(); } catch (e2) { /* 다음에 */ }
  try { sm2DrainIn_(); } catch (e3) { try { console.log('샘플 직접 2 뒤처리 실패: ' + e3.message); } catch (e4) { /* 다음에 */ } }
}
