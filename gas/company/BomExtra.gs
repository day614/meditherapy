/**
 * ============================================================
 * BOM 보태기(2026-10-20) — 화면 순서(순서 칸) · 제조사 핸들링피 · 품목 DB 맞추기(삭제 · 단가) · 빈 줄 지우기
 * ------------------------------------------------------------
 *  · 순서: BOM 탭 '순서' 칸(없으면 맨 오른쪽에 만든다)에 숫자. 실행판 화면 · 배포용 BOM 이 이 숫자 순서로 보인다(시트 줄 자리는 그대로).
 *    새 버전 줄은 원래 줄을 복사하니 같은 순서, 새로 넣은 자재는 비어 있어 맨 아래.
 *  · 핸들링피: 제조사마다 % · 방식(스크립트 속성 rb.hfee) — turnkey: 턴키 자재 줄마다 / all: 모든 자재 줄마다 / maker: 제조사(제품 줄) 단가에만.
 *    배송비/기타 칸에 수식(=단가 × 환율 × %). 한 번 정하면 그 제조사 제품 BOM 에 자재를 넣을 때 알아서.
 *  · 품목 DB: BOM 에서 줄을 지워 그 코드가 BOM 어디에도 안 남고 발주 · 입고 이력도 없으면 품목 DB 에서도 지운다(보관하지 않음 —
 *    그 번호는 다음 신제품 · 새 자재 등록 때 다시 쓴다). 되돌리기로 줄을 되살리면 BOM 줄 값으로 품목 DB 에 다시 등록.
 *    품목 DB 단가 = 지금 쓰는 BOM 줄(종료 없음 · 가장 늦은 초도)의 단가 × 환율.
 *  · 빈 줄: BOM 줄 삭제는 시트 줄을 지운다(빈 줄을 남기지 않는다).
 * ============================================================
 */

/* ---------- 품목 DB 맞추기 ---------- */

/** BOM 에서 지운 코드 중 어디에도 안 남은 것 → 품목 DB 에서 지운다(보관 없음). 잠금은 부르는 쪽이. 반환: 지운 코드 */
function itemDbDropOrphans_(codes, why, product) {
  var want = {};
  (codes || []).forEach(function (c) { c = itemCodeKey_(c); if (/^[A-Z]{1,2}\d{4}[A-Z]{2}\d+$/.test(c)) want[c] = 1; });
  if (!Object.keys(want).length) return [];
  var bs = bomSheet_(), B = bomCols_(bs), lr = bs.getLastRow();
  if (lr > 2) {
    var n = lr - 2, cs = bs.getRange(3, B.code + 1, n, 1).getValues(), ps = bs.getRange(3, B.product + 1, n, 1).getValues();
    for (var i = 0; i < n; i++) { delete want[itemCodeKey_(cs[i][0])]; delete want[itemCodeKey_(ps[i][0])]; }
  }
  if (!Object.keys(want).length) return [];
  var ordered = itemOrderCodes_();
  Object.keys(want).forEach(function (c) { if (ordered[c]) delete want[c]; });          // 발주 · 입고 이력이 있으면 남긴다
  var ish = sheet_(RB_ITEM.TAB);
  if (!Object.keys(want).length || !ish || ish.getLastRow() < 2) return [];
  var iv = ish.getRange(2, 1, ish.getLastRow() - 1, 1).getValues(), rows = [], gone = [];
  iv.forEach(function (r, i) { var c = itemCodeKey_(r[0]); if (!want[c]) return; rows.push(i + 2); if (gone.indexOf(c) < 0) gone.push(c); });
  if (!rows.length) return [];
  deleteRowsDesc_(ish, rows);
  cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); cacheDrop_(RB_II_REF);
  try {
    appendHist_(gone.map(function (c) { return { kind: '품목 삭제', code: c, name: '', item: '품목 삭제', before: '', after: 'BOM ' + (product || '') + ' 줄 삭제로 같이 지움(번호는 다시 씀)', reason: str_(why), where: RB_ITEM.TAB }; }));
  } catch (eL) { /* 이력은 넘어간다 */ }
  return gone;
}

