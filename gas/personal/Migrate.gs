/**
 * ============================================================
 * 이관 뒤 남은 것 — 이관 원본 읽기(확인용) · BOM 수리 도구(관리자)
 * ------------------------------------------------------------
 *  · 발주현황 → 발주 DB 이관(?diag=dbmigrate) · 새 양식 다시 쓰기(dbreshape) · BOM 시트 옮기기(bommigrate · bomprune)
 *    · BOM 통화 칸 만들기(bomcur) · 점검(dbcheck · dbwritetest)은 끝난 1회성 작업이라 2026-10-13 지웠다.
 *    (지금 다시 돌리면 옛 양식으로 쓰거나 이미 옮긴 탭과 겹쳐 오히려 위험했다.)
 *  · 남긴 것: dbMigratePlan_(이관 원본 읽기 — ?diag=verify 의 발주현황 대비에서 씀), RB_BOM_MOVE_TABS(?diag=bomcmp),
 *    dbBackupDel_ · bomDropPartial_ · bomDropRow_(수리 도구 — 진단 주소에서 미리보기 → 1회용 적용 주소로만 쓴다).
 *  · 원본은 탭 ID(RB.LEGACY_STATUS_GID)로 찾는다(이름이 바뀌었어도).
 * ============================================================
 */

/** 발주 DB 열: [새 머리글, 발주현황에서 찾을 머리글 후보]. 입고수량 바로 뒤에 회차 수량 1~20 이 붙는다. */
var RB_DB = {
  HEAD_A: [['품의번호', ['품의번호']], ['실행판ID', ['실행판ID']], ['구분', ['구분']],
           ['구매담당자', ['이', '담당', '담당자', '구매담당자']], ['발주일', ['발주일']], ['브랜드', ['브랜드']],
           ['채널', ['채널']], ['품목코드', ['품목코드']], ['발주차수', ['발주차수']], ['품목명', ['품목명']],
           ['발주수량', ['발주수량']], ['업체명', ['업체명', '매입처']], ['단가', ['단가']], ['진행상태', ['진행상태']],
           ['입고목표', ['입고목표', '입고목표일']], ['입고일정', ['입고일정']], ['제품입고일', ['제품입고일']],
           ['입고수량', ['입고수량']]],
  HEAD_B: [['발주잔량', ['발주잔량']], ['종결', ['종결']], ['비고', ['비고', '메모']], ['작성일', ['작성일']],
           ['발주요청팀', ['발주요청팀']], ['요청팀담당자', ['요청팀담당자']], ['소진완료목표일', ['소진완료목표일']],
           ['선금지급예정', ['선금지급예정']], ['선금', ['선금']], ['잔금지급예정', ['잔금지급예정']], ['잔금', ['잔금']],
           ['발주요청링크', ['발주요청링크']]]
};

function legacyStatusSheet_() {
  var hit = null;
  ss_().getSheets().forEach(function (s) { if (s.getSheetId() === RB.LEGACY_STATUS_GID) hit = s; });
  return hit;
}

