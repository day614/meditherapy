/**
 * ============================================================
 * 업체 목록(2026-10-20) — 업체명을 손으로 아무렇게나 쓰지 않게 '찾아서 고르기'로.
 * ------------------------------------------------------------
 *  · 목록 = BOM 업체명 + 발주 DB 업체명 + 품목 DB 업체 + 설정 list.vendor(화면에서 새로 추가한 업체). 많이 쓴 순.
 *  · 화면: 업체 칸에 적으면 목록에서 찾아 고르고, 목록에 없는 이름이면 '새 업체로 추가할까요?' — 추가하면 list.vendor 에 들어간다.
 *  · 표기만 다른 업체(공백 · (주) · 앤/엔 · 스/쓰 · 내/네)는 apiVendors().similar 로 알려 준다(합치기는 사람이 확인).
 * ============================================================
 */
var RB_VENDOR_KEY = 'list.vendor', RB_VENDOR_CACHE = 'vendors:v2';

function vendorNorm_(s) { return str_(s).replace(/\(주\)|㈜|주식회사|\s/g, '').toUpperCase(); }
/** 비슷한 표기 판단용(앤↔엔 · 스↔쓰 · 내↔네 · 코리아 꼬리) */
function vendorLoose_(s) { return vendorNorm_(s).replace(/앤/g, '엔').replace(/쓰/g, '스').replace(/네/g, '내').replace(/[.,·\-]/g, '').replace(/코리아$/, ''); }

function vendorList_() {
  var hit = cacheGet_(RB_VENDOR_CACHE);
  if (hit) return hit;
  var cnt = {}, add = function (v, n) { v = vnFix_(str_(v));      // f843: 통일한 이름으로 센다
    if (!v || v === '-' || v.length > 80) return; cnt[v] = (cnt[v] || 0) + (n || 1); };
  try { var bs = bomSheet_(), B = bomCols_(bs), lr = bs.getLastRow(); if (lr > 2 && B.vendor >= 0) bs.getRange(3, B.vendor + 1, lr - 2, 1).getValues().forEach(function (r) { add(r[0]); }); } catch (e) { /* 넘어간다 */ }
  try { var sh = statusSheet_(), C = sheetCols_(sh), S = statusFieldCols_(C); if (S && S.vendor >= 0 && sh.getLastRow() > C.hr) sh.getRange(C.hr + 1, S.vendor + 1, sh.getLastRow() - C.hr, 1).getValues().forEach(function (r) { add(r[0]); }); } catch (e) { /* 넘어간다 */ }
  try { readItems_().forEach(function (it) { add(it.vendor); }); } catch (e) { /* 넘어간다 */ }
  try { splitList_(readConfig_()[RB_VENDOR_KEY]).forEach(function (v) { add(v, 0.5); }); } catch (e) { /* 넘어간다 */ }
  var list = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || (a < b ? -1 : 1); });
  cachePut_(RB_VENDOR_CACHE, list, 1800);
  return list;
}
/** 화면: 업체 목록 { list: [이름…](많이 쓴 순), similar: [[이름, 이름…]] } */
function apiVendors() {
  var list = vendorList_(), g = {};
  list.forEach(function (v) { var k = vendorLoose_(v); (g[k] = g[k] || []).push(v); });
  return { list: list, similar: Object.keys(g).filter(function (k) { return g[k].length > 1; }).map(function (k) { return g[k]; }), alias: vnDyn_(), review: vnReviewList_() };      // f847
}
/** 화면: 새 업체 추가(목록에 없는 이름을 고르기로 확인했을 때) → 새 목록 */
function apiVendorAdd(name) {
  requireEditor_();
  name = vnFix_(str_(name).replace(/\s+/g, ' ').slice(0, 80));
  if (!name) throw new Error('업체명이 비었습니다.');
  var list = vendorList_();
  var same = list.filter(function (v) { return vendorNorm_(v) === vendorNorm_(name); })[0];
  if (same) return { list: list, name: same, alias: vnDyn_(), review: vnReviewList_() };
  vnReviewPut_(name);      // f847(담당자 "신규 업체명 나오면 한번 검토"): 새 업체는 검토 대기에                // 표기만 다른 같은 업체 — 있는 이름으로
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var cur = splitList_(readConfig_()[RB_VENDOR_KEY]);
    if (cur.indexOf(name) < 0) cur.push(name);
    var patch = {}; patch[RB_VENDOR_KEY] = cur.join(', ');
    writeConfigNoLock_(patch);
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_VENDOR_CACHE);
  try { appendHist_([{ kind: '설정', item: '업체 목록', before: '', after: name + ' 추가', where: '_실행판_설정 ' + RB_VENDOR_KEY }]); } catch (e) { /* 넘어간다 */ }
  return { list: vendorList_(), name: name, alias: vnDyn_(), review: vnReviewList_() };
}

/* f847: 새 업체 검토 — 화면에서 목록에 없는 업체를 새로 추가하면 검토 대기(rb.vendorNew)에 쌓는다. 검토하는 사람이
   [그대로 쓰기](새 업체 맞음) 또는 [기존 업체로 합치기](표기만 다른 같은 업체 → 별칭 rb.vnAlias 에 넣어 전 화면 · 저장에서 그 이름으로) */
var VN_DYN_ = null;
function vnDyn_() {
  if (VN_DYN_) return VN_DYN_;
  try { VN_DYN_ = JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.vnAlias') || '{}') || {}; } catch (e) { VN_DYN_ = {}; }
  return VN_DYN_;
}
function vnKey_(s) { return String(s).toLowerCase().replace(/[\s.,·_\-()（）\[\]]/g, ''); }
function vnReviewList_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.vendorNew') || '[]') || []; } catch (e) { return []; } }
function vnReviewPut_(name) {
  var L = vnReviewList_(); if (L.some(function (x) { return x.name === name; })) return;
  L.push({ name: name, by: String(me_() || '').split('@')[0], at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') });
  PropertiesService.getScriptProperties().setProperty('rb.vendorNew', JSON.stringify(L.slice(-200)));
}
/** 화면: 검토 끝 — target 이 비었으면 새 업체 맞음, 있으면 name 을 target 으로 합친다 */
function apiVendorReview(name, target) {
  requireEditor_();
  name = str_(name); target = str_(target);
  var P = PropertiesService.getScriptProperties(), lock = pdLock_(); waitLock_(lock);
  try {
    var L = vnReviewList_().filter(function (x) { return x.name !== name; });
    P.setProperty('rb.vendorNew', JSON.stringify(L));
    if (target && target !== name) {
      var D = vnDyn_(); target = vnFix_(target); D[vnKey_(name)] = target; VN_DYN_ = D;
      P.setProperty('rb.vnAlias', JSON.stringify(D));
      var cur = splitList_(readConfig_()[RB_VENDOR_KEY]).filter(function (x) { return x !== name; });
      var patch = {}; patch[RB_VENDOR_KEY] = cur.join(', '); writeConfigNoLock_(patch);
    }
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_VENDOR_CACHE);
  try { appendHist_([{ kind: '설정', item: '업체 검토', before: name, after: target && target !== name ? target + ' 로 합침' : '새 업체 확인', where: '업체 목록' }]); } catch (e) { /* 넘어간다 */ }
  return apiVendors();
}