/** 되돌리기로 BOM 줄을 되살렸을 때: 품목 DB 에 없으면 BOM 줄 값(품목명 · 브랜드 · 업체 · 사양)으로 다시 등록 */
function itemDbRestore_(code) {
  code = itemCodeKey_(code);
  if (!code || itemDbAllCodes_().indexOf(code) > -1) return false;
  var r = bomRegFromRows_([code], 'BOM 되돌리기 · 다시 등록');
  if (r.length) { try { itemDbPriceSync_(r); } catch (e) { /* 넘어간다 */ } }
  return r.length > 0;
}

/** 품목 DB 단가 = 지금 쓰는 BOM 줄(종료 없음 · 가장 늦은 초도)의 단가 × 환율. 자재 코드(?P0000XX0)만. codes = null 이면 전부. 반환: 바꾼 수 */
function itemDbPriceSync_(codes, v0) {
  var want = null;
  if (codes) { want = {}; codes.forEach(function (c) { c = itemCodeKey_(c); if (/^[A-Z]P\d{4}[A-Z]{2}\d+$/.test(c)) want[c] = 1; }); if (!Object.keys(want).length) return 0; }
  var bs = bomSheet_(), B = bomCols_(bs), lr = bs.getLastRow();
  if (lr < 3) return 0;
  var v = v0 ? v0.filter(Boolean) : bs.getRange(3, 1, lr - 2, B.lc).getValues(), cur = {};      // v0 = 그 품목 줄(저장 직후 — BOM 탭 전체를 다시 읽지 않게)
  v.forEach(function (r) {
    var c = itemCodeKey_(r[B.code]);
    if (!/^[A-Z]P\d{4}[A-Z]{2}\d+$/.test(c) || (want && !want[c]) || str_(r[B.end]) || str_(r[B.unit]) === '') return;
    var s = bomRnum_(r[B.start]) || 0, u = num_(r[B.unit]), fx = B.fx >= 0 ? (num_(r[B.fx]) || 1) : 1;
    if (!cur[c] || s >= cur[c].s) cur[c] = { s: s, p: Math.round(u * fx * 100) / 100 };
  });
  var ish = sheet_(RB_ITEM.TAB);
  if (!ish || ish.getLastRow() < 2) return 0;
  var col = RB_ITEM_EDIT.price + 1, n = ish.getLastRow() - 1;
  var ic = ish.getRange(2, 1, n, 1).getValues(), pr = ish.getRange(2, col, n, 1), ip = pr.getValues(), hist = [], hit = [];
  for (var i = 0; i < n; i++) {
    var c = itemCodeKey_(ic[i][0]), w = cur[c];
    if (!w || (str_(ip[i][0]) !== '' && num_(ip[i][0]) === w.p)) continue;
    hist.push({ kind: '품목 DB', code: c, name: '', item: '단가', before: str_(ip[i][0]), after: String(w.p), where: RB_ITEM.TAB + ' ' + (i + 2) + '행 · BOM 단가 맞춤' });
    ip[i][0] = w.p; hit.push(i);
  }
  if (!hit.length) return 0;
  if (hit.length > 20) pr.setValues(ip);                 // 많이 바뀌면 칸 하나를 통째로(한 번에)
  else hit.forEach(function (i) { ish.getRange(i + 2, col).setValue(ip[i][0]); });
  cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE);
  try { appendHist_(hist.length > 50 ? [{ kind: '품목 DB', code: '', name: '', item: '단가', before: '', after: hist.length + '건 BOM 단가로 맞춤', where: RB_ITEM.TAB }] : hist); } catch (e) { /* 넘어간다 */ }
  return hit.length;
}

/* ---------- 빈 줄 지우기 ---------- */

