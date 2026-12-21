/**
 * ============================================================
 * 품질 이력(2026-10-28 담당자) — 발주건의 한도 견본 · 양산 이슈 · 입고 불량 등을 자재코드로 쌓아 둔다.
 * ------------------------------------------------------------
 *  · 한 줄 = 자재코드 하나의 기록 하나(그 자재의 업체 · 발생 발주 · 차수를 같이 남김)
 *  · 같은 자재코드면 어느 차수 발주건을 열어도 · BOM 보기 자재 줄에서도 지난 기록이 보인다
 *  · 이슈(_실행판_이슈)와 달리 피드백으로 닫히지 않는다 — 조치가 끝나도 기록으로 남는다(상태만 바꿈)
 *  · 샘플 · 사진은 다루지 않는다
 * ============================================================
 */
var RB_QUAL = {
  TAB: '_실행판_품질',
  HEAD: ['품질ID', '자재코드', '자재명', '업체', '구분', '내용', '원인', '조치 · 재발방지', '상태', '발주건ID', '품의번호', '차수', '등록일시', '등록자', '수정일시', '수정자', '제품코드', '불량률'],      // 12번째 칸(차수) = 발생 차수 — 여러 차수면 '3차, 5차'
  KINDS: ['한도 견본', '양산 이슈', '입고 불량', '클레임', '개선 요청'],
  STATES: ['열림', '조치 완료', '기준 확정'],
  CACHE: 'qual:v1'
};

/** 불량률 — '2', '2%', '2.5 %', 0.025(시트가 % 숫자로 바꾼 값) → '2%' · '2.5%'. 숫자가 아니면 적은 그대로(예: '선별 중') */
function qualRate_(v) {
  if (typeof v === 'number') return v > 0 && v <= 1 ? String(Math.round(v * 10000) / 100) + '%' : String(v) + '%';
  var s = str_(v).slice(0, 40), m = /^(\d+(?:\.\d+)?)\s*%?$/.exec(s);
  return m ? String(Number(m[1])) + '%' : s;
}
/** 발생 차수 정리 — '5차,3차 3' → '3차, 5차'(숫자가 없으면 적은 그대로) */
function qualBatch_(s) {
  s = str_(s).slice(0, 200);
  var n = (s.match(/\d+/g) || []).map(Number).filter(function (x, i, a) { return x > 0 && a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
  return n.length ? n.map(function (x) { return x + '차'; }).join(', ') : s;
}
function qualTab_() {
  var sh = tab_(RB_QUAL.TAB, RB_QUAL.HEAD);
  // 2026-10-28 '제품코드' 칸을 뒤에 더했다 — 먼저 만든 탭이면 머리글만 채운다
  // f204: '불량률' 칸(18번째)도 — 머리글이 빈 칸만 채운다(손으로 적은 머리글은 안 건드림)
  try { var n = RB_QUAL.HEAD.length, h = sh.getRange(1, 1, 1, n).getValues()[0]; for (var j = 16; j < n; j++) if (!str_(h[j])) sh.getRange(1, j + 1).setValue(RB_QUAL.HEAD[j]).setFontWeight('bold'); } catch (e) { /* 넘어간다 */ }
  return sh;
}
function qualNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function qualTime_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : str_(v); }

/** 품질 기록 전부 — [{ id, code, name, vendor, kind, text, cause, action, st, poId, doc, batch, at, by, upAt, upBy }] (줄 번호는 화면에 안 보냄) */
function qualAll_(withRow) {
  var sh = sheet_(RB_QUAL.TAB);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, RB_QUAL.HEAD.length).getValues().map(function (v, i) {
    var o = { id: str_(v[0]), code: itemCodeKey_(v[1]), name: str_(v[2]), vendor: str_(v[3]), kind: str_(v[4]), text: str_(v[5]), cause: str_(v[6]), action: str_(v[7]),
      st: str_(v[8]) || '열림', poId: str_(v[9]), doc: str_(v[10]), batch: str_(v[11]), at: qualTime_(v[12]), by: str_(v[13]), upAt: qualTime_(v[14]), upBy: str_(v[15]), product: itemCodeKey_(v[16]), rate: qualRate_(v[17]) };
    if (withRow) o.row = i + 2;
    return o;
  }).filter(function (x) { return x.id; });
}

