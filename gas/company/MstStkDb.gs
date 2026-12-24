/* ---------- f749 부자재 재고 줄 — Supabase 먼저, 구글시트는 같은 호출 · 1분 작업이 맞추는 사본(회사만 · 개인용은 이 파일 없음 → MatStock.js 시트 길) ----------
 * 담당자 규칙: 매칭 DB(_실행판_자재코드매칭) · 제조사코드(mc) · 제조사 품목명(mname)은 구글시트에만 — Supabase · 브라우저 기억에 올리지 않는다.
 *  · Supabase rb_mst_stk(SQL m320): 줄 열쇠 k = 제조사|보관처|올린 번호|줄 번호 · 품목코드 · 실행판 품목명 · 수량 · 턴키/사급 · 매입처 · 단가 · 입고일 · 생산계획 · 올린 사람/때.
 *  · 시트 '_실행판_부자재재고' 15칸 + 16번째 '줄키'(= k). mc · mname 은 시트 줄(줄키로) — 시트 쓰기가 실패하면 그 값은 캐시(rb:mstSide · 6시간)에 두고 1분 작업이 다시 맞춘다.
 *  · 올리기 · 코드 연결은 매칭 DB 를 읽어야 해서 서버 길(Supabase 먼저 → 같은 호출에서 시트). 지우기는 화면이 rb_mst_stk_del_save 로 바로(시트는 1분 작업).
 * 켜기: m321 이주 뒤 1분 작업 mstStkTick_ 가 시트 줄을 올리고(줄키 채움) rb_conf mstStkConf 를 켜고 가짜 토큰 자체 시험(RB_SESSION) → 속성 rb.mstStk=ok. 끄개 rb.mstStk=0 · 오류 rb.mstStkErr. */