/** BOM 탭에서 이 줄들이 정말 비었으면(모든 칸) 아래부터 지운다. 반환: 지운 수 */
function bomDropBlankRows_(sh, C, rows) {
  var rs = (rows || []).map(Number).filter(function (r, i, a) { return r >= 3 && a.indexOf(r) === i; }).sort(function (a, b) { return b - a; }), n = 0;
  rs.forEach(function (r) {
    if (r > sh.getLastRow()) return;
    if (sh.getRange(r, 1, 1, C.lc).getValues()[0].some(function (x) { return str_(x) !== ''; })) return;
    sh.deleteRow(r); n++;
  });
  return n;
}

/* ---------- 화면 순서(순서 칸) ---------- */

/** BOM 탭에 '순서' 칸이 없으면 맨 오른쪽에 만든다 → 칸 번호(0부터) */
function bomOrdCol_(sh, C) {
  if (C.ord >= 0) return C.ord;
  var lc = C.lc;
  if (sh.getMaxColumns() <= lc) sh.insertColumnAfter(lc);
  sh.getRange(2, lc).copyTo(sh.getRange(2, lc + 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sh.getRange(2, lc + 1).setValue(RB_BOM_HEAD.ord);
  SpreadsheetApp.flush();
  return lc;
}
/**
 * 화면: [순서 바꾸기] 저장. order = [{ row, id, code, ord }] — 줄마다 순서 숫자. 시트 줄 자리는 그대로, 순서 칸만 쓴다.
 */
function apiBomReorder(product, order, why) {
  // Supabase 먼저(BomShim.js) — '순서' 칸이 이미 있을 때만(칸을 새로 만드는 저장은 시트에서)
  return bomVirtualApi_(function () { return bomVirtual_(function () { return bomReorderRun_(product, order, why); }, function (h) { return h.indexOf(RB_BOM_HEAD.ord) > -1; }); });
}
function bomReorderRun_(product, order, why) {
  requireEditor_();
  product = str_(product).toUpperCase();
  order = order || [];
  if (!order.length) throw new Error('순서가 비었습니다.');
  var lock = bomLock_(), n = 0;
  try {
    var sh = bomSheet_(), C = bomCols_(sh), all = bomReadProduct_(sh, C, product), pairs = [];
    order.forEach(function (o) {
      var r = Number(o.row), x = all[r - 3];
      if (!x || itemCodeKey_(x[C.code]) !== itemCodeKey_(o.code) || bomIdDiff_(C, x, o.id)) throw new Error('BOM 시트가 그사이 바뀌었습니다(' + o.code + '). BOM 보기를 다시 열어 주세요.');
      var want = Number(o.ord) || '';
      if (C.ord >= 0 && str_(x[C.ord]) === str_(want)) return;
      pairs.push([r, want]);
    });
    if (pairs.length) {
      var oc = bomOrdCol_(sh, C);
      bomSetColRuns_(sh, oc + 1, pairs);
      SpreadsheetApp.flush();
      n = pairs.length;
      bomLogWrite_(bomSS_(), [[new Date(), me_(), product, '', '', '순서 변경', '', '', '', '', n + '줄 순서', str_(why).slice(0, 200), '', '참고', Utilities.getUuid().slice(0, 8) + '-ord', '']]);
    }
  } finally {
    lock.releaseLock();
  }
  if (n) { costTableMark_(); bomAfterSave_([product], false); }
  var res = apiBomGet(product);
  res.moved = n;
  return res;
}

/* ---------- 제조사 핸들링피 ---------- */

var RB_HF_PROP = 'rb.hfee';
function hfKey_(v) { return str_(v).replace(/\(주\)|㈜|주식회사|\s/g, '').toUpperCase(); }
function hfAll_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_HF_PROP) || '{}') || {}; } catch (e) { return {}; } }
function hfOf_(vendor) { var a = hfAll_(), k = hfKey_(vendor); return k && a[k] && num_(a[k].pct) > 0 ? a[k] : null; }

/** 화면: 제조사별 핸들링피 설정 전부 { 키: { vendor, pct, mode, sa, at, who } } */
function apiHfAll() { return hfAll_(); }

