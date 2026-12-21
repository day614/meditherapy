/**
 * ============================================================
 * 개인용: 회사판 'Supabase 먼저 저장 · 장부 먼저' 파일들을 뺀 자리(2026-11-03 · f164p1)
 * ------------------------------------------------------------
 * 회사판에는 BomShim.js · LinesShim.js · SampleShim.js · CloseShim.js · TabShim.js · PodbLater.js · Supabase.js · SupabaseAll.js 가 있어
 * BOM · 지급 줄 · 샘플 · 마감 · 이슈/품질/품목 링크 · 발주 DB 저장을 Supabase(또는 칸 쓰기 장부)에 먼저 적고 1분 작업이 시트에 맞췄다.
 * 개인용에는 Supabase 가 없다. 저장 코드가 부르는 자리(갈고리)는 회사판과 같게 두고, 여기서 '늘 꺼짐'으로만 답한다 —
 * 회사판에서 그 기능이 꺼져 있을 때와 같은 길(시트에 바로 쓰기)로 간다.
 * 회사판을 다시 가져올 때: 위 파일들은 가져오지 않고, 새 갈고리가 생겼으면 여기에 '꺼짐' 답을 더한다.
 * ============================================================
 */

/* ---------- 가상 저장 상태(늘 없음) ---------- */
var RB_BV = null;            // BOM
var RB_LV = null;            // 지급 줄
var RB_SV = null;            // 샘플
var RB_CV = null;            // 마감
var RB_TVX = null;           // 이슈 · 품질 · 품목 링크
var RB_LOCK_OBJ = null;      // waitLock_ 이 잡은 잠금 — 지금 쥐고 있는지 볼 때(회사판 BomShim.js 에 있던 것 · 개인용도 같이 쓴다)
var RB_REP_BUSY = false;
var RB_PD_LAST = '';
var RB_PD_MEMO = null;

/* ---------- 저장 단계별 시간(저장 응답 timing.st) — 회사판 BomShim.js 와 같다 ---------- */
var RB_STEP = {};
function stepAdd_(k, t0) { try { RB_STEP[k] = (RB_STEP[k] || 0) + (Date.now() - t0); } catch (e) { /* 넘어간다 */ } }

/* ---------- BOM ---------- */
function bomSbFirstOn_() { return false; }
function bomSbDirty_(why) { /* 개인용: Supabase 없음 */ }
function bomRepEnsure_() { /* 맞출 일 없음 */ }
/** BOM 탭 그대로 */
function bomRealSheet_() {
  var ss = bomSS_(), sh = ss.getSheetByName(RB_BOM_TAB) || ss.getSheetByName(RB_BOM_V2_TAB);
  if (!sh) throw new Error('BOM 시트에 BOM 탭이 없습니다.');
  return sh;
}
/** 꺼짐: 예전 그대로 fn() */
function bomVirtual_(fn, need) { return fn(); }
/** 화면 함수 껍데기 — 단계별 시간만 붙인다(회사판과 같다) */
function bomVirtualApi_(fn) {
  var t0 = Date.now(); RB_STEP = {};
  try {
    var r = fn();
    try { if (r && typeof r === 'object') { r.timing = r.timing || {}; RB_STEP['서버전체'] = Date.now() - t0; r.timing.st = RB_STEP; } } catch (eT) { /* 넘어간다 */ }
    return r;
  } finally { RB_BV = null; }
}
function bomVirtualCommit_(bv) { return { msg: '꺼짐' }; }
function bomShimRows_(code) { return []; }
/** 이력 대기열 없음 — 늘 시트에 바로 쓴다 */
function bomLogPend_(rows) { return false; }
function bomLogTab_(ss) { return ss.getSheetByName(RB_BOM_LOG); }

/* ---------- 지급 줄 ---------- */
function linesSheetHook_() { return null; }
function linesVirtualBegin_(opt) { return null; }
function linesVirtualCommit_(lv) { return null; }
function linesRealWrote_(writes) { /* 사본 없음 */ }
function linesRealWroteAll_(why) { /* 사본 없음 */ }
function lnRowSheet_(real) { return real; }
function apRebuildLater_() { return apRebuildSoon_(); }

/* ---------- 샘플 ---------- */
function sampleVirtual_(fn) { return fn(); }
function sampleLock_() { return LockService.getScriptLock(); }
function sampleSheetHook_() { return null; }
function sampleRepEnsure_() { /* 맞출 일 없음 */ }
function sampleRealWroteAll_(sh, why) { /* 사본 없음 */ }

/* ---------- 마감 ---------- */
function closeVirtual_(fn) { return fn(); }
function closeLock_() { return LockService.getScriptLock(); }
function closeInTx_() { return false; }
function closeSheetHook_() { return null; }
function closeRealWroteAll_(sh, why) { /* 사본 없음 */ }

/* ---------- 이슈 · 품질 · 품목 링크 ---------- */
function tabVirtual_(k, fn) { return fn(); }
function tabVirtualHeld_(k, fn) { return fn(); }      // f494p: 진행 기록 끝맺기(회사판 TabShim) — 개인용은 시트에 바로
function tvLock_() { return LockService.getScriptLock(); }
function tvHook_(name) { return null; }
function tvSheetHook_(name) { return null; }
function tvTabOf_(name) { return ''; }
function tvRealWroteAll_(k, sh, why) { /* 사본 없음 */ }

/* ---------- 발주 DB 칸 쓰기 장부(회사판 PodbLater.js) — 늘 꺼짐 · 시트에 바로 ---------- */
function podbLaterOn_() { return false; }
function podbDefer_(cells, why) { return false; }
function podbBulkApprovalNo_(list) { return null; }
function podbSheetHook_() { return null; }

/* ---------- f210p: 회사판 f165~f210 에 생긴 갈고리 — 개인용은 늘 꺼짐 ---------- */
/** 재고시트 입고예정 비교(외부 시트) 없음 — 화면 묶음 읽기가 불러도 빈 값 */
function apiStockPlan(force) { return { plan: {}, notes: [], off: true }; }
/** Supabase 직접 읽기 없음 — 토큰을 주지 않으면 화면은 서버로만 읽는다 */
function apiSbToken() { return null; }
