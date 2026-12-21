/* ------------------------------------------------------------------
   f552: 실행판 파일(Files.js · Supabase rb-files) → GWP 첨부(2026-11-20 GWP 담당자 안내)
     · 샘플 사진(smp): 열쇠 = 샘플ID → 그 샘플의 GWP id(_실행판_GWP보내기 's:샘플ID') → POST /api/v1/samples/{id}/attachments (category reference)
                       샘플ID 없는 회차(업체|회차) → POST /api/v1/projects/{id}/attachments (category reference)
                       reference 로 올리면 GWP [소싱 전 확인 완료]의 '샘플 이미지 필수'가 풀린다
     · 견적서(qt): 열쇠 = 견적 열 열쇠 → 보낸 GWP 견적 id(_실행판_GWP견적 '프로젝트키|열쇠') → POST /api/v1/quotations/{id}/attachments
     · 올리기: 2.5MB 이하는 base64 한 번 · 그보다 크면 업로드 주소(POST {file_name,size} → PUT 바이너리 → POST {path,file_name,size})
     · 실행판에서 지운 파일은 GWP 에서도 DELETE …/attachments/{attachment_id}
     · 보낸 기록 = 숨김 탭 _실행판_GWP파일(파일 경로 → GWP 첨부 경로). 샘플 · 견적이 아직 GWP 에 없으면 다음 차례에(보내기가 먼저 돈다)
     · gwpOutTick_(5분마다 · 파일을 올리거나 지우면 다음 1분에) 안에서 남은 시간만큼
   ------------------------------------------------------------------ */
var RB_GWPF_TAB = '_실행판_GWP파일', RB_GWPF_HEAD = ['파일 경로', '종류', 'GWP 첨부 경로', 'GWP 프로젝트 ID', '실행판 프로젝트키', '파일 이름', '보낸 시각', '오류', '시도'];
var GWPF_B64_MAX = 2500000;      // base64 로 보내는 크기(원본 바이트) — GWP(Vercel) 요청 4.5MB 한도 · 안내 '약 3MB'

