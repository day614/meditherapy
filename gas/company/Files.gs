/*
 * f550 실행판 파일(샘플 부자재 사진 · 견적서) — Supabase Storage 비공개 저장소(rb-files)에만 둔다(시트에는 안 씀).
 *  경로: <프로젝트키>/<종류>__<열쇠>__<시각>__<파일이름>.<확장자>  (열쇠 · 이름은 웹 안전 base64 — 한글 이름도 그대로 돌려줌)
 *    종류 smp = 샘플 회차 사진(열쇠 = 샘플ID 또는 업체|회차) · qt = 견적서(열쇠 = 견적 열 열쇠)
 *  화면에는 6시간짜리 서명 주소로 보여 준다. f552: GWP 첨부로도 보낸다(GwpFiles.js · 5분마다 · 올리거나 지우면 다음 1분).
 */
var RBF_BUCKET = 'rb-files', RBF_MAX = 20 * 1024 * 1024;
function rbfHdr_(ct) { var k = sbKey_(), h = { apikey: k, Authorization: 'Bearer ' + k }; if (ct) h['Content-Type'] = ct; return h; }
function rbfEnc_(s) { return Utilities.base64EncodeWebSafe(Utilities.newBlob(String(s == null ? '' : s)).getBytes()).replace(/=+$/, ''); }
function rbfDec_(s) { try { var t = String(s || ''); while (t.length % 4) t += '='; return Utilities.newBlob(Utilities.base64DecodeWebSafe(t)).getDataAsString(); } catch (e) { return String(s || ''); } }
function rbfPk_(pk) { return str_(pk).replace(/^'/, '').replace(/[^A-Za-z0-9_\-]/g, '_'); }
function rbfEnsure_() {
  var c = CacheService.getScriptCache(); if (c.get('rbf:bucket')) return;
  if (!sbKey_()) throw new Error('Supabase 키가 없어 파일을 올릴 수 없습니다.');
  var r = rbUf_(sbUrl_() + '/storage/v1/bucket', { method: 'post', headers: rbfHdr_('application/json'), payload: JSON.stringify({ id: RBF_BUCKET, name: RBF_BUCKET, public: false, file_size_limit: RBF_MAX }), muteHttpExceptions: true });
  var code = r.getResponseCode(), t = String(r.getContentText() || '');
  if (!(code >= 200 && code < 300) && !/already exists|Duplicate|409/i.test(t + code)) throw new Error('파일 저장소를 만들지 못했습니다(' + code + '): ' + t.slice(0, 200));
  c.put('rbf:bucket', '1', 21600);
}
/** 화면: 프로젝트 파일 목록 { list: [{ p, kind, ref, n, mime, size, at, url }], ts } */
function apiFileList(pk) {
  var P = rbfPk_(pk); if (!P) return { list: [], ts: Date.now() };
  rbfEnsure_();
  var r = rbUf_(sbUrl_() + '/storage/v1/object/list/' + RBF_BUCKET, { method: 'post', headers: rbfHdr_('application/json'), payload: JSON.stringify({ prefix: P + '/', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('파일 목록을 못 읽었습니다(' + r.getResponseCode() + '): ' + String(r.getContentText() || '').slice(0, 200));
  var L = (JSON.parse(r.getContentText() || '[]') || []).filter(function (x) { return x && x.name && x.id; }).map(function (x) {
    var m = /^([a-z]+)__([A-Za-z0-9_\-]*)__(\d+)__([A-Za-z0-9_\-]*)(\.[A-Za-z0-9]{1,8})?$/.exec(x.name); if (!m) return null;
    var md = x.metadata || {};
    return { p: P + '/' + x.name, kind: m[1], ref: rbfDec_(m[2]), at: Number(m[3]), n: rbfDec_(m[4]) || ('파일' + (m[5] || '')), mime: str_(md.mimetype), size: Number(md.size) || 0 };
  }).filter(Boolean);
  if (L.length) {
    var s = rbUf_(sbUrl_() + '/storage/v1/object/sign/' + RBF_BUCKET, { method: 'post', headers: rbfHdr_('application/json'), payload: JSON.stringify({ expiresIn: 21600, paths: L.map(function (x) { return x.p; }) }), muteHttpExceptions: true });
    var S = {}; try { (JSON.parse(s.getContentText() || '[]') || []).forEach(function (o) { if (o && o.path && o.signedURL) S[o.path] = sbUrl_() + '/storage/v1' + o.signedURL; }); } catch (e) { /* 주소 없이 */ }
    L.forEach(function (x) { x.url = S[x.p] || ''; });
    try { gwpfMark_(L); } catch (eG) { /* GWP 표시 없이 */ }
  }
  return { list: L, ts: Date.now() };
}
/** 화면: 파일 올리기 — b64 = 파일 내용(base64). 돌려줌 = 새 목록 */
function apiFileAdd(pk, kind, ref, name, mime, b64) {
  requireEditor_();
  var P = rbfPk_(pk); if (!P) throw new Error('프로젝트를 찾을 수 없습니다.');
  kind = /^(smp|qt)$/.test(str_(kind)) ? str_(kind) : ''; if (!kind) throw new Error('파일 종류가 맞지 않습니다.');
  var bytes = Utilities.base64Decode(String(b64 || '')); if (!bytes.length) throw new Error('빈 파일입니다.');
  if (bytes.length > RBF_MAX) throw new Error('파일이 너무 큽니다(20MB 까지).');
  rbfEnsure_();
  var nm = str_(name).slice(0, 120) || 'file', ext = (/(\.[A-Za-z0-9]{1,8})$/.exec(nm) || ['', ''])[1].toLowerCase(), base = ext ? nm.slice(0, -ext.length) : nm;
  var key = kind + '__' + rbfEnc_(str_(ref).slice(0, 120)) + '__' + Date.now() + '__' + rbfEnc_(base) + ext;
  var r = rbUf_(sbUrl_() + '/storage/v1/object/' + RBF_BUCKET + '/' + P + '/' + key, { method: 'post', headers: rbfHdr_(str_(mime) || 'application/octet-stream'), payload: bytes, muteHttpExceptions: true });
  if (r.getResponseCode() < 200 || r.getResponseCode() >= 300) throw new Error('파일을 올리지 못했습니다(' + r.getResponseCode() + '): ' + String(r.getContentText() || '').slice(0, 200));
  try { appendHist_([{ kind: '샘플', mode: 'sample', item: kind === 'qt' ? '견적서 올림' : '샘플 사진 올림', name: str_(pk), after: nm + ' (' + str_(ref) + ')', where: 'Supabase 파일' }], 'h'); } catch (eH) { /* 넘어간다 */ }
  gwpfDirty_();
  return apiFileList(pk);
}
/** 화면: 파일 지우기 — p = 목록의 경로(그 프로젝트 것만) */
function apiFileDel(pk, p) {
  requireEditor_();
  var P = rbfPk_(pk); p = str_(p);
  if (!P || p.indexOf(P + '/') !== 0 || /\.\./.test(p)) throw new Error('지울 파일이 맞지 않습니다.');
  var r = rbUf_(sbUrl_() + '/storage/v1/object/' + RBF_BUCKET, { method: 'delete', headers: rbfHdr_('application/json'), payload: JSON.stringify({ prefixes: [p] }), muteHttpExceptions: true });
  if (r.getResponseCode() < 200 || r.getResponseCode() >= 300) throw new Error('파일을 지우지 못했습니다(' + r.getResponseCode() + '): ' + String(r.getContentText() || '').slice(0, 200));
  try { appendHist_([{ kind: '샘플', mode: 'sample', item: '파일 지움', name: str_(pk), after: rbfDec_((p.split('__')[3] || '').replace(/\..*$/, '')), where: 'Supabase 파일' }], 'h'); } catch (eH) { /* 넘어간다 */ }
  gwpfDirty_();
  return apiFileList(pk);
}

