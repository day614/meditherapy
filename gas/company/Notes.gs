/**
 * ============================================================
 * 내 메모장 (2026-11-10 담당자) — 로그인 계정마다 따로 · 노션 같은 블록 편집(화면 PageHtml '내 메모장')
 * ------------------------------------------------------------
 *  · 숨김 탭 _실행판_메모장 에 계정마다 한 줄: 계정 · 최종수정 · 판 · 글자수 · 내용(JSON, 4만5천 자씩 나눠 여러 칸).
 *  · 서버는 지금 로그인한 계정(Session.getActiveUser) 줄만 읽고 쓴다 — 화면이 다른 계정을 고를 길이 없다.
 *  · 판(ver): 저장마다 +1. 화면이 받은 판과 다르면(다른 창 · 다른 기기에서 저장) 덮지 않고 conflict 로 알린다.
 *  · 다른 저장(BOM · 발주)과 잠금을 오래 다투지 않게 짧게만(10초) 기다린다 — 못 잡으면 화면이 몇 초 뒤 다시 보낸다.
 * ============================================================
 */
var RB_NOTE_TAB = '_실행판_메모장';
var RB_NOTE_HEAD = ['계정', '최종수정', '판', '글자수', '내용1', '내용2', '내용3', '내용4', '내용5', '내용6', '내용7', '내용8'];
var RB_NOTE_CHUNK = 45000;

function noteMe_() {
  var me = str_(me_()).toLowerCase();
  if (!me) throw new Error('로그인한 구글 계정을 알 수 없어 메모장을 쓸 수 없습니다 — 회사 계정으로 로그인한 화면에서 열어 주세요.');
  return me;
}
function noteRowOf_(sh, me) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  var v = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < v.length; i++) if (str_(v[i][0]).toLowerCase() === me) return i + 2;
  return 0;
}
function noteRead_(sh, r) {
  var v = sh.getRange(r, 1, 1, RB_NOTE_HEAD.length).getValues()[0];
  var js = v.slice(4).map(function (x) { return x == null ? '' : String(x); }).join('');
  var doc = null;
  if (js) { try { doc = JSON.parse(js); } catch (e) { doc = null; } }
  return { doc: doc, ver: Number(v[2]) || 0, at: v[1] instanceof Date ? v[1].toISOString() : str_(v[1]) };
}

function noteCk_(me) { return 'note:' + me; }
/** 화면: 내 메모장 받기 — 캐시(6시간 · 저장할 때 같이 바꿈)에 있으면 시트를 열지 않는다(2026-11-10 담당자: 불러오기 느림) */
function apiNoteGet() {
  var me = noteMe_();
  if (noteDbOn_()) { var d0 = noteDbRow_(me); d0.me = me; d0.db = 1; return d0; }      // Supabase(1단계 뒤)
  var hit = cacheGet_(noteCk_(me));
  if (hit && hit.ver != null) { hit.me = me; hit.c = 1; return hit; }
  var sh = tab_(RB_NOTE_TAB, RB_NOTE_HEAD), r = noteRowOf_(sh, me);
  var o = r ? noteRead_(sh, r) : { doc: null, ver: 0, at: '' };
  cachePut_(noteCk_(me), o, 21600);
  o.me = me;
  return o;
}

