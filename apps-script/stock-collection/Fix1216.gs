// ============================================================
//  [v3.17 — 2026-12-16] 통합재고: 메디 · 히디프 품목이 하나로 합쳐지는 문제 수정
//
//  이 파일은 같은 이름의 함수를 "덮어쓴다". Apps Script 는 파일 목록 아래쪽 파일의 함수가 이긴다.
//  → 이 파일이 Code.gs 보다 아래에 있어야 한다(새 파일은 기본으로 맨 아래에 생긴다).
//
//  고친 것
//  1. K-메디 원본의 '메디테라피 힐링패치 4매입' 행은 마스터코드가 #N/A, 상품코드가 S023601
//     (실제로는 히디프 '로얄 약산성 클렌징 폼 160ml' H0025AA1 의 코드)로 들어와 있다.
//     예전 코드는 이 S023601 하나로 K-히디프의 클렌징 폼 160ml 를 힐링패치 줄에 합쳐 버렸다.
//     → 통합재고에서 클렌징 폼 160ml 줄이 사라지고, 그 재고가 힐링패치 4매입 수량에 더해져 있었다.
//     → K-메디 품목과 K-히디프 품목은 서로 합치지 않는다. 품목정보로 찾은 품목도
//        마스터코드 브랜드(M… = 메디, H… = 히디프)가 다르면 같은 품목으로 보지 않는다.
//  2. 원본 칸의 #N/A 같은 오류값이 통합재고 상품코드 · 마스터코드 칸에 그대로 찍히던 것 → 비워 둔다.
//  3. 입고예정 일치검토: 결과 탭을 지웠다 새로 만들던 것(타임아웃 원인, v3.16 에서 다른 탭은 이미 고침)
//     → 기존 탭을 비우고 다시 채운다.
//  4. [v3.17b] 대만 재고가 전부 0 이던 것: 대만 원본 시트 양식이 바뀌어(4행 머리글 EAN · 품목코드 · 상품코드 ·
//     품목명 · 구분, 3행 날짜, 재고 줄 '가용 재고', 코드는 품목 묶음 첫 줄에만) 예전 코드가 '배송일기준' · '재고'
//     줄 · 오늘 날짜 열을 못 찾아 TW 탭을 통째로 건너뛰었다. TW-히디프 탭은 아예 비어 있었다.
//     → 원본 파일 '대만 재고-2023' · '대만 히디프 재고' 에서 직접 읽는다(TW_SRC_ · twReadSheet_).
//       못 읽으면 재고모음 TW 탭으로. 오늘 날짜 열이 없으면 가장 가까운 지난 날짜 열. 결과는 알림 줄에 출처 · 날짜.
// ============================================================

function isErrVal_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  return s.charAt(0) === '#';
}

// 코드 토큰들에서 브랜드를 읽는다: M0000… = 메디, H0000… = 히디프 (모르면 '')
function brandOfTokens_(tokens) {
  for (var i = 0; i < (tokens || []).length; i++) {
    var m = /^(M|H)\d{4}/.exec(String(tokens[i] || ''));
    if (m) return m[1];
  }
  return '';
}
var KSRC_BRAND_ = { '메디': 'M', '히디프': 'H' };


