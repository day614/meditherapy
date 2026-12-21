/* ============================================================
 * f809(2026-12-17): 신제품 BOM 등록 화면의 바코드 — 품목 등록과 같이 들어가게.
 * 신제품 제품 코드는 품목 DB 등록을 1분 작업으로 미루므로(newp · reg) 저장 순간에는 바코드를 넣을 행이 없다.
 * → 화면이 저장 성공 뒤 { 코드: 바코드 } 를 맡기면 속성 rb.bcPend 에 두고, 품목 DB 에 그 코드가 생기는 대로(지금 · 1분 작업마다) 바코드 칸(G)에 넣는다.
 *   3일 안에 행이 안 생기면 버리고 rb.bcPendErr 에 남김.
 * ============================================================ */
var RB_BCP = 'rb.bcPend';
function bcPendRead_() { var v = null; try { v = JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_BCP) || '{}'); } catch (e) { v = {}; } return v || {}; }
function bcPendWrite_(m) { var P = PropertiesService.getScriptProperties(); if (Object.keys(m).length) P.setProperty(RB_BCP, JSON.stringify(m)); else P.deleteProperty(RB_BCP); }
/** 화면: map = { 품목코드: 바코드 } — 지금 넣을 수 있는 것은 넣고 나머지는 품목 등록 뒤 1분 작업이 넣는다 */
function apiItemBarcodeLater(map) {
  requireEditor_();
  var add = {}, bad = [];
  Object.keys(map || {}).forEach(function (k) {
    var c = itemCodeKey_(k), b = str_(map[k]).replace(/\s/g, '').slice(0, 40);
    if (!c || !b) return;
    if (!/^[0-9A-Za-z-]+$/.test(b)) { bad.push(c); return; }
    add[c] = { bc: b, at: Date.now(), by: me_() };
  });
  if (bad.length) throw new Error('바코드는 숫자 · 영문으로만 넣어 주세요(' + bad.join(', ') + ').');
  if (!Object.keys(add).length) return { done: [], wait: [] };
  var lk = LockService.getScriptLock(); lk.waitLock(20000);
  try { var m = bcPendRead_(); Object.keys(add).forEach(function (c) { m[c] = add[c]; }); bcPendWrite_(m); }
  finally { lk.releaseLock(); }
  return bcPendApply_(Object.keys(add));
}
/** 맡긴 바코드 넣기 — only 가 있으면 그 코드만. 품목 DB 에 행이 없으면 남겨 둔다 */
function bcPendApply_(only) {
  var m = bcPendRead_(), ks = Object.keys(m).filter(function (c) { return !only || only.indexOf(c) > -1; });
  var done = [], wait = [], drop = [], errs = [];
  if (!ks.length) return { done: done, wait: wait };
  var prevAs = (typeof RB_ME_AS !== 'undefined') ? RB_ME_AS : null;
  ks.forEach(function (c) {
    var o = m[c] || {};
    try {
      if (o.by && typeof RB_ME_AS !== 'undefined') RB_ME_AS = o.by;      // 이력의 고친 사람 = 바코드를 적은 사람
      apiItemDbSave(0, c, { barcode: o.bc });
      done.push(c);
    } catch (e) {
      var msg = String(e && e.message || e);
      if (/찾지 못했습니다/.test(msg) && Date.now() - Number(o.at || 0) < 3 * 86400000) wait.push(c);
      else { drop.push(c); errs.push(c + ' ' + o.bc + ': ' + msg); }
    } finally { if (typeof RB_ME_AS !== 'undefined') RB_ME_AS = prevAs; }
  });
  if (done.length || drop.length) {
    var lk = LockService.getScriptLock(); try { lk.waitLock(20000); } catch (eL) { lk = null; }
    try { var m2 = bcPendRead_(); done.concat(drop).forEach(function (c) { if (m2[c] && m2[c].bc === (m[c] || {}).bc) delete m2[c]; }); bcPendWrite_(m2); }
    finally { if (lk) lk.releaseLock(); }
  }
  if (errs.length) { try { PropertiesService.getScriptProperties().setProperty('rb.bcPendErr', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + errs.join(' / ').slice(0, 800)); } catch (eE) { /* 넘어간다 */ } }
  return { done: done, wait: wait, drop: drop };
}
/** 1분 작업: 맡긴 바코드가 있으면 넣어 본다(속성 하나 읽기 — 없으면 바로 끝) */
function bcPendTick_() {
  if (!PropertiesService.getScriptProperties().getProperty(RB_BCP)) return 0;
  try { return bcPendApply_(null).done.length; } catch (e) { try { console.log('바코드 넣기 실패: ' + e.message); } catch (e2) { /* 다음 1분에 */ } return 0; }
}
