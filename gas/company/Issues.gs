/**
 * ============================================================
 * 이슈(2026-10-27) — 발주건 · 샘플건마다 담당자가 이슈를 등록하고, 일일보고에서 팀장이 피드백을 쓰면 '확인'으로 닫힌다.
 * 확인된 이슈는 일일보고에 이슈로 나오지 않는다. 보고서가 찾아낸 자동 이슈(입고 지연 · 멈춘 샘플)도 피드백을 쓰면
 * 그 열쇠(auto:…)로 한 줄이 남아 같은 지연이 다시 이슈로 나오지 않는다(예정일 · 마지막 진행일이 바뀌면 새 이슈).
 * 대상키: 발주 'po:<실행판ID 소문자>' · 샘플 's:<프로젝트키>|<업체키>'(업체키 빈칸 = 프로젝트 전체)
 * ============================================================
 */
var RB_ISS_TAB = '_실행판_이슈';
var RB_ISS_HEAD = ['이슈ID', '종류', '대상키', '품목', '업체', '내용', '등록일시', '등록자', '상태', '피드백', '피드백자', '피드백일시'];

function issTab_() { return tab_(RB_ISS_TAB, RB_ISS_HEAD); }       // 없으면 머리글과 함께 만든다(sheet_ 는 없는 탭을 기억해 두어 쓰지 않는다)
function issNow_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
/** 시트가 날짜로 바꿔 둔 시각 칸 → 'yyyy-MM-dd HH:mm' (그대로 글자로 쓰면 'Tue Oct 27 …'이 되어 보고서에 'ct 27'로 찍혔다) */
function issTime_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : str_(v); }
function issWho_() { return me_().split('@')[0]; }
/** 이슈 전부 — [{ id, kind, ref, name, vendor, text, at, by, st, fb, fbBy, fbAt, row }] */
function issAll_() {
  var sh = (typeof tvHook_ === 'function' && tvHook_(RB_ISS_TAB)) || ss_().getSheetByName(RB_ISS_TAB); if (!sh || sh.getLastRow() < 2) return [];      // 가상 저장(TabShim.js) 중이면 흉내 탭 · 아니면 남은 맞추기부터
  return sh.getRange(2, 1, sh.getLastRow() - 1, RB_ISS_HEAD.length).getValues().map(function (v, i) {
    var st = str_(v[8]) || '열림';
    return { id: str_(v[0]), kind: str_(v[1]), ref: str_(v[2]), name: str_(v[3]), vendor: str_(v[4]), text: str_(v[5]), at: issTime_(v[6]), by: str_(v[7]),
      st: st, fb: str_(v[9]), fbBy: str_(v[10]), fbAt: issTime_(v[11]), row: i + 2 };
  }).filter(function (x) { return x.id; });
}
/** 읽기용 — 이슈 탭 전부(캐시 30분 · 이슈 쓰기마다 버림). 쓰기는 줄 번호가 필요해 issAll_ 로 새로 읽는다 */
var RB_ISS_CACHE = 'iss:v3';      // v3: 2026-10-30 '.' 피드백 = 팀장 패스(확인) — v2 의 '기호만은 확인 아님'을 되돌림
function issAllCached_() {
  var c = null;
  // f485: 직접 저장(rb_iss_save)한 이슈 · 피드백이 시트에 아직 안 옮겨졌으면 옮기고 캐시를 버린다 — 일일보고가 방금 넣은 이슈를 빼거나 ✓ 확인을 되돌렸다(f351 과 같은 원인)
  try { if (typeof issDbOn_ === 'function' && issDbOn_() && (sbFetch_('get', '/rest/v1/rb_tab_job?select=id&tab=eq.is&done_at=is.null&limit=1') || []).length) { cacheDrop_(RB_ISS_CACHE); if (typeof issJobDrain_ === 'function') issJobDrain_(); } } catch (eIp) { /* 캐시로 */ }
  try { c = cacheGet_(RB_ISS_CACHE); } catch (e) { c = null; }
  if (c) return c;
  var L = issAll_().map(issPub_);
  try { cachePut_(RB_ISS_CACHE, L, 1800); } catch (e2) { /* 넘어간다 */ }
  return L;
}
function issDrop_() { try { cacheDrop_(RB_ISS_CACHE); CacheService.getScriptCache().put('iss:ver', String(Date.now()), 21600); } catch (e) { /* 넘어간다 */ } }      // iss:ver = 이슈가 바뀐 때(보고서 피드백 맞추기가 안 바뀌었으면 바로 답하게)
function issPub_(x) { var o = {}; Object.keys(x).forEach(function (k) { if (k !== 'row') o[k] = x[k]; }); return o; }