/** 이 품목의 제조사 = 제품 줄(코드 = 품목코드) 중 지금 쓰는 줄(종료 없음 · 가장 늦은 초도)의 업체 */
function hfMakerOf_(rows, C, product) {
  var best = null;
  rows.forEach(function (x) {
    if (!x || itemCodeKey_(x[C.code]) !== product) return;
    var s = bomRnum_(x[C.start]) || 0, open = !str_(x[C.end]);
    if (!best || (open && !best.open) || (open === best.open && s >= best.s)) best = { s: s, open: open, v: str_(x[C.vendor]) };
  });
  return best ? best.v : '';
}

/** 방식 이름 — turnkey(턴키 자재만) · all(모든 자재) · maker(제조사 단가에만). 예전 저장값 mat(+sa) 도 읽는다 */
function hfMode_(cfg) { var m = cfg && cfg.mode; return m === 'maker' || m === 'all' || m === 'turnkey' ? m : (cfg && cfg.sa ? 'all' : 'turnkey'); }
var RB_HF_LABEL = { turnkey: '턴키 자재만', all: '모든 자재', maker: '제조사 단가에만' };
/** 핸들링피 수식이 들어가야 할 줄인지(지금 쓰는 줄만) */
function hfWants_(x, C, product, cfg) {
  if (!x || str_(x[C.end])) return false;
  var t = str_(x[C.type]), code = itemCodeKey_(x[C.code]), m = hfMode_(cfg);
  if (m === 'maker') return code === product && (t === '제품' || t === '');
  if (code === product || /^(제품|세트|반제품)$/.test(t)) return false;
  return m === 'all' || str_(x[C.buy]).indexOf('턴키') > -1;
}
/** 이 칸이 핸들링피 수식(이 줄 단가 × %)인지 — 비었거나 이 수식이면 고쳐 써도 된다 */
function hfFormulaLike_(f, unitCol, row) {
  return !!f && new RegExp(unitCol + '\\$?' + row + '(?![0-9])').test(f) && /%|\*\s*0?\.\d/.test(f);
}
/**
 * 줄들에 핸들링피 수식을 넣는다(배송비/기타 칸). 손으로 넣은 다른 값이 있는 칸은 건드리지 않고 skipped 로 알린다.
 * rows: 시트 행 번호 · ids: 줄ID(둘 다 없으면 이 품목 전부) · 잠금은 부르는 쪽이. 반환 { vendor, pct, mode, n, skipped:[행] }
 */
function hfApplyRows_(sh, C, product, rows, cfgIn, ids) {
  if (C.ship < 0 || C.unit < 0) return null;
  var all = bomReadProduct_(sh, C, product), vendor = hfMakerOf_(all, C, product), cfg = cfgIn || hfOf_(vendor);
  if (!cfg) return null;
  var pick = rows && rows.length ? rows : all.map(function (x, i) { return x && (!ids || (C.id >= 0 && ids.indexOf(str_(x[C.id])) > -1)) ? i + 3 : 0; }).filter(Boolean);
  var uL = colRB_(C.unit + 1), fL = C.fx >= 0 ? colRB_(C.fx + 1) : '', pct = Math.round(num_(cfg.pct) * 1000) / 1000, n = 0, skipped = [];
  pick.forEach(function (r) {
    var x = all[r - 3];
    if (!hfWants_(x, C, product, cfg)) return;
    var cell = sh.getRange(r, C.ship + 1), f = cell.getFormula(), v = x[C.ship];
    if (!f && str_(v) !== '' && num_(v) !== 0) { skipped.push(r); return; }        // 손으로 넣은 배송비 등 — 그대로
    if (f && !hfFormulaLike_(f, uL, r)) { skipped.push(r); return; }
    var want = '=ROUNDUP(' + uL + r + (fL ? '*' + fL + r : '') + '*' + pct + '%,0)';      // f634(담당자): % 라 소수점이 생김 — 원 단위 올림
    if (f === want) return;
    cell.setFormula(want);
    SpreadsheetApp.flush();
    bomFixCost_(sh, C, r, x);                       // 소요원가가 값으로 박힌 줄이면 차이만큼(수식이면 그대로 따라감)
    n++;
  });
  return { vendor: vendor, pct: pct, mode: hfMode_(cfg), n: n, skipped: skipped };
}

