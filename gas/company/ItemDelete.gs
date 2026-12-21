/**
 * ============================================================
 * 품목 삭제 (품목 정보 창 [삭제]) — 2026-10-15
 * ------------------------------------------------------------
 *  · 발주 · 입고 이력이 있는 품목(발주 DB 에 그 코드 줄이 있음)은 지우지 않는다.
 *  · 다른 제품 BOM 에 들어간 자재(공용)를 직접 지우려 하면 막는다(그 BOM 이 깨진다).
 *  · 제품(BOM 이 있는 코드)을 지우면 그 제품 BOM 줄 전부를 지우고, 그 BOM 에만 쓰던 자재도 품목 DB 에서 지운다.
 *    단, 공용 자재(공용여부 표시 · 다른 제품 BOM 에도 있음) · 발주/입고 이력이 있는 자재 · 자기 BOM 이 따로 있는 반제품은 남긴다.
 *  · 지운 줄은 보관하지 않는다(2026-10-20 담당자) — 그 번호는 다음 신제품 · 새 자재 등록 때 다시 쓴다. 변경이력 · BOM변경이력에는 남긴다.
 * ============================================================
 */
var RB_DEL_TAB = '_실행판_삭제보관';
var RB_DEL_HEAD = ['일시', '삭제자', '삭제한 품목', '탭', '원래 행', '코드', '값(JSON)'];

/** 발주 DB 에 줄이 있는 코드(취소 건 포함 — 이력이 있으면 남긴다) */
function itemOrderCodes_() {
  var out = {};
  var sh = sheet_(RB.STATUS_TAB);
  var C = sh && sheetCols_(sh), S = C && statusFieldCols_(C);
  if (!S || S.code < 0 || sh.getLastRow() <= C.hr) return out;
  sh.getRange(C.hr + 1, S.code + 1, sh.getLastRow() - C.hr, 1).getValues().forEach(function (r) { var c = itemCodeKey_(r[0]); if (c) out[c] = (out[c] || 0) + 1; });
  return out;
}