/** 화면: 한 건의 이슈 목록(ref) — refPrefix 로 끝이 '|'면 그 프로젝트 전체(업체별 포함) */
function apiIssueList(ref) {
  ref = str_(ref);
  var all = issAllCached_();
  return all.filter(function (x) { return ref.slice(-1) === '|' ? x.ref.indexOf(ref) === 0 : x.ref === ref; });
}

/** 화면: 이슈 등록 */
function apiIssueAdd(kind, ref, name, vendor, text) { if (typeof issDbOn_ === 'function' && issDbOn_()) { requireEditor_(); var rD = issDbRpc_('add', { kind: kind, ref: ref, name: name, vendor: vendor, text: text }); issDbDone_(); return rD; } return tabVirtual_('is', function () { return apiIssueAdd0_(kind, ref, name, vendor, text); }); }      // 이슈 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiIssueAdd0_(kind, ref, name, vendor, text) {
  requireEditor_();
  text = str_(text).slice(0, 1000); ref = str_(ref);
  if (!text) throw new Error('이슈 내용을 적어 주세요.');
  if (!/^(po|s|bom):/.test(ref)) throw new Error('이슈를 달 건을 찾을 수 없습니다.');
  var sh = issTab_(), lock = tvLock_(); waitLock_(lock);
  try {
    var id = 'I' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    var at = sh.getLastRow() + 1; ensureRows_(sh, at);
    sh.getRange(at, 1, 1, RB_ISS_HEAD.length).setValues([[id, kind === '발주' ? '발주' : kind === 'BOM' ? 'BOM' : '샘플', ref, str_(name).slice(0, 200), str_(vendor).slice(0, 100), text, issNow_(), issWho_(), '열림', '', '', '']]);
  } finally { lock.releaseLock(); issDrop_(); dailyDirty_(); }
  return apiIssueList(ref);
}

/**
 * 화면(일일보고 · 상세): 피드백 쓰기 → 확인. 자동 이슈(id 'auto:…')는 처음이면 한 줄을 만들어 확인으로 남긴다.
 * meta: 자동 이슈일 때 { kind, ref, name, vendor, text }. fb 가 빈칸이면 '확인'만.
 */
function apiIssueFeedback(id, fb, meta) { if (typeof issDbOn_ === 'function' && issDbOn_()) { requireEditor_(); var rD = issDbRpc_('feedback', { id: id, fb: fb, meta: meta || {} }); issDbDone_(); return rD; } return tabVirtual_('is', function () { return apiIssueFeedback0_(id, fb, meta); }); }      // 이슈 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiIssueFeedback0_(id, fb, meta) {
  requireEditor_();
  id = str_(id); fb = str_(fb).slice(0, 1000); meta = meta || {};
  if (!id) throw new Error('이슈를 찾을 수 없습니다.');
  if (!fb.trim()) throw new Error('피드백을 적어야 확인할 수 있습니다.');
  var sh = issTab_(), lock = tvLock_(); waitLock_(lock);
  try {
    var hit = issAll_().filter(function (x) { return x.id === id; })[0], now = issNow_(), who = issWho_();
    if (hit) {
      sh.getRange(hit.row, 9, 1, 4).setValues([['확인', fb || hit.fb, who, now]]);
    } else {
      if (id.indexOf('auto:') !== 0) throw new Error('이슈를 찾을 수 없습니다(지워졌을 수 있음). 새로고침해 주세요.');
      var at = sh.getLastRow() + 1; ensureRows_(sh, at);
      sh.getRange(at, 1, 1, RB_ISS_HEAD.length).setValues([[id, meta.kind === '발주' ? '발주' : '샘플', str_(meta.ref), str_(meta.name).slice(0, 200), str_(meta.vendor).slice(0, 100), str_(meta.text).slice(0, 1000), now, '자동', '확인', fb, who, now]]);
    }
  } finally { lock.releaseLock(); issDrop_(); dailyDirty_(); }
  return { ok: true, id: id, fbBy: issWho_(), fbAt: issNow_() };
}