/**
 * 화면: BOM 보기 위쪽 [핸들링피] 저장. vendor = 이 품목 제조사, pct = %(0 이면 설정 지움), mode = turnkey | all | maker.
 * applyTo = 품목코드면 그 품목 지금 줄에 바로 넣는다(빈 칸 · 핸들링피 수식 칸만). 이후 이 제조사 신제품 · 자재 추가는 저장 때 알아서.
 */
function apiHfSet(vendor, pct, mode, applyTo, why) {
  requireEditor_();
  var k = hfKey_(vendor);
  if (!k) throw new Error('제조사(제품 줄 업체)가 비어 있어 핸들링피를 정할 수 없습니다.');
  pct = num_(pct);
  if (pct < 0 || pct > 50) throw new Error('핸들링피는 0 ~ 50% 사이로 넣어 주세요.');
  mode = RB_HF_LABEL[mode] ? mode : 'turnkey';
  var lock = bomLock_(), out = {};
  try {
    var a = hfAll_(), before = a[k] ? a[k].pct + '% ' + RB_HF_LABEL[hfMode_(a[k])] : '없음';
    if (pct > 0) a[k] = { vendor: str_(vendor), pct: pct, mode: mode, at: fmtDate_(new Date()), who: me_() };
    else delete a[k];
    PropertiesService.getScriptProperties().setProperty(RB_HF_PROP, JSON.stringify(a));
    out.all = a;
    var after = pct > 0 ? pct + '% ' + RB_HF_LABEL[mode] : '없음';
    var product = str_(applyTo).toUpperCase();
    if (product && pct > 0) {
      var sh = bomSheet_(), C = bomCols_(sh);
      out.applied = hfApplyRows_(sh, C, product, null, a[k]);
    }
    bomLogWrite_(bomSS_(), [[new Date(), me_(), product || '', '', '', '핸들링피 설정', '', '', '', str_(vendor) + ' ' + before, str_(vendor) + ' ' + after +
      (out.applied ? ' · 이 품목 ' + out.applied.n + '줄 적용' + (out.applied.skipped.length ? ' · 손입력 칸 ' + out.applied.skipped.length + '줄 그대로' : '') : ''), str_(why).slice(0, 200), '', '참고', Utilities.getUuid().slice(0, 8) + '-hf', '']]);
  } finally {
    lock.releaseLock();
  }
  if (out.applied && out.applied.n) { bomAfterSave_([str_(applyTo).toUpperCase()], false); out.bom = apiBomGet(str_(applyTo).toUpperCase()); }
  return out;
}



/**
 * BOM 저장 · 정정 뒤 바로 안 해도 되는 일은 1분 작업(journalDrain)으로 미룬다(저장 응답이 3~20초 빨라짐 · 10/21).
 *  · price: 품목 DB 단가 맞추기(itemDbPriceSync_) · ren: 고친 품목명 · 업체 · 사양을 품목 DB 와 같은 코드 다른 BOM 줄에(bomRenameApply_ + 되돌리기용 옛 값)
 * 속성 칸을 저장마다 따로 만든다(rb.bl.시각) — 두 사람이 동시에 저장해도 서로 덮지 않게.
 */