/** 무엇을 지우고 무엇을 남기는지 계산(시트는 고치지 않음) */
function itemDeletePlan_(code) {
  var bs = bomSheet_(), B = bomCols_(bs), lr = bs.getLastRow();
  var bv = lr > 2 ? bs.getRange(3, 1, lr - 2, B.lc).getValues() : [];
  var ordered = itemOrderCodes_();
  var ish = sheet_(RB_ITEM.TAB);
  var iv = ish && ish.getLastRow() >= 2 ? ish.getRange(2, 1, ish.getLastRow() - 1, itemW_(ish)).getValues() : [];
  var nameOf = {};
  iv.forEach(function (r) { var c = itemCodeKey_(r[0]); if (c && !nameOf[c]) nameOf[c] = str_(r[1]); });
  var prods = {};                                   // BOM 이 따로 있는 코드(제품 · 세트 · 반제품)
  bv.forEach(function (r) { var p = itemCodeKey_(r[B.product]); if (p) prods[p] = 1; });

  var plan = { code: code, name: nameOf[code] || '', block: '', isProduct: !!prods[code], bomRows: [], del: [], keep: [], itemRows: [] };
  if (ordered[code]) { plan.block = '발주/입고 이력이 있는 품목입니다(발주 DB ' + ordered[code] + '줄). 지울 수 없습니다.'; return plan; }
  var inOthers = {};
  bv.forEach(function (r) {
    var p = itemCodeKey_(r[B.product]), c = itemCodeKey_(r[B.code]);
    if (c === code && p && p !== code) inOthers[p] = 1;
  });
  if (Object.keys(inOthers).length) {
    var ps = Object.keys(inOthers);
    // 2026-11-25 담당자('세트 만들면서 만든 자재인데 무슨 소리'): 왜 막는지 · 어떻게 지우는지 풀어서
    var nmOf = function (p) { return nameOf[p] ? p + ' ' + nameOf[p] : p; };
    var lst = ps.slice(0, 5).map(nmOf).join(', ') + (ps.length > 5 ? ' 외 ' + (ps.length - 5) + '개' : '');
    plan.block = '이 자재는 ' + lst + ' BOM 에 들어 있는 자재입니다. 자재만 지우면 그 BOM 이 깨져서 막습니다.\n\n' +
      (ps.length === 1
        ? (ordered[ps[0]]
          ? '· ' + ps[0] + ' 은 발주 이력이 있어 통째로 지울 수 없습니다 — 자재만 빼려면 ' + ps[0] + ' BOM [수정]에서 이 줄을 빼세요.'
          : '· ' + ps[0] + ' 까지 지우려면: BOM 보기에서 ' + ps[0] + ' 을 열고 [BOM · 품목 삭제] — 그 BOM 에만 쓰던 자재(이 자재 포함)도 같이 지워집니다.\n· 자재만 지우려면: ' + ps[0] + ' BOM [수정]에서 이 줄을 뺀 뒤 다시 삭제하세요.')
        : '· 자재만 지우려면 위 BOM 들에서 [수정]으로 이 줄을 먼저 빼세요.');
    return plan;
  }
  var mats = {};
  bv.forEach(function (r, i) {
    if (itemCodeKey_(r[B.product]) !== code) return;
    plan.bomRows.push(i + 3);
    var c = itemCodeKey_(r[B.code]);
    if (c === code && !plan.name) plan.name = str_(r[B.name]);
    if (c && c !== code) {
      var m = mats[c] || (mats[c] = { code: c, name: str_(r[B.name]) || nameOf[c] || '', common: false });
      if (B.common >= 0 && /공용/.test(str_(r[B.common]))) m.common = true;
    }
  });
  Object.keys(mats).forEach(function (c) {
    var m = mats[c], why = [];
    if (m.common) why.push('공용 표시');
    var others = {};
    bv.forEach(function (r) { var p = itemCodeKey_(r[B.product]); if (p !== code && itemCodeKey_(r[B.code]) === c) others[p] = 1; });
    if (Object.keys(others).length) why.push('다른 제품 BOM 에도 있음(' + Object.keys(others).slice(0, 3).join(', ') + (Object.keys(others).length > 3 ? ' 외' : '') + ')');
    if (ordered[c]) why.push('발주/입고 이력 ' + ordered[c] + '건');
    if (prods[c]) why.push('자기 BOM 이 따로 있음');
    if (why.length) plan.keep.push({ code: c, name: m.name, why: why.join(' · ') });
    else plan.del.push({ code: c, name: m.name });
  });
  var delSet = {}; delSet[code] = 1; plan.del.forEach(function (d) { delSet[d.code] = 1; });
  iv.forEach(function (r, i) { if (delSet[itemCodeKey_(r[0])]) plan.itemRows.push(i + 2); });
  plan.inDb = iv.some(function (r) { return itemCodeKey_(r[0]) === code; });
  return plan;
}

/** 시트 행들을 아래부터 이어진 묶음째 지운다 */
function deleteRowsDesc_(sh, rows) {
  RB_ROWKEY = {};   // 줄 번호가 밀린다 — 쓰기 전에 기억한 행 → ID(Code.gs)는 버린다
  var rs = rows.slice().sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < rs.length) {
    var hi = rs[i], lo = hi;
    while (i + 1 < rs.length && rs[i + 1] === lo - 1) { i++; lo = rs[i]; }
    sh.deleteRows(lo, hi - lo + 1);
    i++;
  }
}

/**
 * 화면: 품목 삭제. apply 가 아니면 미리보기만(무엇을 지우고 남기는지). apply 면 지운다.
 * 반환: { code, name, block, isProduct, bomN, del:[{code,name}], keep:[{code,name,why}], done? }
 */