// ============================================================
//  통합재고 생성 (Code.gs 의 같은 함수를 덮어씀)
// ============================================================
function createConsolidatedInventory() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var existingOrder = loadOrderMap();
  var sheetStatus = [];
  var reg = buildProductRegistry();

  // ── 통합 품목 저장소 ──────────────────────────────────────
  var items = {};          // key -> item
  var codeIndexAll = {};   // codeToken -> [key, ...]

  // ── 재고시트 품목명 참조표 ────────────────────────────────
  var nameByToken = {};
  function registerName(name, codes) {
    if (!name) return;
    (codes || []).forEach(function(v) {
      var t = codeToken(v);
      if (t && !nameByToken[t]) nameByToken[t] = name;
    });
  }

  // [v3.17] K-메디(kSrc '메디') / K-히디프(kSrc '히디프') 행이 이 key 의 품목에 붙어도 되는지
  //  · 이미 다른 K 탭에서 만든 품목이면 안 된다
  //  · 품목(또는 품목정보 품목)의 마스터코드 브랜드가 다르면 안 된다
  function compatKey(key, kSrc) {
    if (!kSrc) return true;
    var want = KSRC_BRAND_[kSrc] || '';
    var it = items[key];
    if (it) {
      if (it.kSrc && it.kSrc !== kSrc) return false;
      var b1 = brandOfTokens_(it.codes);
      if (b1 && want && b1 !== want) return false;
    }
    if (key.indexOf('P_') === 0) {
      var p = reg.products[Number(key.slice(2))];
      var b2 = p ? brandOfTokens_(p.codes) : '';
      if (b2 && want && b2 !== want) return false;
    }
    return true;
  }

  // 품목정보 '대만 품목명'에 적힌 이름이면 그 품목의 key를 돌려준다 (없거나 두 품목 이상에 적혀 있으면 null)
  function twAliasKey(twName) {
    var tn = normalizeTwName(twName);
    var arr = tn ? reg.byTwName[tn] : null;
    if (!arr || arr.length !== 1) return null;
    var p = reg.products[arr[0]];
    var sp = splitCodes(p.codes);
    var key = lookupByTokens(sp.strong.length ? sp.strong : sp.weak, p.name) || ('P_' + p.idx);
    touchItem(key, p.codes, p.name);   // 품목이 아직 없으면 품목정보 이름·코드로 만든다
    return key;
  }

  function lookupByTokens(tokens, name, kSrc) {
    var cand = [];
    tokens.forEach(function(t) {
      (codeIndexAll[t] || []).forEach(function(k) {
        if (cand.indexOf(k) < 0 && compatKey(k, kSrc)) cand.push(k);
      });
    });
    if (!cand.length) return null;
    if (cand.length === 1) return cand[0];
    var nn = normalizeName(name);
    if (nn) {
      for (var i = 0; i < cand.length; i++) {
        if (normalizeName(items[cand[i]].name) === nn) return cand[i];
      }
    }
    return cand[0];
  }

  // 코드들을 병렬로 던져 이미 있는 품목의 key를 찾거나, 새 key를 만든다
  //  kSrc: K-메디 행이면 '메디', K-히디프 행이면 '히디프', 그 밖(대만 · 아마존)은 비움
  function itemKeyFor(codes, name, kSrc) {
    var sp = splitCodes(codes);
    var pk;

    // 1) 이미 통합재고에 담긴 품목과 강한 코드가 겹치면 같은 품목
    var k = lookupByTokens(sp.strong, name, kSrc);
    if (k) return k;

    // 2) 품목정보 레지스트리로 동일 품목 판정 (기존코드 ↔ 마스터코드 ↔ 최종코드 별칭 포함)
    var pidx = resolveProductIdx(reg, sp.strong, name);
    if (pidx >= 0) { pk = 'P_' + pidx; if (compatKey(pk, kSrc)) return pk; }

    // 3) 문자 코드가 하나도 없을 때만 바코드(6자리+) → 짧은 숫자코드 순으로 판정
    if (!sp.strong.length) {
      k = lookupByTokens(sp.weak, name, kSrc);
      if (k) return k;
      pidx = resolveProductIdx(reg, sp.weak, name);
      if (pidx >= 0) { pk = 'P_' + pidx; if (compatKey(pk, kSrc)) return pk; }

      k = lookupByTokens(sp.loose, name, kSrc);
      if (k) return k;
      pidx = resolveProductIdx(reg, sp.loose, name);
      if (pidx >= 0) { pk = 'P_' + pidx; if (compatKey(pk, kSrc)) return pk; }
    }

    // 4) 품목명
    var nn = normalizeName(name);
    if (nn) {
      for (var key in items) if (normalizeName(items[key].name) === nn && compatKey(key, kSrc)) return key;
    }

    // 5) 신규 (같은 이름의 key 가 다른 K 탭 품목이면 뒤에 탭을 붙여 따로 만든다)
    var nk = 'NEW_' + (sp.strong[0] || sp.weak[0] || sp.loose[0] || nn || Utilities.getUuid().slice(0, 8));
    if (items[nk] && !compatKey(nk, kSrc)) nk += '_' + kSrc;
    return nk;
  }

  function touchItem(key, codes, name, kSrc) {
    var it = items[key];
    if (!it) {
      it = items[key] = { key: key, ean: '', code: '', master: '', name: '', altName: '', codes: [], kSrc: '',
                          kctcQty: 0, move: 0, jsl: 0, acrossb: 0, fba: 0, twQty: 0, danJong: false };
    }
    if (kSrc && !it.kSrc) it.kSrc = kSrc;
    (codes || []).forEach(function(c) {
      var t = codeToken(c);
      if (!t) return;
      if (it.codes.indexOf(t) < 0) it.codes.push(t);
      var arr = codeIndexAll[t] = codeIndexAll[t] || [];
      if (arr.indexOf(key) < 0) arr.push(key);
    });
    if (name && !it.name) it.name = name;
    if (name && isDanJong(name)) it.danJong = true;
    return it;
  }

  // 표시용 컬럼(EAN / 상품코드 / 마스터코드) 채우기 — 먼저 들어온 값을 유지. [v3.17] #N/A 같은 오류값은 넣지 않는다
  function setDisplay(it, ean, code, master) {
    if (!it.ean    && ean    && /^\d+$/.test(String(ean).trim())) it.ean    = String(ean).trim();
    if (!it.code   && code   && !isErrVal_(code))   it.code   = String(code).trim();
    if (!it.master && master && !isErrVal_(master)) it.master = String(master).trim();
  }

  // ── 1. K-메디 ────────────────────────────────────────────
  var kSheet = ss.getSheetByName(TAB.K_MEDI);
  if (kSheet) {
    var kHdrRow = findHdrRow(kSheet, 'EAN', 12, 3);
    var kHdr    = kSheet.getRange(kHdrRow, 1, 1, kSheet.getLastColumn()).getValues()[0];
    var kEAN    = findColMulti(kHdr, ['EAN', '바코드'], 1, false);
    var kFinal  = findCol(kHdr, '마스터코드', 3, true);
    var kOld    = findColMulti(kHdr, ['(구)마스터코드', '(구)마스터', '상품코드'], 4, false);
    var kAdmin  = findColMulti(kHdr, ['이지어드민'], -1, false);
    var kName   = findColMulti(kHdr, ['품목명', '상품명'], 6, false);
    var kGubun  = findColMulti(kHdr, ['구분', '배송일기준'], 7, true);

    var kTodayCol = -1;
    for (var dr = kHdrRow - 1; dr >= 1; dr--) {
      var tc = findTodayCol(kSheet, dr);
      if (tc > 0) { kTodayCol = tc; break; }
    }
    var kData = kSheet.getRange(1, 1, kSheet.getLastRow(), kSheet.getLastColumn()).getValues();
    var cur = { ean: '', fin: '', old: '', adm: '', name: '' };
    var kCount = 0;

    for (var r = 0; r < kData.length; r++) {
      var row = kData[r];
      var vEan  = kEAN   > 0 ? String(row[kEAN - 1]   || '').trim() : '';
      var vFin  = kFinal > 0 ? String(row[kFinal - 1] || '').trim() : '';
      var vOld  = kOld   > 0 ? String(row[kOld - 1]   || '').trim() : '';
      var vAdm  = kAdmin > 0 ? String(row[kAdmin - 1] || '').trim() : '';
      var vName = kName  > 0 ? String(row[kName - 1]  || '').trim() : '';
      var vGub  = kGubun > 0 ? String(row[kGubun - 1] || '').trim() : '';

      if (vEan === 'EAN' || vEan === '바코드') continue;   // 헤더행

      if (vEan && /^\d+$/.test(vEan) && vEan !== cur.ean) {
        cur = { ean: vEan, fin: '', old: '', adm: '', name: '' };
      }
      if (vFin && !isErrVal_(vFin)) cur.fin  = vFin;
      if (vOld && !isErrVal_(vOld)) cur.old  = vOld;
      if (vAdm && !isErrVal_(vAdm)) cur.adm  = vAdm;
      if (vName) cur.name = vName;

      registerName(cur.name, [cur.ean, cur.fin, cur.old, cur.adm]);

      if (vGub !== '가용 재고') continue;
      if (!cur.ean && !cur.fin && !cur.old) continue;

      var qty  = kTodayCol > 0 ? safeNum(row[kTodayCol - 1]) : 0;
      var codes = [cur.ean, cur.fin, cur.old, cur.adm];
      var key = itemKeyFor(codes, cur.name, '메디');
      var it  = touchItem(key, codes, cur.name, '메디');
      setDisplay(it, cur.ean, cur.old, cur.fin);
      it.kctcQty += qty;
      kCount++;
    }
    sheetStatus.push('K-메디: ' + kCount + '개 (날짜열:' + kTodayCol + ')');
  } else { sheetStatus.push('K-메디: ❌ 없음'); }

  // ── 2. K-히디프 ──────────────────────────────────────────
  var hSheet = ss.getSheetByName(TAB.K_HIDIF);
  if (hSheet) {
    var hHdrRow = findHdrRow(hSheet, '바코드', 12, 2);
    var hHdr    = hSheet.getRange(hHdrRow, 1, 1, hSheet.getLastColumn()).getValues()[0];
    var hEAN    = findColMulti(hHdr, ['바코드', 'EAN'], 2, false);
    var hFinal  = findCol(hHdr, '마스터코드', 3, true);
    var hOld    = findColMulti(hHdr, ['(구)마스터코드', '(구)마스터', '상품코드'], 4, false);
    var hAdmin  = findColMulti(hHdr, ['이지어드민'], -1, false);
    var hName   = findColMulti(hHdr, ['상품명', '품목명'], 6, false);
    var hGubun  = findColMulti(hHdr, ['배송일기준', '구분'], 7, true);
    var hTodayCol = findTodayCol(hSheet, hHdrRow);

    var hReadCols = Math.max(hTodayCol > 0 ? hTodayCol : 12, 12);
    var hData = hSheet.getRange(1, 1, hSheet.getLastRow(), hReadCols).getValues();
    var hCur = { ean: '', fin: '', old: '', adm: '', name: '' };
    var hCount = 0;

    for (var r2 = 0; r2 < hData.length; r2++) {
      var row2  = hData[r2];
      var e2    = hEAN   > 0 ? String(row2[hEAN - 1]   || '').trim() : '';
      var f2    = hFinal > 0 ? String(row2[hFinal - 1] || '').trim() : '';
      var o2    = hOld   > 0 ? String(row2[hOld - 1]   || '').trim() : '';
      var a2    = hAdmin > 0 ? String(row2[hAdmin - 1] || '').trim() : '';
      var n2    = hName  > 0 ? String(row2[hName - 1]  || '').trim() : '';
      var g2    = hGubun > 0 ? String(row2[hGubun - 1] || '').trim() : '';

      if (e2 === '바코드' || e2 === 'EAN') continue;
      if (e2 && /^\d+$/.test(e2) && e2 !== hCur.ean) hCur = { ean: e2, fin: '', old: '', adm: '', name: '' };
      if (f2 && !isErrVal_(f2)) hCur.fin  = f2;
      if (o2 && !isErrVal_(o2)) hCur.old  = o2;
      if (a2 && !isErrVal_(a2)) hCur.adm  = a2;
      if (n2) hCur.name = n2;

      registerName(hCur.name, [hCur.ean, hCur.fin, hCur.old, hCur.adm]);

      if (g2 !== '재고') continue;
      if (!hCur.ean && !hCur.fin && !hCur.old) continue;

      var qty2  = hTodayCol > 0 ? safeNum(row2[hTodayCol - 1]) : 0;
      var codes2 = [hCur.ean, hCur.fin, hCur.old, hCur.adm];
      var key2 = itemKeyFor(codes2, hCur.name, '히디프');
      var it2  = touchItem(key2, codes2, hCur.name, '히디프');
      setDisplay(it2, hCur.ean, hCur.old, hCur.fin);
      it2.kctcQty += qty2;
      hCount++;
    }
    sheetStatus.push('K-히디프: ' + hCount + '개 (날짜열:' + hTodayCol + ')');
  } else { sheetStatus.push('K-히디프: ❌ 없음'); }

  // ── 3~4. TW-메디 / TW-히디프 ─────────────────────────────
  //  [v3.17b] 대만 원본 시트 양식이 바뀌었다(4행 머리글 EAN · 품목코드 · … · 품목명 · 구분, 3행 날짜,
  //  재고 줄 이름 '가용 재고', 코드는 품목 묶음 첫 줄에만). 원본 파일에서 직접 읽는다 — twReadSrc_.
  var twDateStr = '';
  [TAB.TW_MEDI, TAB.TW_HIDIF].forEach(function(twTabName) {
    var T = null, why = '';
    try { T = twReadSrc_(TW_SRC_[twTabName]); } catch (e) { why = e.message; }
    if (!T) {
      // 원본을 못 읽으면 재고모음 안의 탭으로
      var sh = ss.getSheetByName(twTabName);
      if (sh && sh.getLastRow() > 1) { try { T = twReadSheet_(sh); } catch (e2) { why += ' / 탭: ' + e2.message; } }
      else why += ' / 탭 비어 있음';
    }
    if (!T) { sheetStatus.push(twTabName + ': ⚠️ 대만 재고 못 읽음 (' + why + ')'); return; }

    var hdr = T.hdr, gubunCol = T.gubunCol, nameCol = T.nameCol, codeCols = T.codeCols;
    var curName = '', curCodes = [], matched = 0, added = 0, total = 0, aliasHit = 0;
    var totalRow = null;

    for (var r3 = T.hdrRow; r3 < T.left.length; r3++) {
      var row3 = T.left[r3];
      var nm3  = nameCol > 0 ? String(row3[nameCol - 1] || '').trim() : '';
      var gb3  = String(row3[gubunCol - 1] || '').replace(/\s/g, '');
      var rowCodes = codeCols.map(function(c) { return row3[c - 1]; });
      var hasCode = rowCodes.some(function(v) { return String(v || '').trim() && !isErrVal_(v); });
      if (nm3) { curName = nm3; curCodes = rowCodes; }      // 품목 묶음 첫 줄
      else if (hasCode) curCodes = rowCodes;
      registerName(curName, curCodes);
      if (gb3 !== '가용재고' && gb3 !== '재고') continue;

      var rawCodes = hasCode ? rowCodes : curCodes;
      rawCodes = rawCodes.filter(function(v) { return !isErrVal_(v); });
      var sp3 = splitCodes(rawCodes);
      var qty3 = safeNum(T.qty[r3]);

      if (!sp3.all.length) {
        if (!curName || curName.indexOf('전체') >= 0) {
          if (totalRow === null) totalRow = { name: curName || (twTabName + ' 대만창고 (통합)'), qty: qty3 };
          continue;
        }
        if (qty3 === 0) continue;
        var kn = twAliasKey(curName);
        if (kn) aliasHit++;
        else kn = itemKeyFor([], curName);
        var itn = touchItem(kn, [], curName);
        itn.twQty += qty3;
        total++;
        matched++;
        continue;
      }

      total++;
      var before = Object.keys(items).length;
      var key3 = itemKeyFor(rawCodes, curName);
      if (key3.indexOf('NEW_') === 0) {
        var ak = twAliasKey(curName);
        if (ak) { key3 = ak; aliasHit++; }
      }
      if (key3.indexOf('NEW_') === 0 && qty3 === 0) continue;   // 재고 0 인 처음 보는 품목은 줄을 만들지 않는다
      var it3  = touchItem(key3, rawCodes, curName);
      if (Object.keys(items).length > before) added++; else matched++;
      setDisplay(it3, sp3.weak[0] || '', sp3.strong[1] || '', sp3.strong[0] || '');
      it3.twQty += qty3;
    }

    var src = T.from + ' · ' + T.dateTxt + (T.exact ? '' : ' (오늘 날짜 열 없음 → 가장 가까운 지난 날짜)');
    if (total === 0 && totalRow) {
      var tk = 'TWTOTAL_' + twTabName;
      var tit = touchItem(tk, [], totalRow.name);
      tit.twQty += totalRow.qty;
      sheetStatus.push(twTabName + ': ⚠️ 품목별 코드열 없음 → 전체 합계 ' + totalRow.qty + '만 반영 [' + src + ']');
    } else {
      sheetStatus.push(twTabName + ': ' + total + '개 (기존품목 매칭 ' + matched + ' / 신규 ' + added + ' / 대만품목명 연결 ' + aliasHit +
                       ') 코드열=' + (codeCols.length ? codeCols.map(function(c) {
                         var h = String(hdr[c - 1] || '').replace(/\n/g, ' ').trim();
                         return columnLetter_(c) + (h ? '(' + h + ')' : '(무제목)');
                       }).join(',') : '없음') + ' [' + src + ']');
    }
    if (twTabName === TAB.TW_MEDI) twDateStr = T.dateTxt;
  });

  // ── 5. 아마존 ────────────────────────────────────────────
  var amzSheet = ss.getSheetByName(TAB.AMAZON);
  if (amzSheet) {
    var amzHdrRow  = findHdrRow(amzSheet, 'EAN', 12, 4);
    var amzLastCol = amzSheet.getLastColumn();
    var amzHdr     = amzSheet.getRange(amzHdrRow, 1, 1, amzLastCol).getValues()[0];
    var aEANCol     = findCol(amzHdr, 'EAN', 6, true);
    var aNameCol = findColMulti(amzHdr,
      ['국문명', '제품명', '품목명', '상품명', 'Product Name', 'AMZ SKU'], -1, false);
    var aMoveCol    = findCol(amzHdr, '이동 재고', 54, false);
    var aJSLCol     = findCol(amzHdr, 'JSL', 55, false);
    var aACROSSBCol = findCol(amzHdr, 'ACROSSB', 63, false);
    var aFBACol     = findCol(amzHdr, 'FC 재고수량', 97, false);
    var amzData = amzSheet.getRange(amzHdrRow + 1, 1, amzSheet.getLastRow() - amzHdrRow, amzLastCol).getValues();
    var amzNew = 0, amzMatch = 0;

    for (var r4 = 0; r4 < amzData.length; r4++) {
      var aEan = aEANCol > 0 ? String(amzData[r4][aEANCol - 1] || '').trim() : '';
      if (!aEan || aEan === 'EAN' || aEan === '#N/A') continue;
      var aName = aNameCol > 0 ? String(amzData[r4][aNameCol - 1] || '').trim() : '';
      var before2 = Object.keys(items).length;
      var akey = itemKeyFor([aEan], aName);
      var ait  = touchItem(akey, [aEan], '');
      if (!ait.altName && aName) ait.altName = aName;
      if (Object.keys(items).length > before2) amzNew++; else amzMatch++;
      setDisplay(ait, aEan, '', '');
      ait.move    += aMoveCol    > 0 ? safeNum(amzData[r4][aMoveCol - 1])    : 0;
      ait.jsl     += aJSLCol     > 0 ? safeNum(amzData[r4][aJSLCol - 1])     : 0;
      ait.acrossb += aACROSSBCol > 0 ? safeNum(amzData[r4][aACROSSBCol - 1]) : 0;
      ait.fba     += aFBACol     > 0 ? safeNum(amzData[r4][aFBACol - 1])     : 0;
    }
    sheetStatus.push('아마존: 매칭 ' + amzMatch + ' / 단독 ' + amzNew + '개');
  } else { sheetStatus.push('아마존: ❌ 없음'); }

  // ── 6-1. 품목명 비어 있는 품목: 바코드(및 나머지 코드)로 재고시트 품목명을 그대로 가져온다
  var nameFilled = 0;
  Object.keys(items).forEach(function(key) {
    var it = items[key];
    if (it.name) return;
    var tryTokens = [];
    var et = codeToken(it.ean);
    if (et) tryTokens.push(et);
    it.codes.forEach(function(t) { if (tryTokens.indexOf(t) < 0) tryTokens.push(t); });
    for (var i = 0; i < tryTokens.length; i++) {
      if (nameByToken[tryTokens[i]]) { it.name = nameByToken[tryTokens[i]]; nameFilled++; break; }
    }
  });

  // ── 6-2. 품목정보에서 이름/코드 보강 ─────────────────────
  //  [v3.17] K 탭 품목인데 품목정보 쪽 마스터코드 브랜드가 다르면(메디 품목에 H 코드 등) 보강하지 않는다
  Object.keys(items).forEach(function(key) {
    var it = items[key];
    var pidx = -1;
    if (key.indexOf('P_') === 0) pidx = Number(key.slice(2));
    if (pidx < 0 || !reg.products[pidx]) pidx = resolveProductIdx(reg, it.codes, it.name);
    if (pidx >= 0 && reg.products[pidx]) {
      var p = reg.products[pidx];
      var pb = brandOfTokens_(p.codes), want = KSRC_BRAND_[it.kSrc] || '';
      if (pb && want && pb !== want) return;
      if (!it.name) it.name = p.name;
      p.codes.forEach(function(t) {
        if (!it.master && /^[A-Z]\d{4}[A-Z0-9]*$/.test(t) && /^(M|H|X)/.test(t)) it.master = t;
      });
    }
  });

  // ── 6-3. 그래도 이름이 없으면 아마존 탭의 Product Name(영문)이라도 쓴다
  var altNameFilled = 0;
  Object.keys(items).forEach(function(key) {
    var it = items[key];
    if (!it.name && it.altName) { it.name = it.altName; altNameFilled++; }
  });

  // ── 7. 통합재고 탭 출력 ──────────────────────────────────
  var headers = ['순서', 'EAN', '상품코드', '마스터코드', '품목명', 'KCTC 가용재고',
                 '아마존 이동중', '아마존 JSL', '아마존 ACROSSB', '아마존 FBA', '대만 재고', '총합계'];
  var outSheet = ss.getSheetByName(TAB.OUT);
  if (!outSheet) outSheet = ss.insertSheet(TAB.OUT);

  var existLast = outSheet.getLastRow();
  if (existLast > 0) {
    outSheet.getRange(1, 1, existLast, headers.length).clearContent();
    outSheet.getRange(1, 1, existLast, headers.length)
      .setBackground('white').setFontColor('black').setFontWeight('normal');
  }
  outSheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  outSheet.getRange(1, 1).setValue('순서\n' + stampText_());
  outSheet.getRange(1, 1, 1, headers.length)
    .setBackground('#4472C4').setFontColor('white').setFontWeight('bold');

  var today = new Date();
  outSheet.getRange(1, headers.length + 2).setValue(
    '기준일: ' + Utilities.formatDate(today, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') +
    (twDateStr ? ' | 대만:' + twDateStr : '')
  );

  var allOrderVals = Object.keys(existingOrder).map(function(k) { return existingOrder[k]; });
  var maxOrder = allOrderVals.length > 0 ? Math.max.apply(null, allOrderVals) : 0;
  var normalRows = [], danJongRows = [];

  Object.keys(items).forEach(function(key) {
    var it = items[key];
    var total = it.kctcQty + it.move + it.jsl + it.acrossb + it.fba + it.twQty;
    var order = lookupOrder(existingOrder, it.master, it.ean, it.code, it.name);
    if (!order) order = ++maxOrder;
    var displayName = it.danJong ? '[단종] ' + it.name : it.name;
    var row = [order, it.ean, it.code, it.master, displayName,
               it.kctcQty, it.move, it.jsl, it.acrossb, it.fba, it.twQty, total];
    if (it.danJong) danJongRows.push(row); else normalRows.push(row);
  });

  normalRows.sort(function(a, b) { return a[0] - b[0]; });
  danJongRows.sort(function(a, b) { return a[0] - b[0]; });
  var allRows = normalRows.concat(danJongRows);
  for (var i = 0; i < allRows.length; i++) allRows[i][0] = i + 1;
  if (allRows.length > 0) outSheet.getRange(2, 1, allRows.length, headers.length).setValues(allRows);

  if (danJongRows.length > 0) {
    var danJongStartRow = normalRows.length + 2;
    outSheet.getRange(danJongStartRow, 1, danJongRows.length, headers.length)
      .setBackground('#EEEEEE').setFontColor('#888888');
  }

  var twItems = 0;
  Object.keys(items).forEach(function(k) { if (items[k].twQty > 0) twItems++; });

  safeAlert(
    '완료! 총 ' + allRows.length + '개 품목 (중복 없음)\n' +
    '(단종: ' + danJongRows.length + '개 / 대만재고 있는 품목: ' + twItems + '개)\n' +
    '품목명 채움 — 재고시트: ' + nameFilled + '개 / 아마존 영문명: ' + altNameFilled + '개\n\n' +
    sheetStatus.join('\n') + '\n\n' +
    '순서 변경 후 💾 순서 저장 실행하세요!'
  );
}