var RB_BL = 'rb.bl.';
function bomLater_(job) {
  try { PropertiesService.getScriptProperties().setProperty(RB_BL + Date.now() + '.' + Math.floor(Math.random() * 1e6), JSON.stringify(job)); return true; }
  catch (e) { return false; }
}
/** 2026-11-23: 미룬 일이 실패하면 버리지 않고 다시 넣는다(5번까지 — 계속 실패하는 일이 대기열을 막지 않게) */
function bomLaterRetry_(job, err) {
  var n = (Number(job && job.retry) || 0) + 1;
  try { console.log('BOM 미룬 일 실패(' + (job && job.k) + ', ' + n + '번째): ' + (err && err.message || err)); } catch (eC) { /* 넘어간다 */ }
  if (n > 5) return false;
  var j2 = {}; Object.keys(job || {}).forEach(function (k) { j2[k] = job[k]; }); j2.retry = n;
  return bomLater_(j2);
}
function bomLaterDrain_() {
  // f355: 화면 직접 저장(rb_bom_save) — 켜짐 표시 · 설정 올리기 · 자체 시험 · 남은 일(rb_tab_job bom)을 맞추기 대기열로(아래 시트 맞추기가 이어서)
  try { if (typeof bomDbTick_ === 'function') bomDbTick_(); } catch (eBd) { try { console.log('BOM 직접 저장 1분 일 실패: ' + eBd.message); } catch (eBd2) { /* 다음 1분에 */ } }
  // Supabase 먼저 저장(BomShim.js): 시트 맞추기가 먼저 — 아래 일들(공용 · 이름 · 단가 · Supabase 맞추기)은 맞춘 시트를 읽는다
  try { bomRepDrainLocked_(); } catch (eRp) { try { console.log('BOM 시트 맞추기 실패: ' + eRp.message); } catch (eRp2) { /* 다음 1분에 */ } }
  try { var ckW = CacheService.getScriptCache().get('bom:want'); if (!ckW) bomLogPendFlush_(bomSS_()); } catch (eLp) { try { console.log('이력 대기열 실패: ' + eLp.message); } catch (eLp2) { /* 다음 1분에 */ } }
  try { return bomLaterDrainIn_(); }
  finally {
    try { bcPendTick_(); } catch (eBc) { try { console.log('바코드 넣기 실패: ' + eBc.message); } catch (eBc2) { /* 다음 1분에 */ } }      // f809: 신제품 바코드 — 위에서 품목 DB 에 등록된 뒤
    // 시트가 Supabase 보다 앞섰으면(시트에 바로 저장 · 사람이 고침) 전체 맞추기 — 끝나야 가상 저장을 다시 쓴다
    try { if (bomSbFirstOn_() && PropertiesService.getScriptProperties().getProperty(RB_SB_DIRTY)) sbSyncBom_(); } catch (eSy) { try { console.log('Supabase 전체 맞추기(1분) 실패: ' + eSy.message); } catch (eSy2) { /* 10분 작업이 */ } }
  }
}
// f642: 꺼낸 일을 처리가 끝날 때까지 'rb.blx.' 에 맡겨 둔다 — 예전엔 대기열을 먼저 지우고 처리해, 처리 중에 실행이 끊기면(6분 한도 등) 남은 일이 사라졌다.
//   맡긴 일이 RB_BLX_STALE 넘게 남아 있으면(앞 실행이 끊김) 다음 실행이 다시 처리한다. 슬랙 알림은 맨 먼저 보내므로 맡기지 않는다(두 번 가지 않게).
var RB_BLX = 'rb.blx.', RB_BLX_STALE = 8 * 60000;
function bomLaterDrainIn_() {
  var P = PropertiesService.getScriptProperties(), all = P.getProperties(), now = Date.now();
  var keys = Object.keys(all).filter(function (k) { return k.indexOf(RB_BL) === 0; }).sort();
  var stale = Object.keys(all).filter(function (k) { if (k.indexOf(RB_BLX) !== 0) return false; var w = null; try { w = JSON.parse(all[k]); } catch (e) { w = null; } return !w || !(now - Number(w.t) < RB_BLX_STALE); });
  if (!keys.length && !stale.length) return 0;
  var held = {}, items = [];
  stale.forEach(function (k) { var w = null; try { w = JSON.parse(all[k]); } catch (e) { w = null; } items.push({ k: k, raw: w && w.v, held: true }); });
  keys.forEach(function (k) { items.push({ k: k, raw: all[k] }); });
  var codes = {}, rens = [], cms = [], sbs = {}, regs = [], nsync = {}, slk = [], newps = [], priceRetry = 0, sbRetry = 0;
  items.forEach(function (it) {
    var j = null; try { j = JSON.parse(it.raw); } catch (e) { j = null; }
    if (it.held) held[it.k] = 1;
    else if (j && j.k !== 'slackcode') { var hk = RB_BLX + it.k.slice(RB_BL.length); try { P.setProperty(hk, JSON.stringify({ t: now, v: it.raw })); held[hk] = 1; } catch (eH) { /* 맡기지 못해도 예전처럼 처리 */ } }
    P.deleteProperty(it.k);
    if (!j) return;
    if (j.k === 'price') { priceRetry = Math.max(priceRetry, Number(j.retry) || 0); (j.codes || []).forEach(function (c) { codes[c] = 1; }); }
    else if (j.k === 'ren') rens.push(j);
    else if (j.k === 'cm') cms.push(j);
    else if (j.k === 'reg') regs.push(j);
    else if (j.k === 'sb') { sbRetry = Math.max(sbRetry, Number(j.retry) || 0); (j.codes || []).forEach(function (c) { sbs[c] = 1; }); }
    else if (j.k === 'nsync') (j.codes || []).forEach(function (c) { nsync[c] = 1; });
    else if (j.k === 'slackcode') slk = slk.concat(j.items || []);
    else if (j.k === 'newp') newps.push(j);
  });
  RB_EDITOR_OK = true;
  // f327: 슬랙 알림은 맨 먼저 — 예전엔 맨 끝이라 앞 일(품목 DB 등록 · BOM 이름 맞추기)이 오래 걸려 1분 작업이 끊기면 이미 꺼낸 알림이 사라졌다(H0033AA2)
  if (slk.length && typeof slackNewCodeDrain_ === 'function') { try { slackNewCodeDrain_(slk); } catch (eSl) { /* 슬랙은 저장을 막지 않는다 */ } }
  if (regs.length || newps.length) { var lkR = pdLock_(); try { waitLock_(lkR, 60000); } catch (eL) { lkR = null; } }      // 품목 DB 에 붙이기는 잠금 안에서(다른 저장과 같은 줄에 쓰지 않게)
  regs.forEach(function (j) { if (!lkR) { bomLater_(j); return; } try { bomRegisterMany_(null, null, j.list, j.src || '신규코드 발급 · BOM 저장', null); } catch (e) { try { console.log('채번 등록(미룸) 실패: ' + e.message); } catch (e2) { /* 넘어간다 */ } } });      // f94
  // 신제품 BOM 의 제품 코드 → 채번 탭 · 품목 DB(apiBomSaveCore_ 가 미룸 · 2026-11-10). 이미 있으면 건너뛴다(appendItems_ · bomRegFromRows_ 가 겹침을 본다)
  newps.forEach(function (j) {
    if (!lkR) { bomLater_(j); return; }
    try { bomRegFromRows_([j.product], j.src || ('실행판 신제품 BOM ' + j.product)); } catch (e1) { try { console.log('신제품 채번 등록(미룸) 실패: ' + e1.message); } catch (e2) { /* 넘어간다 */ } }
    try { appendItems_([{ code: j.product, name: j.name, brand: j.brand }], j.src || ('실행판 신제품 BOM ' + j.product)); } catch (e3) { bomLater_(j); try { console.log('신제품 품목 DB(미룸) 실패 — 다음 1분에: ' + e3.message); } catch (e4) { /* 넘어간다 */ } }
  });
  if ((regs.length || newps.length) && lkR) lkR.releaseLock();
  if (Object.keys(sbs).length) { try { sbPushProductsFromSheet_(Object.keys(sbs)); } catch (eSb) { bomLaterRetry_({ k: 'sb', codes: Object.keys(sbs), retry: sbRetry }, eSb); } }
  cms.forEach(function (j) { try { bomCmSync_(j.product, j.round, j.codes, j.tag); } catch (e) { bomLaterRetry_(j, e); } });      // f83 · 2026-11-23 실패하면 다시 넣는다
  rens.forEach(function (j) { try { bomLogDbPrev_(j.product, j.tag, bomRenameApply_(j.ren)); } catch (e) { bomLaterRetry_(j, e); } });
  // 품목 정보 창에서 고친 품목명 · 업체 · 사양 → 그 코드를 쓰는 BOM 줄(apiItemDbSave 가 미룸 · 2026-11-10). 여러 건을 한 번에(BOM 탭 한 번 읽기)
  if (Object.keys(nsync).length) {
    try { bomNameSync_(nsync, true); }
    catch (eN) { bomLater_({ k: 'nsync', codes: Object.keys(nsync) }); try { console.log('품목 정보 BOM 맞추기(미룸) 실패 — 다음 1분에: ' + eN.message); } catch (eN2) { /* 넘어간다 */ } }
  }
  if (Object.keys(codes).length) { try { itemDbPriceSync_(Object.keys(codes), null); } catch (e3) { bomLaterRetry_({ k: 'price', codes: Object.keys(codes), retry: priceRetry }, e3); } }
  // f642: 끝까지 왔다 — 실패한 일은 위에서 이미 대기열로 다시 넣었으니 맡긴 것을 지운다
  Object.keys(held).forEach(function (hk) { try { P.deleteProperty(hk); } catch (eD) { /* 다음 실행이 오래된 것으로 보고 다시 처리 */ } });
  return items.length;
}


