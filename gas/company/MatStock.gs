/* ---------- f742 부자재 재고현황 (2026-12-14 담당자) ----------
 * 제조사가 보내는 재고파일(턴키 · 사급 자재 · 보관처 · 기준일)을 올리면, 제조사 품목코드(ERP 코드)를 실행판 품목코드에 물려 표로 보여 준다.
 * 시트 탭 두 개(구글시트에만 — Supabase 에 올리지 않는다):
 *  · '_실행판_부자재재고'  — 지금 재고. 같은 제조사 · 같은 보관처 파일을 다시 올리면 그 묶음 줄을 통째로 바꾼다.
 *  · '_실행판_자재코드매칭' — 제조사 · 제조사코드 → 실행판 품목코드(매칭 DB). 다음 파일부터 자동으로 물린다.
 * 화면(PageHtml mst*)이 엑셀을 읽고 · 매칭을 고르고 · 저장할 때 줄을 보낸다. 단가가 파일에 없으면 화면이 BOM/품목 DB 단가로 보여 준다(저장 값은 파일 그대로). */
var RB_MST = {
  TAB: '_실행판_부자재재고',
  HEAD: ['제조사', '보관처', '기준일', '제조사코드', '품목코드', '품목명', '수량', '턴키/사급', '매입처', '단가', '입고일', '생산계획', '올린 사람', '올린 때', '제조사 품목명'],
  MAP: '_실행판_자재코드매칭',
  MHEAD: ['제조사', '제조사코드', '품목코드', '제조사 품목명', '등록한 사람', '등록한 때'],
  CK: 'rb:mst2'
};
function mstTab_(name, head, widths) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#d9ead3');
  sh.setFrozenRows(1);
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), 2), head.length).setNumberFormat('@');
  (widths || []).forEach(function (w, i) { if (w) sh.setColumnWidth(i + 1, w); });
  try { sh.hideSheet(); } catch (e) { /* 보이는 채로 */ }
  return sh;
}
function mstSheet_() { var sh = mstTab_(RB_MST.TAB, RB_MST.HEAD, [110, 260, 90, 130, 110, 320]); mstMig_(sh); return sh; }
/** f743: 실행판 품목명(품목 DB) — 품목명 칸(F)은 실행판 이름, 제조사 품목명은 O 칸(시트에만) */
function mstINames_() { var m = {}; try { readItems_().forEach(function (o) { m[o.code] = o.name; }); } catch (e) { /* 품목 DB 못 읽으면 빈칸 */ } return m; }
function mstIName_(nm, code) {
  code = String(code || '').toUpperCase().replace(/\s/g, ''); if (!code) return '';
  if (code.indexOf('+') > -1) return code.split('+').filter(String).map(function (c) { return String(nm[c] || c); }).join(' + ');      // f766: 묶음(제조사 코드 하나 = 우리 코드 여럿)
  return String(nm[code] || '');
}
/** f742 탭(14칸 · F = 제조사 품목명) → 15칸: F 를 O 로 옮기고 F 는 실행판 품목명 */
function mstMig_(sh) {
  var L = RB_MST.HEAD.length;
  if (sh.getMaxColumns() < L) sh.insertColumnsAfter(sh.getMaxColumns(), L - sh.getMaxColumns());
  if (String(sh.getRange(1, L).getValue()) === RB_MST.HEAD[L - 1]) return;
  var n = sh.getLastRow() - 1;
  if (n > 0) {
    var v = sh.getRange(2, 1, n, 6).getDisplayValues(), nm = mstINames_();
    sh.getRange(2, L, n, 1).setNumberFormat('@').setValues(v.map(function (r) { return [r[5]]; }));
    sh.getRange(2, 6, n, 1).setNumberFormat('@').setValues(v.map(function (r) { return [mstIName_(nm, r[4])]; }));
  }
  sh.getRange(1, 1, 1, L).setValues([RB_MST.HEAD]).setFontWeight('bold').setBackground('#f1f3f4');
}
function mstMapSheet_() { return mstTab_(RB_MST.MAP, RB_MST.MHEAD, [110, 140, 110, 320]); }
function mstK_(s) { return String(s == null ? '' : s).replace(/\(주\)|㈜|주식회사|\s/g, '').toUpperCase(); }
function mstNum_(v) { if (v === '' || v == null) return ''; var n = Number(String(v).replace(/[, ]/g, '')); return isNaN(n) ? '' : n; }
function mstRead_() {
  var sh = mstSheet_(), n = sh.getLastRow() - 1, L = RB_MST.HEAD.length;
  var rows = n < 1 ? [] : sh.getRange(2, 1, n, L).getDisplayValues().map(function (r, i) {
    return { mk: r[0], loc: r[1], base: r[2], mc: r[3], code: String(r[4] || '').toUpperCase().replace(/\s/g, ''), name: r[5], mname: r[14], qty: mstNum_(r[6]),
      buy: r[7], vendor: r[8], price: mstNum_(r[9]), inAt: r[10], plan: r[11], by: r[12], at: r[13], row: i + 2 };
  }).filter(function (o) { return o.mk && (o.mc || o.mname || o.name); });
  var ms = mstMapSheet_(), m = ms.getLastRow() - 1;
  var maps = m < 1 ? [] : ms.getRange(2, 1, m, RB_MST.MHEAD.length).getDisplayValues().map(function (r, i) {
    return { mk: r[0], mc: r[1], code: String(r[2] || '').toUpperCase().replace(/\s/g, ''), name: r[3], by: r[4], at: r[5], row: i + 2 };
  }).filter(function (o) { return o.mk && o.mc; });
  return { rows: rows, maps: maps };
}
function mstOut_(d) {
  // f743 · f744: 품목명 칸은 실행판 이름 · 제조사 품목명은 작게 보이게 화면에 보냄(브라우저 기억에는 안 남김) · 매칭 DB 의 이름은 안 보냄
  var strip = function (o, keepM) { var x = {}; Object.keys(o).forEach(function (k) { if (k !== 'row' && k !== 'mname' && k !== 'name') x[k] = o[k]; }); if (o.mname !== undefined) { x.name = o.name; if (keepM) x.mname = o.mname; } return x; };
  return { rows: d.rows.map(function (o) { return strip(o, true); }), maps: d.maps ? d.maps.map(function (o) { return strip(o, false); }) : null, at: Date.now(), useSig: mstUseSig_(), db: typeof mstDbOn_ === 'function' && mstDbOn_() ? 1 : 0,
    sdb: typeof mstStkOn_ === 'function' && mstStkOn_() ? 1 : 0 };      // f749: 재고 줄 Supabase 원본(화면 직접 읽기 · 지우기)
}
/** 읽기 — 재고 줄 · 매칭 DB(10분 캐시 · 고치면 바로 새로) */
function apiGetMst(force) {
  var o = apiGetMst0_(force);
  try { o.links = mstLinks_(); o.ldb = typeof mstLnkDbOn_ === 'function' && mstLnkDbOn_() ? 1 : 0; } catch (e) { o.links = null; }      // f753: 재고에 건 발주
  try { o.disp = mstDisps_(); o.ddb = typeof mstDspDbOn_ === 'function' && mstDspDbOn_() ? 1 : 0; } catch (e) { o.disp = null; }      // f775: 폐기 이력
  return o;
}
function apiGetMst0_(force) {
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkGet_(force);      // f749: 회사판 — 줄은 Supabase 원본(제조사코드 · 제조사 품목명 · 매칭 DB 는 시트)
  var c = CacheService.getScriptCache();
  if (!force) { try { var hit = c.get(RB_MST.CK); if (hit) return JSON.parse(hit); } catch (e) { /* 다시 읽음 */ } }
  var out = mstOut_(mstRead_());
  try { c.put(RB_MST.CK, JSON.stringify(out), 600); } catch (e) { /* 너무 크면 캐시 안 함 */ }
  mstPub_(out);
  return out;
}
function mstWho_() { return { who: String(me_() || '').split('@')[0], now: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') }; }
/** 매칭 DB 넣기/바꾸기(잠금 안에서) — code 가 비면 그 매칭을 지운다 */
function mstMapPut_(ms, maps, list, W) {
  var idx = {}; maps.forEach(function (o) { idx[mstK_(o.mk) + '|' + String(o.mc).trim()] = o; });
  var add = [], dels = [];
  (list || []).forEach(function (x) {
    var mk = String(x.mk || '').trim(), mc = String(x.mc || '').trim(), code = String(x.code || '').toUpperCase().replace(/\s/g, '');
    if (!mk || !mc) return;
    var k = mstK_(mk) + '|' + mc, o = idx[k];
    if (!code) { if (o && o.row) dels.push(o.row); delete idx[k]; return; }
    if (o) {
      if (o.code === code) return;
      o.code = code; o.name = String(x.name || o.name || '');
      if (o.row) ms.getRange(o.row, 1, 1, RB_MST.MHEAD.length).setNumberFormat('@').setValues([[o.mk, o.mc, code, o.name, W.who, W.now]]);
      else o.v[2] = code;
      return;
    }
    o = idx[k] = { mk: mk, mc: mc, code: code, name: String(x.name || ''), v: [mk, mc, code, String(x.name || ''), W.who, W.now] };
    add.push(o.v);
  });
  if (add.length) { var r0 = ms.getLastRow() + 1; ms.getRange(r0, 1, add.length, RB_MST.MHEAD.length).setNumberFormat('@').setValues(add); }
  dels.sort(function (a, b) { return b - a; }).forEach(function (r) { ms.deleteRow(r); });
}
function mstDone_() {
  SpreadsheetApp.flush();
  var out = mstOut_(mstRead_());
  try { CacheService.getScriptCache().put(RB_MST.CK, JSON.stringify(out), 600); } catch (e) { try { CacheService.getScriptCache().remove(RB_MST.CK); } catch (e2) {} }
  mstPub_(out);
  return out;
}
/**
 * 재고파일 저장. p = { mk: 제조사, loc: 보관처, base: 기준일, rows: [{mc, code, mname(제조사 품목명 — 시트에만), qty, buy, vendor, price, inAt, plan}], maps: [{mc, code, name}] }
 * 같은 제조사 · 같은 보관처 줄은 지우고 새 줄로(파일이 그 보관처 재고 전체). 매칭은 maps 대로 매칭 DB 에.
 */
function apiMstUpload(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim(), loc = String(p.loc || '').trim() || '(보관처 없음)', base = String(p.base || '').trim();
  if (!mk) throw new Error('제조사를 골라 주세요.');
  var rows = (p.rows || []).filter(function (r) { return r && (String(r.mc || '').trim() || String(r.mname || '').trim() || String(r.name || '').trim() || String(r.code || '').trim()); });      // f761: 화면은 품목명을 mname 으로 보낸다(제조사 코드 칸 없는 파일)
  if (!rows.length) throw new Error('올릴 재고 줄이 없습니다.');
  if (rows.length > 3000) throw new Error('한 번에 3,000줄까지 올릴 수 있습니다.');
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkUpload_(p);      // f749: 회사판 — Supabase 먼저 → 같은 호출에서 시트
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), sh = mstSheet_(), ms = mstMapSheet_(), d = mstRead_(), L = RB_MST.HEAD.length;
    var nm = mstINames_();
    var keep = d.rows.filter(function (o) { return !(mstK_(o.mk) === mstK_(mk) && String(o.loc).trim() === loc); });
    var vals = keep.map(function (o) { return [o.mk, o.loc, o.base, o.mc, o.code, mstIName_(nm, o.code) || o.name, o.qty === '' ? '' : String(o.qty), o.buy, o.vendor, o.price === '' ? '' : String(o.price), o.inAt, o.plan, o.by, o.at, o.mname]; });
    rows.forEach(function (r) {
      var q = mstNum_(r.qty), pr = mstNum_(r.price), cd = String(r.code || '').toUpperCase().replace(/\s/g, '');
      vals.push([mk, loc, base, String(r.mc || '').trim(), cd, mstIName_(nm, cd), q === '' ? '' : String(q),
        /사급/.test(String(r.buy || '')) ? '사급' : (/턴키/.test(String(r.buy || '')) ? '턴키' : String(r.buy || '').trim()), String(r.vendor || '').trim(), pr === '' ? '' : String(pr),
        String(r.inAt || '').trim(), String(r.plan || '').trim(), W.who, W.now, String(r.mname || r.name || '').trim()]);
    });
    var n0 = sh.getLastRow() - 1;
    if (n0 > 0) sh.getRange(2, 1, n0, Math.min(sh.getMaxColumns(), L + 1)).clearContent();      // f749: 16번째 줄키(회사판 Supabase 열쇠)도 비움 — 다시 켤 때 새로 매김
    if (vals.length) {
      if (sh.getMaxRows() < vals.length + 1) sh.insertRowsAfter(sh.getMaxRows(), vals.length + 1 - sh.getMaxRows());
      sh.getRange(2, 1, vals.length, L).setNumberFormat('@').setValues(vals);
    }
    mstMapPut_(ms, d.maps, (p.maps || []).map(function (x) { return { mk: mk, mc: x.mc, code: x.code, name: x.mname || x.name }; }), W);
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 올림', after: mk + ' · ' + loc + ' · ' + rows.length + '줄' + (base ? ' · 기준 ' + base : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 이력 실패는 넘어간다 */ }
    return mstDone_();
  } finally { lock.releaseLock(); }
}
/** f764: 올리기 창 '중간 저장' — 고른 매칭만 매칭 DB(시트)에. 재고 줄은 안 건드림. p = { mk, maps: [{mc, code, name}] } */
function apiMstMapSave(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim();
  if (!mk) throw new Error('제조사를 골라 주세요.');
  var list = (p.maps || []).filter(function (x) { return x && String(x.mc || '').trim() && String(x.code || '').trim(); });
  if (!list.length) throw new Error('저장할 매칭이 없습니다.');
  if (list.length > 3000) throw new Error('한 번에 3,000개까지 저장할 수 있습니다.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), ms = mstMapSheet_(), d = mstRead_();
    mstMapPut_(ms, d.maps || [], list.map(function (x) { return { mk: mk, mc: x.mc, code: x.code, name: x.mname || x.name }; }), W);
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '자재코드 매칭 중간 저장', after: mk + ' · ' + list.length + '개', where: '부자재 재고' }], 'h'); } catch (eH) { /* 이력 실패는 넘어간다 */ }
    return mstDone_();
  } finally { lock.releaseLock(); }
}
/** 매칭 하나 고치기(재고 표에서) — 그 제조사코드의 재고 줄 품목코드도 같이 바꾼다. code 비우면 매칭 지움 */
function apiMstMap(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim(), mc = String(p.mc || '').trim(), code = String(p.code || '').toUpperCase().replace(/\s/g, '');
  if (!mk || !mc) throw new Error('제조사 · 제조사코드가 없습니다.');
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkMap_(p);      // f749
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), sh = mstSheet_(), ms = mstMapSheet_(), d = mstRead_();
    var nm = mstINames_(), mn = '';
    d.rows.forEach(function (o) { if (!mn && mstK_(o.mk) === mstK_(mk) && String(o.mc).trim() === mc) mn = o.mname; });
    mstMapPut_(ms, d.maps, [{ mk: mk, mc: mc, code: code, name: mn }], W);
    d.rows.forEach(function (o) { if (mstK_(o.mk) === mstK_(mk) && String(o.mc).trim() === mc && o.code !== code) sh.getRange(o.row, 5, 1, 2).setNumberFormat('@').setValues([[code, mstIName_(nm, code)]]); });
    return mstDone_();
  } finally { lock.releaseLock(); }
}
/** f860(담당자: 재고 기준이 12/17 인데 — 기준일 없이 올린 재고는 올린 날(12/23)로 계산돼 그 사이 입고가 어긋났다): 한 제조사 · 보관처 재고의 기준일 고치기. p = { mk, loc, base: 'yyyy-mm-dd' } */
function apiMstBase(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim(), loc = String(p.loc || '').trim(), base = String(p.base || '').trim();
  if (!mk) throw new Error('제조사가 없습니다.');
  if (base && !/^\d{4}-\d{2}-\d{2}$/.test(base)) throw new Error('기준일은 yyyy-mm-dd 로 적어 주세요.');
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkBase_(mk, loc, base);
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var sh = mstSheet_(), d = mstRead_();
    d.rows.forEach(function (o) { if (mk === '*' || (mstK_(o.mk) === mstK_(mk) && String(o.loc).trim() === loc)) sh.getRange(o.row, 3).setNumberFormat('@').setValue(base); });
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 기준일', after: mk + ' · ' + loc + ' · ' + (base || '없음'), where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
    return mstDone_();
  } finally { lock.releaseLock(); }
}
/** 한 제조사 · 보관처 재고 지우기 */
function apiMstDel(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim(), loc = String(p.loc || '').trim();
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkDel_(p);      // f749
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var sh = mstSheet_(), d = mstRead_();
    d.rows.filter(function (o) { return mstK_(o.mk) === mstK_(mk) && String(o.loc).trim() === loc; }).map(function (o) { return o.row; })
      .sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    return mstDone_();
  } finally { lock.releaseLock(); }
}