// ============================================================
//  입고예정 일치검토 (Code.gs 의 같은 함수를 덮어씀)
//  [v3.17] 결과 탭을 지웠다 새로 만들지 않고 비우고 다시 채운다(타임아웃 방지)
// ============================================================
function checkArrivalMismatch() {
  try {
    const kMedi  = buildIncomingByDateMap(TAB.K_MEDI);
    const kHidif = buildIncomingByDateMap(TAB.K_HIDIF);

    const apSS = SpreadsheetApp.openById(AP_FILE_ID);
    const apSheet = apSS.getSheetByName(AP_SHEET_NAME);
    if (!apSheet) { safeAlert('AP 파일에서 "' + AP_SHEET_NAME + '" 탭을 찾을 수 없습니다.'); return; }

    const apData = apSheet.getDataRange().getValues();

    let hdrRow = -1;
    for (let r = 0; r < Math.min(20, apData.length); r++) {
      const rowText = apData[r].join('|');
      if (rowText.indexOf('입고일') >= 0 && rowText.indexOf('SKU') >= 0) { hdrRow = r; break; }
    }
    if (hdrRow < 0) { safeAlert('AP 탭에서 "입고일"/"SKU" 헤더가 있는 행을 못 찾았습니다.'); return; }

    const hdr = apData[hdrRow];
    const pick = (exact, partial) => {
      let idx = hdr.findIndex(h => String(h).trim() === exact);
      if (idx < 0) idx = hdr.findIndex(h => String(h).indexOf(partial) >= 0);
      return idx;
    };
    const cOrderDate = pick('발주일 (선금 공급처 필수)', '발주일');
    const cArrival   = pick('입고일 (YYYY-MM-DD)', '입고일');
    const cBrand     = pick('브랜드', '브랜드');
    const cSku       = pick('SKU', 'SKU');
    const cName      = pick('품명', '품명');
    const cQty       = pick('수량', '수량');

    if ([cArrival, cBrand, cSku, cQty].some(i => i < 0)) {
      safeAlert('필요한 컬럼(입고일/브랜드/SKU/수량) 중 일부를 못 찾았습니다.');
      return;
    }

    const now = new Date();
    const todayLbl = now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0') + '/' + String(now.getDate()).padStart(2, '0');

    const mismatches = [];
    let checkedCount = 0, skippedCount = 0, pastCount = 0;

    for (let r = hdrRow + 1; r < apData.length; r++) {
      const row = apData[r];
      const sku = String(row[cSku] || '').trim();
      if (!sku) continue;

      const brand = String(row[cBrand] || '').trim();
      let source = null;
      if (/medi/i.test(brand) || brand.indexOf('메디') >= 0) source = kMedi;
      else if (/hidif/i.test(brand) || brand.indexOf('히디프') >= 0) source = kHidif;
      if (!source) continue;

      const info = source.byCode[codeToken(sku)];
      if (!info) { skippedCount++; continue; }

      const arrivalLbl = toDateLabel(row[cArrival]);
      if (!arrivalLbl) continue;
      if (arrivalLbl < todayLbl) { pastCount++; continue; }

      const apQty = toNum(row[cQty]);
      checkedCount++;
      const sheetQty = info.incomingByDate[arrivalLbl];

      if (sheetQty === undefined) {
        mismatches.push([row[cOrderDate], row[cArrival], brand, row[cName], sku, apQty, '(없음)', '날짜없음']);
      } else if (sheetQty !== apQty) {
        mismatches.push([row[cOrderDate], row[cArrival], brand, row[cName], sku, apQty, sheetQty, '수량불일치']);
      }
    }

    const sh = getOrCreateTab_(AP_RESULT_SHEET);
    retry_('입고일치확인 비우기', function () {
      const lr = Math.max(sh.getLastRow(), 1), lc = Math.max(sh.getLastColumn(), 8);
      sh.getRange(1, 1, lr, lc).clear();
    });
    const headers = ['발주일', '입고일', '브랜드', '품명', 'SKU(마스터코드)', 'AP 수량', '재고시트 입고예정', '불일치유형'];
    sh.getRange(1, 1, 1, headers.length).setValues([headers])
      .setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
    if (sh.getFrozenRows() !== 1) sh.setFrozenRows(1);
    if (mismatches.length > 0) {
      retry_('입고일치확인 쓰기', function () { sh.getRange(2, 1, mismatches.length, headers.length).setValues(mismatches); });
      sh.getRange(2, 8, mismatches.length, 1).setBackground('#fee2e2').setFontColor('#cc0000').setFontWeight('bold');
      sh.getRange(2, 6, mismatches.length, 2).setNumberFormat('#,##0');
    }
    sh.setColumnWidths(1, 2, 90);
    sh.setColumnWidth(3, 90);
    sh.setColumnWidth(4, 320);
    sh.setColumnWidth(5, 110);
    sh.setColumnWidths(6, 2, 110);
    sh.setColumnWidth(8, 90);

    safeAlert(
      '완료!\n' +
      '검사 대상(오늘 이후): ' + checkedCount + '건\n' +
      '불일치: ' + mismatches.length + '건\n' +
      '오늘 이전(제외): ' + pastCount + '건\n' +
      '재고시트에 없는 코드(부자재/디바이스 등, 비교 제외): ' + skippedCount + '건'
    );
  } catch (e) {
    safeAlert('❌ 오류: ' + e.message);
    Logger.log(e.stack);
  }
}


