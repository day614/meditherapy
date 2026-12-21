/* ------------------------------------------------------------------
   f510(2026-11-30 담당자: "GWP 에 없는 실행판 프로젝트 — 진행 중만 넣어"): 실행판에서만 만든 샘플 프로젝트(진행 중 12건)를 GWP 프로젝트로 만들고 연결한다.
   · 한 번만(스크립트 속성 rb.gwpPush1130b — 시작하자마자 찍어 두 번 안 돎) · 1분 작업이 부른다(회사용만 · GWP 키 있을 때).
   · 먼저 GWP 프로젝트 목록(/api/v1/projects)에서 external_id(실행판 프로젝트키) 또는 같은 이름이 있으면 새로 만들지 않고 연결만.
   · 새로 만들기: POST /api/v1/projects — 본문 모양을 모르니 두 가지(snake_case · camelCase)를 차례로. 첫 건에서 둘 다 거절되면 멈추고 응답을 남긴다.
   · 만든 뒤: _실행판_GWP연동 탭에 한 줄(메모 '실행판에서 보냄') + 프로젝트 링크. 그 뒤 업체별 샘플 · 일정은 GwpSync.js 보내기가 채운다.
   · 결과: 숨김 탭 _실행판_GWP보낸프로젝트(때 · 프로젝트키 · 이름 · 결과 · GWP ID · 코드 · HTTP · 응답 · 보낸 본문).
   ------------------------------------------------------------------ */
var RB_GWPP_TAB = '_실행판_GWP보낸프로젝트';
var RB_GWPP_HEAD = ['때', '실행판 프로젝트키', '품목명', '결과', 'GWP ID', 'GWP 코드', 'HTTP', '응답(앞부분)', '보낸 본문'];
var GWPP_KEYS = ['P7B76703E', 'PDB48FB92', 'P8C37AF71', 'P4CB7947A', 'PA857560A', 'P7BEC7A0C', 'PE004B430', 'P88074725', 'PC8CC416D', 'PF44AA8AD', 'P41B71712', 'PD39D2A84'];
var GWPP_BRAND = { '메디': 'MEDITHERAPY', '메디테라피': 'MEDITHERAPY', 'MEDITHERAPY': 'MEDITHERAPY', '히디프': 'HIDIF', 'HIDIF': 'HIDIF', '키요라': 'KIYORA', 'KIYORA': 'KIYORA' };