/** 화면: 품질 기록 전부(캐시 6시간 — 쓰기 때 버림). 기록은 많아야 수백 줄이라 화면이 한 번 받아 자재코드로 나눠 본다 */
function apiQualityAll() {
  var c = null;
  // f485: 직접 저장(rb_qual_save)한 품질 기록이 시트에 아직 안 옮겨졌으면 캐시를 버리고 다시 읽는다(시트 맞추기부터 — tvRepEnsure_). 예전엔 6시간 캐시가 방금 넣은 기록을 감춰 두 번 넣었다
  try { if (typeof qualDbOn_ === 'function' && qualDbOn_() && (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.ql&done_at=is.null&limit=1') || []).length) { cacheDrop_(RB_QUAL.CACHE); if (typeof issJobDrain_ === 'function') issJobDrain_(); } } catch (eQp) { /* 캐시로 */ }
  try { c = cacheGet_(RB_QUAL.CACHE); } catch (e) { c = null; }
  if (c) return c;
  var L = qualAll_(false);
  try { cachePut_(RB_QUAL.CACHE, L, 21600); } catch (e2) { /* 넘어간다 */ }
  return L;
}

/** 들어온 값 정리 — 구분 · 상태는 정한 목록 안에서만 */
function qualClean_(rec) {
  rec = rec || {};
  var o = {
    code: itemCodeKey_(rec.code), name: str_(rec.name).slice(0, 200), vendor: str_(rec.vendor).slice(0, 100),
    kind: str_(rec.kind), text: str_(rec.text).slice(0, 2000), cause: str_(rec.cause).slice(0, 2000), action: str_(rec.action).slice(0, 2000),
    st: str_(rec.st) || '열림', poId: str_(rec.poId).slice(0, 80), doc: str_(rec.doc).slice(0, 80), batch: qualBatch_(rec.batch),
    rate: qualRate_(rec.rate),          // f204 불량률
    product: itemCodeKey_(rec.product)          // 어느 제품 발주에서 남겼나(턴키 발주에서 그 BOM 자재를 골라 남긴 경우)
  };
  if (RB_QUAL.KINDS.indexOf(o.kind) < 0) throw new Error('구분을 골라 주세요(' + RB_QUAL.KINDS.join(' · ') + ').');
  if (RB_QUAL.STATES.indexOf(o.st) < 0) o.st = '열림';
  return o;
}

/** 화면: 기록 추가 — 바뀐 뒤 전부를 돌려준다 */
function apiQualityAdd(rec) { if (typeof qualDbOn_ === 'function' && qualDbOn_()) { requireEditor_(); return qualDbRpc_('add', { rec: rec || {} }); } return tabVirtual_('ql', function () { return apiQualityAdd0_(rec); }); }      // 품질 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiQualityAdd0_(rec) {
  requireEditor_();
  var o = qualClean_(rec);
  if (!o.code) throw new Error('자재코드가 없습니다.');
  if (!o.text) throw new Error('내용을 적어 주세요.');
  var sh = qualTab_(), lock = tvLock_(); waitLock_(lock);
  var id = 'Q' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
  try {
    var at = sh.getLastRow() + 1; ensureRows_(sh, at);
    sh.getRange(at, 1, 1, RB_QUAL.HEAD.length).setValues([[id, asText_(o.code), o.name, o.vendor, o.kind, o.text, o.cause, o.action, o.st, o.poId, asText_(o.doc), o.batch, "'" + qualNow_(), me_().split('@')[0], '', '', asText_(o.product), asText_(o.rate)]]);
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_QUAL.CACHE); dailyDirty_();
  try { appendHist_([{ kind: '품질', code: o.code, name: o.name, item: o.kind + ' 등록', after: o.vendor + ' · ' + o.text.slice(0, 200), where: RB_QUAL.TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
  return apiQualityAll();
}

/** 화면: 기록 고치기(자재코드 · 등록 정보는 그대로) */
function apiQualityEdit(id, rec) { if (typeof qualDbOn_ === 'function' && qualDbOn_()) { requireEditor_(); return qualDbRpc_('edit', { id: id, rec: rec || {} }); } return tabVirtual_('ql', function () { return apiQualityEdit0_(id, rec); }); }      // 품질 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiQualityEdit0_(id, rec) {
  requireEditor_();
  id = str_(id);
  var o = qualClean_(rec);
  var sh = qualTab_(), lock = tvLock_(); waitLock_(lock);
  var before = null;
  try {
    var hit = qualAll_(true).filter(function (x) { return x.id === id; })[0];
    if (!hit) throw new Error('그 기록을 찾지 못했습니다(지워졌을 수 있습니다). 새로고침 후 다시 해 주세요.');
    before = hit;
    if (o.code && o.code !== hit.code) sh.getRange(hit.row, 2).setValue(asText_(o.code));      // 자재를 다시 고른 경우
    sh.getRange(hit.row, 3, 1, 7).setValues([[o.name || hit.name, o.vendor, o.kind, o.text, o.cause, o.action, o.st]]);
    if (rec && rec.batch != null) sh.getRange(hit.row, 12).setValue(o.batch);
    if (rec && rec.rate != null && o.rate !== hit.rate) sh.getRange(hit.row, 18).setValue(asText_(o.rate));          // f204 불량률          // 발생 차수(다른 차수에서 또 생기면 더한다)
    sh.getRange(hit.row, 15, 1, 2).setValues([["'" + qualNow_(), me_().split('@')[0]]]);
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_QUAL.CACHE); dailyDirty_();
  try { appendHist_([{ kind: '품질', code: before.code, name: before.name, item: o.kind + ' 고침', before: before.st + ' · ' + before.text.slice(0, 150), after: o.st + ' · ' + o.text.slice(0, 150), where: RB_QUAL.TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
  return apiQualityAll();
}

/** 화면: 기록 지우기 */
function apiQualityDelete(id) { if (typeof qualDbOn_ === 'function' && qualDbOn_()) { requireEditor_(); return qualDbRpc_('delete', { id: id }); } return tabVirtual_('ql', function () { return apiQualityDelete0_(id); }); }      // 품질 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiQualityDelete0_(id) {
  requireEditor_();
  id = str_(id);
  var sh = qualTab_(), lock = tvLock_(); waitLock_(lock);
  var hit = null;
  try {
    hit = qualAll_(true).filter(function (x) { return x.id === id; })[0];
    if (hit) sh.deleteRow(hit.row);
  } finally { lock.releaseLock(); }
  cacheDrop_(RB_QUAL.CACHE); dailyDirty_();
  if (hit) { try { appendHist_([{ kind: '품질', code: hit.code, name: hit.name, item: hit.kind + ' 지움', before: hit.vendor + ' · ' + hit.text.slice(0, 200), after: '', where: RB_QUAL.TAB }], 'h'); } catch (eH) { /* 넘어간다 */ } }
  return apiQualityAll();
}