var RB_MST_STK = { KEYH: '줄키', SIDE: 'rb:mstSide', MIG: 'm321_mst_stk_once' };
function mstStkOn_() {
  try { return typeof sbMigDone_ === 'function' && sbMigDone_(RB_MST_STK.MIG) && PropertiesService.getScriptProperties().getProperty('rb.mstStk') === 'ok'; } catch (e) { return false; }
}
function mstStkErr_(e) { var m = String(e && e.message || e), x = m.match(/RB_(?:INPUT|FALLBACK) ([^"\\]*)/); return new Error(x ? x[1] : m); }
/** 시트 16번째 칸 '줄키' 머리글 */
function mstStkHead_(sh) {
  var L = RB_MST.HEAD.length + 1;
  if (sh.getMaxColumns() < L) sh.insertColumnsAfter(sh.getMaxColumns(), L - sh.getMaxColumns());
  if (String(sh.getRange(1, L).getValue()) !== RB_MST_STK.KEYH) sh.getRange(1, L).setValue(RB_MST_STK.KEYH).setFontWeight('bold').setBackground('#f1f3f4');
  return L;
}
/** 시트에서 줄키 → {mk, mc, mname} · 매칭 DB */
function mstStkSheet_() {
  var sh = mstSheet_(), L = mstStkHead_(sh), n = sh.getLastRow() - 1, side = {};
  if (n > 0) sh.getRange(2, 1, n, L).getDisplayValues().forEach(function (r) { var k = String(r[L - 1] || ''); if (k) side[k] = { mk: r[0], mc: r[3], mname: r[14] }; });
  var ms = mstMapSheet_(), m = ms.getLastRow() - 1;
  var maps = m < 1 ? [] : ms.getRange(2, 1, m, RB_MST.MHEAD.length).getDisplayValues().map(function (r, i) {
    return { mk: r[0], mc: r[1], code: String(r[2] || '').toUpperCase().replace(/\s/g, ''), name: r[3], by: r[4], at: r[5], row: i + 2 };
  }).filter(function (o) { return o.mk && o.mc; });
  return { sh: sh, side: side, maps: maps };
}
/* 시트에 못 쓴 mc · mname(캐시 — Supabase 에 안 올림) */
function mstStkSideGet_() {
  try { var c = CacheService.getScriptCache(), n = Number(c.get(RB_MST_STK.SIDE + ':n') || 0), s = ''; if (!n) return {}; for (var i = 0; i < n; i++) { var p = c.get(RB_MST_STK.SIDE + ':' + i); if (p == null) return {}; s += p; } return JSON.parse(s) || {}; } catch (e) { return {}; }
}
function mstStkSidePut_(add) {
  try {
    var o = mstStkSideGet_(); Object.keys(add || {}).forEach(function (k) { o[k] = add[k]; });
    var s = JSON.stringify(o), c = CacheService.getScriptCache(), P = {}, n = 0;
    for (var i = 0; i < s.length; i += 90000) P[RB_MST_STK.SIDE + ':' + (n++)] = s.slice(i, i + 90000);
    P[RB_MST_STK.SIDE + ':n'] = String(n); c.putAll(P, 21600);
  } catch (e) { /* 캐시도 못 쓰면 그 줄 mc · 제조사 품목명은 빈칸 — 다음 올리기 때 다시 */ }
}
function mstStkSideDrop_() { try { CacheService.getScriptCache().remove(RB_MST_STK.SIDE + ':n'); } catch (e) { /* 넘어간다 */ } }
/** Supabase 줄 + mc · mname → 화면/시트 줄 객체(mstRead_ 모양) */
function mstStkObj_(o, sd) {
  sd = sd || {};
  return { mk: o.mk, loc: o.loc, base: o.base, mc: sd.mc || '', code: String(o.code || '').toUpperCase().replace(/\s/g, ''), name: o.name, mname: sd.mname || '', qty: mstNum_(o.qty),
    buy: o.buy, vendor: o.vendor, price: mstNum_(o.price), inAt: o.inat, plan: o.plan, by: o.who, at: o.made, k: o.k };
}
function mstStkVer_() { try { var c = (sbFetch_('get', '/rest/v1/rb_conf?select=v&k=eq.mstStkVer') || [])[0]; return c && c.v && c.v.at || ''; } catch (e) { return ''; } }
/**
 * 시트를 Supabase 원본에 맞춘다(잠금 안에서 부름). extra = 방금 올린 줄의 {k: {mk, mc, mname}}.
 * 시트를 못 쓰면 extra 를 캐시에 두고 오류를 던진다(Supabase 는 이미 저장됨 — 1분 작업이 다시).
 */
function mstStkMirror_(extra, S) {
  var L = sbGetAllRaw_('/rest/v1/rb_mst_stk?select=*&order=ord,k') || [];
  S = S || mstStkSheet_();
  var side = S.side, pend = mstStkSideGet_();
  Object.keys(pend).forEach(function (k) { side[k] = pend[k]; });
  Object.keys(extra || {}).forEach(function (k) { side[k] = extra[k]; });
  var live = L.filter(function (o) { return !o.dead; });
  try {
    var sh = S.sh, W = mstStkHead_(sh), n0 = sh.getLastRow() - 1;
    var vals = live.map(function (o) { var d = side[o.k] || {}; return [o.mk, o.loc, o.base, d.mc || '', o.code, o.name, o.qty, o.buy, o.vendor, o.price, o.inat, o.plan, o.who, o.made, d.mname || '', o.k]; });
    if (n0 > 0) sh.getRange(2, 1, n0, W).clearContent();
    if (vals.length) {
      if (sh.getMaxRows() < vals.length + 1) sh.insertRowsAfter(sh.getMaxRows(), vals.length + 1 - sh.getMaxRows());
      sh.getRange(2, 1, vals.length, W).setNumberFormat('@').setValues(vals);
    }
    SpreadsheetApp.flush();
  } catch (eW) {
    if (extra) mstStkSidePut_(extra);
    throw eW;
  }
  mstStkSideDrop_();
  var done = L.filter(function (o) { return o.sync > 0; }).map(function (o) { return { k: o.k, sync: o.sync }; });
  if (done.length) sbRpc_('rb_mst_stk_synced', { p_rows: done });
  return { live: live, side: side, maps: S.maps };
}
/** 저장 뒤 화면에 줄 값(시트를 못 썼어도 Supabase 원본 + 이번에 받은 mc · mname) */
function mstStkOut_(ver, extra, S) {
  var L = sbGetAllRaw_('/rest/v1/rb_mst_stk?select=*&dead=eq.false&order=ord,k') || [];
  if (!S) { try { S = mstStkSheet_(); } catch (eS) { S = { side: {}, maps: null }; } }      // 시트를 못 읽으면 매칭 DB 없이(화면이 올리기 전에 다시 받음)
  var side = S.side, pend = mstStkSideGet_();
  Object.keys(pend).forEach(function (k) { side[k] = pend[k]; });
  Object.keys(extra || {}).forEach(function (k) { side[k] = extra[k]; });
  var out = mstOut_({ rows: L.map(function (o) { return mstStkObj_(o, side[o.k]); }).filter(function (o) { return o.mk; }), maps: S.maps });
  out.sver = ver || '';
  try { CacheService.getScriptCache().put(RB_MST.CK, JSON.stringify(out), 600); } catch (e) { try { CacheService.getScriptCache().remove(RB_MST.CK); } catch (e2) { /* 넘어간다 */ } }
  mstPub_(out);
  return out;
}
/** 저장 뒤 공통: 시트 맞추기(실패해도 저장은 됨 — 1분 작업) → 화면 값 */
function mstStkAfter_(res, extra) {
  var S = null;
  try { S = mstStkSheet_(); mstStkMirror_(extra, S); }
  catch (e) { if (extra) mstStkSidePut_(extra); try { PropertiesService.getScriptProperties().setProperty('rb.mstStkErr', new Date().toISOString() + ' 시트 맞추기 ' + String(e && e.message || e).slice(0, 200)); } catch (eP) { /* 넘어간다 */ } S = null; }
  return mstStkOut_(res && res.ver, extra, S);
}
/* ---- 서버 api(켜졌을 때 MatStock.js 가 부름 — 잠금 · 검사는 예전과 같게) ---- */
function mstStkUpload_(p) {
  var mk = String(p.mk || '').trim(), loc = String(p.loc || '').trim() || '(보관처 없음)', base = String(p.base || '').trim();
  if (!mk) throw new Error('제조사를 골라 주세요.');
  var rows = (p.rows || []).filter(function (r) { return r && (String(r.mc || '').trim() || String(r.mname || '').trim() || String(r.name || '').trim() || String(r.code || '').trim()); });      // f761: 화면은 품목명을 mname 으로 보낸다(제조사 코드 칸 없는 파일)
  if (!rows.length) throw new Error('올릴 재고 줄이 없습니다.');
  if (rows.length > 3000) throw new Error('한 번에 3,000줄까지 올릴 수 있습니다.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), ms = mstMapSheet_(), S = mstStkSheet_(), nm = mstINames_(), res;
    var stamp = Date.now().toString(36);
    rows.forEach(function (r) { var cd = String(r.code || '').toUpperCase().replace(/\s/g, ''); if (cd.indexOf('+') > -1) nm[cd] = mstIName_(nm, cd); });      // f766: 묶음 이름
    try {
      res = sbRpc_('rb_mst_stk_up_srv', { p_email: String(me_() || ''), p_mk: mk, p_loc: loc, p_base: base, p_stamp: stamp,
        p_rows: rows.map(function (r) { return { code: r.code == null ? '' : String(r.code), qty: r.qty == null ? '' : String(r.qty), buy: r.buy == null ? '' : String(r.buy), vendor: r.vendor == null ? '' : String(r.vendor),
          price: r.price == null ? '' : String(r.price), inAt: r.inAt == null ? '' : String(r.inAt), plan: r.plan == null ? '' : String(r.plan) }; }), p_names: nm });
    } catch (e) { throw mstStkErr_(e); }
    var extra = {};
    (res.keys || []).forEach(function (k, i) { var r = rows[i] || {}; extra[k] = { mk: mk, mc: String(r.mc || '').trim(), mname: String(r.mname || r.name || '').trim() }; });
    mstStkSidePut_(extra);      // 시트를 쓰기 전에 먼저 남겨 둔다(시트 쓰기 중에 끊겨도 1분 작업이 채움)
    mstMapPut_(ms, S.maps, (p.maps || []).map(function (x) { return { mk: mk, mc: x.mc, code: x.code, name: x.mname || x.name }; }), W);
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 올림', after: mk + ' · ' + loc + ' · ' + rows.length + '줄' + (base ? ' · 기준 ' + base : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 이력 실패는 넘어간다 */ }
    return mstStkAfter_(res, extra);
  } finally { lock.releaseLock(); }
}
function mstStkMap_(p) {
  var mk = String(p.mk || '').trim(), mc = String(p.mc || '').trim(), code = String(p.code || '').toUpperCase().replace(/\s/g, '');
  if (!mk || !mc) throw new Error('제조사 · 제조사코드가 없습니다.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), ms = mstMapSheet_(), S = mstStkSheet_(), nm = mstINames_(), side = S.side, pend = mstStkSideGet_(), mn = '', keys = [];
    Object.keys(pend).forEach(function (k) { side[k] = pend[k]; });
    var L = sbGetAllRaw_('/rest/v1/rb_mst_stk?select=k,mk&dead=eq.false&order=ord,k') || [];
    L.forEach(function (o) { var d = side[o.k]; if (d && mstK_(o.mk) === mstK_(mk) && String(d.mc || '').trim() === mc) { keys.push(o.k); if (!mn) mn = d.mname || ''; } });
    mstMapPut_(ms, S.maps, [{ mk: mk, mc: mc, code: code, name: mn }], W);
    var res;
    try { res = sbRpc_('rb_mst_stk_map_srv', { p_email: String(me_() || ''), p_keys: keys, p_code: code, p_name: mstIName_(nm, code) }); } catch (e) { throw mstStkErr_(e); }
    return mstStkAfter_(res, null);
  } finally { lock.releaseLock(); }
}
function mstStkDel_(p) {
  var mk = String(p.mk || '').trim(), loc = String(p.loc || '').trim();
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var res;
    try { res = sbRpc_('rb_mst_stk_del_srv', { p_email: String(me_() || ''), p_mk: mk, p_loc: loc }); } catch (e) { throw mstStkErr_(e); }
    return mstStkAfter_(res, null);
  } finally { lock.releaseLock(); }
}
/** f860 기준일 고치기 — Supabase 원본 줄의 base 를 바꾸고 판(mstStkVer)을 올려 캐시를 새로 */
function mstStkBase_(mk, loc, base) {
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var got = sbFetch_('patch', '/rest/v1/rb_mst_stk?dead=eq.false' + (mk === '*' ? '' : '&mk=eq.' + encodeURIComponent(mk) + '&loc=eq.' + encodeURIComponent(loc)), { base: base }, { Prefer: 'return=representation' }) || [];      // mk '*' = 전체(관리자 진단)
    if (!got.length) throw new Error('바꿀 재고 줄을 찾지 못했습니다(' + mk + ' · ' + loc + ').');
    var ver = new Date().toISOString();
    sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstStkVer', v: { at: ver }, at: ver }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 기준일', after: mk + ' · ' + loc + ' · ' + (base || '없음') + ' · ' + got.length + '줄', where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
    return mstStkAfter_({ ver: ver }, null);
  } finally { lock.releaseLock(); }
}
/** f816 고른 줄 지우기(줄키) */
function mstStkRowDel_(L) {
  var keys = L.map(function (o) { return String(o.k || ''); });
  if (keys.some(function (k) { return !k; })) throw new Error('줄 열쇠가 없는 줄이 있습니다 — 새로고침 뒤 다시 해 주세요.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var res;
    try { res = sbRpc_('rb_mst_stk_rowdel_srv', { p_email: String(me_() || ''), p_keys: keys }); } catch (e) { throw mstStkErr_(e); }
    var out = mstStkAfter_(res, null); if (out && typeof out === 'object') out.delN = res && res.n; return out;
  } finally { lock.releaseLock(); }
}
/** 읽기(켜졌을 때) — 캐시는 Supabase 판(mstStkVer)이 같을 때만 · 줄은 Supabase 원본 · mc/mname/매칭 DB 는 시트 */
function mstStkGet_(force) {
  var c = CacheService.getScriptCache(), ver = mstStkVer_();
  if (!force) { try { var hit = c.get(RB_MST.CK); if (hit) { var o = JSON.parse(hit); if (o && o.sdb && o.sver === ver) return o; } } catch (e) { /* 다시 읽음 */ } }
  return mstStkOut_(ver, null, null);
}
/* ---- 1분 작업 ---- */
function mstStkConf_(on) {
  sbFetch_('post', '/rest/v1/rb_conf?on_conflict=k', [{ k: 'mstStkConf', v: { on: on ? '1' : '0' }, at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
}
function mstStkTick_() {
  if (typeof sbFetch_ !== 'function' || typeof sbMigDone_ !== 'function' || !sbMigDone_(RB_MST_STK.MIG)) return;
  var P = PropertiesService.getScriptProperties(), st = P.getProperty('rb.mstStk');
  if (st === '0') { if (P.getProperty('rb.mstStkOff') !== '1') { mstStkConf_(false); P.setProperty('rb.mstStkOff', '1'); } return; }      // 끄개 — 화면 직접 지우기도 서버 길로
  if (st !== 'ok') { mstStkSeed_(); return; }
  var A = sbFetch_('get', '/rest/v1/rb_mst_stk?select=k&sync=gt.0&limit=1') || [];
  if (!A.length) return;
  var lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 5000, 'mstStkSync')) return;
  try { mstStkMirror_(null, null); try { CacheService.getScriptCache().remove(RB_MST.CK); } catch (eC) { /* 넘어간다 */ } }
  catch (e) { P.setProperty('rb.mstStkErr', new Date().toISOString() + ' 시트 맞추기 ' + String(e && e.message || e).slice(0, 200)); }
  finally { lock.releaseLock(); }
}
/** 처음: 시트 줄(줄키 채움)을 Supabase 에 올리고 켬 */
function mstStkSeed_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!bgTryLock_(lock, 20000, 'mstStkSeed')) return;
  try {
    var sh = mstSheet_(), W = mstStkHead_(sh), n = sh.getLastRow() - 1, v = n > 0 ? sh.getRange(2, 1, n, W).getDisplayValues() : [];
    var stamp = 's' + Date.now().toString(36), seen = {}, A = [], keys = [], ch = false;
    v.forEach(function (r, i) {
      var k = String(r[W - 1] || '');
      if (!k || seen[k]) { k = mstK_(r[0]) + '|' + String(r[1] || '').trim() + '|' + stamp + '|' + (i + 1); ch = true; }
      seen[k] = 1; keys.push([k]);
      if (!(r[0] && (r[3] || r[14] || r[5]))) return;      // mstRead_ 와 같은 거르기
      A.push({ k: k, mk: r[0], loc: r[1], base: r[2], code: String(r[4] || '').toUpperCase().replace(/\s/g, ''), name: r[5], qty: r[6], buy: r[7], vendor: r[8], price: r[9], inat: r[10], plan: r[11], who: r[12], made: r[13], ord: i + 1, dead: false, sync: 0 });
    });
    if (ch && keys.length) { sh.getRange(2, W, keys.length, 1).setNumberFormat('@').setValues(keys); SpreadsheetApp.flush(); }
    sbFetch_('delete', '/rest/v1/rb_mst_stk?k=neq.__none__', undefined, { Prefer: 'return=minimal' });
    for (var i = 0; i < A.length; i += 500) sbFetch_('post', '/rest/v1/rb_mst_stk?on_conflict=k', A.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
    var got = sbGetAllRaw_('/rest/v1/rb_mst_stk?select=k').length;
    if (got !== A.length) throw new Error('올린 줄 수가 다름 ' + got + ' / ' + A.length);
    mstStkConf_(true);
    var t = '';
    try { sbRpcAnon_('rb_mst_stk_del_save', { p_token: 'mststkselftest', p_mk: '__시험__', p_loc: '__시험__' }); t = '가짜 토큰이 통과함'; } catch (eT) { if (!/RB_SESSION/.test(String(eT.message))) t = String(eT.message).slice(0, 200); }
    if (t) { mstStkConf_(false); throw new Error('자체 시험 ' + t); }
    try { sbRpc_('rb_mst_stk_up_srv', { p_email: '', p_mk: '', p_loc: '', p_base: '', p_stamp: 'x', p_rows: [{}], p_names: {} }); t = '빈 제조사가 통과함'; } catch (eU) { if (!/제조사를 골라/.test(String(eU.message))) t = String(eU.message).slice(0, 200); }
    if (t) { mstStkConf_(false); throw new Error('자체 시험 ' + t); }
    P.setProperty('rb.mstStk', 'ok'); P.setProperty('rb.mstStkAt', new Date().toISOString() + ' 줄 ' + A.length);
    P.deleteProperty('rb.mstStkErr'); P.deleteProperty('rb.mstStkOff');
    try { CacheService.getScriptCache().remove(RB_MST.CK); } catch (eC) { /* 넘어간다 */ }
  } catch (e) {
    P.setProperty('rb.mstStkErr', new Date().toISOString() + ' ' + String(e.message).slice(0, 300));
  } finally { lock.releaseLock(); }
}