// ============================================================
//  [v3.17b] 대만 재고 읽기
//   원본: '대만 재고-2023'(메디) · '대만 히디프 재고'(히디프). 재고모음의 TW 탭은 옛 양식 복사본이거나 비어 있다.
// ============================================================
var TW_SRC_ = {
  'TW-메디':   '1V1Xejmb8KQUeC8tuXl67Oh02NjE6aA517TEl3gSF1cs',
  'TW-히디프': '1nfcmADo7-HYIyQk3oFUgrWvpYr-V0odCArHYZhZw2SM'
};

function twReadSrc_(id) {
  if (!id) throw new Error('원본 ID 없음');
  var ss2 = SpreadsheetApp.openById(id);
  var list = ss2.getSheets(), errs = [];
  for (var i = 0; i < list.length; i++) {
    try {
      var T = twReadSheet_(list[i]);
      if (T) { T.from = ss2.getName() + ' > ' + list[i].getName(); return T; }
    } catch (e) { errs.push(list[i].getName() + ': ' + e.message); }
  }
  throw new Error('대만 재고 양식 탭을 못 찾음' + (errs.length ? ' (' + errs[0] + ')' : ''));
}

// 날짜 칸 값 → 그날 0시 Date (Date · '2026-12- 16' · '2026/12/16' 모양)
function twDateOf_(v) {
  if (v instanceof Date && !isNaN(v)) { var d = new Date(v); d.setHours(0, 0, 0, 0); return d; }
  var m = String(v || '').replace(/\s/g, '').match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// 한 탭에서 머리글 · 날짜 · 오늘 열을 찾고, 왼쪽(코드 · 품목명 · 구분) 칸과 오늘 수량 칸만 읽는다.
//  양식이 아니면 null.
function twReadSheet_(sh) {
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 3 || lastCol < 3) return null;
  var topN = Math.min(15, lastRow);
  var top = sh.getRange(1, 1, topN, lastCol).getValues();

  // 머리글 줄: 앞 12칸에 '구분'(또는 옛 '배송일기준')이 있는 줄
  var hdrRow = -1;
  for (var r = 0; r < topN && hdrRow < 0; r++) {
    for (var c = 0; c < Math.min(12, lastCol); c++) {
      var t = String(top[r][c] || '').replace(/\s/g, '');
      if (t === '구분' || t === '배송일기준') { hdrRow = r; break; }
    }
  }
  if (hdrRow < 0) return null;
  var hdr = top[hdrRow];
  var gubunCol = findColMulti(hdr, ['구분', '배송일기준'], -1, true);
  var nameCol  = findColMulti(hdr, ['품목명', '상품명', '상품'], -1, false);
  if (gubunCol < 0) return null;

  // 날짜 줄: 머리글 줄과 그 위에서 날짜가 가장 많은 줄
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var best = null;
  for (var r2 = 0; r2 <= hdrRow; r2++) {
    var cnt = 0, hit = -1, prev = -1, prevT = -1;
    for (var c2 = gubunCol; c2 < lastCol; c2++) {
      var d = twDateOf_(top[r2][c2]);
      if (!d) continue;
      cnt++;
      if (d.getTime() === today.getTime()) hit = c2;
      else if (d.getTime() < today.getTime() && d.getTime() > prevT) { prevT = d.getTime(); prev = c2; }
    }
    if (cnt >= 5 && (!best || cnt > best.cnt)) best = { cnt: cnt, hit: hit, prev: prev, row: r2 };
  }
  if (!best || (best.hit < 0 && best.prev < 0)) throw new Error('날짜 줄 또는 오늘 날짜 열을 못 찾음');
  var qCol = best.hit >= 0 ? best.hit : best.prev;   // 0-based
  var qd = twDateOf_(top[best.row][qCol]);

  var leftW = Math.min(lastCol, Math.max(gubunCol, nameCol) + 1);
  var left = sh.getRange(1, 1, lastRow, leftW).getValues();
  var qty  = sh.getRange(1, qCol + 1, lastRow, 1).getValues().map(function(x) { return x[0]; });

  var codeCols = detectCodeCols(hdr.slice(0, leftW));
  detectUnlabeledCodeCols(left, hdrRow + 1, hdr.slice(0, leftW), gubunCol, nameCol, gubunCol)
    .forEach(function(c) { if (codeCols.indexOf(c) < 0) codeCols.push(c); });
  codeCols = codeCols.filter(function(c) { return c !== gubunCol && c !== nameCol; });
  codeCols.sort(function(a, b) { return a - b; });

  return { hdr: hdr, hdrRow: hdrRow + 1, gubunCol: gubunCol, nameCol: nameCol, codeCols: codeCols,
           left: left, qty: qty, exact: best.hit >= 0, from: sh.getName(),
           dateTxt: Utilities.formatDate(qd, 'Asia/Seoul', 'MM/dd') };
}