/** f816 담당자 "제조사 재고 파악 오류라 지워야 하는데 지우기 단추가 없다" — 고른 재고 줄만 지운다(폐기 기록 없이 · 묶음 지우기 apiMstDel 과 따로).
 *  p.rows = [{k, mk, loc, mc, code, qty, at}] — 회사판(Supabase 원본)은 줄키 k 로, 시트 길은 제조사 · 보관처 · 제조사코드 · 코드 · 수량 · 올린 때가 같은 줄. */
function apiMstRowDel(p) {
  requireEditor_();
  var L = (p && p.rows || []).filter(function (o) { return o && (o.k || o.mk); });
  if (!L.length) throw new Error('지울 줄을 골라 주세요.');
  if (L.length > 500) throw new Error('한 번에 500줄까지 지울 수 있습니다.');
  if (typeof mstStkOn_ === 'function' && mstStkOn_()) return mstStkRowDel_(L);
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var sh = mstSheet_(), d = mstRead_(), used = {}, del = [], miss = 0;
    var cc = function (v) { return String(v == null ? '' : v).toUpperCase().replace(/\s/g, ''); };
    L.forEach(function (o) {
      var hit = d.rows.filter(function (r) {
        return !used[r.row] && mstK_(r.mk) === mstK_(o.mk) && String(r.loc).trim() === String(o.loc || '').trim() && String(r.mc || '') === String(o.mc || '') &&
          cc(r.code) === cc(o.code) && String(mstNum_(r.qty)) === String(mstNum_(o.qty)) && String(r.at || '') === String(o.at || '');
      })[0];
      if (hit) { used[hit.row] = 1; del.push(hit); } else miss++;
    });
    if (!del.length) throw new Error('지울 줄을 시트에서 찾지 못했습니다 — 새로고침 뒤 다시 해 주세요.');
    del.map(function (r) { return r.row; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 줄 지우기(재고파일 오류)', after: del.map(function (r) { return r.mk + ' ' + (r.code || r.mc) + ' ' + r.qty; }).join(', ').slice(0, 400), where: '부자재 재고' }], 'h'); } catch (eH) { /* 이력 실패는 넘어간다 */ }
    var out = mstDone_(); out.delN = del.length; out.delMiss = miss; return out;
  } finally { lock.releaseLock(); }
}

/* ---------- f746 부자재 사용 이력 기록(2026-12-14 담당자 "사용 이력도 시트에 · 회사판은 Supabase 도") ----------
 * 차감 계산은 화면 mstUse(발주 · BOM · 재고 기준일 — 화면에 보이는 것과 같은 규칙)이 하고, 바뀌면 그 목록을 보내 이 탭에 맞춘다.
 *  · 한 줄 = 제조사 · 자재코드 · 발주건. 새로 생기면 '처음 기록', 목록에서 없어지면(발주 취소 · BOM 바뀜 · 재고파일을 새 기준일로) 지우지 않고 상태 '빠짐' + 빠진 때.
 *  · 회사판은 같은 기록을 Supabase(rb_mc_pub 'mstUse')에도. 매칭 DB · 제조사 품목명은 시트에만(Supabase 'mst' 사본에는 제조사코드 · 제조사 품목명을 뺀다). */
RB_MST.USE = '_실행판_부자재사용';
RB_MST.UHEAD = ['제조사', '자재코드', '발주 실행판ID', '발주일', '제품코드', '제품명', '차수', '발주수량', '소요량', '차감수량', '진행', '재고 기준일', '상태', '처음 기록', '마지막 맞춤', '빠진 때', '맞춘 사람'];
function mstUseSheet_() { return mstTab_(RB_MST.USE, RB_MST.UHEAD, [110, 110, 150, 90, 110, 260]); }
function mstUseRead_() {
  var sh = mstUseSheet_(), n = sh.getLastRow() - 1, L = RB_MST.UHEAD.length;
  return { sh: sh, v: n < 1 ? [] : sh.getRange(2, 1, n, L).getDisplayValues() };
}
function mstUseObj_(r) {
  return { mk: r[0], code: r[1], id: r[2], at: r[3], p: r[4], name: r[5], batch: r[6], qty: mstNum_(r[7]), per: mstNum_(r[8]), need: mstNum_(r[9]), st: r[10], base: r[11], state: r[12], first: r[13], last: r[14], gone: r[15] };
}
/** 회사판 Supabase 사본(개인용은 mcPubPut1_ 없음) */
function mstPub_(out) {
  if (typeof mcPubPut1_ !== 'function' || !out) return;
  try {
    mcPubPut1_('mst', { rows: (out.rows || []).map(function (o) { var x = {}; Object.keys(o).forEach(function (k) { if (k !== 'mc' && k !== 'mname') x[k] = o[k]; }); return x; }), at: out.at || Date.now(), db: out.db ? 1 : 0 });
  } catch (e) { /* 화면은 서버 길 */ }
}
function mstUsePub_(vals, sig, at) {
  if (typeof mcPubPut1_ !== 'function') return;
  try { mcPubPut1_('mstUse', { sig: sig, at: at, list: vals.map(mstUseObj_) }); } catch (e) { /* 시트가 원본 */ }
}
function mstUseSig_() { try { return PropertiesService.getScriptProperties().getProperty('rb.mstUseSig') || ''; } catch (e) { return ''; } }
/** 화면이 계산한 사용 목록을 기록에 맞춘다. p = { sig, list: [{mk, code, id, at, p, name, batch, qty, per, need, st, base}] } */
function apiMstUseSave(p) {
  requireEditor_();
  p = p || {};
  if (typeof mstDbOn_ === 'function' && mstDbOn_()) return mstDbSave_(p);      // f747: 회사판 — Supabase 먼저(시트는 1분 작업 사본)
  var sig = String(p.sig || ''), list = Array.isArray(p.list) ? p.list : [];
  if (list.length > 20000) throw new Error('사용 이력이 너무 많습니다.');
  var P = PropertiesService.getScriptProperties();
  if (sig && P.getProperty('rb.mstUseSig') === sig) return { same: 1, sig: sig };
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    if (sig && P.getProperty('rb.mstUseSig') === sig) return { same: 1, sig: sig };
    var W = mstWho_(), R = mstUseRead_(), sh = R.sh, old = R.v, L = RB_MST.UHEAD.length;
    var key = function (mk, c, id) { return mstK_(mk) + '|' + String(c || '').toUpperCase().replace(/\s/g, '') + '|' + String(id || '').trim(); };
    var idx = {}; old.forEach(function (r, i) { idx[key(r[0], r[1], r[2])] = i; });
    var out = old.map(function (r) { return r.slice(); }), seen = {}, add = 0, back = 0, gone = 0, chg = 0;
    var s = function (v) { return v == null ? '' : String(v); };
    list.forEach(function (x) {
      var k = key(x.mk, x.code, x.id);
      if (!x || !String(x.mk || '').trim() || !String(x.code || '').trim() || !String(x.id || '').trim() || seen[k]) return;
      seen[k] = 1;
      var v = [s(x.mk).trim(), s(x.code).toUpperCase().replace(/\s/g, ''), s(x.id).trim(), s(x.at), s(x.p), s(x.name), s(x.batch), s(x.qty), s(x.per), s(x.need), s(x.st), s(x.base), '차감', W.now, W.now, '', W.who];
      var i = idx[k];
      if (i == null) { out.push(v); add++; return; }
      var o = out[i];
      if (o[12] !== '차감') back++;
      var same = true; for (var j = 3; j <= 11; j++) if (String(o[j]) !== v[j]) same = false;
      if (!same || o[12] !== '차감') chg++;
      v[13] = o[13] || W.now;
      if (same && o[12] === '차감') { v[14] = o[14]; v[16] = o[16]; }
      out[i] = v;
    });
    out.forEach(function (r, i) { if (i < old.length && !seen[key(r[0], r[1], r[2])] && r[12] !== '빠짐') { r[12] = '빠짐'; r[15] = W.now; r[16] = W.who; gone++; } });
    if (add || gone || chg) {
      if (sh.getMaxRows() < out.length + 1) sh.insertRowsAfter(sh.getMaxRows(), out.length + 1 - sh.getMaxRows());
      if (out.length) sh.getRange(2, 1, out.length, L).setNumberFormat('@').setValues(out);
    }
    P.setProperty('rb.mstUseSig', sig); P.setProperty('rb.mstUseAt', W.now);
    if (add || gone || chg) mstUsePub_(out, sig, W.now);
    try { if ((add || gone) && typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 사용 이력', after: (add ? '새 차감 ' + add + '건' : '') + (add && gone ? ' · ' : '') + (gone ? '빠짐 ' + gone + '건' : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 기록 실패는 넘어간다 */ }
    return { sig: sig, add: add, back: back, gone: gone, chg: chg, n: out.length, at: W.now };
  } finally { lock.releaseLock(); }
}
/** 기록 보기(빠진 줄까지) — 화면 '기록' 보기에서 */
function apiMstUseLog() { if (typeof mstDbOn_ === 'function' && mstDbOn_()) return mstDbLog_(); return { list: mstUseRead_().v.map(mstUseObj_), sig: mstUseSig_() }; }

/* ---------- f753 재고에 발주건 걸기(담당자 "진행 중인 발주건이 있으면 그 발주건을 걸 수 있게") ----------
 * 재고(제조사 · 자재코드)마다 그 재고를 쓸 발주건을 손으로 건다 → 화면 mstUse 가 걸린 발주 몫(기준일까지 안 들어온 제품 × 소요량)을 뺀다.
 * 시트 숨김 탭 '_실행판_부자재연결'. 회사판은 Supabase 원본(MstLnkDb.js · rb_mst_lnk) · 이 탭은 1분 작업 사본. */
RB_MST.LNK = '_실행판_부자재연결';
RB_MST.LHEAD = ['제조사', '자재코드', '발주 실행판ID', '상태', '건 사람', '때'];
function mstLnkSheet_() { return mstTab_(RB_MST.LNK, RB_MST.LHEAD, [110, 120, 180, 60, 90, 130]); }
function mstLnkKey_(mk, code, id) { return mstK_(mk) + '|' + String(code || '').toUpperCase().replace(/\s/g, '') + '|' + String(id || '').trim(); }
function mstLnkRead_() {
  var sh = mstLnkSheet_(), n = sh.getLastRow() - 1;
  return { sh: sh, v: n < 1 ? [] : sh.getRange(2, 1, n, RB_MST.LHEAD.length).getDisplayValues() };
}
/** 지금 걸린 발주 [{mk, code, id, who, at}] */
function mstLinks_() {
  if (typeof mstLnkDbOn_ === 'function' && mstLnkDbOn_()) return mstLnkDbLinks_();
  return mstLnkRead_().v.filter(function (r) { return r[0] && r[1] && r[2] && r[3] === '연결'; }).map(function (r) { return { mk: r[0], code: r[1], id: r[2], who: r[4], at: r[5] }; });
}
/** p = { mk, code, ids: [발주 실행판ID] } — 그 재고의 걸린 발주를 이 목록으로 맞춤(없는 건 풀림) */
function apiMstLinkSave(p) {
  requireEditor_();
  p = p || {};
  var mk = String(p.mk || '').trim(), code = String(p.code || '').toUpperCase().replace(/\s/g, ''), ids = Array.isArray(p.ids) ? p.ids : [];
  if (!mk || !code) throw new Error('제조사 · 자재코드가 없습니다.');
  if (ids.length > 300) throw new Error('한 재고에 거는 발주가 너무 많습니다.');
  if (typeof mstLnkDbOn_ === 'function' && mstLnkDbOn_()) return mstLnkDbSave_({ mk: mk, code: code, ids: ids });      // 회사판 — Supabase 먼저
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), R = mstLnkRead_(), sh = R.sh, L = RB_MST.LHEAD.length, pre = mstLnkKey_(mk, code, ''), want = {}, idx = {}, add = [], nAdd = 0, nOff = 0;
    ids.forEach(function (x) { x = String(x || '').trim(); if (x) want[mstLnkKey_(mk, code, x)] = x; });
    R.v.forEach(function (r, i) { idx[mstLnkKey_(r[0], r[1], r[2])] = i; });
    Object.keys(want).forEach(function (k) {
      var i = idx[k];
      if (i == null) { add.push([mk, code, want[k], '연결', W.who, W.now]); nAdd++; return; }
      if (R.v[i][3] !== '연결') { sh.getRange(i + 2, 1, 1, L).setNumberFormat('@').setValues([[R.v[i][0], R.v[i][1], R.v[i][2], '연결', W.who, W.now]]); nAdd++; }
    });
    R.v.forEach(function (r, i) {
      var k = mstLnkKey_(r[0], r[1], r[2]);
      if (k.indexOf(pre) === 0 && r[3] === '연결' && !want[k]) { sh.getRange(i + 2, 4, 1, 3).setNumberFormat('@').setValues([['풀림', W.who, W.now]]); nOff++; }
    });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, L).setNumberFormat('@').setValues(add);
    SpreadsheetApp.flush();
    try { if ((nAdd || nOff) && typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 재고 발주 연결', after: mk + ' ' + code + (nAdd ? ' · 걸기 ' + nAdd + '건' : '') + (nOff ? ' · 풀기 ' + nOff + '건' : ''), where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
    return { add: nAdd, off: nOff, at: W.now, links: mstLinks_() };
  } finally { lock.releaseLock(); }
}

/* ---------- f775 부자재 폐기(담당자 "수량으로 거르고 전체 선택해서 폐기 · 비용 발생건은 금액 입력해서 폐기비용으로 · 폐기 이력도") ----------
 * 화면에서 고른 재고 줄을 폐기 처리 — 한 번 처리 = 묶음(bid) · 줄마다 폐기ID. 화면은 같은 재고파일(올린 때 upat 같음)이면 폐기 수량을 빼고,
 * 더 새 재고파일이면 기준일이 폐기일보다 앞일 때만 뺀다(새 파일에 이미 반영된 것으로 봄). 취소하면 상태 '취소'(지우지 않음).
 * 시트 숨김 탭 '_실행판_부자재폐기'. 회사판은 Supabase 원본(MstDspDb.js · rb_mst_dsp) · 이 탭은 1분 작업 사본. */
RB_MST.DSP = '_실행판_부자재폐기';
RB_MST.DHEAD = ['폐기ID', '묶음', '폐기일', '제조사', '보관처', '품목코드', '품목명', '폐기 수량', '단가', '재고금액', '폐기 비용', '사유', '메모', '상태', '처리한 사람', '처리한 때', '취소한 사람', '취소한 때', '취소 사유', '재고 올린 때', '묶음 코드'];
RB_MST.DKEYS = ['id', 'bid', 'day', 'mk', 'loc', 'code', 'name', 'qty', 'price', 'amt', 'cost', 'reason', 'memo', 'state', 'who', 'at', 'cwho', 'cat', 'cwhy', 'upat', 'rk'];
function mstDspSheet_() { return mstTab_(RB_MST.DSP, RB_MST.DHEAD, [150, 120, 90, 110, 160, 110, 260]); }
function mstDspRead_() {
  var sh = mstDspSheet_(), n = sh.getLastRow() - 1;
  return { sh: sh, v: n < 1 ? [] : sh.getRange(2, 1, n, RB_MST.DHEAD.length).getDisplayValues() };
}
function mstDspObj_(r) {
  var o = {}; RB_MST.DKEYS.forEach(function (k, i) { o[k] = r[i] == null ? '' : r[i]; });
  ['qty', 'price', 'amt', 'cost'].forEach(function (k) { o[k] = mstNum_(o[k]); });
  return o;
}
function mstDspRow_(o) { return RB_MST.DKEYS.map(function (k) { return o[k] == null ? '' : String(o[k]); }); }
/** 폐기 기록 전부(취소 포함) */
function mstDisps_() {
  if (typeof mstDspDbOn_ === 'function' && mstDspDbOn_()) return mstDspDbList_();
  return mstDspRead_().v.filter(function (r) { return r[0]; }).map(mstDspObj_);
}
/** 들어온 값 검사 — 화면 · 서버 길 · SQL 같은 규칙 */
function mstDspCheck_(p) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.day || ''))) throw new Error('폐기일을 넣어 주세요.');
  var L = Array.isArray(p.list) ? p.list : [];
  if (!L.length) throw new Error('폐기할 재고를 골라 주세요.');
  if (L.length > 500) throw new Error('한 번에 500줄까지 폐기할 수 있습니다.');
  return L.map(function (x) {
    var mk = String(x.mk || '').trim(), code = String(x.code || '').toUpperCase().replace(/\s/g, ''), q = mstNum_(x.qty), c = x.cost === '' || x.cost == null ? '' : mstNum_(x.cost);
    if (!mk || !code) throw new Error('제조사 · 품목코드가 없는 줄이 있습니다.');
    if (!(q > 0)) throw new Error(code + ' 폐기 수량을 넣어 주세요.');
    if (c !== '' && !(c >= 0)) throw new Error(code + ' 폐기 비용이 잘못됐습니다.');
    return { mk: mk, loc: String(x.loc || '').trim(), code: code, name: String(x.name || ''), qty: q, price: mstNum_(x.price), amt: mstNum_(x.amt), cost: c, upat: String(x.upat || ''), rk: String(x.rk || '').toUpperCase().replace(/\s/g, '') };
  });
}
/** p = { op:'add', day, reason, memo, list:[{mk, loc, code, name, qty, price, amt, cost, upat}] } · { op:'cancel', ids:[폐기ID], why } */
function apiMstDisp(p) {
  requireEditor_();
  p = p || {};
  if (typeof mstDspDbOn_ === 'function' && mstDspDbOn_()) return mstDspDbDo_(p);      // 회사판 — Supabase 먼저
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    var W = mstWho_(), R = mstDspRead_(), sh = R.sh, L = RB_MST.DHEAD.length, n = 0, bid = '', hist = '';
    if (p.op === 'add') {
      var list = mstDspCheck_(p), reason = String(p.reason || '').trim().slice(0, 300), memo = String(p.memo || '').trim().slice(0, 300);
      bid = 'D' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + Math.random().toString(36).slice(2, 5);
      var add = list.map(function (x, i) {
        return mstDspRow_({ id: bid + '-' + (i + 1), bid: bid, day: p.day, mk: x.mk, loc: x.loc, code: x.code, name: x.name, qty: x.qty, price: x.price, amt: x.amt, cost: x.cost, reason: reason, memo: memo, state: '폐기', who: W.who, at: W.now, upat: x.upat, rk: x.rk });
      });
      sh.getRange(sh.getLastRow() + 1, 1, add.length, L).setNumberFormat('@').setValues(add);
      n = add.length;
      var cs = list.reduce(function (s, x) { return s + (Number(x.cost) || 0); }, 0);
      hist = '폐기 ' + n + '품목 · ' + p.day + (cs ? ' · 폐기 비용 ' + cs.toLocaleString() + '원' : '') + (reason ? ' · ' + reason : '');
    } else if (p.op === 'cancel') {
      var ids = {}; (Array.isArray(p.ids) ? p.ids : []).forEach(function (x) { if (x) ids[String(x).trim()] = 1; });
      var why = String(p.why || '').trim().slice(0, 300);
      R.v.forEach(function (r, i) {
        if (ids[r[0]] && r[13] === '폐기') { sh.getRange(i + 2, 14, 1, 1).setValue('취소'); sh.getRange(i + 2, 17, 1, 3).setNumberFormat('@').setValues([[W.who, W.now, why]]); n++; }
      });
      hist = '폐기 취소 ' + n + '품목' + (why ? ' · ' + why : '');
    } else throw new Error('알 수 없는 작업입니다.');
    SpreadsheetApp.flush();
    try { if (n && typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '부자재 폐기', after: hist, where: '부자재 재고' }], 'h'); } catch (eH) { /* 넘어간다 */ }
    return { n: n, bid: bid, at: W.now, list: mstDisps_() };
  } finally { lock.releaseLock(); }
}