/** 화면: 내 메모장 저장. baseVer = 화면이 받은 판. force = 다른 곳에서 바뀌었어도 이 내용으로 덮기 */
function apiNoteSave(doc, baseVer, force) {
  var me = noteMe_();
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.pages)) throw new Error('메모장 내용 모양이 올바르지 않습니다.');
  if (noteDbOn_()) {                                    // Supabase(1단계 뒤) — 화면 직접 저장과 같은 판 규칙
    var cur0 = noteDbRow_(me);
    if (!force && cur0.ver && Number(baseVer || 0) !== cur0.ver) return { conflict: 1, doc: cur0.doc, ver: cur0.ver, at: cur0.at };
    var v1 = cur0.ver + 1, at1 = new Date().toISOString();
    sbFetch_('post', '/rest/v1/rb_note?on_conflict=email', [{ email: me, doc: doc, ver: v1, at: at1 }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    return { ver: v1, at: at1, db: 1 };
  }
  var js = JSON.stringify(doc);
  if (js.length > RB_NOTE_CHUNK * (RB_NOTE_HEAD.length - 4)) throw new Error('메모장이 너무 깁니다(' + Math.round(js.length / 1000) + '천 자) — 다 쓴 페이지를 지워 주세요.');
  var lock = pdLock_();
  if (!lock.tryLock(10000)) throw new Error('다른 저장이 몰려 잠시 기다리는 중 — 몇 초 뒤 다시 저장합니다'); lockWhoMark_('apiNoteSave');
  try {
    var sh = tab_(RB_NOTE_TAB, RB_NOTE_HEAD), r = noteRowOf_(sh, me), now = new Date();
    var cur = r ? noteRead_(sh, r) : { doc: null, ver: 0, at: '' };
    if (!force && r && Number(baseVer || 0) !== cur.ver) return { conflict: 1, doc: cur.doc, ver: cur.ver, at: cur.at };
    var ver = cur.ver + 1, parts = [];
    for (var i = 0; i < RB_NOTE_HEAD.length - 4; i++) parts.push(js.slice(i * RB_NOTE_CHUNK, (i + 1) * RB_NOTE_CHUNK));
    if (!r) { r = sh.getLastRow() + 1; if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1); }
    var rg = sh.getRange(r, 1, 1, RB_NOTE_HEAD.length);
    rg.setNumberFormat('@');
    rg.setValues([[me, now.toISOString(), String(ver), String(js.length)].concat(parts)]);
    SpreadsheetApp.flush();
    cachePut_(noteCk_(me), { doc: doc, ver: ver, at: now.toISOString() }, 21600);
    return { ver: ver, at: now.toISOString() };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Supabase 직접(2026-11-10 담당자 · 속도 B 1단계) ----------
 * 기반 SQL(m002_rb_core) 뒤 1분 작업이 자체 시험(noteDbSelfTest_) — 통과하면 시트 메모를 Supabase rb_note 로 옮기고 rb.noteDb = ok.
 * 그 뒤로 화면은 apiNoteSession 으로 받은 세션 표로 Supabase 함수(rb_note_get · rb_note_save)를 직접 부른다(서버 왕복 없음).
 * 서버 길(apiNoteGet · apiNoteSave)도 같은 rb_note 를 쓴다 — 화면이 직접 못 부를 때(연결 · 차단) 대신 쓰는 길이라 내용이 갈라지지 않는다.
 */
function noteDbOn_() { return /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.noteDb'))); }
function noteDbRow_(me) {
  var L = sbFetch_('get', '/rest/v1/rb_note?select=doc,ver,at&email=eq.' + encodeURIComponent(me)) || [];
  return L[0] ? { doc: L[0].doc || null, ver: Number(L[0].ver) || 0, at: str_(L[0].at) } : { doc: null, ver: 0, at: '' };
}
function noteSheetToDb_() {
  var sh = sheet_(RB_NOTE_TAB); if (!sh || sh.getLastRow() < 2) return 0;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, RB_NOTE_HEAD.length).getValues(), rows = [];
  v.forEach(function (r) {
    var me = str_(r[0]).toLowerCase(); if (!me) return;
    var js = r.slice(4).map(function (x) { return x == null ? '' : String(x); }).join(''), doc = null;
    try { doc = JSON.parse(js); } catch (e) { doc = null; }
    if (doc) rows.push({ email: me, doc: doc, ver: Number(r[2]) || 1, at: str_(r[1]) || new Date().toISOString() });
  });
  if (rows.length) sbFetch_('post', '/rest/v1/rb_note?on_conflict=email', rows, { Prefer: 'resolution=ignore-duplicates,return=minimal' });     // 이미 있는 계정은 그대로
  return rows.length;
}
function noteDbSelfTest_() {
  var P = PropertiesService.getScriptProperties();
  if (noteDbOn_() || !sbKey_()) return;
  if (str_(P.getProperty('rb.sbMig')).split(',').indexOf('m002_rb_core') < 0) { P.setProperty('rb.noteDb', '기반 SQL 아직(' + (str_(P.getProperty('rb.sbMigErr')).slice(0, 200) || '1분 작업 대기') + ')'); return; }
  var c = CacheService.getScriptCache(); if (c.get('sb:noteTest')) return; c.put('sb:noteTest', '1', 240);      // 실패하면 4분 뒤 다시
  var T = 'selftest@rb.local';
  try {
    var t = sbSessionNew_(T);
    var g = sbRpcAnon_('rb_note_get', { p_token: t.token });
    if (!g || g.me !== T) throw new Error('읽기 결과가 다름: ' + JSON.stringify(g).slice(0, 120));
    var sv = sbRpcAnon_('rb_note_save', { p_token: t.token, p_doc: { pages: [{ id: 'x', title: 't', blocks: [] }] }, p_base: g.ver, p_force: false });
    if (!sv || !sv.ver) throw new Error('저장 결과가 다름: ' + JSON.stringify(sv).slice(0, 120));
    var cf = sbRpcAnon_('rb_note_save', { p_token: t.token, p_doc: { pages: [] }, p_base: 0, p_force: false });
    if (!cf || !cf.conflict) throw new Error('판 확인(충돌)이 안 됨');
    var bad = null; try { sbRpcAnon_('rb_note_get', { p_token: 'not-a-session' }); } catch (eB) { bad = eB; }
    if (!bad) throw new Error('없는 세션이 통과함');
    var k = sbAnon_(), rr = rbUf_(sbUrl_() + '/rest/v1/rb_note?select=email', { headers: { apikey: k, Authorization: 'Bearer ' + k }, muteHttpExceptions: true });
    if (rr.getResponseCode() === 200 && (JSON.parse(rr.getContentText() || '[]') || []).length) throw new Error('공개 키로 메모 표가 읽힘(RLS 확인)');
    var rs = rbUf_(sbUrl_() + '/rest/v1/rb_session?select=email', { headers: { apikey: k, Authorization: 'Bearer ' + k }, muteHttpExceptions: true });
    if (rs.getResponseCode() === 200 && (JSON.parse(rs.getContentText() || '[]') || []).length) throw new Error('공개 키로 세션 표가 읽힘(RLS 확인)');
    sbFetch_('delete', '/rest/v1/rb_note?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    sbFetch_('delete', '/rest/v1/rb_session?email=eq.' + encodeURIComponent(T), undefined, { Prefer: 'return=minimal' });
    var n = noteSheetToDb_();
    P.setProperty('rb.noteDb', 'ok ' + new Date().toISOString() + ' · 시트 메모 옮김 ' + n + '명');
  } catch (e) {
    P.setProperty('rb.noteDb', '실패 ' + new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 300));
  }
}
/** 화면: Supabase 직접 부르기 세션(12시간). 아직 기반이 안 됐으면 direct 0 — 화면은 서버 길로 */
function apiNoteSession() {
  var me = noteMe_();
  if (!noteDbOn_()) return { direct: 0, why: str_(PropertiesService.getScriptProperties().getProperty('rb.noteDb')).slice(0, 120) };
  var anon = sbAnon_(); if (!anon) return { direct: 0, why: '공개 키 없음' };
  var t = sbSessionNew_(me);
  var iss = 0; try { iss = typeof issDbOn_ === 'function' && issDbOn_() ? 1 : 0; } catch (eI) { iss = 0; }      // f318: 이슈 저장도 직접
  var ql = 0; try { ql = typeof qualDbOn_ === 'function' && qualDbOn_() ? 1 : 0; } catch (eQ) { ql = 0; }      // f322: 품질 기록 저장도 직접
  var lk = 0; try { lk = typeof linkDbOn_ === 'function' && linkDbOn_() ? 1 : 0; } catch (eL) { lk = 0; }      // f323: 품목 링크 저장도 직접
  var it = 0; try { it = typeof itemDbOn_ === 'function' && itemDbOn_() ? 1 : 0; } catch (eT) { it = 0; }      // f325: 품목 정보 저장도 직접
  var cl = 0; try { cl = typeof closeDbOn_ === 'function' && closeDbOn_() ? 1 : 0; } catch (eCl) { cl = 0; }      // f329: 마감 저장도 직접
  var sm = 0; try { sm = typeof smEditOn_ === 'function' && smEditOn_() ? 1 : 0; } catch (eSm) { sm = 0; }      // f332: 샘플 줄 고치기도 직접
  var ln = 0; try { ln = typeof lnSaveOn_ === 'function' && lnSaveOn_() ? 1 : 0; } catch (eLn) { ln = 0; }      // f335: 지급 줄 저장도 직접
  var od = 0; try { od = typeof odDbOn_ === 'function' && odDbOn_() ? 1 : 0; } catch (eOd) { od = 0; }      // f336: 발주 수정(글자 칸)도 직접
  var pj = 0; try { pj = typeof pjDbOn_ === 'function' && pjDbOn_() ? 1 : 0; } catch (ePj) { pj = 0; }      // f338: 진행 기록도 직접
  var li = 0; try { li = typeof lnInbOn_ === 'function' && lnInbOn_() ? 1 : 0; } catch (eLi) { li = 0; }      // f337: 입고 추가도 직접
  var bom = 0; try { bom = typeof bomDbOn_ === 'function' && bomDbOn_() ? 1 : 0; } catch (eBo) { bom = 0; }      // f355: BOM 차수 변경 저장도 직접(rb.bomDb ok · 켜짐 표시)
  var pds = 0; try { pds = typeof pdDirectMig_ === 'function' && pdDirectMig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.pdDirectTest'))) ? 1 : 0; } catch (ePds) { pds = 0; }      // f491: 진행상태 · 품의 취소 직접(켜짐은 SQL 이 pdConf 로 다시 봄)
  var cf = 0; try { cf = typeof cfDailyMig_ === 'function' && cfDailyMig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.cfDirectTest'))) ? 1 : 0; } catch (eCf) { cf = 0; }      // f497: 일일보고 · BOM 설정 직접(켜짐은 SQL 이 dlyConf · bomGate 로 다시 봄)
  var pgs = 0; try { pgs = typeof pgDirectMig_ === 'function' && pgDirectMig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.pgDirectTest'))) ? 1 : 0; } catch (ePgs) { pgs = 0; }      // f493: 진행 기록(체크 · 메모 · 변경 여부 · 날짜) 직접(켜짐은 SQL 이 pgConf 로 다시 봄)
  var ods = 0; try { ods = typeof odDirectMig_ === 'function' && odDirectMig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.odDirectTest'))) ? 1 : 0; } catch (eOds) { ods = 0; }      // f497: 발주 수정 · 통화 · 표시 단추 · 여러 건 숨기기/담당자/날짜/단계 직접(켜짐은 SQL 이 odConf · pgConf 로 다시 봄)
  var sm2 = 0; try { sm2 = typeof sm2On_ === 'function' && sm2On_() ? 1 : 0; } catch (eSm2) { sm2 = 0; }      // f497: 샘플 저장(진행 메모 · 완료 · 상태 · 프로젝트 …) 직접 2(켜짐은 SQL 이 pgConf · sm2Conf 로 다시 봄)
  var bp = function (k) { try { return typeof bomPathOn_ === 'function' && bomPathOn_(k) ? 1 : 0; } catch (eBp) { return 0; } };      // f359: BOM 길마다(N차만 정정 · 되돌리기 · 새 품목코드)
  var pos = 0; try { pos = typeof poDirectMig_ === 'function' && poDirectMig_() && /^ok/.test(str_(PropertiesService.getScriptProperties().getProperty('rb.poDirectTest'))) ? 1 : 0; } catch (ePos) { pos = 0; }      // f497: 발주 등록 · 품목코드 등록 · 업체 추가 · 기안 원복 · 상신 대기/완료 직접(켜짐은 SQL 이 poConf 로 다시 봄)
  var mi = 0; try { mi = typeof matDbOn_ === 'function' && matDbOn_() ? 1 : 0; } catch (eMi) { mi = 0; }      // BOM 자재 입고(SQL m140 · 켜짐은 SQL 이 miConf 로 다시 봄)
  var qc = 0; try { qc = typeof qcDbOn_ === 'function' && qcDbOn_() ? 1 : 0; } catch (eQc) { qc = 0; }      // 작업자 B: 견적 변환 시트 저장 · 이력 직접(켜짐은 SQL 이 qcConf 로 다시 봄)
  var md = { cr: 0, nt: 0 }; try { if (typeof mdSessFlags_ === 'function') md = mdSessFlags_(); } catch (eMd) { md = { cr: 0, nt: 0 }; }      // md(f614): 잔량 마감(cr) · 공지(nt) 직접
  var mgd = { itd: 0, wr: 0, bi: 0 }; try { if (typeof mgdDbOn_ === 'function') ['itd', 'wr', 'bi'].forEach(function (k) { mgd[k] = mgdDbOn_(k) ? 1 : 0; }); } catch (eMg) { /* 꺼짐 */ }      // 작업자 D: 품목 삭제(itd) · 회신 받음(wr) · 항목 일괄 처리(bi) 직접(켜짐은 SQL 이 mgdConf 로 다시 봄)
  return { direct: 1, url: sbUrl_(), anon: anon, token: t.token, exp: t.exp, me: me, md: md, mgd: mgd, mi: mi, qc: qc, pds: pds, pgs: pgs, pos: pos, ods: ods, sm2: sm2, cf: cf, iss: iss, ql: ql, lk: lk, it: it, cl: cl, sm: sm, ln: ln, od: od, li: li, pj: pj, bom: bom, bomfx: bp('fx'), bomun: bp('un'), bomnv: bp('nv'), bomfm: bp('fm'), bomord: bp('ord'), bomck: bp('ck'), bomcs: bp('cs'), bomcm: bp('cm'), bomhf: bp('hf') };
}
