/*
 * f540 GWP 구매팀 확인 · 요청 첨부(2026-11-19 Ralf 님 API 반영)
 *  · 첨부: GET /api/v1/projects/{id} 의 attachments — 업로드 파일마다 url(바로 보기) · download_url · is_image · url_expires_at(6시간)
 *    주소가 6시간만 살아 있어 시트에 적지 않고, 프로젝트를 열 때 받아 5시간 캐시
 *  · 구매팀 확인: GET /api/v1/execution/checks?projectCode= · POST /api/v1/execution/checks { projectCode, items:[{ item, status, memo }], complete }
 *    item: 개발 목적 / 요청 사양 · 참고 이미지 / 목표 단가 / 샘플 요청 / 일정 — status: 확인 / 보완요청(memo 필수) / 해당없음 / 미확인
 */
var GWPC_ITEMS = ['개발 목적', '요청 사양 · 참고 이미지', '목표 단가', '샘플 요청', '일정'];
var GWPC_ST = ['미확인', '확인', '보완요청', '해당없음'];

/** 실행판 프로젝트키 → { gid, code } (가져온 GWP 요청 기준) */
function gwpcOf_(pk) {
  pk = str_(pk).replace(/^'/, ''); if (!pk) return null;
  var L = gwpsLinks_()[pk]; if (!L) return null;
  var code = str_(L.code);
  if (!/^GWP-/i.test(code)) {      // 가져오기 기록에 코드가 비어 있으면 상세에서
    var c = CacheService.getScriptCache(), k = 'gwpc:code:' + L.gwp, v = c.get(k);
    if (v) code = v;
    else { try { var d = gwpProjRaw_(L.gwp), pj = d.project || d; code = str_(pj.code || pj.project_code || pj.projectCode || code); if (code) c.put(k, code, 21600); } catch (e) { /* 코드 없이 */ } }
  }
  return { gid: L.gwp, code: code };
}
function gwpProjRaw_(gid) {
  if (typeof gwpDown_ === 'function' && gwpDown_()) throw new Error(gwpDownMsg_());      // f614(mc): GWP 꺼짐 — 바로 알린다(10분 뒤 다시)
  var r = rbUf_(gwpqOrigin_() + '/api/v1/projects/' + encodeURIComponent(gid), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { if (typeof gwpDownSeen_ === 'function' && gwpDownSeen_(r)) throw new Error(gwpDownMsg_()); throw new Error('GWP 상세 ' + r.getResponseCode()); }
  var j = JSON.parse(r.getContentText() || '{}'); return (j && j.data) || j || {};
}

/** 화면: GWP 요청 첨부(이미지 · 파일) [{ n, url, dl, img, cat }] — 주소 6시간이라 5시간 캐시 · fresh 면 새로 */
function apiGwpFiles(pk, fresh) {
  var x = gwpcOf_(pk); if (!x) return null;
  var c = CacheService.getScriptCache(), ck = 'gwpc:att:' + x.gid;
  if (!fresh) { var v = c.get(ck); if (v) { try { return JSON.parse(v); } catch (e) { /* 다시 */ } } }
  if (typeof gwpDown_ === 'function' && gwpDown_()) throw new Error(gwpDownMsg_());      // f682: 꺼짐이면 GWP 를 부르지 않는다(예전엔 매번 4~6초 뒤 402)
  var d = gwpProjRaw_(x.gid), out = gwpcFilesOut_(x, d);
  try { c.put(ck, JSON.stringify(out), 18000); } catch (e2) { /* 넘어간다 */ }
  if (typeof mcPubPut1_ === 'function') { mcPubPut1_('gwp:att:' + str_(pk).replace(/^'/, ''), out); try { gwpCompPut_(x.gid, d); } catch (eC) { /* 넘어간다 */ } }      // f614(mc): 화면 사본 · 구성품 ID(같은 상세)
  return out;
}
/** f614(mc): GWP 상세(d) → 화면 첨부 { list, code, at, ts } — apiGwpFiles · 1분 작업 사본(mcGwpAttPub_)이 같이 쓴다(예전 apiGwpFiles 안의 규칙 그대로) */
function gwpcFilesOut_(x, d) {
  var A = d.attachments || (d.project && d.project.attachments) || [];
  var L = (Array.isArray(A) ? A : []).filter(function (a) { return a && !a.deleted_at; }).map(function (a) {
    var u = str_(a.url || a.link_url || a.signed_url || a.file_url), dl = str_(a.download_url || a.downloadUrl || u), n = str_(a.file_name || a.name || a.title);
    var img = a.is_image === true || /^image\//i.test(str_(a.mime_type)) || /\.(png|jpe?g|gif|webp|bmp)$/i.test(n);
    return /^https?:\/\//i.test(u) || /^https?:\/\//i.test(dl) ? { n: n.slice(0, 60), url: u, dl: dl, img: !!img, cat: str_(a.category) } : null;
  }).filter(Boolean);
  return { list: L, code: x.code, at: Utilities.formatDate(new Date(), tz_(), 'HH:mm'), ts: Date.now() };
}

/** GWP 확인 응답 → { items: { 항목: { status, memo, by, at } }, state, done } (모양이 조금 달라도 읽게) */
function gwpcNorm_(j) {
  var d = (j && j.data) || j || {}, out = { items: {}, state: '', done: false, raw: '' };
  if (Array.isArray(d)) d = { items: d };
  var arr = d.items || d.checks || d.checkItems || (d.check && d.check.items) || [];
  if (!Array.isArray(arr) && arr && typeof arr === 'object') arr = Object.keys(arr).map(function (k) { var v = arr[k]; return typeof v === 'object' ? Object.assign({ item: k }, v) : { item: k, status: v }; });
  (arr || []).forEach(function (it) {
    if (!it) return; var k = str_(it.item || it.label || it.name || it.key); if (!k) return;
    // f551: 상태가 영어 · 라벨 칸으로 올 수 있다(확인했는데 0/5 로 보였다) — 한글 넷 중 하나로 맞춘다 · 시각은 한국 시각
    var st0 = [it.status, it.statusLabel, it.status_label, it.state, it.result, it.value].map(function (v) { return str_(v && typeof v === 'object' ? (v.label || v.value || v.name) : v); }).filter(String);
    var st = st0.filter(function (v) { return GWPC_ST.indexOf(v) > -1; })[0] || '';
    if (!st) { var e0 = (st0[0] || '').toLowerCase(); st = /^(confirm|confirmed|ok|checked|done|pass|approved|확인)/.test(e0) ? '확인' : /(supplement|revis|reject|need|request|보완)/.test(e0) ? '보완요청' : /(n\/?a|not_?applicable|none|skip|해당)/.test(e0) ? '해당없음' : '미확인'; if (e0 && st === '미확인' && !/(unchecked|pending|todo|미확인)/.test(e0)) out.unk = (out.unk || []).concat([e0]); }
    var at0 = str_(it.updatedAt || it.updated_at || it.checkedAt || it.checked_at), atD = at0 ? new Date(at0) : null;
    out.items[k] = { status: st, memo: str_(it.memo || it.note || it.comment), by: str_(it.updatedByName || it.updated_by_name || it.checkedByName || it.updatedBy || it.updated_by || it.checkedBy || it.checked_by || it.by), at: atD && !isNaN(atD.getTime()) ? Utilities.formatDate(atD, 'Asia/Seoul', 'MM.dd HH:mm') : at0.slice(0, 16) };
  });
  var sc = d.sourcingCheck || d.sourcing_check || d.status || d.state || (d.check && d.check.status) || '';
  out.state = gwpTxt_(sc && typeof sc === 'object' ? (sc.status || sc.label) : sc);
  out.done = d.complete === true || d.completed === true || !!(d.completedAt || d.completed_at) || /완료/.test(out.state);
  if (!Object.keys(out.items).length || out.unk) out.raw = JSON.stringify(arr && arr[0] || d).slice(0, 600);
  return out;
}
/** 화면: 구매팀 확인 상태 */
function apiGwpCheckGet(pk) {
  var x = gwpcOf_(pk); if (!x) return null;
  if (!x.code) throw new Error('GWP 프로젝트 코드를 찾지 못했습니다.');
  if (typeof gwpDown_ === 'function' && gwpDown_()) throw new Error(gwpDownMsg_());      // f614(mc)
  var r = rbUf_(gwpBase_() + '/checks?projectCode=' + encodeURIComponent(x.code), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  var code = r.getResponseCode(), body = String(r.getContentText() || '');
  if ((code < 200 || code >= 300) && typeof gwpDownNote_ === 'function' && gwpDownNote_(code, body)) throw new Error(gwpDownMsg_());
  if (code < 200 || code >= 300) throw new Error('GWP 확인 조회 ' + code + ': ' + body.slice(0, 200));
  var o = gwpcNorm_(JSON.parse(body || '{}')); o.code = x.code; o.ITEMS = GWPC_ITEMS; o.ST = GWPC_ST;
  if (typeof mcPubPut1_ === 'function') mcPubPut1_('gwp:chk:' + str_(pk).replace(/^'/, ''), o);      // f614(mc): 화면이 다음에 바로 그리게
  return o;
}
/** 화면: 구매팀 확인 보내기 — items [{ item, status, memo }] · complete(소싱 전 확인 완료) */
function apiGwpCheckSave(pk, items, complete) {
  requireEditor_();
  var x = gwpcOf_(pk); if (!x || !x.code) throw new Error('GWP 와 연결된 프로젝트가 아닙니다.');
  items = (items || []).filter(function (it) { return it && GWPC_ITEMS.indexOf(str_(it.item)) > -1 && GWPC_ST.indexOf(str_(it.status)) > -1; })
    .map(function (it) { var o = { item: str_(it.item), status: str_(it.status) }; if (str_(it.memo)) o.memo = str_(it.memo).slice(0, 1000); return o; });
  items.forEach(function (it) { if (it.status === '보완요청' && !it.memo) throw new Error('[' + it.item + '] 보완요청은 내용(메모)을 적어 주세요.'); });
  if (!items.length && !complete) throw new Error('보낼 항목이 없습니다.');
  var payload = { projectCode: x.code, items: items, complete: !!complete };
  var r = rbUf_(gwpBase_() + '/checks', { method: 'post', headers: gwprHeaders_(), payload: JSON.stringify(payload), muteHttpExceptions: true });
  var code = r.getResponseCode(), body = String(r.getContentText() || ''), j = {};
  try { j = JSON.parse(body || '{}'); } catch (e) { j = {}; }
  var em = str_((j && (j.message || (j.error && j.error.message) || j.error)) || body).slice(0, 300), warn = '';
  // f545: 완료는 거절됐지만 항목은 저장된 경우(GWP: '… (항목 5건은 저장됨)') — 오류가 아니라 안내로
  if ((code < 200 || code >= 300) && complete && /저장됨/.test(em)) { warn = em.replace(/^[^:]*:\s*/, ''); code = 200; }
  if ((code < 200 || code >= 300) && typeof gwpDownNote_ === 'function' && gwpDownNote_(code, body)) throw new Error('보내지 못했습니다 — ' + gwpDownMsg_().replace(/ — GWP 가 다시 켜지면 저절로 이어집니다$/, '') + ' — GWP 가 다시 켜진 뒤 다시 보내 주세요');      // f614(mc)
  if (code < 200 || code >= 300) throw new Error('GWP 가 받지 않았습니다(' + code + '): ' + em);
  var sent = items.map(function (it) { return it.item + ' ' + it.status + (it.memo ? '(' + it.memo + ')' : ''); }).join(' / ') + (complete ? ' · 소싱 전 확인 완료' : '');
  try { appendHist_([{ kind: '샘플', mode: 'sample', item: 'GWP 구매팀 확인', name: x.code, after: sent.slice(0, 500), where: 'GWP ' + x.code }], 'h'); } catch (eH) { /* 넘어간다 */ }
  var o, viaGet = true; try { o = apiGwpCheckGet(pk); } catch (eG) { viaGet = false; o = gwpcNorm_(j); o.ITEMS = GWPC_ITEMS; o.ST = GWPC_ST; o.code = x.code; }
  if (!viaGet && typeof mcPubPut1_ === 'function') mcPubPut1_('gwp:chk:' + str_(pk).replace(/^'/, ''), o);      // f614(mc): 다시 읽기가 실패했을 때만(성공하면 apiGwpCheckGet 이 올림)
  if (warn) o.warn = warn;
  return o;
}



/**
 * f598(담당자: 소싱 전 확인 완료를 일괄로): 고른 프로젝트마다 — 아직 미확인 항목은 '확인'으로(해당없음 · 확인은 그대로) + 소싱 전 확인 완료.
 * GWP 에 보완요청이 남은 프로젝트 · GWP 와 연결 안 된 프로젝트는 건너뛴다. 돌려줌 { ok:[코드], skip:[사유], err:[사유] }
 */
function apiGwpCheckDoneMany(pks) {
  requireEditor_();
  var out = { ok: [], skip: [], err: [] }, t0 = Date.now();
  (Array.isArray(pks) ? pks : []).slice(0, 40).forEach(function (pk) {
    if (Date.now() - t0 > 240000) { out.skip.push(str_(pk) + ' — 시간이 모자라 다음에'); return; }
    var x = gwpcOf_(pk); if (!x || !x.code) { out.skip.push(str_(pk) + ' — GWP 연결 없음'); return; }
    try {
      var cur = apiGwpCheckGet(pk) || {}, I = cur.items || {};
      if (cur.done) { out.ok.push(x.code + '(이미 완료)'); return; }
      var bw = GWPC_ITEMS.filter(function (k) { return str_((I[k] || {}).status) === '보완요청'; });
      if (bw.length) { out.skip.push(x.code + ' — 보완요청 남음(' + bw.join(', ') + ')'); return; }
      var items = GWPC_ITEMS.map(function (k) { var s = str_((I[k] || {}).status); return { item: k, status: s === '해당없음' ? '해당없음' : '확인' }; });
      var r = apiGwpCheckSave(pk, items, true);
      if (r && r.warn) out.skip.push(x.code + ' — 항목은 확인으로 저장 · 완료는 GWP 가 막음: ' + str_(r.warn).slice(0, 120)); else out.ok.push(x.code);
    } catch (e) { out.err.push(x.code + ' — ' + str_(e && e.message || e).slice(0, 150)); }
  });
  return out;
}
