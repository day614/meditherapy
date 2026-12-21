/* ---------- f355: BOM 차수 변경 저장 Supabase 직접(rb_bom_save · SQL m029_bom_save · m030_bom_lease) — 회사용만 ----------
 * 화면 RB_DIRECT.apiBomSave → rb_bom_save(세션 bom) — 규칙 = apiBomSaveCore_ 흔한 길. 함수는 bom_rows · 수식(_bomfml) · bom_log 를 바로 쓰고
 * 시트 쪽 일(시트 맞추기 · BOM변경이력 시트 · 변경이력 · 품목 DB 등록 · 단가 맞추기)은 rb_tab_job(tab=bom) 에 넣는다. 못 하는 경우는 RB_FALLBACK → 서버 길(apiBomSave).
 *  · 켜짐 표시 rb_conf bomGate {on, dirty, at}: on = 자체 시험(rb.bomDb ok) · Supabase 먼저 저장(SB_BOM_FIRST) · SQL 이주. dirty = rb.sbdirty(시트가 앞섬) — 바뀌면 바로, 아니어도 10분마다(함수는 15분 넘은 표시를 안 믿음).
 *  · 설정 rb_conf bomConf {head, types, hf, fx, used, usedAt}: BOM 탭 머리글 · 구분 약호 · 핸들링피 · 설정 환율 · 이미 쓰는 코드(bomKnownCodes_) — 10분마다.
 *  · 겹침 막기: 서버 가상 저장(bomVirtual_)은 읽기 ~ 올리기 동안 표(bomLease)를 잡고, 끝나면 판(bomVer)을 새로 — 그동안 직접 저장은 RB_FALLBACK(서버 길 → 스크립트 잠금 차례).
 *    직접 저장도 판을 바꾸므로 서버 사본(rb.bomSnapVer)은 판이 같을 때만 쓴다(bomVirtualLoad_).
 *  · 남은 일: 1분 작업(bomLaterDrain_ 맨 앞) · 지금 맞추기(apiBomKick) · 시트를 읽거나 시트 → Supabase 로 덮는 길(bomRepEnsure_ · bomLogTab_ · sbSyncBom_ · sbPushProductsFromSheet_)이 먼저
 *    bomDbDrainIn_ — 일마다 done_at 을 먼저 찍어 가져가고(od 와 같게) 예전 대기열(rb.br.* 시트 맞추기 · rb.lgp.* 이력 · rb.bl.* 등록/단가 · h1: 변경이력)에 넘긴다. 그 대기열들이 다시 하기를 맡는다.
 */