/* ============================================================
 * 옛 자재코드 발주 '그대로 두기' (2026-10-21)
 * BOM 에서 사양 · 업체가 바뀌어 새 코드(CA6 → CA7)가 된 뒤 옛 코드로 진행 중인 발주를 화면이 알린다.
 * [그대로 두기]를 고른 건은 { 실행판ID: 새 코드 } 로 남겨 다시 묻지 않는다(더 새 코드가 생기면 다시 묻는다).
 * ============================================================ */
var RB_OLDACK = 'rb.oldack';
function oldAckRead_() { var kv = typeof kvRead_ === 'function' ? kvRead_('kv:oldack') : null; if (kv) return kv;      // f497: rb_conf 가 원본(올린 뒤)
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_OLDACK) || '{}') || {}; } catch (e) { return {}; } }
/** 화면: 그대로 두기로 한 건 */
function apiOldAcks() { return oldAckRead_(); }
/** 화면: 이 발주 건은 옛 코드 그대로(새 코드 to 기준) */
function apiOldAck(id, to) {
  requireEditor_();
  id = str_(id); to = str_(to).toUpperCase();
  if (!id || !to) throw new Error('발주 건 · 새 코드가 없습니다.');
  if (typeof kvSrv_ === 'function') { var kr = kvSrv_('apiOldAck', [id, to]); if (kr) return kr; }      // f497: 올린 뒤엔 rb_conf 에(화면 직접 저장과 같은 SQL)
  var lock = pdLock_();
  waitLock_(lock);
  var o;
  try {
    o = oldAckRead_();
    o[id] = to;
    var ks = Object.keys(o);
    if (ks.length > 400) ks.slice(0, ks.length - 400).forEach(function (k) { delete o[k]; });
    while (ks.length && JSON.stringify(o).length > 8500) delete o[ks.shift()];     // 속성 한 칸(9KB) 안에 — 400건이면 약 12KB 라 저장이 실패했다(오래된 것부터 뺀다)
    PropertiesService.getScriptProperties().setProperty(RB_OLDACK, JSON.stringify(o));
  } finally { lock.releaseLock(); }
  try { writeAudit_(RB.T_CONFIG, 1, 1, '옛 자재코드 발주 그대로 두기 ' + id, '', to); } catch (e) { /* 넘어간다 */ }
  return o;
}