function gwppLog_(rows) {
  if (!rows.length) return;
  var ss = ss_(), sh = ss.getSheetByName(RB_GWPP_TAB);
  if (!sh) { sh = ss.insertSheet(RB_GWPP_TAB); sh.getRange(1, 1, 1, RB_GWPP_HEAD.length).setValues([RB_GWPP_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); try { sh.hideSheet(); } catch (eH) { /* 넘어간다 */ } }
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, RB_GWPP_HEAD.length).setValues(rows.map(function (r) { return r.map(function (x) { return String(x == null ? '' : x).slice(0, 45000); }); }));
}
function gwppNow_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'); }
function gwppFetch_(method, path, body) {
  var o = { method: method, headers: gwprHeaders_(), muteHttpExceptions: true, followRedirects: true };
  if (body !== undefined) o.payload = JSON.stringify(body);
  var r = rbUf_(gwpqOrigin_() + path, o), t = String(r.getContentText() || ''), j = null;
  try { j = JSON.parse(t); } catch (e) { j = null; }
  var hd = {}; try { hd = r.getAllHeaders ? r.getAllHeaders() : {}; } catch (eH) { hd = {}; }
  return { code: r.getResponseCode(), text: t, json: j, allow: str_(hd.Allow || hd.allow || '') };
}
/** 응답에서 프로젝트 { id, code } */
function gwppIdOf_(j) {
  if (!j || typeof j !== 'object') return null;
  var c = [j.data && j.data.project, j.data, j.project, j];
  for (var i = 0; i < c.length; i++) { var x = c[i]; if (x && typeof x === 'object' && !Array.isArray(x) && str_(x.id || x.gwpId)) return { id: str_(x.id || x.gwpId), code: str_(x.code || x.projectCode || x.project_code) }; }
  return null;
}
/** 실행판 샘플 탭에서 프로젝트마다 { name, brand, owner, req, makes, vendors, specs } */
function gwppProjInfo_() {
  var T = wkTab_(RB.SAMPLE_TAB), i = T.i, out = {};
  var v = function (r, k) { var c = i[k]; return c == null ? '' : r[c]; };
  T.rows.forEach(function (r) {
    var pk = str_(v(r, '프로젝트ID')); if (!pk || GWPP_KEYS.indexOf(pk) < 0) return;
    var p = out[pk] || (out[pk] = { name: '', brand: '', owner: {}, req: '', makes: {}, vendors: {}, specs: {} });
    if (!p.name) p.name = str_(v(r, '품목명'));
    if (!p.brand) p.brand = str_(v(r, '브랜드'));
    if (str_(v(r, '담당자'))) p.owner[str_(v(r, '담당자'))] = 1;
    var d = gwpsDay_(v(r, '요청일')); if (d && (!p.req || d < p.req)) p.req = d;
    if (str_(v(r, '구성'))) p.makes[str_(v(r, '구성'))] = 1;
    if (str_(v(r, '업체명'))) p.vendors[str_(v(r, '업체명'))] = 1;
    if (str_(v(r, '사양'))) p.specs[str_(v(r, '사양'))] = 1;
  });
  return out;
}
function gwppLink_(pk, name, brand, gid, gcode, memo) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) throw new Error('연결 기록 잠금을 못 잡음');
  try {
    var done = gwpDone_(); if (done[gid]) return false;
    var sh = gwpTab_(), now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
    sh.getRange(sh.getLastRow() + 1, 1, 1, RB_GWP_HEAD.length).setValues([[gid, gcode, asText_(pk), name, brand, '', now, 'system', memo]]);
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().remove('gwp:done'); } catch (eD) { /* 넘어간다 */ }
  try { sampleProjLinksSave_('p:' + pk, { id: 'p:' + pk }, [gwpProps_().web + '/projects/' + encodeURIComponent(gid)], true); } catch (eL) { /* 링크만 못 붙임 */ }
  return true;
}
function gwpPushOnce_() {
  if (typeof gwpHasKey_ !== 'function' || !gwpHasKey_()) return;
  var P = PropertiesService.getScriptProperties();
  // f614(mc): 11/30 GWP 가 꺼진(402) 동안 한 번 돌아 아무것도 못 만들고 '끝'으로 찍혔으면 한 번 더(만든 것 · 연결한 것이 0일 때만 — 두 번 만들기 없음)
  var was = String(P.getProperty('rb.gwpPush1130b') || '');
  if (/^done .*만듦 0 · 연결만 0 · /.test(was) && !P.getProperty('rb.gwpPush1130mc') && !(typeof gwpDown_ === 'function' && gwpDown_())) { P.setProperty('rb.gwpPush1130mc', new Date().toISOString() + ' 다시(예전: ' + was.slice(0, 80) + ')'); P.deleteProperty('rb.gwpPush1130b'); }
  if (P.getProperty('rb.gwpPush1130b')) return;
  if (typeof gwpDown_ === 'function' && gwpDown_()) return;      // f614(mc): GWP 사이트 꺼짐 — 한 번뿐인 보내기를 꺼진 동안 쓰지 않는다
  P.setProperty('rb.gwpPush1130b', 'run ' + gwppNow_());          // 먼저 찍는다 — 도중에 멈춰도 다시 만들지 않게(두 번 만들기 막기)
  var log = [], made = 0, linked = 0, failed = 0;
  try {
    // ① 설명 · 허용 방법(나중에 칸 맞추기용)
    // f613: Apps Script UrlFetchApp 는 OPTIONS 를 못 보낸다(f612 첫 실행이 여기서 멈춤 — 아무것도 안 만듦) → GET 설명만, 실패해도 계속
    try { var doc = gwppFetch_('get', '/api/v1'); log.push([gwppNow_(), '', '', 'GET /api/v1', '', '', doc.code, doc.text.slice(0, 40000), '']); } catch (eDoc) { log.push([gwppNow_(), '', '', 'GET /api/v1 오류', '', '', '', String(eDoc && eDoc.message || eDoc), '']); }
    // ② 이미 GWP 에 있는지(external_id · 같은 이름)
    var lst = gwppFetch_('get', '/api/v1/projects?limit=500'), arr = [];
    if (typeof gwpDownNote_ === 'function' && gwpDownNote_(lst.code, lst.text)) {      // f614(mc): GWP 꺼짐(402 등) — 표시를 지워 다시 켜진 뒤 처음부터(아무것도 안 만들었다)
      log.push([gwppNow_(), '', '', '멈춤 — GWP 사이트 꺼짐(' + lst.code + ') · 다시 켜지면 다시', '', '', lst.code, lst.text.slice(0, 500), '']);
      try { gwppLog_(log); } catch (eL0) { /* 넘어간다 */ }
      P.deleteProperty('rb.gwpPush1130b');
      return;
    }
    var j = lst.json; arr = Array.isArray(j) ? j : (j && (j.data || j.projects || j.items || j.results)) || [];
    if (arr && arr.data && Array.isArray(arr.data)) arr = arr.data;
    var byExt = {}, byName = {};
    (Array.isArray(arr) ? arr : []).forEach(function (x) {
      if (!x) return; var id = str_(x.id), ext = str_(x.external_id || x.externalId), nm = str_(x.title || x.gwp_name || x.name || x.product_name).replace(/\s+/g, '');
      if (ext) byExt[ext] = { id: id, code: str_(x.code) }; if (nm) byName[nm] = { id: id, code: str_(x.code) };
    });
    log.push([gwppNow_(), '', '', 'GWP 프로젝트 목록', '', '', lst.code, '읽은 프로젝트 ' + (Array.isArray(arr) ? arr.length : 0), '']);
    var info = gwppProjInfo_(), done = gwpDone_(), linkedPk = {};
    Object.keys(done).forEach(function (g) { if (done[g].projKey) linkedPk[done[g].projKey] = 1; });
    var form = null;      // 통한 본문 모양('a' · 'b') — 첫 건에서 정함
    for (var k = 0; k < GWPP_KEYS.length; k++) {
      var pk = GWPP_KEYS[k], p = info[pk];
      if (!p) { log.push([gwppNow_(), pk, '', '건너뜀 — 샘플 탭에 없음', '', '', '', '', '']); continue; }
      if (linkedPk[pk]) { log.push([gwppNow_(), pk, p.name, '건너뜀 — 이미 연결됨', '', '', '', '', '']); continue; }
      var hit = byExt[pk] || byName[p.name.replace(/\s+/g, '')];
      if (hit && hit.id) { var ok0 = gwppLink_(pk, p.name, p.brand, hit.id, hit.code, '실행판에서 보냄(f510) — GWP 에 이미 있어 연결만'); linked++; log.push([gwppNow_(), pk, p.name, ok0 ? '연결만(이미 있음)' : '이미 연결 기록 있음', hit.id, hit.code, '', '', '']); continue; }
      var br = GWPP_BRAND[p.brand] || GWPP_BRAND[str_(p.brand).toUpperCase()] || (p.name.indexOf('히디프') > -1 ? 'HIDIF' : 'MEDITHERAPY');
      var owners = Object.keys(p.owner).join('/'), makes = Object.keys(p.makes).join(' · '), vendors = Object.keys(p.vendors).join(' · ');
      var memo = '실행판에서 보냄(프로젝트키 ' + pk + ') · 구매 담당 ' + (owners || '-') + (makes ? ' · 구성 ' + makes : '') + (vendors ? ' · 업체 ' + vendors : '');
      var bodies = {
        a: { title: p.name, gwp_name: p.name, brand: br, stage: 'sourcing', external_id: pk, requested_on: p.req || null, note: memo },
        b: { productName: p.name, brand: br, status: 'sourcing', externalId: pk, requestedOn: p.req || null, otherRequests: memo }
      };
      var tries = form ? [form] : ['a', 'b'], got = null, last = null;
      for (var t = 0; t < tries.length; t++) {
        var res = gwppFetch_('post', '/api/v1/projects', bodies[tries[t]]); last = res;
        var idc = (res.code >= 200 && res.code < 300) ? gwppIdOf_(res.json) : null;
        log.push([gwppNow_(), pk, p.name, '만들기 시도 ' + tries[t] + (idc ? ' — 됨' : ' — 안 됨'), idc ? idc.id : '', idc ? idc.code : '', res.code, res.text.slice(0, 3000), JSON.stringify(bodies[tries[t]])]);
        if (idc) { got = idc; form = tries[t]; break; }
      }
      if (got) { gwppLink_(pk, p.name, p.brand, got.id, got.code, '실행판에서 보냄(f510)'); made++; }
      else { failed++; if (!form) { log.push([gwppNow_(), '', '', '멈춤 — 첫 건에서 두 본문 모두 거절(위 응답의 필수 칸을 보고 고쳐 다시)', '', '', last ? last.code : '', '', '']); break; } }
    }
  } catch (e) {
    log.push([gwppNow_(), '', '', '오류: ' + e.message, '', '', '', String(e.stack || '').slice(0, 2000), '']);
  }
  try { gwppLog_(log); } catch (eL) { /* 넘어간다 */ }
  P.setProperty('rb.gwpPush1130b', 'done ' + gwppNow_() + ' · 만듦 ' + made + ' · 연결만 ' + linked + ' · 실패 ' + failed);
  if (made + linked) { try { dropSampleCache_(); } catch (eC) { /* 넘어간다 */ } }
}