/** 원본(발주현황)을 읽어 옮길 값 · 형식을 만든다. 쓰지 않는다. */
function dbMigratePlan_() {
  var src = legacyStatusSheet_();
  if (!src) throw new Error('발주현황 탭(ID ' + RB.LEGACY_STATUS_GID + ')을 찾을 수 없습니다.');
  var lastRow = src.getLastRow(), lastCol = src.getLastColumn();
  var scan = src.getRange(1, 1, Math.max(1, Math.min(60, lastRow)), lastCol).getValues();
  var hr = statusHeadIn_(scan, false);
  if (hr < 0) throw new Error('발주현황 머리글(품의번호 · 발주일)을 찾지 못했습니다.');
  var head = scan[hr - 1];
  var idx = headerIndex_(head);
  // 오른쪽 요약표에도 같은 머리글이 있을 수 있어 [지급점검] 왼쪽을 먼저 본다. 없으면 머리글 전체에서.
  var payCheck = colIdx_(idx, ['지급점검']);
  var leftIdx = payCheck > 0 ? headerIndex_(head.slice(0, payCheck)) : idx;
  var find = function (names) { var c = colIdx_(leftIdx, names); return c >= 0 ? c : colIdx_(idx, names); };

  var cols = [], missing = [];                     // cols: { h: 새 머리글, src: 원본 열(0부터, 없으면 -1) }
  RB_DB.HEAD_A.forEach(function (d) { cols.push({ h: d[0], src: find(d[1]) }); });
  var cIn = cols[cols.length - 1].src;
  for (var pi = 1; pi <= RB.PARTIAL_MAX; pi++) cols.push({ h: String(pi), src: cIn >= 0 ? cIn + pi : -1, part: true });
  RB_DB.HEAD_B.forEach(function (d) { cols.push({ h: d[0], src: find(d[1]) }); });
  cols.forEach(function (c) { if (c.src < 0) missing.push(c.h); });

  var nData = Math.max(0, lastRow - hr);
  var rg = nData ? src.getRange(hr + 1, 1, nData, lastCol) : null;
  var sv = rg ? rg.getValues() : [], sf = rg ? rg.getNumberFormats() : [];
  var at = function (h) { for (var i = 0; i < cols.length; i++) if (cols[i].h === h) return cols[i].src; return -1; };
  var cName = at('품목명'), cId = at('실행판ID'), cDoc = at('품의번호');
  if (cName < 0) throw new Error('발주현황에서 [품목명] 열을 찾지 못했습니다.');

  var vals = [], fmts = [], srcRows = [];
  sv.forEach(function (r, i) {
    if (!str_(r[cName])) return;
    if (!(cId >= 0 && str_(r[cId])) && !(cDoc >= 0 && str_(r[cDoc]))) return;
    vals.push(cols.map(function (c) { return c.src >= 0 ? r[c.src] : ''; }));
    fmts.push(cols.map(function (c) { var f0 = c.src >= 0 ? sf[i][c.src] : ''; return f0 ? f0 : 'General'; }));
    srcRows.push(hr + 1 + i);
  });

  var ids = {}, dup = [], noId = 0;
  var iId = cols.map(function (c) { return c.h; }).indexOf('실행판ID');
  vals.forEach(function (v, i) {
    var id = str_(v[iId]);
    if (!id) { noId++; return; }
    if (ids[id]) dup.push(id + ' (발주현황 ' + ids[id] + '행 · ' + srcRows[i] + '행)'); else ids[id] = srcRows[i];
  });
  return { src: src, hr: hr, lastRow: lastRow, lastCol: lastCol, head: head, cols: cols, missing: missing,
           vals: vals, fmts: fmts, srcRows: srcRows, dup: dup, noId: noId };
}


/* BOM 시트에서 옮겨 온 탭(옛 이름). ?diag=bomcmp 가 옛 BOM 시트와 견줄 때 쓴다. */
var RB_BOM_MOVE_TABS = ['신규코드채번', 'BOM', 'BOM변경이력'];


/* ?diag=dbbackupdel — 이관이 남긴 임시 백업 탭('_실행판_발주_백업_…') 목록, 적용 주소(1회용 토큰)로 열면 지운다(새 양식으로 옮긴 뒤에만) */
function dbBackupDel_(apply) {
  requireAdmin_();
  RB_COLS_MEMO = null;
  if (colIdx_(sheetCols_(statusSheet_()).idx, ['입고기록']) < 0) throw new Error('발주 DB가 아직 새 양식이 아니라 백업을 지우지 않습니다.');
  var ss = ss_(), list = ss.getSheets().filter(function (sh) { return sh.getName().indexOf(RB.STATUS_TAB + '_백업_') === 0; });
  var names = list.map(function (sh) { return sh.getName(); });
  if (!apply) return { 미리보기: '지우지 않았습니다. 정말 지우려면 아래 [적용주소] 를 여세요(5분 안 · 한 번)', 지울탭: names };
  list.forEach(function (sh) { ss.deleteSheet(sh); });
  return { 지움: names };
}