function apiItemDelete(code, apply, why) {
  requireEditor_();
  code = itemCodeKey_(code);
  if (!code) throw new Error('품목코드가 비었습니다.');
  var view = function (p) { return { code: p.code, name: p.name, block: p.block, isProduct: p.isProduct, bomN: p.bomRows.length, del: p.del, keep: p.keep, inDb: p.inDb }; };
  // 작업자 D(m310): Supabase 먼저면 같은 SQL(rb_itd_srv)로 — 미리보기 · 지우기 모두(시트는 bom · it 일 → 1분 작업). 꺼짐 · RB_FALLBACK 이면 아래 예전 길
  if (typeof mgdSrv_ === 'function') {
    if (apply && !str_(why)) throw new Error('지우는 이유를 적어 주세요(삭제 기록에 남습니다).');
    var dr = mgdSrv_('itd', 'rb_itd_srv', { p_email: String(me_() || ''), p_args: { code: code, apply: !!apply, why: str_(why) } });
    if (dr) {
      if (apply) {
        try { mgdAfter_('itd'); } catch (eMa) { /* 1분 작업이 */ }
        cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); cacheDrop_(RB_II_REF);
        bomDropCache_([code]);
        try { costTableMark_(); } catch (eCm2) { /* 넘어간다 */ }
        try { bomBuildCache_(); } catch (eC2) { /* 다음에 다시 읽는다 */ }
      }
      return dr;
    }
  }
  if (!apply) return view(itemDeletePlan_(code));
  if (!str_(why)) throw new Error('지우는 이유를 적어 주세요(삭제 기록에 남습니다).');
  var lock = pdLock_();
  waitLock_(lock);
  var plan, out;
  try {
    // 2026-11-23: 직접 저장으로 들어와 아직 시트에 안 옮긴 발주 등록 · 품목 등록을 먼저 시트에 — 안 그러면 방금 발주한 품목이 '발주 이력 없음'으로 지워지고,
    //   남은 품목 등록 일이 나중에 지운 품목을 되살렸다. 옮기지 못하면 지우지 않는다.
    try {
      if (typeof pdxDrainIn_ === 'function') pdxDrainIn_(true);
      if (typeof itemJobDrainIn_ === 'function') itemJobDrainIn_();
    } catch (eDr) { throw new Error('방금 들어온 저장을 시트에 옮기는 중이라 지금은 지울 수 없습니다. 1~2분 뒤 다시 해 주세요. (' + String(eDr && eDr.message || eDr).slice(0, 80) + ')'); }
    plan = itemDeletePlan_(code);                     // 잠금 안에서 다시 계산(그사이 바뀐 것 반영)
    if (plan.block) throw new Error(plan.block);
    if (!plan.bomRows.length && !plan.itemRows.length) throw new Error(code + ' 는 품목 DB · BOM 어디에도 없습니다.');
    var ss = ss_(), now = new Date(), who = me_();
    var bs = bomSheet_(), ish = sheet_(RB_ITEM.TAB);
    if (plan.bomRows.length) deleteRowsDesc_(bs, plan.bomRows);
    if (plan.itemRows.length) deleteRowsDesc_(ish, plan.itemRows);
    var summary = (plan.bomRows.length ? 'BOM ' + plan.bomRows.length + '줄' : '') + (plan.del.length ? ' · 자재 ' + plan.del.length + '개(' + plan.del.map(function (d) { return d.code; }).join(', ').slice(0, 300) + ')' : '') +
      (plan.keep.length ? ' · 남긴 자재 ' + plan.keep.length + '개' : '');
    if (plan.bomRows.length) bomLogWrite_(ss, [[now, who, code, plan.name, '', '품목 삭제', '', code, '', 'BOM ' + plan.bomRows.length + '줄', '삭제', str_(why) || summary, '', '-', Utilities.getUuid().slice(0, 8) + '-del', '']]);
    SpreadsheetApp.flush();
    out = view(plan);
    out.done = summary.replace(/^ · /, '') || '품목 DB 1줄';
    try {
      appendHist_([{ kind: '품목 삭제', code: code, name: plan.name, item: '품목 삭제', before: plan.name, after: '삭제 — ' + out.done, reason: str_(why), where: '보관 없음 · 번호는 다음 등록 때 다시 씀' }]);
    } catch (eL) { /* 이력은 넘어간다 */ }
  } finally {
    lock.releaseLock();
  }
  cacheDrop_(RB_ITEM.CACHE); cacheDrop_(RB_II_CACHE); cacheDrop_(RB_II_REF);
  bomDropCache_([code]);
  // f471: 지운 품목이 배포용 BOM · 원가표(BOM 시트 내보내기)에 남았다 — 원가표를 다시 쓰게 표시 · BOM 을 실제 시트에서 지웠으니 Supabase 사본도 다시 맞추게
  try { costTableMark_(); } catch (eCm) { /* 넘어간다 */ }
  try { if (plan && plan.bomRows && plan.bomRows.length && typeof bomSbDirty_ === 'function' && bomSbFirstOn_()) bomSbDirty_('품목 삭제 ' + code + ' — BOM 줄을 시트에서 지움'); } catch (eSd) { /* 넘어간다 */ }
  try { bomBuildCache_(); } catch (eC) { /* 다음에 다시 읽는다 */ }
  return out;
}