var RB_BOMJ_IN = false, RB_BOMJ_ERRS = [];
function bomDbMig_() { try { return !!sbKey_() && str_(PropertiesService.getScriptProperties().getProperty('rb.sbMig')).split(',').indexOf('m030_bom_lease') > -1; } catch (e) { return false; } }
function bomDbOn_() {
  try {
    var P = PropertiesService.getScriptProperties();
    return /^ok/.test(str_(P.getProperty('rb.bomDb'))) && bomSbFirstOn_() && bomDbMig_() && !str_(P.getProperty(RB_SB_DIRTY));
  } catch (e) { return false; }
}
/** 켜짐 표시를 rb_conf 에 — 바뀌었거나 10분 지났을 때(force 면 늘) */
function bomGatePublish_(force) {
  if (!bomDbMig_()) return;
  var P = PropertiesService.getScriptProperties();
  var on = /^ok/.test(str_(P.getProperty('rb.bomDb'))) && bomSbFirstOn_(), dirty = str_(P.getProperty(RB_SB_DIRTY)).slice(0, 80);
  var c = CacheService.getScriptCache(), sig = (on ? '1' : '0') + '|' + dirty;
  if (!force && c.get('bom:gate') === sig) return;
  var now = new Date().toISOString();
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'bomGate', v: { on: on, dirty: dirty, at: now }, at: now }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('bom:gate', sig, 600);
}
/** 함수가 쓰는 설정(10분마다) — 머리글 · 구분 약호 · 핸들링피 · 설정 환율 · 이미 쓰는 코드 */
function bomConfPublish_(force) {
  if (!bomDbMig_()) return;
  var c = CacheService.getScriptCache(); if (!force && c.get('bom:confAt')) return;
  var hd = bomHeadGet_(); if (!hd || !hd.h) return;
  var cfPut = typeof sbMigDone_ === 'function' && sbMigDone_('m116_cf_bomconf');      // f497: rb_bom_conf_put 이 아직 속성에 안 옮긴 직접 저장 칸(hf · semipins · types · setx)을 사본 값 그대로 둔다(같은 잠금)
  if (!cfPut) { try { if (bomDbJobs_(true).some(function (J) { return J.job && J.job.hfProp; })) return; } catch (eJ) { /* 넘어간다 */ } }      // f390: 직접 핸들링피 설정이 속성에 아직 — 옛 값으로 덮지 않게
  var used = []; try { used = Object.keys(bomKnownCodes_()); } catch (eU) { used = []; }
  if (!used.length) return;                                        // 못 읽었으면 올리지 않는다(함수가 30분 지난 목록은 안 믿음)
  var now = new Date().toISOString();
  var v = { tab: hd.t, head: hd.h, types: bomTypeCodes_(bomSS_()), hf: hfAll_(), semipins: (function () { try { return bomSemiPins_(); } catch (eSp) { return {}; } })(),      // f390: 반제품 차수 고르기(rb.semipin) 사본
    fx: { CNY: bomCurFx_('위안'), USD: bomCurFx_('달러') }, used: used, usedAt: now };
  if (cfPut) { v.setx = bomSetX_(); sbRpc_('rb_bom_conf_put', { p_conf: v }); }      // f497: 세트에서 뺀 구성 자재(bom:setx) 사본도 — rb_bom_cfset(apiBomSetCompOff 직접)
  else sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'bomConf', v: v, at: now }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  c.put('bom:confAt', '1', 600);
}
/** 서버 가상 저장 표 잡기 → { id, ver(지금 판) } · 풀기(바꿨으면 새 판) */
function bomLeaseTake_() {
  var id = Utilities.getUuid();
  var r = sbRpc_('rb_bom_lease', { p_op: 'take', p_id: id, p_new: '' }) || {};
  return { id: id, ver: str_(r.ver) };
}
function bomLeaseEnd_(id, nv) { return sbRpc_('rb_bom_lease', { p_op: 'end', p_id: id, p_new: str_(nv) }) || {}; }
/** 아직 안 가져간 직접 저장 일 */
function bomDbJobs_(force) {
  if (!bomDbMig_()) return [];
  var c = CacheService.getScriptCache(); if (!force && c.get('bom:jobNone')) return [];
  var L = sbFetch_('get', '/rest/v1/rb_tab_job?select=id,job&tab=eq.bom&done_at=is.null&order=id&limit=50') || [];
  if (!L.length) { try { c.put('bom:jobNone', '1', 3); } catch (eC) { /* 넘어간다 */ } }
  return L;
}
/** 직접 저장 일 → 예전 대기열들. 반환: 넘긴 일 수(codes 배열을 주면 품목코드를 담는다) */
function bomDbDrainIn_(force, codesOut) {
  if (RB_BOMJ_IN) return 0;
  RB_BOMJ_IN = true;
  var n = 0, codes = {}, itemRestoreLater = [];
  try {
    var L = bomDbJobs_(force);
    for (var i = 0; i < L.length; i++) {
      var J = L[i], j = J.job || {};
      var got = sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id + '&done_at=is.null', { done_at: new Date().toISOString() }, { Prefer: 'return=representation' }) || [];
      if (!got.length) continue;                          // 다른 쪽이 가져감
      if (str_(j.who) === 'selftest@rb.local') { n++; continue; }
      var prevMe = RB_ME_AS, repDone = false, stopNow = false; RB_ME_AS = str_(j.who);
      try {
        var rep = j.rep || {}, jc = {};
        (rep.codes || [j.product]).forEach(function (c) { c = str_(c).toUpperCase(); if (c) { jc[c] = 1; codes[c] = 1; } });
        if (Object.keys(rep.ins || {}).length || Object.keys(rep.upd || {}).length || Object.keys(rep.del || {}).length) bomRepPut_({ codes: jc, ins: rep.ins || {}, upd: rep.upd || {}, del: rep.del || {} }, {});
        repDone = true;      // ① 시트 맞추기(줄ID · 본뜬 줄 그대로)
        var logs = j.logs || [];
        if (logs.length) {                                // ② BOM변경이력 시트(되돌리기 정보 포함) — 가상 저장과 같은 대기열 · 캐시엔 바로
          var rowsD = logs.map(function (x) { var y = x.slice(); y[0] = y[0] && y[0].d ? new Date(y[0].d) : new Date(); return y; });
          if (bomLogPend_(logs)) bomLogCacheAppend_(0, rowsD); else bomLogWriteNow_(bomSS_(), rowsD);
        }
        if ((j.hist || []).length) appendHist_(j.hist, 'p');                                                        // ③ 실행판 변경이력(저장한 사람 · 때 그대로)
        if ((j.reg || []).length) bomLater_(j.regSrc ? { k: 'reg', product: str_(j.product), list: j.reg, src: str_(j.regSrc) } : { k: 'reg', product: str_(j.product), list: j.reg });                   // ④ 새 코드 품목 DB 등록
        if ((j.price || []).length) bomLater_({ k: 'price', codes: j.price });                                      // ⑤ 품목 DB 단가
        (j.unmark || []).forEach(function (c) { try { itemDbUnmarkUnused_(c); } catch (eU) { /* 품목 정보에서 */ } });  // ⑥ 다시 쓴 '미사용' 번호
        if (j.logState && Object.keys(j.logState).length) bomLogStateSet_(j.logState);                               // ⑦ f363 직접 되돌리기: 이력 상태(되돌림)
        if (j.undoReg) bomUndoRegDo_(j.undoReg);
        (j.itemRestore || []).forEach(function (c) { itemRestoreLater.push(c); });
        (j.undoRegsList || []).forEach(function (c) { try { bomUndoRegDo_({ product: str_(j.product), reg: c }); } catch (eUr) { /* 품목 정보에서 */ } });      // f411: 되돌린 새 코드들 — 어디에도 안 쓰이면 품목 DB 정리 · 채번 탭 미사용
        if (j.semiPinAdd && j.semiPinAdd.product) {      // f406: 직접 반제품 연결 — 서버 속성 rb.semipin 에도(이 완제품 N차부터 반제품 최신)
          RB_SEMIPIN = null; var PPs = bomSemiPins_(), pmS = PPs[str_(j.semiPinAdd.product)] = PPs[str_(j.semiPinAdd.product)] || {}, plS = pmS[str_(j.semiPinAdd.semi)] = pmS[str_(j.semiPinAdd.semi)] || [], rS = Number(j.semiPinAdd.round) || 1;
          if (!plS.some(function (x) { return x[0] === rS; })) { plS.push([rS, 0]); plS.sort(function (a, b) { return a[0] - b[0]; }); PropertiesService.getScriptProperties().setProperty('rb.semipin', JSON.stringify(PPs)); }
        }      // f404: 직접 되돌리기로 되살린 줄의 코드 — 시트 맞춘 뒤 품목 DB 다시 등록
        if (j.cm && (j.cm.codes || []).length) bomLater_({ k: 'cm', product: str_(j.product), round: Number(j.cm.round) || 0, codes: j.cm.codes, tag: str_(j.tag) });      // ⑪ f371 기존 자재 그대로 쓰기 → 공용 맞추기(bomSaveRun_ 과 같은 일)
        if (j.unusedMark && j.unusedMark.code) { try { itemDbMarkUnused_(j.unusedMark.code, str_(j.unusedMark.label)); } catch (eUm) { /* 품목 정보에서 */ } }      // ⑫ f389 제품코드 바꾸기: 옛 코드 미사용
        (j.newp || []).forEach(function (q) { bomLater_({ k: 'newp', product: str_(q.product), name: str_(q.name), brand: str_(q.brand), src: str_(q.src) }); });      // ⑬ f390 신제품 · 국가별 코드 품목 DB
        if (j.cfSemiPin && j.cfSemiPin.product) {      // f497 직접 반제품 차수 고르기 — 서버 apiSemiPin0_ 와 같은 바꾸기를 속성에(덮어쓰기가 아니라 — 그사이 서버 길로 고친 다른 반제품은 그대로)
          RB_SEMIPIN = null; var Pq = bomSemiPins_(), pq = str_(j.cfSemiPin.product), sq = str_(j.cfSemiPin.semi), fq = Number(j.cfSemiPin.from) || 1, mq = Pq[pq] = Pq[pq] || {};
          var Lq = mq[sq] = (mq[sq] || []).filter(function (x) { return x[0] !== fq; }); Lq.push([fq, Number(j.cfSemiPin.sr) || 0]); Lq.sort(function (a, b) { return a[0] - b[0]; });
          PropertiesService.getScriptProperties().setProperty('rb.semipin', JSON.stringify(Pq)); RB_SEMIPIN = null;
        }
        if (j.cfTypeAdd && j.cfTypeAdd.name) {      // f497 직접 자재 구분 추가 — bom:types
          var PT = PropertiesService.getScriptProperties(), pt0 = {}; try { pt0 = JSON.parse(PT.getProperty('bom:types') || '{}') || {}; } catch (eTy) { pt0 = {}; }
          pt0[str_(j.cfTypeAdd.name)] = str_(j.cfTypeAdd.code); PT.setProperty('bom:types', JSON.stringify(pt0));
        }
        if (j.cfSetx && j.cfSetx.product) {      // f497 직접 세트 구성 빼기 · 되살리기 — bom:setx(같은 바꾸기 · 정렬)
          var ax = {}; try { ax = JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_BOM_SETX) || '{}') || {}; } catch (eSx) { ax = {}; }
          var kx = str_(j.cfSetx.product) + '|' + str_(j.cfSetx.comp), Lx = (ax[kx] || []).slice(), ix = Lx.indexOf(str_(j.cfSetx.fam));
          if (j.cfSetx.off && ix < 0) Lx.push(str_(j.cfSetx.fam)); else if (!j.cfSetx.off && ix > -1) Lx.splice(ix, 1);
          if (Lx.length) ax[kx] = Lx.sort(); else delete ax[kx];
          PropertiesService.getScriptProperties().setProperty(RB_BOM_SETX, JSON.stringify(ax));
          try { if (RB_BV) RB_BV.setx = null; } catch (eBv) { /* 넘어간다 */ }
        }
        if (j.hfProp && j.hfProp.key) { var hfA = hfAll_(); if (j.hfProp.val) hfA[j.hfProp.key] = j.hfProp.val; else delete hfA[j.hfProp.key]; PropertiesService.getScriptProperties().setProperty(RB_HF_PROP, JSON.stringify(hfA)); }      // ⑭ f390 핸들링피 설정 속성
        if (j.orphans && (j.orphans.codes || []).length) { try { itemDbDropOrphans_(j.orphans.codes, str_(j.orphans.why), str_(j.orphans.product)); } catch (eOr) { /* 품목 정보 [삭제]로 */ } }      // ⑮ f392 줄 삭제한 코드 품목 DB 정리
        if (j.cmoff && (j.cmoff.codes || []).length) bomCmOffSet_(j.cmoff.codes, !!j.cmoff.on);                          // ⑩ f371 직접 공용 표시: 끈 코드는 맞추기가 다시 켜지 않게(bom:cmoff)                                                                       // ⑧ f363 되돌린 새 코드 품목 DB 정리
        if (j.nv && j.nv.newCode) {                                                                                     // ⑨ f365 직접 새 품목코드: 새 자재코드 · 새 품목코드 품목 DB 등록(apiBomSaveNewVersion 과 같은 출처 글)
          if ((j.nv.regList || []).length) bomLater_({ k: 'reg', product: str_(j.nv.newCode), list: j.nv.regList, src: '신규코드 발급 · 새 품목코드 BOM' });
          bomLater_({ k: 'newp', product: str_(j.nv.newCode), name: str_(j.nv.prodName), brand: str_(j.nv.brand), src: '실행판 새 품목코드 (' + str_(j.nv.product) + ' 에서)' });
        }
        n++;
      } catch (e) {
        var em = String(e && e.message || e).slice(0, 200);
        RB_BOMJ_ERRS.push({ product: str_(j.product), who: str_(j.who), err: em });
        try { PropertiesService.getScriptProperties().setProperty('rb.bomJobErr', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + str_(j.product) + ' ' + em); } catch (eP) { /* 넘어간다 */ }
        // f485: ① 시트 맞추기 넣기 전에 실패했으면(다시 해도 안전) 버리지 않고 다음 1분에 다시(5번까지) — 예전엔 버려서 시트에 안 가고, 나중 전체 맞추기가 직접 저장한 줄을 Supabase 에서 지울 수 있었다
        var tries = (Number(j.tries) || 0) + 1;
        if (!repDone && tries < 5) { try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { done_at: null, job: Object.assign({}, j, { err: em, tries: tries }) }, { Prefer: 'return=minimal' }); stopNow = true; } catch (eRq) { /* 아래처럼 남김 */ } }
        if (!stopNow) { try { sbFetch_('patch', '/rest/v1/rb_tab_job?id=eq.' + J.id, { job: Object.assign({}, j, { err: em }) }, { Prefer: 'return=minimal' }); } catch (eP2) { /* 넘어간다 */ } }
      } finally { RB_ME_AS = prevMe; }
      if (stopNow) break;      // 차례를 지키려고 뒤 일도 다음 1분에
    }
  } finally { RB_BOMJ_IN = false; }
  itemRestoreLater.forEach(function (c) { try { itemDbRestore_(c); } catch (eIr) { /* 품목 정보에서 직접 */ } });
  var cl = Object.keys(codes);
  if (cl.length) {                                        // 서버 캐시: 그 품목 줄 · 목록을 버린다(다음 apiBomGet 은 맞춘 시트에서 — bomSheet_ 가 맞추기부터)
    try { costTableMark_(); var cc = CacheService.getScriptCache(); cc.remove('bom4:idx:n'); cl.forEach(function (k) { cc.remove('bom4:p:' + k); }); cc.put('bom4:gen', String(Date.now()) + Math.random(), 21600); cc.remove('bom:jobNone'); } catch (eK) { /* 넘어간다 */ }
    if (codesOut) cl.forEach(function (k) { codesOut.push(k); });
  }
  return n;
}
/** 1분 작업(bomLaterDrain_ 맨 앞) */
function bomDbTick_() {
  if (!bomDbMig_()) return;
  try { bomChgBackfill_(); } catch (eCb) { try { console.log('되돌리기 기록 처음 올리기 실패: ' + eCb.message); } catch (eCb2) { /* 다음 1분에 */ } }      // f363
  try { bomConfPublish_(); } catch (eC) { try { console.log('BOM 직접 저장 설정 올리기 실패: ' + eC.message); } catch (eC2) { /* 다음에 */ } }
  try { bomDbSelfTest_(); } catch (eT) { /* 다음 1분에 */ }
  try { bomGatePublish_(); } catch (eG) { try { console.log('BOM 직접 저장 표시 올리기 실패: ' + eG.message); } catch (eG2) { /* 다음에 */ } }
  bomDbDrainIn_();
}
/** 화면: 직접 저장 뒤 '지금 맞추기'(기다리지 않음) — 시트 · 이력 시트까지. 서버 캐시는 버려 다음 읽기가 맞춘 시트에서 */
function apiBomKick() {
  if (!bomDbMig_()) return { n: 0 };
  RB_BOMJ_ERRS = [];
  var me = me_(), n = 0;
  var l = pdLock_();
  if (!l.tryLock(20000)) { try { n = bomDbDrainIn_(true); } catch (eN) { /* 1분 작업이 */ } return { n: n, later: 1 }; }
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try {
    n = bomDbDrainIn_(true);
    if (bomRepKeys_().length) bomRepDrain_();
    try { bomLogPendFlush_(bomSS_()); } catch (eF) { /* 1분 작업이 */ }
  } catch (e) { return { n: n, err: String(e && e.message || e).slice(0, 200) }; }
  finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
  return { n: n, errs: RB_BOMJ_ERRS.filter(function (x) { return x.who === me; }) };
}
/** 자체 시험 → rb.bomDb = ok(시간 조건 없음 — 통과하면 바로 켠다) */
function bomDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  try { bomPathSelfTests_(); } catch (ePt) { /* 다음 1분에 */ }      // f359: 길마다 따로(rb.bomFx …) — 이미 ok 인 rb.bomDb 는 그대로
  if (/^ok/.test(str_(P.getProperty('rb.bomDb'))) || !sbKey_()) return;
  if (!bomDbMig_()) { P.setProperty('rb.bomDb', '기반 SQL 아직'); return; }
  if (!bomSbFirstOn_()) { P.setProperty('rb.bomDb', 'BOM Supabase 먼저 저장(SB_BOM_FIRST) 꺼짐'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:bomTest')) return; c.put('sb:bomTest', '1', 240);
  var T = 'selftest@rb.local';
  try {
    bomConfPublish_(true);
    var cf = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.bomConf') || [])[0];
    if (!cf || !cf.v || !(cf.v.head || []).length || !(cf.v.used || []).length || !cf.v.types) throw new Error('bomConf(머리글 · 쓰는 코드 · 구분표)가 안 올라감');
    var tok = Utilities.getUuid().replace(/-/g, '') + 'b', tv = Utilities.getUuid().replace(/-/g, '') + 'v', exp = new Date(Date.now() + 600000).toISOString();
    sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
    var call = function (t, a) { return sbRpcAnon_('rb_bom_save', { p_token: t, p_args: a }); };
    var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
    try {
      var m1 = msg(function () { call(tok, { product: 'ZZ', round: 1, changes: [{ row: 3, code: 'X', start: '1차', unit: 1 }] }); });
      if (!/품목코드 · 차수가 올바르지 않습니다/.test(m1)) throw new Error('잘못된 품목코드 검사가 다름: ' + m1.slice(0, 120));
      var m2 = msg(function () { call(tok, { product: 'M0000AA1', round: 1, changes: [] }); });
      if (!/저장할 변경이 없습니다/.test(m2)) throw new Error('빈 저장 검사가 다름: ' + m2.slice(0, 120));
      var m3 = msg(function () { call(tok, { product: 'M0000AA1', round: 1, changes: [{ kind: 'add', type: '원재료', name: '시험' }] }); });
      if (!/원재료 구성은 더 등록하지 않습니다/.test(m3)) throw new Error('원재료 검사가 다름: ' + m3.slice(0, 120));
      var m4 = msg(function () { call(tok, { product: 'M0000AA1', round: 1, changes: [{ row: 3, code: 'X', start: '1차', unit: 1 }] }); });
      if (!/RB_FALLBACK|줄이 없습니다/.test(m4)) throw new Error('켜기 전 저장이 서버 길로 안 감: ' + m4.slice(0, 120));
      if (!/RB_SESSION/.test(msg(function () { call(tv, { product: 'M0000AA1', round: 1, changes: [{ row: 3, code: 'X', start: '1차', unit: 1 }] }); }))) throw new Error('보기 전용 세션이 통과');
      if (!msg(function () { sbRpcAnon_('rb_bom_save_do', { e: T, a: {} }); })) throw new Error('공개 키로 안쪽 함수(rb_bom_save_do)가 불림');
      if (!msg(function () { sbRpcAnon_('rb_bom_lease', { p_op: 'take', p_id: 'x', p_new: '' }); })) throw new Error('공개 키로 rb_bom_lease 가 불림');
      if (!msg(function () { sbRpcAnon_('rb_bom_save_srv', { p_email: T, p_args: {} }); })) throw new Error('공개 키로 rb_bom_save_srv 가 불림');
    } finally {
      try { sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' }); } catch (eD) { /* 12시간 뒤 지워짐 */ }
    }
    P.setProperty('rb.bomDb', 'ok ' + new Date().toISOString());
    bomGatePublish_(true);
  } catch (e) {
    P.setProperty('rb.bomDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}

/* ---------- f359~: BOM 저장 길을 하나씩 더 직접으로(rb_bom_fixonly · …) — 길마다 이주(SQL) · 자체 시험 표시(rb.bomFx …) · 세션 표시(bomfx …)를 따로.
 * 앞 길(rb.bomDb)이 ok 일 때만 시험하고, 이미 ok 인 표시는 다시 시험하지 않는다. 시험은 규칙 오류가 나는 입력만 보낸다(켜져 있어도 아무것도 안 씀). */
var RB_BOM_PATHS = {
  fx: { prop: 'rb.bomFx', mig: 'm031_bom_fixonly', rpc: 'rb_bom_fixonly', inner: ['rb_bom_fixonly_do', 'rb_bom_fixonly_srv'],
    probes: [[{ product: 'M0000AA1', round: 1, why: '', items: [{ row: 3, code: 'X', start: '1차', fields: { unit: 1 } }] }, /정정 사유를 적어 주세요/],
             [{ product: 'M0000AA1', round: 0, why: '시험', items: [{ row: 3, code: 'X', start: '1차', fields: { unit: 1 } }] }, /바로잡을 차수가 없습니다/],
             [{ product: 'M0000AA1', round: 1, why: '시험', items: [] }, /바뀐 값이 없습니다/]] },
  un: { prop: 'rb.bomUn', mig: 'm032_bom_undo', rpc: 'rb_bom_undo', inner: ['rb_bom_undo_do', 'rb_bom_undo_srv'], need: function () { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.chgInit'))) ? '' : '되돌리기 기록 처음 올리기(rb.chgInit) 기다림'; },
    probes: [[{ product: 'M0000AA1', id: 'zz-selftest-none', why: '시험' }, /RB_FALLBACK 되돌리기 기록이 Supabase 에 없음/]] },
  nv: { prop: 'rb.bomNv', mig: 'm033_bom_nv', rpc: 'rb_bom_nv', inner: ['rb_bom_nv_do', 'rb_bom_nv_srv'],
    probes: [[{ product: 'M0000AA1', items: [{ row: 3, code: 'X', start: '1차' }], meta: { why: '' } }, /새 품목코드로 바꾸는 사유를 적어 주세요/],
             [{ product: 'ZZ', items: [{ row: 3, code: 'X', start: '1차' }], meta: { why: '시험' } }, /품목코드 형식이 아니라 새 버전을 만들 수 없습니다/],
             [{ product: 'M0000AA1', items: [], meta: { why: '시험' } }, /새 BOM에 넣을 줄이 없습니다/]] },
  fm: { prop: 'rb.bomFm', mig: 'm034_bom_fixmany', rpc: 'rb_bom_fixmany', inner: ['rb_bom_fixmany_do', 'rb_bom_fixmany_srv', 'rb_bom_fixmany_core'],
    probes: [[{ product: 'M0000AA1', why: '', items: [{ row: 3, code: 'X', start: '1차', fields: { unit: 1 } }] }, /정정 사유를 적어 주세요/],
             [{ product: 'M0000AA1', why: '시험', items: [{ row: 3, code: 'X', start: '1차', fields: {}, del: true }] }, /BOM 시트가 그사이 바뀌었습니다/]] },
  ord: { prop: 'rb.bomOrd', mig: 'm035_bom_reorder', rpc: 'rb_bom_reorder', inner: ['rb_bom_reorder_do', 'rb_bom_reorder_srv'],
    probes: [[{ product: 'M0000AA1', order: [], why: '' }, /순서가 비었습니다/]] },
  ck: { prop: 'rb.bomCk', mig: 'm036_bom_ckset', rpc: 'rb_bom_ckset', inner: ['rb_bom_ckset_do', 'rb_bom_ckset_srv'],
    probes: [[{ product: 'M0000AA1', why: '', list: [{ row: 3, code: 'X', start: '1차', on: false }] }, /사유를 적어 주세요/]] },
  cs: { prop: 'rb.bomCs', mig: 'm038_bom_codeset', rpc: 'rb_bom_codeset', inner: ['rb_bom_codeset_do', 'rb_bom_codeset_srv'],
    probes: [[{ product: 'M0000AA1', row: 3, oldCode: 'MP0000BO1', newCode: 'BO1', why: '' }, /코드 형식이 아닙니다/],
             [{ product: 'M0000AA1', row: 3, oldCode: 'M0000AA1', newCode: 'HP00721', why: '' }, /제품 품목코드 규칙에 맞지 않습니다/]] },
  cm: { prop: 'rb.bomCm', mig: 'm038_bom_codeset', rpc: 'rb_bom_common', inner: ['rb_bom_common_do', 'rb_bom_common_srv'],
    probes: [[{ code: ' ', on: true }, /자재코드가 비었습니다/]] },
  hf: { prop: 'rb.bomHf', mig: 'm049_bom_hfset', rpc: 'rb_bom_hfset', inner: ['rb_bom_hfset_do', 'rb_bom_hfset_srv'],
    probes: [[{ vendor: ' ', pct: 3, mode: 'all', applyTo: '' }, /제조사\(제품 줄 업체\)가 비어/], [{ vendor: 'x', pct: 60, mode: 'all', applyTo: '' }, /0 ~ 50% 사이/]] }
};
function bomPathMig_(k) { var d = RB_BOM_PATHS[k]; try { return !!d && bomDbMig_() && str_(PropertiesService.getScriptProperties().getProperty('rb.sbMig')).split(',').indexOf(d.mig) > -1; } catch (e) { return false; } }
function bomPathOn_(k) { var d = RB_BOM_PATHS[k]; try { return !!d && bomDbOn_() && bomPathMig_(k) && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty(d.prop))); } catch (e) { return false; } }
function bomPathSelfTests_() {
  var P = PropertiesService.getScriptProperties();
  if (!/^ok/.test(str_(P.getProperty('rb.bomDb'))) || !sbKey_()) return;
  Object.keys(RB_BOM_PATHS).forEach(function (k) {
    var d = RB_BOM_PATHS[k];
    if (/^ok/.test(str_(P.getProperty(d.prop)))) return;
    if (!bomPathMig_(k)) { P.setProperty(d.prop, '기반 SQL 아직(' + d.mig + ')'); return; }
    if (d.need) { var nd = d.need(); if (nd) { P.setProperty(d.prop, nd); return; } }      // f363: 길마다 앞 조건(되돌리기 = 기록 표 처음 올리기)
    var c = CacheService.getScriptCache(); if (c.get('sb:bomTest:' + k)) return; c.put('sb:bomTest:' + k, '1', 240);
    var T = 'selftest@rb.local';
    try {
      var tok = Utilities.getUuid().replace(/-/g, '') + 'b', tv = Utilities.getUuid().replace(/-/g, '') + 'v', exp = new Date(Date.now() + 600000).toISOString();
      sbFetch_('post', '/rest/v1/rb_session', [{ token: tok, email: T, exp: exp, editor: true }, { token: tv, email: T, exp: exp, editor: false }], { Prefer: 'return=minimal' });
      var msg = function (fn) { try { fn(); return ''; } catch (e) { return String(e.message || e); } };
      try {
        d.probes.forEach(function (pr, i) {
          var m = msg(function () { sbRpcAnon_(d.rpc, { p_token: tok, p_args: pr[0] }); });
          if (!pr[1].test(m)) throw new Error('시험 ' + (i + 1) + ' 결과가 다름: ' + m.slice(0, 120));
        });
        if (!/RB_SESSION/.test(msg(function () { sbRpcAnon_(d.rpc, { p_token: tv, p_args: d.probes[0][0] }); }))) throw new Error('보기 전용 세션이 통과');
        d.inner.forEach(function (fn) { if (!msg(function () { sbRpcAnon_(fn, fn.slice(-4) === '_srv' ? { p_email: T, p_args: {} } : { e: T, a: {} }); })) throw new Error('공개 키로 ' + fn + ' 가 불림'); });
      } finally {
        try { sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' }); } catch (eD) { /* 12시간 뒤 지워짐 */ }
      }
      P.setProperty(d.prop, 'ok ' + new Date().toISOString());
    } catch (e) {
      P.setProperty(d.prop, '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
    }
  });
}

/* ---------- f363: BOM 되돌리기 직접(rb_bom_undo · SQL m032_bom_undo) — 되돌리기 정보 표 rb_bom_chg ----------
 * 이력 16칸(되돌리기 JSON 포함)을 변경ID 마다 rb_bom_chg 에. 함수가 '이 뒤에 같은 자재를 또 고친 기록' · 상태 · 되돌릴 내용을 이 표로 본다 → 표가 빠짐없어야 한다:
 *  · 직접 저장 → 함수 트리거 · 서버 가상 저장(tx) → bomLogWrite_ 가 모아 끝맺기(bomVirtualCommit_)가 bom_rows 와 같이 올림(실패하면 예전처럼 시트에 바로 + rb.sbdirty)
 *  · 가상 저장 밖에서 쓴 이력 · 상태(되돌림 · 취소) · JSON 덧붙임(bomLogUndoAdd_ · bomLogDbPrev_) → 바로 올림, 못 올리면 rb.sbdirty(직접 저장 멈춤 → 전체 맞추기가 시트에서 다시)
 *  · 전체 맞추기(sbSyncBom_) · 처음 한 번(bomChgBackfill_ → rb.chgInit)은 시트 → 표. 되돌리기 길(rb.bomUn)은 rb.chgInit 뒤에만 켠다.
 */
function bomChgOn_() { return typeof bomPathMig_ === 'function' && bomPathMig_('un'); }
function bomChgRec_(r) {
  var id = str_(r[14]); if (!id) return null;
  var at = r[0] instanceof Date ? r[0] : (r[0] && r[0].d ? new Date(r[0].d) : (str_(r[0]) ? new Date(str_(r[0])) : null));
  var t = str_(r[15]), u = null, bad = false;
  if (t) { try { u = JSON.parse(t); } catch (e) { u = null; bad = true; } }
  return { change_id: id, product: str_(r[2]).toUpperCase(), at: at && !isNaN(at) ? at.toISOString() : null, who: str_(r[1]), product_name: str_(r[3]), round: str_(r[4]), kind: str_(r[5]), type: str_(r[6]),
    code_a: str_(r[7]), code_b: str_(r[8]), before: str_(r[9]), after: str_(r[10]), why: str_(r[11]), order_ref: str_(r[12]), state: str_(r[13]), undo: u, undo_bad: bad, synced_at: new Date().toISOString() };
}
/** 같은 변경ID 는 처음 것만(되돌리기가 처음 줄을 쓴다 · 한 번에 같은 열쇠 둘이면 merge 가 실패) */
function bomChgUniq_(recs) { var seen = {}; return recs.filter(function (o) { if (!o || seen[o.change_id]) return false; seen[o.change_id] = 1; return true; }); }
/** 이력 줄(16칸)이 생겼다 — 가상 저장 중이면 모아 두고(끝맺기가 올림), 아니면 바로 */
function bomChgPut_(rows) {
  if (!bomChgOn_() || !rows || !rows.length) return;
  if (RB_BV && RB_BV.state === 'tx') { RB_BV.chgRows = (RB_BV.chgRows || []).concat(rows.map(function (r) { return r.slice(); })); return; }
  try { var recs = bomChgUniq_(rows.map(bomChgRec_)); if (recs.length) sbFetch_('post', '/rest/v1/rb_bom_chg?on_conflict=change_id', recs, { Prefer: 'resolution=merge-duplicates,return=minimal' }); }
  catch (e) { bomSbDirty_('되돌리기 기록 올리기 실패'); }
}
/** 이력 상태(되돌림 · 취소) · 되돌리기 JSON 을 바꿨다 */
function bomChgPatch_(id, patch) {
  if (!bomChgOn_() || !str_(id)) return;
  if (RB_BV && RB_BV.state === 'tx') { var m = RB_BV.chgPatch = RB_BV.chgPatch || {}; m[id] = Object.assign(m[id] || {}, patch); return; }
  try { sbFetch_('patch', '/rest/v1/rb_bom_chg?change_id=eq.' + encodeURIComponent(str_(id)), Object.assign({ synced_at: new Date().toISOString() }, patch), { Prefer: 'return=minimal' }); }
  catch (e) { bomSbDirty_('되돌리기 기록 상태 올리기 실패'); }
}
function bomChgState_(id, st) { bomChgPatch_(id, { state: str_(st) }); }
function bomChgUndo_(id, j) { bomChgPatch_(id, { undo: j || null, undo_bad: false }); }
/** 가상 저장 끝맺기에 같이 보낼 요청(bom_rows 와 같은 한 번 · 실패하면 예전처럼 시트에 바로 + rb.sbdirty) */
function bomChgQ_(bv) {
  var Q = [], rows = (bv && bv.chgRows) || [], pt = (bv && bv.chgPatch) || {};
  if (!bomChgOn_() || (!rows.length && !Object.keys(pt).length)) return Q;
  var recs = bomChgUniq_(rows.map(bomChgRec_)), have = {};
  recs.forEach(function (o) { have[o.change_id] = 1; if (pt[o.change_id]) Object.assign(o, pt[o.change_id]); });
  for (var i = 0; i < recs.length; i += 200) Q.push(['post', '/rest/v1/rb_bom_chg?on_conflict=change_id', recs.slice(i, i + 200), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
  Object.keys(pt).forEach(function (id) { if (!have[id]) Q.push(['patch', '/rest/v1/rb_bom_chg?change_id=eq.' + encodeURIComponent(id), Object.assign({ synced_at: new Date().toISOString() }, pt[id]), { Prefer: 'return=minimal' }]); });
  return Q;
}
/** 시트 BOM변경이력 → 표(merge = 시트 값으로 덮음 · 아니면 없는 것만) */
function bomChgFromSheet_(merge) {
  if (!bomChgOn_()) return 0;
  var lg = bomLogTab_(bomSS_()); if (!lg || lg.getLastRow() < 2) return 0;
  var recs = bomChgUniq_(lg.getRange(2, 1, lg.getLastRow() - 1, 16).getValues().map(bomChgRec_)), Q = [];
  for (var i = 0; i < recs.length; i += 300) Q.push(['post', '/rest/v1/rb_bom_chg?on_conflict=change_id', recs.slice(i, i + 300), { Prefer: (merge ? 'resolution=merge-duplicates' : 'resolution=ignore-duplicates') + ',return=minimal' }]);
  for (var k = 0; k < Q.length; k += 8) sbFetchMany_(Q.slice(k, k + 8));
  return recs.length;
}
/** 처음 한 번(1분 작업) — 남은 직접 저장 일을 먼저 시트에(그 상태가 표보다 옛것이면 안 되므로 없는 것만 넣는다) */
function bomChgBackfill_() {
  var P = PropertiesService.getScriptProperties();
  if (!bomChgOn_() || /^ok/.test(str_(P.getProperty('rb.chgInit')))) return;
  var n = bomChgFromSheet_(false);
  P.setProperty('rb.chgInit', 'ok ' + new Date().toISOString() + ' ' + n + '줄');
}
/** 1분 작업: 직접 되돌리기가 바꾼 이력 상태를 시트에(변경ID 로 아래부터) */
function bomLogStateSet_(map) {
  var ids = Object.keys(map || {}); if (!ids.length) return;
  var lg = bomLogTab_(bomSS_()); if (!lg || lg.getLastRow() < 2) throw new Error('BOM변경이력 탭이 없습니다.');
  var v = lg.getRange(2, 15, lg.getLastRow() - 1, 1).getValues(), left = {};
  ids.forEach(function (id) { left[id] = 1; });
  for (var i = v.length - 1; i >= 0 && Object.keys(left).length; i--) { var id = str_(v[i][0]); if (left[id]) { lg.getRange(i + 2, 14).setValue(map[id]); delete left[id]; } }
  bomLogGenBump_();
}
/** 1분 작업: 직접 되돌리기의 새 코드 — 품목 DB 에서 정리(어디에도 안 쓰고 발주 이력 없으면 지움) · 옛 채번 탭 비고(bomUndoCore_ 와 같게) */
function bomUndoRegDo_(o) {
  var reg = str_(o && o.reg).toUpperCase(); if (!reg) return;
  try { itemDbDropOrphans_([reg], '되돌리기', str_(o.product)); } catch (eU) { /* 넘어간다 */ }
  var reg0 = bomSS_().getSheetByName(RB_BOM_REG); if (!reg0) return;
  var RC = bomRegCols_(reg0), cv = reg0.getRange(3, RC.code + 1, Math.max(1, reg0.getLastRow() - 2), 1).getValues();
  var head = reg0.getRange(2, 1, 1, Math.min(reg0.getLastColumn(), 20)).getDisplayValues()[0], bi = head.indexOf('비고');
  for (var j = cv.length - 1; j >= 0; j--) if (str_(cv[j][0]).toUpperCase() === reg) { if (bi >= 0) reg0.getRange(j + 3, bi + 1).setValue('실행판 되돌림 · 미사용'); break; }
}