/*
 * ?diag=bomdrop&code=X — 저장이 중간에 실패해 BOM변경이력 없이 반쯤 들어간 품목의 BOM 줄을 지운다(한 번).
 * 그 품목코드로 '유효'인 BOM변경이력이 하나라도 있으면 지우지 않는다(정상 BOM 보호). apply 없이: 미리 보기.
 */
function bomDropPartial_(code, apply) {
  requireAdmin_();
  code = str_(code).toUpperCase();
  if (!code) throw new Error('code 를 넣어 주세요.');
  var ss = bomSS_(), sh = bomSheet_(), C = bomCols_(sh), lr = sh.getLastRow();
  var v = sh.getRange(3, 1, lr - 2, C.lc).getValues(), rows = [];
  v.forEach(function (r, i) { if (str_(r[C.product]).toUpperCase() === code) rows.push(i + 3); });
  var lg = ss.getSheetByName(RB_BOM_LOG), logs = 0;
  if (lg && lg.getLastRow() > 1) lg.getRange(2, 1, lg.getLastRow() - 1, 14).getValues().forEach(function (r) { if (str_(r[2]).toUpperCase() === code && str_(r[13]) === '유효') logs++; });
  var out = { 품목: code, 줄: rows.map(function (r) { var x = v[r - 3]; return r + '행 ' + str_(x[C.type]) + ' ' + str_(x[C.code]) + ' ' + str_(x[C.start]); }), 유효이력: logs };
  if (logs) { out.상태 = '이력이 있는 정상 BOM이라 지우지 않습니다'; return out; }
  if (!apply || !rows.length) { if (!apply) out.안내 = '미리 보기입니다. 아래 [적용주소] 를 열면 지웁니다(5분 안 · 한 번).'; return out; }
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try { rows.slice().reverse().forEach(function (r) { sh.deleteRow(r); }); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  bomDropCache_([code]);
  try { var c = CacheService.getScriptCache(); c.remove('bom4:idx:n'); c.remove('bom4:at'); } catch (e) { /* 넘어간다 */ }
  out.상태 = rows.length + '줄 지웠습니다';
  return out;
}

/* ?diag=bomdroprow&row=N&product=P&code=C — 실패한 저장이 남긴 줄 하나를 지운다(한 번). 그 행의 제품코드 · 자재코드가 맞을 때만. apply 없이: 미리 보기 */
function bomDropRow_(row, product, code, apply) {
  requireAdmin_();
  var sh = bomSheet_(), C = bomCols_(sh), r = Number(row);
  if (!(r >= 3)) throw new Error('row 를 넣어 주세요.');
  var x = sh.getRange(r, 1, 1, C.lc).getValues()[0];
  var out = { 행: r, 제품코드: str_(x[C.product]), 자재코드: str_(x[C.code]), 구분: str_(x[C.type]), 업체: str_(x[C.vendor]), 초도: str_(x[C.start]), 종료: str_(x[C.end]) };
  if (str_(x[C.product]).toUpperCase() !== str_(product).toUpperCase() || str_(x[C.code]).toUpperCase() !== str_(code).toUpperCase()) { out.상태 = '그 행이 말한 줄과 달라 지우지 않습니다'; return out; }
  if (!apply) { out.안내 = '미리 보기입니다. 아래 [적용주소] 를 열면 이 한 줄을 지웁니다(5분 안 · 한 번).'; return out; }
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try { sh.deleteRow(r); SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  bomDropCache_([str_(product).toUpperCase()]);
  try { var c = CacheService.getScriptCache(); c.remove('bom4:idx:n'); c.remove('bom4:at'); } catch (e) { /* 넘어간다 */ }
  out.상태 = '지웠습니다';
  return out;
}

/* ============================================================
 * BOM 새 양식(2026-10-17) — 옛 탭 '_실행판_BOM' → 새 탭 '_실행판_BOM2'
 * ------------------------------------------------------------
 *  · 줄 순서 · 줄 번호는 그대로(3행부터, 옛 탭 n행 = 새 탭 n행) — BOM변경이력의 줄 번호 · 되돌리기가 그대로 맞는다.
 *  · 새 칸: 줄ID(줄마다 고유번호) · 반제품 구성(이 자재가 든 반제품 코드 — 예전엔 입고지에 ‘업체 (MX… 구성)’로 적었다).
 *  · 입고지는 원래 값으로: [구성 고르기] 이력의 '바뀌기 전' 입고지가 있으면 그 값, 없으면 ‘(MX… 구성)’만 뗀다.
 *  · 예전 방식 묶음(반제품 줄 바로 뒤 · 같은 번호 · 입고지 = 반제품 업체)도 반제품 구성 칸에 적어 둔다(이제 위치로 묶지 않는다).
 *  · 뺀 칸(넘버 · 품목코드 · 기존코드 · 기존 품목명 · 데이터 한판 · 원가 · 품목명 체크)은 옛 탭에 그대로 남는다(보관).
 *  · 소요원가 · 소요량 등 수식은 같은 줄의 칸을 새 위치로 바꿔 그대로 옮긴다(뺀 칸을 보는 수식은 값으로).
 *  · 첫 실행(1분 트리거 · BOM 을 처음 여는 실행) 때 잠금 안에서 한 번. 새 탭이 이미 있으면 아무것도 안 한다.
 * ============================================================ */
var RB_BOM_V2_HEAD = ['줄ID', '브랜드명', '제품코드', '검색', '원가반영', '초도', '종료', '초도 발주일', '자재코드', '공용여부', '구분', '품목명', '업체명',
  '매입정보', '사양', 'MOQ', '입고지', '반제품 구성', '소요량', '내용물/자재', '통화', '평균환율', '임가공', '배송비/기타', '소요원가', '구매발주 특이사항', '변동사항'];

/** 옛 양식(이관 전) 줄 값 배열 → 새 양식 배열(되돌리기 '지운 줄 되살림'용). 옛 머리글은 옮길 때 스크립트 속성에 남겨 둔다 */
function bomV1RowToV2_(vals) {
  var info = {}; try { info = JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.bomv2') || '{}'); } catch (e) { info = {}; }
  var oh = info.oldHead || [];
  if (!oh.length) return null;
  return RB_BOM_V2_HEAD.map(function (h) {
    var o = oh.indexOf(h);
    if (h === '반제품 구성') { var pl = oh.indexOf('입고지'); return pl >= 0 ? (/반제품 공용/.test(str_(vals[pl])) ? '*' : bomSemiTagOf_(vals[pl])) : ''; }
    if (h === '입고지') return o >= 0 ? str_(vals[o]).replace(/\s*\((?:[A-Z]X\d{4}[A-Z]{2}\d+ 구성|반제품 공용)\)\s*$/, '').trim() : '';
    return o >= 0 && o < vals.length ? vals[o] : '';
  });
}

/* ============================================================
 * BOM 운영 양식(2026-10-20) — '_실행판_BOM2' → '_실행판_BOM3'
 * ------------------------------------------------------------
 *  · 칸 순서를 일하는 순서로: 무엇(제품코드 · 제품명 · 구분 · 자재코드 · 품목명) → 언제 · 원가(초도 · 종료 · 원가반영 · 반제품 구성)
 *    → 업체(업체명 · 매입정보 · 사양 · MOQ) → 금액(소요량 · 단가 · 통화 · 환율 · 임가공 · 배송비/기타 · 소요원가) → 메모(공용 · 입고지 · 특이사항 · 변동사항 · 브랜드 · 줄ID)
 *  · 새 칸 제품명(품목 DB 제품 이름 — 코드만 보고 찾지 않게). 뺀 칸: 검색(제품명으로 대신) · 초도 발주일(발주 기록에 있음 · 실행판이 안 씀)
 *  · 이름만 바뀐 칸: 내용물/자재 → 단가, 평균환율 → 환율
 *  · 줄 순서 · 줄 번호는 그대로(되돌리기 · 이력 줄 번호가 맞게). 수식은 같은 줄 칸을 새 위치로 바꿔 옮긴다.
 *  · 왼쪽 5칸 · 머리글 고정, 필터, 구분 · 매입 · 통화 고르기(경고만), 끝난 줄 회색, 원가반영 줄 표시, 칸 묶음 색.
 *  · 옮긴 뒤 BOM2 와 줄마다 맞춰 보고 하나라도 다르면 새 탭을 지우고 멈춘다(BOM2 그대로). BOM2 는 숨기고 보관.
 * ============================================================ */
var RB_BOM_V3_HEAD = ['제품코드', '제품명', '구분', '자재코드', '품목명', '초도', '종료', '원가반영', '반제품 구성',
  '업체명', '매입정보', '사양', 'MOQ', '소요량', '단가', '통화', '환율', '임가공', '배송비/기타', '소요원가',
  '공용여부', '입고지', '구매발주 특이사항', '변동사항', '브랜드명', '줄ID'];
var RB_BOM_V3_FROM = { '단가': '내용물/자재', '환율': '평균환율' };          // 새 이름 ← BOM2 이름
var RB_BOM_V3_GROUPS = [['무엇 — 제품 · 자재', 1, 5, '#dbeafe'], ['언제 · 원가에 넣나', 6, 9, '#fef3c7'], ['누구에게 사나', 10, 13, '#dcfce7'],
  ['얼마 — 소요원가 = (단가 × 환율 + 임가공 + 배송비) × 소요량', 14, 20, '#fce7f3'], ['메모 · 관리', 21, 26, '#f3f4f6']];

function bomMigrateV3_(dry) {
  var ss = ss_();
  if (!dry && ss.getSheetByName(RB_BOM_TAB)) return { 상태: '이미 옮김' };
  var lock = null;
  if (!dry) { lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) throw new Error('BOM 을 운영 양식으로 옮기는 중입니다 — 잠시 뒤 다시 해 주세요.'); lockWhoMark_('bomMigrateV3_'); }
  try {
    if (!dry && ss.getSheetByName(RB_BOM_TAB)) return { 상태: '이미 옮김' };
    var old = ss.getSheetByName(RB_BOM_V2_TAB);
    if (!old) throw new Error('BOM 탭(' + RB_BOM_V2_TAB + ')이 없습니다.');
    var lr = old.getLastRow(), lc = old.getLastColumn();
    var oh = old.getRange(2, 1, 1, lc).getDisplayValues()[0].map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); });
    var n = Math.max(0, lr - 2);
    var ov = n ? old.getRange(3, 1, n, lc).getValues() : [], of = n ? old.getRange(3, 1, n, lc).getFormulas() : [];
    var oi = function (h) { return oh.indexOf(h); };
    ['제품코드', '자재코드', '구분', '초도', '종료', '소요원가', '내용물/자재', '줄ID'].forEach(function (h) { if (oi(h) < 0) throw new Error('BOM2 머리글에 ' + h + ' 칸이 없습니다.'); });
    var W = RB_BOM_V3_HEAD.length;
    var src = RB_BOM_V3_HEAD.map(function (h) { return oi(RB_BOM_V3_FROM[h] || h); });
    var letter = function (i) { return colRB_(i + 1); };
    var o2n = {}; src.forEach(function (o, i) { if (o >= 0) o2n[letter(o)] = letter(i); });
    // 제품명: 품목 DB 이름 → 그 품목 BOM 의 제품 · 세트 줄 품목명 → 브랜드 + 검색
    var db = {}; try { readItems_().forEach(function (it) { if (it.name) db[itemCodeKey_(it.code)] = it.name; }); } catch (eD) { db = {}; }
    var cP = oi('제품코드'), cC = oi('자재코드'), cT = oi('구분'), cN = oi('품목명'), cB = oi('브랜드명'), cS = oi('검색');
    var pn = {};
    ov.forEach(function (r) { var P = itemCodeKey_(r[cP]); if (P && !pn[P] && itemCodeKey_(r[cC]) === P && /^(제품|세트)$/.test(str_(r[cT]))) pn[P] = str_(r[cN]); });
    var nameOf = function (r) {
      var P = itemCodeKey_(r[cP]); if (!P) return '';
      return db[P] || pn[P] || [cB >= 0 ? str_(r[cB]) : '', cS >= 0 ? str_(r[cS]) : ''].filter(String).join(' ');
    };
    var vals = ov.map(function (r) {
      var hasP = !!str_(r[cP]);
      return RB_BOM_V3_HEAD.map(function (h, j) {
        if (h === '제품명') return hasP ? asText_(nameOf(r)) : '';
        return src[j] >= 0 ? r[src[j]] : '';
      });
    });
    var fx = 0, fxVal = 0;
    var fml = ov.map(function (r, i) {
      return RB_BOM_V3_HEAD.map(function (h, j) {
        var o = src[j], f = o >= 0 ? str_(of[i][o]) : '';
        if (!f) return '';
        var bad = false;
        var g = f.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)/g, function (all, d1, col, d2, row) {
          if (Number(row) < 3) return all;                    // 머리글 · 안내 줄은 그대로
          if (!o2n[col]) { bad = true; return all; }           // 같은 줄이든 다른 줄이든(예: 배송비 = SUM(임가공 622~630행)*9%) 칸은 새 위치로
          return d1 + o2n[col] + d2 + row;
        });
        if (bad) { fxVal++; return ''; }
        fx++;
        return g;
      });
    });
    var res = { 상태: dry ? '미리보기' : '옮김', 줄: n, 칸: W + '(BOM2 ' + lc + ')', 수식: fx, 수식을값으로: fxVal,
      뺀칸: oh.filter(function (h) { return h && src.indexOf(oi(h)) < 0; }), 제품명없음: vals.filter(function (v) { return v[0] && !v[1]; }).length };
    if (dry) { res.보기 = vals.slice(0, 5).map(function (v) { return v.slice(0, 10).join(' | '); }); return res; }
    var at = 0; try { at = old.getIndex(); } catch (eI) { at = ss.getNumSheets(); }
    var sh = ss.insertSheet(RB_BOM_TAB, at);
    ensureRows_(sh, n + 2);
    if (sh.getMaxColumns() < W) sh.insertColumnsAfter(sh.getMaxColumns(), W - sh.getMaxColumns());
    else if (sh.getMaxColumns() > W) sh.deleteColumns(W + 1, sh.getMaxColumns() - W);
    sh.getRange(2, 1, 1, W).setValues([RB_BOM_V3_HEAD]).setFontWeight('bold');
    var K = function (h) { return RB_BOM_V3_HEAD.indexOf(h); };
    if (n) {
      sh.getRange(3, 1, n, W).setNumberFormat('@');                     // 코드 · 차수는 글자 그대로
      ['MOQ', '소요량', '단가', '환율', '임가공', '배송비/기타', '소요원가'].forEach(function (h) { sh.getRange(3, K(h) + 1, n, 1).setNumberFormat('#,##0.####'); });
      sh.getRange(3, 1, n, W).setValues(vals);
      for (var j = 0; j < W; j++) {
        var i0 = 0;
        while (i0 < n) {
          if (!fml[i0][j]) { i0++; continue; }
          var i1 = i0; while (i1 + 1 < n && fml[i1 + 1][j]) i1++;
          sh.getRange(i0 + 3, j + 1, i1 - i0 + 1, 1).setFormulas(fml.slice(i0, i1 + 1).map(function (q) { return [q[j]]; }));
          i0 = i1 + 1;
        }
      }
    }
    SpreadsheetApp.flush();
    // 확인: BOM2 와 줄마다(코드 · 차수 · 원가반영 · 소요원가 · 소요량 · 단가 · 업체 · 반제품 구성 · 줄ID)
    var nv = n ? sh.getRange(3, 1, n, W).getValues() : [], bad = [];
    var numEq = function (a, b) { var x = Number(String(a).replace(/,/g, '')) || 0, y = Number(String(b).replace(/,/g, '')) || 0; return Math.abs(x - y) < 0.01; };
    var same = [['제품코드'], ['자재코드'], ['초도'], ['종료'], ['원가반영'], ['업체명'], ['반제품 구성'], ['줄ID'], ['구분']];
    ov.forEach(function (r, i) {
      var q = nv[i], why = '';
      same.forEach(function (x) { var o = oi(x[0]); if (!why && o >= 0 && str_(q[K(x[0])]) !== str_(r[o])) why = x[0]; });
      if (!why && !numEq(q[K('소요원가')], r[oi('소요원가')])) why = '소요원가 ' + r[oi('소요원가')] + ' → ' + q[K('소요원가')];
      if (!why && oi('소요량') >= 0 && !numEq(q[K('소요량')], r[oi('소요량')])) why = '소요량';
      if (!why && !numEq(q[K('단가')], r[oi('내용물/자재')])) why = '단가';
      if (why) { if (bad.length < 20) bad.push((i + 3) + '행 ' + str_(r[cP]) + ' ' + str_(r[cC]) + ' ' + why); else bad.push(''); }
    });
    if (bad.length) {
      ss.deleteSheet(sh);
      throw new Error('운영 양식 BOM 탭이 BOM2 와 ' + bad.length + '줄 다릅니다 — 옮기지 않았습니다: ' + bad.filter(String).join(' / '));
    }
    // 꾸밈(실패해도 데이터는 그대로)
    var tryDo = function (f) { try { f(); } catch (eF) { /* 넘어간다 */ } };
    tryDo(function () {
      RB_BOM_V3_GROUPS.forEach(function (g) {
        sh.getRange(1, g[1], 1, g[2] - g[1] + 1).setBackground(g[3]).setFontWeight('bold');
        sh.getRange(1, g[1]).setValue(g[0]);
        sh.getRange(2, g[1], 1, g[2] - g[1] + 1).setBackground(g[3]);
      });
    });
    tryDo(function () { sh.setFrozenRows(2); sh.setFrozenColumns(5); });
    tryDo(function () {
      var wd = { '제품코드': 92, '제품명': 210, '구분': 82, '자재코드': 100, '품목명': 250, '초도': 52, '종료': 52, '원가반영': 86, '반제품 구성': 96, '업체명': 110, '매입정보': 64,
        '사양': 180, 'MOQ': 70, '소요량': 60, '단가': 76, '통화': 52, '환율': 56, '임가공': 64, '배송비/기타': 76, '소요원가': 84, '공용여부': 64, '입고지': 100,
        '구매발주 특이사항': 180, '변동사항': 260, '브랜드명': 76, '줄ID': 72 };
      RB_BOM_V3_HEAD.forEach(function (h, j) { if (wd[h]) sh.setColumnWidth(j + 1, wd[h]); });
    });
    tryDo(function () { if (n) { sh.getRange(3, K('변동사항') + 1, n, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP); sh.getRange(3, K('줄ID') + 1, n, 1).setFontColor('#9ca3af'); } });
    tryDo(function () { if (n) sh.getRange(2, 1, n + 1, W).createFilter(); });
    tryDo(function () {
      if (!n) return;
      var types = {}; ov.forEach(function (r) { var t = str_(r[cT]); if (t) types[t] = 1; });
      var dv = function (h, list) { sh.getRange(3, K(h) + 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build()); };
      dv('구분', Object.keys(types).sort()); dv('매입정보', ['턴키', '사급']); dv('통화', ['원화', '위안', '달러']);
    });
    tryDo(function () {
      if (!n) return;
      var all = sh.getRange(3, 1, n, W), endL = colRB_(K('종료') + 1), ckL = colRB_(K('원가반영') + 1), cs = colRB_(K('소요원가') + 1);
      var rules = [
        SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + endL + '3<>""').setFontColor('#9ca3af').setRanges([all]).build(),       // 끝난 줄 회색
        SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + ckL + '3<>""').setBackground('#dcfce7').setRanges([sh.getRange(3, K('원가반영') + 1, n, 1), sh.getRange(3, K('소요원가') + 1, n, 1)]).build()  // 원가에 들어가는 줄
      ];
      sh.setConditionalFormatRules(rules);
    });
    tryDo(function () { sh.getRange(1, 1, 2, W).setVerticalAlignment('middle'); sh.setRowHeight(2, 28); sh.setTabColor('#1d4ed8'); });
    tryDo(function () { old.hideSheet(); old.setTabColor('#999999'); old.getRange(1, 1).setValue('보관용(2026-10-20 운영 양식 ' + RB_BOM_TAB + ' 으로 옮김 — 더 고치지 마세요)'); });
    PropertiesService.getScriptProperties().setProperty('rb.bomv3', JSON.stringify({ at: new Date().toISOString(), rows: n, v2Head: oh }));
    try { bomLogWrite_(ss, [[new Date(), '실행판', '', '', '', 'BOM 운영 양식', '', '', '', RB_BOM_V2_TAB + ' (' + lc + '칸)', RB_BOM_TAB + ' (' + W + '칸) ' + n + '줄', 'BOM 탭 운영 양식으로 옮김(칸 순서 · 제품명 칸)', '', '참고', Utilities.getUuid().slice(0, 8) + '-v3', '']]); } catch (eG) { /* 넘어간다 */ }
    try { var cc = CacheService.getScriptCache(); cc.remove('bom4:idx:n'); cc.remove('bom4:at'); costTableMark_(); } catch (eC) { /* 넘어간다 */ }
    res.확인 = 'BOM2 와 같음(' + n + '줄)';
    return res;
  } finally {
    if (lock) lock.releaseLock();
  }
}
/** BOM2 양식 줄 값 배열 → 지금 양식(되돌리기 '지운 줄 되살림'용). 칸은 머리글 이름으로 맞춘다 */
function bomV2RowToV3_(vals, sh, C) {
  var info = {}; try { info = JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.bomv3') || '{}'); } catch (e) { info = {}; }
  var oh = info.v2Head && info.v2Head.length ? info.v2Head : RB_BOM_V2_HEAD;
  var from = { search: '검색', unit: '내용물/자재', fx: '평균환율' };
  var out = []; for (var i = 0; i < C.lc; i++) out.push('');
  Object.keys(RB_BOM_HEAD).forEach(function (k) {
    if (C[k] < 0) return;
    var o = oh.indexOf(from[k] || RB_BOM_HEAD[k]);
    if (o >= 0 && o < vals.length) out[C[k]] = vals[o];
  });
  if (C.search >= 0 && C.product >= 0) {                 // 제품명 칸은 BOM2 의 '검색'(짧은 이름)이 아니라 품목 DB 제품 이름
    var P = itemCodeKey_(out[C.product]), nm = '';
    try { var it = readItems_().filter(function (x) { return itemCodeKey_(x.code) === P; })[0]; nm = it ? str_(it.name) : ''; } catch (eN) { nm = ''; }
    if (nm) out[C.search] = asText_(nm);
  }
  return out;
}