/** 화면(상세): 확인 취소 → 다시 열림 · 등록한 이슈 지우기 */
function apiIssueReopen(id) { if (typeof issDbOn_ === 'function' && issDbOn_()) { requireEditor_(); var rD = issDbRpc_('reopen', { id: id }); issDbDone_(); return rD; } return tabVirtual_('is', function () { return apiIssueReopen0_(id); }); }      // 이슈 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiIssueReopen0_(id) {
  requireEditor_();
  var sh = issTab_(), lock = tvLock_(); waitLock_(lock);
  try {
    var hit = issAll_().filter(function (x) { return x.id === str_(id); })[0];
    if (!hit) throw new Error('이슈를 찾을 수 없습니다.');
    sh.getRange(hit.row, 9).setValue('열림');
  } finally { lock.releaseLock(); issDrop_(); dailyDirty_(); }
  return { ok: true };
}
/** 화면(상세): 등록한 이슈 내용 고치기 — 피드백(확인) 전만 */
function apiIssueEdit(id, text) { if (typeof issDbOn_ === 'function' && issDbOn_()) { requireEditor_(); var rD = issDbRpc_('edit', { id: id, text: text }); issDbDone_(); return rD; } return tabVirtual_('is', function () { return apiIssueEdit0_(id, text); }); }      // 이슈 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiIssueEdit0_(id, text) {
  requireEditor_();
  text = str_(text).slice(0, 1000); if (!text) throw new Error('이슈 내용을 적어 주세요.');
  var sh = issTab_(), lock = tvLock_(); waitLock_(lock);
  try {
    var hit = issAll_().filter(function (x) { return x.id === str_(id); })[0];
    if (!hit) throw new Error('이슈를 찾을 수 없습니다.');
    if (hit.st === '확인') throw new Error('피드백까지 받은 이슈는 고칠 수 없습니다 — [다시 열기] 뒤에 고쳐 주세요.');
    sh.getRange(hit.row, 6).setValue(text);
  } finally { lock.releaseLock(); issDrop_(); dailyDirty_(); }
  return { ok: true };
}
function apiIssueDelete(id) { if (typeof issDbOn_ === 'function' && issDbOn_()) { requireEditor_(); var rD = issDbRpc_('delete', { id: id }); issDbDone_(); return rD; } return tabVirtual_('is', function () { return apiIssueDelete0_(id); }); }      // 이슈 가상 저장(TabShim.js · 꺼져 있으면 그대로)
function apiIssueDelete0_(id) {
  requireEditor_();
  var sh = issTab_(), lock = tvLock_(); waitLock_(lock);
  try {
    var hit = issAll_().filter(function (x) { return x.id === str_(id); })[0];
    if (!hit) throw new Error('이슈를 찾을 수 없습니다.');
    if (hit.st === '확인') throw new Error('피드백까지 받은 이슈는 지울 수 없습니다.');
    sh.deleteRow(hit.row);
  } finally { lock.releaseLock(); issDrop_(); dailyDirty_(); }
  return { ok: true };
}

/** f318 화면: 이슈 전부(같은 품목 이슈 이력 — Supabase 직접 읽기가 안 될 때) */
function apiIssueAll() { return issAllCached_(); }
/** 화면(목록): 열린 이슈 — 대상키별 [{ text, at, by, vendor }] (목록 품목명 옆 '이슈 N' 표시) */
function apiIssueOpen() {
  var out = {};
  // 화면이 건을 열면 이 목록으로 이슈 칸을 먼저 그린다(그 건 전체 목록이 오기 전) — 고치기 · 확인에 쓰는 id · 상태도 같이
  issAllCached_().forEach(function (x) { if (x.st === '확인') return; (out[x.ref] = out[x.ref] || []).push(x); });
  return out;
}