/** 파일 목록(서명 주소 없이) [{ p, kind, ref, n, mime, size }] */
function rbfRaw_(pk) {
  var P = rbfPk_(pk); if (!P) return [];
  var r = rbUf_(sbUrl_() + '/storage/v1/object/list/' + RBF_BUCKET, { method: 'post', headers: rbfHdr_('application/json'), payload: JSON.stringify({ prefix: P + '/', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('파일 목록을 못 읽었습니다(' + r.getResponseCode() + '): ' + String(r.getContentText() || '').slice(0, 200));
  return (JSON.parse(r.getContentText() || '[]') || []).filter(function (x) { return x && x.name && x.id; }).map(function (x) {
    var m = /^([a-z]+)__([A-Za-z0-9_\-]*)__(\d+)__([A-Za-z0-9_\-]*)(\.[A-Za-z0-9]{1,8})?$/.exec(x.name); if (!m) return null;
    var md = x.metadata || {};
    return { p: P + '/' + x.name, kind: m[1], ref: rbfDec_(m[2]), at: Number(m[3]), n: (rbfDec_(m[4]) || '파일') + (m[5] || ''), mime: str_(md.mimetype), size: Number(md.size) || 0 };
  }).filter(Boolean);
}
function gwpfTab_() { return gwpsTab_(RB_GWPF_TAB, RB_GWPF_HEAD); }
/** 보낸 기록 { 파일 경로: { row, att, err, tries } } */
function gwpfSent_(sh) {
  var M = {}, n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 1, n, RB_GWPF_HEAD.length).getValues().forEach(function (r, i) { if (str_(r[0])) M[str_(r[0])] = { row: i + 2, att: str_(r[2]), err: str_(r[7]), tries: Number(r[8]) || 0, pk: str_(r[4]) }; });
  return M;
}
/** 화면 파일 목록에 GWP 상태를 붙인다(apiFileList 가 부른다) — ok · 기다림 · 오류 */
function gwpfMark_(L) {
  if (!L || !L.length) return L;
  var sh = ss_().getSheetByName(RB_GWPF_TAB), M = sh ? gwpfSent_(sh) : {};
  L.forEach(function (x) { var s = M[x.p]; x.gwp = !s ? '' : s.att ? 'ok' : s.err ? '오류: ' + s.err.slice(0, 200) : ''; });
  return L;
}
/** 파일을 올리거나 지우면 다음 1분 작업에서 바로 GWP 로 */
function gwpfDirty_() { try { var c = CacheService.getScriptCache(); c.put('gwpf:dirty', '1', 3600); c.remove('gwp:outT'); } catch (e) { /* 5분 안에 */ } }

/** 어디로 보낼지 — { base: '/api/v1/…/attachments', cat } 또는 { wait: 이유 } */
function gwpfTarget_(f, g, pk, S, Q) {
  if (f.kind === 'qt') {
    var qid = Q[pk + '|' + f.ref];
    return qid ? { base: '/api/v1/quotations/' + encodeURIComponent(qid) + '/attachments', cat: '' } : { wait: '견적이 아직 GWP 에 없음' };
  }
  if (f.kind === 'smp') {
    if (f.ref.indexOf('|') < 0) {
      var sid = S['s:' + f.ref];
      return sid ? { base: '/api/v1/samples/' + encodeURIComponent(sid) + '/attachments', cat: 'reference' } : { wait: '샘플이 아직 GWP 에 없음' };
    }
    return { base: '/api/v1/projects/' + encodeURIComponent(g.gwp) + '/attachments', cat: 'reference' };
  }
  return { wait: '종류 모름' };
}
function gwpfAttId_(txt) {
  try { var j = JSON.parse(txt || '{}'), d = j.data || j; return str_(d.attachment_id || d.id || (d.attachment && d.attachment.id)); } catch (e) { return ''; }
}
/** 한 파일 올리기 → { ok, att, code, msg } */
function gwpfUpload_(f, T) {
  var d = rbUf_(sbUrl_() + '/storage/v1/object/authenticated/' + RBF_BUCKET + '/' + f.p.split('/').map(encodeURIComponent).join('/'), { method: 'get', headers: rbfHdr_(), muteHttpExceptions: true });
  if (d.getResponseCode() !== 200) return { ok: false, code: d.getResponseCode(), msg: '실행판 파일을 못 읽음 ' + d.getResponseCode() + ' ' + String(d.getContentText() || '').slice(0, 150) };
  var bytes = d.getBlob().getBytes(), mime = f.mime || d.getHeaders()['Content-Type'] || 'application/octet-stream', url = gwpqOrigin_() + T.base, H = gwprHeaders_();
  var post = function (b) { if (T.cat) b.category = T.cat; return rbUf_(url, { method: 'post', headers: H, payload: JSON.stringify(b), muteHttpExceptions: true }); };
  var res;
  if (bytes.length <= GWPF_B64_MAX) res = post({ file_name: f.n, mime_type: mime, base64: Utilities.base64Encode(bytes) });
  else {
    var a = post({ file_name: f.n, mime_type: mime, size: bytes.length }), ac = a.getResponseCode(), at = String(a.getContentText() || '');
    if (ac < 200 || ac >= 300) return { ok: false, code: ac, msg: '업로드 주소 ' + ac + ' ' + at.slice(0, 300) };
    var j = {}; try { j = (JSON.parse(at) || {}).data || {}; } catch (eJ) { j = {}; }
    var up = j.upload || {}; if (!up.url || !j.path) return { ok: false, code: 0, msg: '업로드 주소 응답에 url · path 없음 ' + at.slice(0, 300) };
    var ph = {}; Object.keys(up.headers || {}).forEach(function (k) { ph[k] = String(up.headers[k]); });
    var ctype = ph['Content-Type'] || ph['content-type'] || mime; delete ph['Content-Type']; delete ph['content-type'];
    var u = rbUf_(up.url, { method: 'put', headers: ph, contentType: ctype, payload: bytes, muteHttpExceptions: true });
    if (u.getResponseCode() < 200 || u.getResponseCode() >= 300) return { ok: false, code: 0, msg: '파일 PUT ' + u.getResponseCode() + ' ' + String(u.getContentText() || '').slice(0, 300) };
    res = post({ path: j.path, file_name: f.n, mime_type: mime, size: bytes.length });
  }
  var code = res.getResponseCode(), txt = String(res.getContentText() || '');
  if (code < 200 || code >= 300) return { ok: false, code: code, msg: code + ' ' + txt.slice(0, 500) };
  var id = gwpfAttId_(txt);
  return id ? { ok: true, att: T.base + '/' + encodeURIComponent(id) } : { ok: false, code: 0, msg: '올렸지만 attachment_id 없음 ' + txt.slice(0, 300) };
}

/** 보내기 · 지우기 — apply 없으면 미리보기. 파일 목록은 10분마다(올리거나 지우면 바로) */
function gwpfSync_(apply, deadline) {
  if (!gwpHasKey_() || !sbKey_()) return { 건너뜀: 'GWP · Supabase 키 없음' };
  var c = CacheService.getScriptCache();
  if (apply && !c.get('gwpf:dirty') && c.get('gwpf:T')) return { 건너뜀: '1시간 안에 봄' };
  var L = gwpsLinks_(), pks = Object.keys(L); if (!pks.length) return { 건너뜀: '연결된 프로젝트 없음' };
  var S = {}; try { var ss = ss_().getSheetByName(RB_GWPS_TAB); if (ss && ss.getLastRow() > 1) ss.getRange(2, 1, ss.getLastRow() - 1, 3).getValues().forEach(function (r) { if (str_(r[0]) && str_(r[2])) S[str_(r[0])] = str_(r[2]); }); } catch (eS) { /* 넘어간다 */ }
  var Q = {}; try { var qs = gwpqTab_(), qn = qs.getLastRow() - 1; if (qn > 0) qs.getRange(2, 1, qn, 2).getValues().forEach(function (r) { if (str_(r[0]) && str_(r[1])) Q[str_(r[0])] = str_(r[1]); }); } catch (eQ) { /* 넘어간다 */ }
  var sh = gwpfTab_(), M = gwpfSent_(sh), now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
  var plan = [], wait = [], err = [], sent = 0, gone = 0, left = 0, seen = {}, scanned = {}, del = [];
  var over = function () { return apply && deadline && Date.now() > deadline; };
  for (var i = 0; i < pks.length; i++) {
    if (over()) { left++; continue; }
    var pk = pks[i], g = L[pk], F;
    try { F = rbfRaw_(pk); } catch (eL) { err.push(g.code + ' 목록 — ' + eL.message); continue; }
    scanned[rbfPk_(pk)] = 1;
    for (var k = 0; k < F.length; k++) {
      var f = F[k], old = M[f.p]; seen[f.p] = 1;
      if (old && old.att) continue;
      if (old && old.tries >= 5) continue;      // 다섯 번 안 되면 멈춘다(오류는 탭 · ?diag=gwpfile 에)
      var T = gwpfTarget_(f, g, pk, S, Q);
      if (T.wait) { wait.push(g.code + ' ' + f.n + ' — ' + T.wait); continue; }
      plan.push(g.code + ' ' + (f.kind === 'qt' ? '견적서 ' : '샘플 사진 ') + f.n + ' → ' + T.base.replace(/\/[^\/]+\/attachments$/, '/…/attachments'));
      if (!apply) continue;
      if (over()) { left++; continue; }
      var r; try { r = gwpfUpload_(f, T); } catch (eU) { r = { ok: false, code: 0, msg: String(eU && eU.message || eU).slice(0, 300) }; }
      var hard = !r.ok && r.code >= 400 && r.code < 500 && r.code !== 429 && !(typeof gwpDownNote_ === 'function' && gwpDownNote_(r.code, r.msg));      // f614(mc): 402(GWP 꺼짐)는 다섯 번 세지 않는다
      var line = [f.p, f.kind === 'qt' ? '견적서' : '샘플 사진', r.ok ? r.att : '', g.gwp, pk, f.n, now, r.ok ? '' : r.msg, r.ok ? 0 : (hard ? 5 : (old ? old.tries : 0) + 1)];
      if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else { sh.appendRow(line); M[f.p] = { row: sh.getLastRow(), att: line[2], err: line[7], tries: line[8], pk: pk }; }
      if (r.ok) sent++; else err.push(g.code + ' ' + f.n + ' — ' + r.msg);
    }
  }
  // 실행판에서 지운 파일 → GWP 에서도(목록을 본 프로젝트만)
  Object.keys(M).forEach(function (p) {
    var o = M[p]; if (seen[p] || !scanned[p.split('/')[0]]) return;
    if (!o.att) { del.push(o.row); return; }
    plan.push('지움 ' + p.split('__').pop());
    if (!apply || over()) return;
    var res = rbUf_(gwpqOrigin_() + o.att, { method: 'delete', headers: gwprHeaders_(), muteHttpExceptions: true }), code = res.getResponseCode();
    if ((code >= 200 && code < 300) || code === 404) { del.push(o.row); gone++; }
    else err.push('지움 ' + p.split('__').pop() + ' — ' + code + ' ' + String(res.getContentText() || '').slice(0, 200));
  });
  if (apply) {
    if (sent || gone || err.length || del.length) { try { CacheService.getScriptCache().remove('mc:gwpf:n'); } catch (eMc) { /* 넘어간다 */ } }      // f614(mc): 화면 사본(gwp:files)을 다시 만들게
    del.sort(function (a, b) { return b - a; }).forEach(function (row) { sh.deleteRow(row); });
    if (!left) { c.remove('gwpf:dirty'); c.put('gwpf:T', '1', 3600); }      // f781: 10분 → 1시간(프로젝트마다 파일 목록 1번 — 12/16 시간당 314번). 올리거나 지우면 gwpf:dirty 로 바로
  }
  return apply ? { 파일보냄: sent, 지움: gone, 남음: left, 기다림: wait.length, 오류: err.slice(0, 15) } : { 보낼것: plan.slice(0, 60), 기다림: wait.slice(0, 40), 오류: err.slice(0, 15) };
}

/** ?diag=gwpfile — 미리보기 + 보낸 기록 오류(읽기만) */
function gwpfDiag_() {
  var o = {}; try { o.미리보기 = gwpfSync_(false); } catch (e) { o.미리보기 = { 오류: e.message }; }
  var sh = ss_().getSheetByName(RB_GWPF_TAB), M = sh ? gwpfSent_(sh) : {}, ok = 0, bad = [];
  Object.keys(M).forEach(function (p) { if (M[p].att) ok++; else if (M[p].err) bad.push(p.split('__').pop() + ' (' + M[p].tries + '번) — ' + M[p].err); });
  o.보낸것 = ok; o.오류 = bad.slice(0, 30);
  return o;
}

/** f552: GET /api/v1/docs(API 키) — /api-docs 는 사내 로그인 화면이라 키로는 404. ?diag=gwpdocs 로 원문 */
function gwpDocs_() {
  var r = rbUf_(gwpqOrigin_() + '/api/v1/docs', { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  var t = String(r.getContentText() || '');
  try { return { HTTP: r.getResponseCode(), 문서: JSON.parse(t) }; } catch (e) { return { HTTP: r.getResponseCode(), 원문: t.slice(0, 200000) }; }
}



