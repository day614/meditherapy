// ============================================================
//  통합재고 + 재고 시뮬레이션 통합 스크립트  (v3 / 2026-10-30 개정)
//
//  [v3.17f — 2026-12-30] 시뮬 출고예상(메디): 원본 '일 평균' 줄이 있으면 그 값을
//    주마다 뺀다(오늘 뒤 날짜 칸 합 · 이번 주는 남은 날만). 없으면 예전 계산(최근 7일 · 평시 기준 기간).
//  [v3.17e — 2026-12-29] 2027년 재고 파일 연결(STOCK_SRC — 해마다 한 줄씩 더함).
//   · K-메디 · K-히디프: 날짜 칸마다 그 해 파일에서(2026 날짜 = 2026 파일, 2027 날짜 = 2027 파일),
//     품목 줄은 오늘이 속한 해 파일 기준 · 다른 해 칸은 마스터코드 + 구분으로 맞춤 → 해가 바뀌어도 시뮬이 끊기지 않는다.
//     날짜 행은 연도까지 정확한 날짜로 쓴다('MM/DD' 글자면 연도를 잘못 짐작).
//   · 대만 메디 · 대만 히디프: 오늘 날짜 열이 있는 해 파일 · 홍콩 메디(2027~) 새로 — 통합재고 '홍콩 재고' 칸.
//  [v3.17d — 2026-12-17] 시뮬레이션 메뉴: K-메디 · K-히디프 복사본이 오늘 가져온 것이 아니면 먼저 알린다
//   (자동 실행이 안 돈 날 옛 복사본의 입고예정이 시뮬에 그대로 잡히던 일).
//  [v3.17c — 2026-12-17] 매일 20시 자동 실행(dailyStart 트리거)이 없어지면 저절로 다시 건다.
//   · 메뉴 실행이나 자동 실행 단계가 돌 때마다 ensureDailyTrigger_ 가 트리거를 확인 → 없으면 다시 걸고
//     숨김 탭 __자동실행기록__ 에 '트리거 다시 걸음' 한 줄을 남긴다.
//   · 메뉴 '⏰ 자동 실행 상태 확인' — 지금 걸린 트리거 · 마지막 자동 실행 기록을 보여 주고, 없으면 바로 건다.
//   · 트리거는 '그 스크립트 프로젝트 + 만든 사람'에 붙는다. 프로젝트를 새로 만들거나(코드를 다른 프로젝트에 붙여 넣기)
//     만든 사람 권한이 끊기면 같이 사라진다 — 코드 내용을 바꾸는 것만으로는 안 없어진다.
//
//  [v3.17b — 2026-12-16] 이 파일 하나로 전부 들어 있다(Fix 파일 따로 없음). 맨 아래 [v3.17] 부분 참고.
//
//  [v3.16 — 2026-12-03] "스프레드시트 서비스 타임아웃" 수정
//   · 시뮬-메디 / 시뮬-히디프 / 포케스팅 아젠다: 실행할 때마다 탭을 새로 만들고(insertSheet)
//     기존 탭을 지우던(deleteSheet) 방식을 없앴다. 이 파일은 탭이 많고 무거워서 탭 추가/삭제 한 번에
//     파일 전체가 다시 계산되며 타임아웃이 났다(남아 있던 빈 '_작성중' 탭이 그 흔적).
//     → 계산은 전부 메모리에서 끝낸 뒤, 기존 탭에 값을 덮어쓴다. 남는 줄만 지운다.
//   · 쓰기 호출은 일시적인 타임아웃이 나면 잠깐 쉬고 최대 3번 다시 시도한다 (retry_).
//   · 남아 있는 '…_작성중' 탭은 실행할 때 자동으로 정리한다.
//
//  [v3 개정 — 2026-10-30]
//  1. K-메디 / K-히디프: IMPORTRANGE(용량 초과로 실패) 대신 원본 재고시트 값을 직접 복사
//     → 맨 아래 '재고시트 가져오기' 구역 (importAllStock)
//  2. 매일 오후 8시 자동 실행: 재고시트 가져오기 → 통합재고 → 시뮬레이션 → 포케스팅 아젠다
//     단계마다 실행을 따로 나눠(1분 간격) 6분 실행 제한에 걸리지 않게 했다.
//     → setDailyTrigger 를 한 번 실행하면 예전 트리거(오전 8시/오후 8시)는 지우고 새로 건다.
//  3. 메뉴에 '📥 재고시트 가져오기' 추가
//
//  [v2 개정 요약 — 2026-09-07]
//  1. 품목정보 탭을 "고정 열 번호"가 아니라 "헤더 이름"으로 읽는다.
//     → A열과 B열 사이에 '기존코드' 열을 새로 끼워 넣어도 스크립트가 안 깨진다.
//  2. 품목정보 우측 매핑표(기존코드/마스터코드/최종코드/신규품목명)를 읽어서
//     같은 품목의 별칭 코드로 합쳐 둔다.
//  3. 모든 탭의 품목 매칭을 "바코드 · 기존코드 · 마스터코드 · 최종코드 병렬 탐색"으로 통일.
//     하나라도 일치하면 동일 제품으로 본다.
//  4. TW-메디 / TW-히디프의 코드 열 탐색 범위를 크게 넓혔다.
//     (특히 TW-히디프의 'KR' / 'TW' 열 — 이걸 못 찾아서 지금까지 품목별 매칭이
//      통째로 실패하고 "대만법인 전체 합계" 폴백으로 빠지고 있었음)
//  5. 메뉴에 '기존코드 열 채우기'와 '코드매칭 진단' 추가.
// ============================================================

const SIM_SS = SpreadsheetApp.getActiveSpreadsheet();

const TAB = {
  K_MEDI:    'K-메디',
  K_HIDIF:   'K-히디프',
  TW_MEDI:   'TW-메디',
  TW_HIDIF:  'TW-히디프',
  AMAZON:    '아마존',
  OUT:       '통합재고',
  SIM_MEDI:  '시뮬-메디',
  SIM_HIDIF: '시뮬-히디프',
  PROD_INFO: '품목정보',
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📦 재고관리')
    .addItem('🔄 지금 업데이트', 'createConsolidatedInventory')
    .addItem('📥 재고시트 가져오기', 'importAllStock')
    .addItem('📅 일자별 출고 조회', 'buildDailyOut')
    .addItem('💾 순서 저장', 'saveCurrentOrder')
    .addSeparator()
    .addItem('📊 시뮬레이션 탭 생성/업데이트', 'createSimulationTabs')
    .addItem('⚙️ 시뮬 설정 (이벤트 · 평시 기간)', 'openSimSettings')
    .addItem('📋 포케스팅 아젠다', 'createFcstAgenda')
    .addSeparator()
    .addItem('입고예정 일치검토', 'checkArrivalMismatch')
    .addItem('⏰ 자동 실행 상태 확인', 'showAutoRunStatus')
    .addToUi();
}

// ── 트리거(자동실행) 컨텍스트에서는 getUi()를 호출할 수 없어 예외가 난다.
//    메뉴 실행일 땐 그대로 알림을 띄우고, 트리거 실행일 땐 조용히 로그만 남긴다. ──
function safeAlert(msg) {
  try {
    SpreadsheetApp.getUi().alert(msg);
  } catch (e) {
    Logger.log('[safeAlert] ' + msg);
  }
}

// [v3.16] 스프레드시트 호출이 일시적으로 타임아웃 나면 잠깐 쉬고 다시 시도한다 (5초 → 10초 → 15초)
function retry_(label, fn, tries) {
  tries = tries || 3;
  var lastErr = null;
  for (var i = 1; i <= tries; i++) {
    try { return fn(); }
    catch (e) {
      lastErr = e;
      var msg = String(e && e.message || e);
      if (!/타임아웃|시간 초과|timed out|timeout|Service|서비스|일시적|try again|다시 시도/i.test(msg)) throw e;
      Logger.log('[retry_] ' + label + ' ' + i + '번째 실패: ' + msg);
      if (i < tries) { Utilities.sleep(5000 * i); try { SpreadsheetApp.flush(); } catch (e2) {} }
    }
  }
  throw new Error(label + ' 실패(' + tries + '번 시도): ' + (lastErr && lastErr.message));
}

// [v3.16] 예전 방식이 남긴 빈 '…_작성중' 탭 정리 (실패해도 무시)
function cleanupTmpTab_(name) {
  try {
    var t = SIM_SS.getSheetByName(name);
    if (t) SIM_SS.deleteSheet(t);
  } catch (e) { Logger.log('[cleanupTmpTab_] ' + name + ': ' + e.message); }
}

// [v3.16] 기존 탭을 지우지 않고 재사용. 없을 때만 새로 만든다.
function getOrCreateTab_(name, pos) {
  var sh = SIM_SS.getSheetByName(name);
  if (sh) return sh;
  return retry_('탭 만들기 ' + name, function () {
    return pos !== undefined ? SIM_SS.insertSheet(name, pos) : SIM_SS.insertSheet(name);
  });
}

// [v3.16] values(머리글 포함 2차원 배열)를 탭 1행부터 덮어쓰고, 예전 값이 더 길었으면 남는 줄/열을 지운다.
//  필터 · 테두리 · 서식도 남는 부분은 같이 지운다. 줄은 나눠서 쓴다.
function overwriteTab_(sh, values, chunkRows) {
  chunkRows = chunkRows || 200;
  var nR = values.length, nC = values[0].length;
  var oldR = sh.getLastRow(), oldC = sh.getLastColumn();

  var f = sh.getFilter();
  if (f) retry_('필터 제거', function () { f.remove(); });

  if (sh.getMaxRows() < nR) retry_('줄 추가', function () { sh.insertRowsAfter(sh.getMaxRows(), nR - sh.getMaxRows()); });
  if (sh.getMaxColumns() < nC) retry_('열 추가', function () { sh.insertColumnsAfter(sh.getMaxColumns(), nC - sh.getMaxColumns()); });

  for (var i = 0; i < nR; i += chunkRows) {
    var part = values.slice(i, i + chunkRows);
    retry_('값 쓰기 ' + (i + 1) + '행', function () { sh.getRange(i + 1, 1, part.length, nC).setValues(part); });
  }
  if (oldR > nR) retry_('남는 줄 지우기', function () { sh.getRange(nR + 1, 1, oldR - nR, Math.max(oldC, nC)).clear(); });
  if (oldC > nC) retry_('남는 열 지우기', function () { sh.getRange(1, nC + 1, Math.max(oldR, nR), oldC - nC).clear(); });
}

// ── 데일리 업데이트(한 번에 실행): 통합재고 → 시뮬재고 → 아젠다 순 실행 ──
//    자동 실행은 아래 dailyStart / dailyChain 이 단계별로 나눠서 돌린다.
function dailyAutoUpdate() {
  saveCurrentOrderSilent();       // 0. 현재 순서 먼저 저장 (낮에 수동 편집한 순서 보존)
  createConsolidatedInventory();  // 1. 통합재고 (저장된 순서 적용)
  createSimulationTabs();         // 2. 시뮬-메디 / 시뮬-히디프
  createFcstAgenda();             // 3. 포케스팅 아젠다
}

function setDailyTrigger() {
  installDailyTrigger();
  safeAlert('매일 오후 8시 자동 실행 설정 완료!\n순서: 재고시트 가져오기 → 통합재고 → 시뮬재고 → 아젠다');
}


// ============================================================
//  [핵심] 코드 정규화 & 병렬 매칭 엔진
// ============================================================

// 코드 한 개를 비교용 토큰으로 정규화한다.
// - 대문자화, 공백/하이픈/언더바/점 제거
// - 순수 숫자면 앞자리 0 제거 (시트가 숫자로 바꿔서 앞 0이 날아가는 경우 대응)
// - 오류값(#N/A 등), 너무 짧은 값(등급 'A', 수량 '12' 같은 것)은 코드로 취급하지 않음
function codeToken(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return '';
  var s = String(v).trim().toUpperCase();
  if (!s) return '';
  s = s.replace(/[\s\-_.]/g, '');
  if (!s) return '';
  if (s.charAt(0) === '#' || s === '-' || s === 'N/A' || s === 'NA') return '';
  // 숫자로 저장된 셀이 소수로 들어오는 경우 정리 (972.0 → 972)
  s = s.replace(/^(\d+)\.0+$/, '$1');
  // [핵심] 앞자리 0 제거를 "순수 숫자"가 아니라 "모든 코드"에 적용한다.
  //  시트가 코드를 숫자로 인식해 버리면 앞의 0이 통째로 날아가는데
  //  (예: 텍스트 '00711B01' ↔ 숫자 서식 '711B01', '01581' ↔ 1581),
  //  양쪽 다 앞 0을 떼고 비교하면 서식 차이와 무관하게 매칭된다.
  s = s.replace(/^0+(?=[0-9A-Z])/, '');
  if (s.length < 3) return '';   // 3자 미만은 오매칭 위험이 커서 제외
  return s;
}

// 문자가 섞인 코드(M0082AA5, S017305, XP0136OB1 …)는 "강한 코드" — 품목 고유 식별자로 신뢰한다.
// 순수 숫자(바코드/EAN, 이지어드민코드)는 "약한 코드" — 리필/세트 등이 바코드를 공유하는 경우가
// 있어서, 강한 코드가 하나도 없을 때만 매칭 근거로 쓴다.
function isStrongCode(token) {
  return /[A-Z]/.test(token);
}

// 코드를 신뢰도 3단계로 나눈다.
//   strong : 문자가 섞인 코드      (M0082AA5, S017305, XP0136OB1 …)
//   weak   : 6자리 이상 숫자        (바코드 8809606770728 …)
//   loose  : 5자리 이하 숫자        (이지어드민/자사코드 00130 → 130 …)
// 매칭은 strong → weak → loose 순으로 시도한다.
// (짧은 숫자는 다른 품목의 값과 우연히 겹칠 수 있어서 마지막에 본다)
function splitCodes(codes) {
  var strong = [], weak = [], loose = [];
  (codes || []).forEach(function(c) {
    var t = codeToken(c);
    if (!t) return;
    var bucket = isStrongCode(t) ? strong : (t.length >= 6 ? weak : loose);
    if (bucket.indexOf(t) < 0) bucket.push(t);
  });
  return { strong: strong, weak: weak, loose: loose,
           all: strong.concat(weak).concat(loose) };
}

function safeNum(v) {
  var n = Number(v);
  return (isNaN(n) || !isFinite(n)) ? 0 : n;
}

// 코드 정규화(구버전 호환용 — 순서저장 키에서 계속 사용)
function normalizeCode(code) {
  if (!code) return '';
  var s = String(code).trim();
  if (/^\d+$/.test(s)) return String(Number(s));
  return s;
}

// 품목명 정규화: 괄호태그/공백 제거 (탭마다 표기가 미세하게 다른 경우 대응)
function normalizeName(name) {
  if (!name) return '';
  return String(name).replace(/\[.*?\]/g, '').replace(/\s+/g, '').trim();
}

// 대만 품목명 비교용: 공백·줄바꿈 무시, 대만 시트가 붙이는 '(단종)'/'(중단)' 표시도 무시
// ('(말레이시아)', '(2매입)'처럼 품목을 구분하는 괄호는 그대로 둔다)
function normalizeTwName(name) {
  if (!name) return '';
  return String(name).replace(/\((단종|중단)\)/g, '').replace(/\s+/g, '').trim();
}

function isDanJong(name) {
  return String(name || '').indexOf('단종') >= 0 || String(name || '').indexOf('중단') >= 0;
}


// ============================================================
//  품목정보 탭 읽기 (헤더 이름 기반 — 열이 밀리거나 추가돼도 안 깨짐)
//
//  현재 구조:
//    A 바코드 | B 최종코드 | C 마스터코드 | D 품목명 | E 비고 | F 단종 기준재고
//    G,H (빈 열)
//    I 기존코드 | J 마스터코드 | K 최종코드 | L 신규품목명   ← 우측 매핑표
//
//  A와 B 사이에 '기존코드' 열을 끼워 넣으면 매핑표가 J~M으로 밀리는데,
//  아래 로직은 헤더 텍스트로 찾으므로 그대로 동작한다.
// ============================================================
function readProdInfoSheet() {
  var sh = SIM_SS.getSheetByName(TAB.PROD_INFO);
  if (!sh) return null;
  var vals = sh.getDataRange().getValues();
  if (!vals.length) return null;

  var hdr = vals[0].map(function(v) { return String(v || '').replace(/\n/g, ' ').trim(); });

  // 본표와 우측 매핑표 사이에는 빈 헤더 열이 있다. 그 틈을 찾아 경계를 나눈다.
  var lastNonEmpty = -1;
  for (var c = hdr.length - 1; c >= 0; c--) { if (hdr[c] !== '') { lastNonEmpty = c; break; } }
  var mapStart = -1, mapEnd = -1;
  if (lastNonEmpty > 0) {
    var c2 = lastNonEmpty;
    while (c2 > 0 && hdr[c2 - 1] !== '') c2--;
    if (c2 > 0) { mapStart = c2; mapEnd = lastNonEmpty; }  // 앞에 빈 열이 있으면 거기가 매핑표 시작
  }
  var mainEnd = (mapStart > 0) ? mapStart : hdr.length;

  function col(keywords, from, to, exclude) {
    for (var k = 0; k < keywords.length; k++) {
      for (var i = from; i < to; i++) {
        if (!hdr[i] || (exclude && exclude.test(hdr[i]))) continue;
        if (hdr[i].indexOf(keywords[k]) >= 0) return i;
      }
    }
    return -1;
  }

  var main = {
    ean:       col(['바코드', 'EAN'],                     0, mainEnd),
    legacy:    col(['기존코드', '구코드'],                 0, mainEnd),
    final:     col(['최종코드', '신코드'],                 0, mainEnd),
    master:    col(['마스터코드'],                         0, mainEnd),
    name:      col(['품목명', '상품명'],                   0, mainEnd, /대만/),   // '대만 품목명' 열과 헷갈리지 않게
    status:    col(['비고', '상태'],                       0, mainEnd),
    threshold: col(['단종 기준재고', '기준재고', '임계치'], 0, mainEnd),
    twName:    col(['대만 품목명', '대만품목명'],           0, mainEnd)
  };

  var map = null;
  if (mapStart > 0) {
    var m = {
      legacy: col(['기존코드'],   mapStart, mapEnd + 1),
      master: col(['마스터코드'], mapStart, mapEnd + 1),
      final:  col(['최종코드'],   mapStart, mapEnd + 1),
      name:   col(['신규품목명', '품목명'], mapStart, mapEnd + 1)
    };
    // 매핑표처럼 보이지 않으면(코드 열이 하나도 없으면) 무시
    if (m.legacy >= 0 || m.master >= 0 || m.final >= 0) map = m;
  }

  return { sheet: sh, values: vals, header: hdr, main: main, map: map,
           mapStart: mapStart, mapEnd: mapEnd, mainEnd: mainEnd };
}


// ============================================================
//  품목 레지스트리: 품목정보 탭 전체를 "품목 1개 = 코드 여러 개" 형태로 적재
// ============================================================
function buildProductRegistry() {
  var reg = { products: [], byCode: {}, byName: {}, byTwName: {}, prodInfo: null };
  var pi = readProdInfoSheet();
  if (!pi) return reg;
  reg.prodInfo = pi;

  var vals = pi.values, M = pi.main;

  function indexProduct(p) {
    p.codes.forEach(function(t) { (reg.byCode[t] = reg.byCode[t] || []).push(p.idx); });
    var nn = normalizeName(p.name);
    if (nn) (reg.byName[nn] = reg.byName[nn] || []).push(p.idx);
  }

  function addProduct(codes, name, status, threshold, rowNum) {
    var p = { idx: reg.products.length, codes: [], name: name || '',
              status: status || '', threshold: threshold, row: rowNum || 0 };
    (codes || []).forEach(function(c) {
      var t = codeToken(c);
      if (t && p.codes.indexOf(t) < 0) p.codes.push(t);
    });
    if (p.codes.length === 0 && !p.name) return null;
    reg.products.push(p);
    indexProduct(p);
    return p;
  }

  // ── 1) 본표(A~F): 바코드 / 기존코드 / 최종코드 / 마스터코드 를 한 품목의 별칭으로 묶는다
  for (var r = 1; r < vals.length; r++) {
    var ean = M.ean    >= 0 ? vals[r][M.ean]    : '';
    var leg = M.legacy >= 0 ? vals[r][M.legacy] : '';
    var fin = M.final  >= 0 ? vals[r][M.final]  : '';
    var mst = M.master >= 0 ? vals[r][M.master] : '';
    var nm  = M.name   >= 0 ? String(vals[r][M.name]   || '').trim() : '';
    var st  = M.status >= 0 ? String(vals[r][M.status] || '').trim() : '';
    var th  = null;
    if (M.threshold >= 0) {
      var tv = vals[r][M.threshold];
      if (tv !== '' && tv !== null && tv !== undefined && !isNaN(Number(tv))) th = Number(tv);
    }
    if (!ean && !leg && !fin && !mst && !nm) continue;
    var added = addProduct([ean, leg, fin, mst], nm, st, th, r + 1);

    // 대만 품목명: 대만 시트에 코드 없이 이름만 있는 행을 이 품목에 연결하기 위한 별칭.
    // 여러 개면 쉼표로 구분 (대만 이름 자체에 줄바꿈이 있어서 줄바꿈은 구분자로 안 씀)
    if (added && M.twName >= 0) {
      String(vals[r][M.twName] || '').split(/[,，;]/).forEach(function(tw) {
        var tn = normalizeTwName(tw);
        if (!tn) return;
        var arr = reg.byTwName[tn] = reg.byTwName[tn] || [];
        if (arr.indexOf(added.idx) < 0) arr.push(added.idx);
      });
    }
  }

  // ── 2) 우측 매핑표: 기존코드 ↔ 마스터코드 ↔ 최종코드
  //     이미 등록된 품목과 코드가 겹치면 그 품목의 별칭으로 흡수하고,
  //     안 겹치면 별도 품목으로 등록해 둔다(대만 시트가 그 코드를 쓸 수도 있으니).
  if (pi.map) {
    for (var r2 = 1; r2 < vals.length; r2++) {
      var mLeg = pi.map.legacy >= 0 ? vals[r2][pi.map.legacy] : '';
      var mMst = pi.map.master >= 0 ? vals[r2][pi.map.master] : '';
      var mFin = pi.map.final  >= 0 ? vals[r2][pi.map.final]  : '';
      var mNm  = pi.map.name   >= 0 ? String(vals[r2][pi.map.name] || '').trim() : '';
      var toks = [mLeg, mMst, mFin].map(codeToken).filter(function(t) { return !!t; });
      if (!toks.length) continue;

      var hit = -1;
      for (var t = 0; t < toks.length && hit < 0; t++) {
        var arr = reg.byCode[toks[t]];
        if (arr && arr.length === 1) hit = arr[0];   // 애매하지 않게 딱 하나 걸릴 때만 흡수
      }
      if (hit >= 0) {
        var p = reg.products[hit];
        toks.forEach(function(tk) {
          if (p.codes.indexOf(tk) < 0) {
            p.codes.push(tk);
            (reg.byCode[tk] = reg.byCode[tk] || []).push(p.idx);
          }
        });
        if (!p.name && mNm) p.name = mNm;
      } else {
        addProduct(toks, mNm, '', null, r2 + 1);
      }
    }
  }

  return reg;
}

// 코드 목록(바코드/기존/마스터/최종 …)을 병렬로 던져서 품목 index를 찾는다.
// 하나라도 일치하면 동일 제품으로 보되,
//  - 문자 포함 코드(강한 코드)를 먼저 신뢰하고
//  - 같은 코드가 여러 품목에 걸리면(공용 바코드 등) 가중치를 낮춰 오매칭을 줄인다.
function resolveProductIdx(reg, codes, name) {
  var sp = splitCodes(codes);

  function scan(tokens) {
    var counts = {}, order = [];
    tokens.forEach(function(t) {
      var arr = reg.byCode[t];
      if (!arr) return;
      var w = (arr.length === 1) ? 10 : 1;
      arr.forEach(function(i) {
        if (!(i in counts)) { counts[i] = 0; order.push(i); }
        counts[i] += w;
      });
    });
    if (!order.length) return -1;
    order.sort(function(a, b) { return counts[b] - counts[a]; });
    if (order.length > 1 && counts[order[0]] === counts[order[1]]) {
      var nn = normalizeName(name);
      if (nn) {
        for (var i = 0; i < order.length; i++) {
          if (normalizeName(reg.products[order[i]].name) === nn) return order[i];
        }
      }
    }
    return order[0];
  }

  var hit = scan(sp.strong);
  if (hit >= 0) return hit;
  // 문자 코드가 없을 때만 바코드(6자리 이상) → 짧은 숫자코드 순으로 판정
  if (!sp.strong.length) {
    hit = scan(sp.weak);
    if (hit >= 0) return hit;
    hit = scan(sp.loose);
    if (hit >= 0) return hit;
  }
  var nn2 = normalizeName(name);
  var byN = nn2 ? reg.byName[nn2] : null;
  return (byN && byN.length === 1) ? byN[0] : -1;
}

// 시뮬/아젠다에서 쓰는 조회 헬퍼 (기존 lookupProductInfo 대체)
function lookupProductInfo(reg, codes, fallbackName) {
  var i = resolveProductIdx(reg, codes, fallbackName);
  if (i < 0) return {};
  var p = reg.products[i];
  return { name: p.name, status: p.status, threshold: p.threshold };
}


// ============================================================
//  헤더에서 "코드로 쓸 만한 열"을 전부 찾아낸다 (병렬 탐색용)
//  TW-히디프의 'KR' / 'TW' 열까지 잡아내는 게 이 함수의 핵심 목적.
// ============================================================
function detectCodeCols(hdrVals) {
  var EXACT   = ['KR', 'TW', 'EAN', 'SKU', '코드', '바코드'];
  var PARTIAL = ['바코드', 'EAN', 'SKU', '품목코드', '상품코드', '마스터코드',
                 '최종코드', '기존코드', '신코드', '구코드', '이지어드민', '자사코드', '거래처코드'];
  var EXCLUDE = /(수량|금액|단가|일자|날짜|재고회전|보유일|합계|평균|등급|비고)/;

  var cols = [];
  for (var c = 0; c < hdrVals.length; c++) {
    var v = String(hdrVals[c] || '').replace(/\n/g, ' ').trim();
    if (!v) continue;
    if (EXCLUDE.test(v)) continue;
    var hit = EXACT.indexOf(v.toUpperCase()) >= 0;
    for (var k = 0; k < PARTIAL.length && !hit; k++) if (v.indexOf(PARTIAL[k]) >= 0) hit = true;
    if (hit && cols.indexOf(c + 1) < 0) cols.push(c + 1);   // 1-based
  }
  return cols;
}

// 값 하나가 "코드처럼 생겼는지" 판단한다.
//  - 영문이 섞여 있으면 코드 (M0082AA5, XP0136OB1 …)
//  - 앞자리를 0으로 채운 숫자면 코드 (00130, 01581 …)  ← TW 탭 A열이 이 형태
//  - 5자리 이상 숫자면 코드 (바코드 8809606770728 …)   ← TW 탭 B열이 이 형태
//  - 소수/3~4자리 맨숫자는 코드 아님 (재고회전율 3.3, 재고보유일수 110 …)
function looksLikeCode_(v) {
  if (v === '' || v === null || v === undefined) return false;
  if (v instanceof Date) return false;
  var s = String(v).trim();
  if (!s || s.charAt(0) === '#') return false;
  if (/[A-Za-z]/.test(s)) return !!codeToken(s);
  if (!/^\d+$/.test(s)) return false;
  if (/^0\d/.test(s)) return true;
  return s.length >= 5;
}

// 헤더가 비어 있는 열에 코드가 들어있는 경우를 데이터로 찾아낸다.
//  TW-메디 / TW-히디프의 A열이 딱 이 경우 — 헤더 칸이 비어 있어서
//  헤더 키워드 탐색만으로는 절대 안 잡힌다.
//  판단 기준: 구분열 왼쪽 + 이름열이 아님 + 값에 영문/숫자 코드가 일정 비율 이상.
function detectUnlabeledCodeCols(data, hdrRowIdx, hdrVals, gubunCol, nameCol, limitCol) {
  var cols = [];
  var maxCol = Math.min(limitCol > 0 ? limitCol - 1 : hdrVals.length, hdrVals.length);
  var scanTo = Math.min(data.length, hdrRowIdx + 400);   // 앞쪽 400행만 표본으로 본다

  for (var c = 0; c < maxCol; c++) {
    if (gubunCol > 0 && c === gubunCol - 1) continue;
    if (nameCol  > 0 && c === nameCol  - 1) continue;
    var h = String(hdrVals[c] || '').replace(/\n/g, ' ').trim();
    if (h) continue;                       // 헤더가 있는 열은 detectCodeCols가 이미 처리

    var seen = 0, codeLike = 0;
    for (var r = hdrRowIdx; r < scanTo; r++) {
      var raw = data[r][c];
      if (raw === '' || raw === null || raw === undefined) continue;
      seen++;
      if (looksLikeCode_(raw)) codeLike++;
    }
    if (seen >= 2 && codeLike / seen >= 0.5) cols.push(c + 1);
  }
  return cols;
}

function findCol(rowVals, keyword, fallback, exactMatch) {
  for (var c = 0; c < rowVals.length; c++) {
    if (!rowVals[c]) continue;
    var cell = String(rowVals[c]).replace(/\n/g, ' ').trim();
    if (exactMatch ? (cell === keyword) : (cell.indexOf(keyword) >= 0)) return c + 1;
  }
  return fallback > 0 ? fallback : -1;
}

function findColMulti(rowVals, keywords, fallback, exactMatch) {
  for (var k = 0; k < keywords.length; k++) {
    var found = findCol(rowVals, keywords[k], -1, exactMatch);
    if (found > 0) return found;
  }
  return fallback > 0 ? fallback : -1;
}

function findHdrRow(sheet, keyword, maxRows, fallback) {
  var scanCols = Math.min(sheet.getLastColumn(), 12);
  for (var r = 1; r <= maxRows; r++) {
    var row = sheet.getRange(r, 1, 1, scanCols).getValues()[0];
    for (var c = 0; c < row.length; c++) {
      if (row[c] && String(row[c]).indexOf(keyword) >= 0) return r;
    }
  }
  return fallback;
}

function findTodayCol(sheet, dateRow) {
  if (!sheet) return -1;
  var today = new Date(); today.setHours(0, 0, 0, 0);
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return -1;
  var vals = sheet.getRange(dateRow, 1, 1, lastCol).getValues()[0];
  for (var c = 0; c < vals.length; c++) {
    if (!vals[c]) continue;
    var d = new Date(vals[c]); d.setHours(0, 0, 0, 0);
    if (!isNaN(d) && d.getTime() === today.getTime()) return c + 1;
  }
  return -1;
}


// ============================================================
//  통합재고 — 순서 저장/복원
// ============================================================
function getOrderSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('__순서저장__');
  if (!sheet) { sheet = ss.insertSheet('__순서저장__'); sheet.hideSheet(); }
  return sheet;
}

// 한 품목이 가질 수 있는 순서키를 "우선순위 순으로 전부" 만든다.
//  저장할 땐 이 키를 모두 기록하고, 복원할 땐 위에서부터 하나씩 찾아본다.
//  이렇게 해두면 나중에 마스터코드가 채워지거나 상품코드가 바뀌어도
//  (= 대표 키가 바뀌어도) 다른 키로 예전 순서를 그대로 찾아낸다.
function buildOrderKeys(master, ean, code, name) {
  var m = String(master || '').trim();
  var e = String(ean || '').trim();
  var c = String(code || '').trim();
  var n = String(name || '').trim().replace(/^\[단종\]\s*/, '');
  var keys = [];
  if (m) keys.push('MASTER_' + m);
  if (n && c) keys.push('NAME_' + n + '|CODE_' + normalizeCode(c));
  if (c) keys.push('CODE_' + normalizeCode(c));
  if (e && e !== '#N/A' && /^\d+$/.test(e)) keys.push('EAN_' + e);
  if (n) keys.push('NAME_' + n);
  return keys;
}

// 저장된 순서표에서 이 품목의 순서를 찾는다 (여러 키를 순서대로 시도)
function lookupOrder(orderMap, master, ean, code, name) {
  var ks = buildOrderKeys(master, ean, code, name);
  for (var i = 0; i < ks.length; i++) {
    var v = orderMap[ks[i]];
    if (v && !isNaN(v) && v > 0) return v;
  }
  return 0;
}

function collectOrderRows() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var outSheet = ss.getSheetByName(TAB.OUT);
  if (!outSheet || outSheet.getLastRow() < 2) return null;
  // 열: A=순서, B=EAN, C=상품코드, D=마스터코드, E=품목명
  var data = outSheet.getRange(2, 1, outSheet.getLastRow() - 1, 5).getValues();
  var saveRows = [], itemCount = 0;
  for (var r = 0; r < data.length; r++) {
    var order = Number(data[r][0]);
    if (isNaN(order) || order <= 0) continue;
    // 대표 키 하나만이 아니라 후보 키를 전부 저장해 둔다 (코드가 바뀌어도 순서가 살아남게)
    var ks = buildOrderKeys(data[r][3], data[r][1], data[r][2], data[r][4]);
    if (!ks.length) continue;
    itemCount++;
    ks.forEach(function(k) { saveRows.push([k, order]); });
  }
  return { rows: saveRows, itemCount: itemCount };
}

// 순서표를 덮어쓰기 전에 항상 직전 내용을 백업해 둔다.
// (자동 트리거가 '순서 저장 → 통합재고 생성' 순으로 돌기 때문에,
//  통합재고가 한 번 잘못 만들어진 상태에서 자동 저장이 돌면 예전 순서가 사라진다.
//  그 사고를 되돌릴 수 있게 하는 안전장치.)
function writeOrderSheet_(res) {
  var orderSheet = getOrderSheet();
  orderSheet.clearContents();
  if (res.rows.length > 0) orderSheet.getRange(1, 1, res.rows.length, 2).setValues(res.rows);
}

function saveCurrentOrderSilent() {
  var res = collectOrderRows();
  if (!res) return;
  writeOrderSheet_(res);
}

function saveCurrentOrder() {
  var res = collectOrderRows();
  if (!res) { safeAlert('통합재고 탭이 없거나 데이터가 없어요!'); return; }
  writeOrderSheet_(res);
  safeAlert('순서 저장 완료! ' + res.itemCount + '개 품목 순서 저장됐어요.');
}

function loadOrderMap() {
  var orderSheet = getOrderSheet();
  var lastRow = orderSheet.getLastRow();
  if (lastRow < 1) return {};
  var data = orderSheet.getRange(1, 1, lastRow, 2).getValues();
  var map = {};
  for (var r = 0; r < data.length; r++) {
    var key   = String(data[r][0] || '').trim();
    var order = Number(data[r][1]);
    if (key && !isNaN(order) && order > 0) map[key] = order;
  }
  return map;
}


// ============================================================
//  통합재고 생성
// ============================================================
/* → 아래 [v3.17] 판으로 옮김 */


function columnLetter_(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}


// ============================================================
//  재고 시뮬레이션 (FCST 탭 폐기 → 실출하 기반 수요 예측)
// ============================================================

const WEEK_HORIZON_COUNT = 45; // 오늘부터 약 10개월치

function buildWeekTable_() {
  const now = new Date();
  const day = now.getDay();
  const mondayOffset = (day === 0) ? -6 : (1 - day);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset);
  const table = {};
  const monthCounters = {};
  for (let i = 0; i < WEEK_HORIZON_COUNT; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i * 7);
    const month = d.getMonth() + 1;
    monthCounters[month] = (monthCounters[month] || 0) + 1;
    const key = month + '_W' + monthCounters[month];
    const lbl = String(month).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
    table[key] = { label: lbl, date: d, order: i };
  }
  return table;
}

const WEEK_TABLE  = buildWeekTable_();
const WEEK_STARTS = Object.fromEntries(Object.entries(WEEK_TABLE).map(([k, v]) => [k, v.label]));

function toNum(v) {
  if (v === null || v === undefined || v === '' || v === '-') return 0;
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
}

function weekKeyOrder(wk) {
  return (WEEK_TABLE[wk] !== undefined) ? WEEK_TABLE[wk].order : 999999;
}

function weekDateLabel(wk) {
  const info = WEEK_TABLE[wk];
  if (!info) return null;
  const d = info.date;
  return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
}

function formatWeekLabel(wk) {
  const info = WEEK_TABLE[wk];
  if (!info) return '';
  return wk.replace('_W', ' W') + ' (' + info.date.getFullYear() + '/' + info.label + ')';
}

function getFutureWeeks() {
  const now = new Date();
  const todayStr = now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0') + '/' + String(now.getDate()).padStart(2, '0');
  const allWeeks = Object.entries(WEEK_STARTS).sort(([ka], [kb]) => weekKeyOrder(ka) - weekKeyOrder(kb));
  const dateToWeekMap = buildDateToWeekMap();
  const curWeekKey = dateToWeekMap[todayStr];
  if (!curWeekKey) return allWeeks;
  const curOrder = weekKeyOrder(curWeekKey);
  return allWeeks.filter(([wk]) => weekKeyOrder(wk) >= curOrder);
}

function buildDateToWeekMap() {
  const map = {};
  const weeks = Object.entries(WEEK_TABLE).sort(([, a], [, b]) => a.order - b.order);
  for (let i = 0; i < weeks.length; i++) {
    const [wkey, info] = weeks[i];
    const start = info.date;
    const end = (i + 1 < weeks.length)
      ? weeks[i + 1][1].date
      : new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
      const lbl = d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
      if (!map[lbl]) map[lbl] = wkey;
    }
  }
  return map;
}

// 포케스팅 관리 대상에서 제외할 비고 키워드
const FORECAST_EXCLUDE_KEYWORDS = ['단종', '재고 미관리', '재고미관리', '관리대상 아님', '관리 안함'];
function isExcludedFromForecast(status) {
  if (!status) return false;
  return FORECAST_EXCLUDE_KEYWORDS.some(kw => status.includes(kw));
}

// 재고 시트에는 있는데 품목정보 탭에 없는 품목을 빈 행으로 자동 추가
// (열 위치는 헤더 기준으로 찾으므로 기존코드 열이 생겨도 안전)
function syncNewItemsToProductInfo(reg, stockTabNames) {
  const pi = reg.prodInfo;
  if (!pi) return 0;
  const M = pi.main;
  const width = pi.header.length;
  const newRows = [];
  const seen = {};

  stockTabNames.forEach(function(tabName) {
    let parsed;
    try { parsed = parseStockSheet(tabName); } catch (e) { return; }
    Object.keys(parsed.productMap).forEach(function(master) {
      const pm = parsed.productMap[master];
      if (seen[master]) return;
      if (resolveProductIdx(reg, pm.codes, pm.productName) >= 0) return;
      seen[master] = true;
      const row = new Array(width).fill('');
      if (M.ean    >= 0) row[M.ean]    = pm.ean || '';
      if (M.final  >= 0) row[M.final]  = master;
      if (M.master >= 0) row[M.master] = pm.oldMaster || '';
      if (M.name   >= 0) row[M.name]   = pm.productName || '';
      newRows.push({ row: row, master: master, oldMaster: pm.oldMaster, ean: pm.ean, name: pm.productName });
    });
  });

  if (newRows.length > 0) {
    const startRow = pi.sheet.getLastRow() + 1;
    pi.sheet.getRange(startRow, 1, newRows.length, width)
      .setValues(newRows.map(function(x) { return x.row; }));
    // 같은 실행 안에서 곧바로 이어지는 buildSimTab 등에도 반영되도록 레지스트리 갱신
    newRows.forEach(function(x) {
      const p = { idx: reg.products.length, codes: [], name: x.name || '', status: '', threshold: null, row: 0 };
      [x.ean, x.master, x.oldMaster].forEach(function(c) {
        const t = codeToken(c);
        if (t && p.codes.indexOf(t) < 0) p.codes.push(t);
      });
      reg.products.push(p);
      p.codes.forEach(function(t) { (reg.byCode[t] = reg.byCode[t] || []).push(p.idx); });
      const nn = normalizeName(p.name);
      if (nn) (reg.byName[nn] = reg.byName[nn] || []).push(p.idx);
    });
  }
  return newRows.length;
}


// ── 재고 시트 파싱 ───────────────────────────────────────────
// [v3.8] 큰 재고 탭을 한 번에 통째로 읽으면 "스프레드시트 서비스가 타임아웃되었습니다"가 난다.
//  → 줄을 나눠 읽고(실패하면 잠깐 쉬고 다시), 한 실행 안에서는 같은 탭을 다시 읽지 않는다.
//  (아젠다는 품목정보 동기화 + 본 계산으로 K-메디 · K-히디프를 두 번씩 읽고 있었다)
var STOCK_READ_CACHE_ = {};
var STOCK_READ_ROWS = 300;
function readSheetValuesChunked_(sh) {
  const key = sh.getSheetId();
  if (STOCK_READ_CACHE_[key]) return STOCK_READ_CACHE_[key];
  const nRows = sh.getLastRow(), nCols = sh.getLastColumn();
  let all = [];
  for (let r = 1; r <= nRows; r += STOCK_READ_ROWS) {
    const n = Math.min(STOCK_READ_ROWS, nRows - r + 1);
    let part = null, lastErr = null;
    for (let attempt = 1; attempt <= 3 && !part; attempt++) {
      try { part = sh.getRange(r, 1, n, nCols).getValues(); }
      catch (e) { lastErr = e; Utilities.sleep(3000 * attempt); }
    }
    if (!part) throw new Error(sh.getName() + ' ' + r + '행 읽기 실패: ' + lastErr.message);
    all = all.concat(part);
  }
  STOCK_READ_CACHE_[key] = all;
  return all;
}

// [v3.14] 셀 메모도 같은 방식(줄 나눠 읽기 + 실행 안 캐시)으로 읽는다
var STOCK_NOTE_CACHE_ = {};
function readSheetNotesChunked_(sh) {
  const key = sh.getSheetId();
  if (STOCK_NOTE_CACHE_[key]) return STOCK_NOTE_CACHE_[key];
  const nRows = sh.getLastRow(), nCols = sh.getLastColumn();
  let all = [];
  for (let r = 1; r <= nRows; r += STOCK_READ_ROWS) {
    const n = Math.min(STOCK_READ_ROWS, nRows - r + 1);
    let part = null, lastErr = null;
    for (let attempt = 1; attempt <= 3 && !part; attempt++) {
      try { part = sh.getRange(r, 1, n, nCols).getNotes(); }
      catch (e) { lastErr = e; Utilities.sleep(3000 * attempt); }
    }
    if (!part) throw new Error(sh.getName() + ' ' + r + '행 메모 읽기 실패: ' + lastErr.message);
    all = all.concat(part);
  }
  STOCK_NOTE_CACHE_[key] = all;
  return all;
}

// [v3.14] 출고 칸에 메모가 달려 있으면 거점 창고 일괄 출고로 보고 일평균에서 뺀다.
//  메모에 "3,000EA" · "3000개" · "3,000 pcs" 처럼 수량이 적혀 있으면 그 수량만 빼고(나머지는 평소 출고),
//  수량이 안 적혀 있으면 그 칸 전체를 뺀다. 반환값 = 일평균 계산에 쓸 수량.
function outQtyExclBulk_(value, note) {
  const v = toNum(value);
  const n = String(note || '').trim();
  if (!n || v <= 0) return v;
  let bulk = 0, found = false;
  n.replace(/([\d][\d,]*)\s*(EA|ea|Ea|개|pcs|PCS)/g, function (m, num) { bulk += Number(num.replace(/,/g, '')) || 0; found = true; return m; });
  if (!found) return 0;
  return Math.max(0, v - bulk);
}

function parseStockSheet(sheetName) {
  const sh = SIM_SS.getSheetByName(sheetName);
  if (!sh) throw new Error(sheetName + ' 탭 없음');
  const all = readSheetValuesChunked_(sh);
  const nRows = all.length;
  const nCols = all[0] ? all[0].length : 0;

  // 날짜 행 탐지 (20개 이상 날짜가 있는 행)
  let dateRow = -1;
  const HEADER_SCAN_ROWS = 25;
  const scanCounts = [];
  for (let r = 0; r < Math.min(HEADER_SCAN_ROWS, nRows); r++) {
    let cnt = 0;
    for (let c = 0; c < nCols; c++) {
      const v = all[r][c];
      if (v instanceof Date) cnt++;
      else if (/^\d{1,2}\/\d{2}/.test(String(v).trim())) cnt++;
    }
    scanCounts.push(cnt);
    if (cnt > 20 && dateRow < 0) dateRow = r;
  }
  if (dateRow < 0) {
    const detail = scanCounts.map((c, i) => (i + 1) + '행:' + c + '개').join(', ');
    throw new Error(sheetName + ': 날짜 행 없음 (nCols=' + nCols + ', nRows=' + nRows + ' / ' + detail + ')');
  }

  // 날짜 라벨은 연도까지 포함 (같은 MM/DD가 다른 해와 충돌하는 걸 방지)
  const dateColMap = {};
  let inferredYear = null, prevMonth = null;
  for (let c = 0; c < nCols; c++) {
    const v = all[dateRow][c];
    let mm = null, dd = null, yyyy = null;
    if (v instanceof Date) { mm = v.getMonth() + 1; dd = v.getDate(); yyyy = v.getFullYear(); }
    else {
      const m = String(v).trim().match(/^(\d{1,2})\/(\d{2})/);
      if (m) { mm = parseInt(m[1], 10); dd = parseInt(m[2], 10); }
    }
    if (mm === null) continue;
    if (yyyy === null) {
      if (inferredYear === null) inferredYear = new Date().getFullYear();
      if (prevMonth !== null && mm < prevMonth - 1) inferredYear++;
      yyyy = inferredYear;
    } else inferredYear = yyyy;
    prevMonth = mm;
    const lbl = yyyy + '/' + String(mm).padStart(2, '0') + '/' + String(dd).padStart(2, '0');
    if (!dateColMap[lbl]) dateColMap[lbl] = c;
  }

  // 코드/구분 열 탐지 (0-based)
  let masterCol = -1, oldMasterCol = -1, labelCol = -1, eanCol = -1, adminCol = -1, nameCol = -1;
  for (let r = 0; r < Math.min(HEADER_SCAN_ROWS, nRows); r++) {
    for (let c = 0; c < nCols; c++) {
      const v = String(all[r][c]).replace(/\n/g, ' ').trim();
      if (!v) continue;
      if (masterCol    < 0 && (v === '마스터코드' || v === '마스터 코드')) masterCol = c;
      if (oldMasterCol < 0 && (v.indexOf('(구)마스터') >= 0 || v === '상품코드' || v === '품목코드')) oldMasterCol = c;
      if (labelCol     < 0 && (v === '구분' || v === '배송일기준')) labelCol = c;
      if (eanCol       < 0 && (v === 'EAN' || v === '바코드')) eanCol = c;
      if (adminCol     < 0 && v.indexOf('이지어드민') >= 0) adminCol = c;
      if (nameCol      < 0 && (v === '품목명' || v === '상품명')) nameCol = c;
    }
    if (masterCol >= 0 && labelCol >= 0) break;
  }
  if (masterCol < 0 || labelCol < 0) throw new Error(sheetName + ': 마스터코드/구분 컬럼 없음');

  const productMap = {};
  let curMaster = '', curEAN = '', curOld = '', curAdm = '', curName = '';
  for (let r = 0; r < nRows; r++) {
    const mc    = String(all[r][masterCol] || '').trim();
    const label = String(all[r][labelCol] || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();

    if (mc && mc.length >= 4 && /^[A-Z]/.test(mc) && !mc.includes('#') && !mc.includes('/')) {
      if (mc !== curMaster) { curMaster = mc; curEAN = ''; curOld = ''; curAdm = ''; curName = ''; }
    }
    if (eanCol >= 0) {
      const eanV = String(all[r][eanCol] || '').trim();
      if (!curEAN && eanV && eanV !== '#N/A' && /^\d+$/.test(eanV)) curEAN = eanV;
    }
    if (oldMasterCol >= 0) {
      const ov = String(all[r][oldMasterCol] || '').trim();
      if (!curOld && ov && ov.indexOf('#') < 0) curOld = ov;
    }
    if (adminCol >= 0) {
      const av = String(all[r][adminCol] || '').trim();
      if (!curAdm && av && av.indexOf('#') < 0) curAdm = av;
    }
    if (nameCol >= 0) {
      const nv = String(all[r][nameCol] || '').trim();
      if (!curName && nv) curName = nv;
    }

    if (!curMaster || !label) continue;

    if (!productMap[curMaster]) {
      let pname = curName;
      if (!pname) {   // 이름 열을 못 찾았을 때의 폴백 (기존 휴리스틱)
        for (let dc = -4; dc <= 8; dc++) {
          const pc = masterCol + dc;
          if (pc < 0 || pc === masterCol || pc === labelCol || pc >= nCols) continue;
          const v = String(all[r][pc] || '').trim();
          if (v.length > 3 && !/^\d+$/.test(v) && !/^[A-Z]\d+/.test(v) && !/^#/.test(v)) { pname = v; break; }
        }
      }
      productMap[curMaster] = { rows: {}, rowsAll: {}, productName: pname, ean: '', oldMaster: '', admin: '', codes: [] };
    }
    const pm = productMap[curMaster];
    if (!pm.ean       && curEAN)  pm.ean       = curEAN;
    if (!pm.oldMaster && curOld)  pm.oldMaster = curOld;
    if (!pm.admin     && curAdm)  pm.admin     = curAdm;
    if (!pm.productName && curName) pm.productName = curName;
    pm.codes = [curMaster, pm.oldMaster, pm.ean, pm.admin].filter(Boolean);

    if (!pm.rows[label]) pm.rows[label] = r;
    if (!pm.rowsAll[label]) pm.rowsAll[label] = [];
    pm.rowsAll[label].push(r);
  }

  return { all, dateColMap, productMap };
}

// [v3.17f] 원본 재고시트의 일평균 줄로 주별 출고예상 — 없으면 null(예전 계산)
//  메디 '일 평균'. 오늘 뒤 날짜 칸 값을 주마다 더한다(복사본에 날짜 칸이 없는 날은 마지막 값).
function srcDailyPlan_(pm, all, sortedDates, dateToWeekMap, futureWeeks, todayLbl, stockTabName) {
  if (stockTabName !== TAB.K_MEDI) return null;   // 히디프 '수요예측_물류팀' 칸의 뜻(일 · 주 단위)을 아직 확인 못 함 — 예전 계산
  const want = ['일평균'];
  const key = Object.keys(pm.rows).find(l => want.indexOf(l.replace(/\s/g, '')) >= 0);
  if (key === undefined) return null;
  const ri = pm.rows[key];
  const has = v => v !== '' && v !== null && v !== undefined && String(v).trim() !== '';
  const fut = sortedDates.filter(([d]) => d > todayLbl);
  const firstV = fut.map(([, c]) => all[ri][c]).find(has);
  if (firstV === undefined) return null;
  const byWeek = {};
  let last = null;
  for (const [d, col] of fut) {
    if (has(all[ri][col])) last = toNum(all[ri][col]);
    if (last === null) continue;
    const wk = dateToWeekMap[d];
    if (!wk) continue;
    byWeek[wk] = byWeek[wk] || { sum: 0, days: 0 };
    byWeek[wk].sum += last; byWeek[wk].days++;
  }
  const curWk = dateToWeekMap[todayLbl];
  const vals = futureWeeks.map(([wk]) => {
    const b = byWeek[wk];
    if (wk === curWk) return b ? Math.round(b.sum) : 0;            // 이번 주는 오늘 뒤 날짜만
    if (!b) return Math.round(last * 7);                            // 복사본에 날짜 칸이 없는 주
    return Math.round(b.sum + Math.max(0, 7 - b.days) * last);
  });
  return { vals: vals, daily: Math.round(toNum(firstV)) };
}

// 입고예정 라벨 판별 ('실입고_물류팀'처럼 이미 입고완료된 과거실적은 제외)
function isIncomingLabel(label, stockTabName) {
  if (stockTabName === TAB.K_MEDI) return label.includes('입고') && label.includes('예정');
  return label.includes('RTF') || (label.includes('입고') && label.includes('예정'));
}


function createSimulationTabs() {
  ensureDailyTrigger_();   // [v3.17c]
  try {
    // [v3.17d] K-메디 · K-히디프 복사본이 오늘 것이 아니면(자동 가져오기가 안 돈 날) 먼저 알린다
    const stale = stockCopyStale_([TAB.K_MEDI, TAB.K_HIDIF]);
    if (stale) {
      const ui = SpreadsheetApp.getUi();
      const ans = ui.alert('재고 복사본이 오늘 것이 아닙니다',
        stale + '\n\n시뮬은 이 복사본으로 계산합니다(원본에서 바뀐 입고예정 · 재고가 안 보임).\n' +
        '먼저 메뉴 \'📥 재고시트 가져오기\'를 하는 게 맞습니다.\n\n그래도 지금 복사본으로 시뮬을 만들까요?',
        ui.ButtonSet.YES_NO);
      if (ans !== ui.Button.YES) return;
    } else {
      safeAlert('시뮬레이션 탭 생성을 시작합니다. 확인을 누르면 시작.');
    }
    const futureWeeks = getFutureWeeks();
    const reg         = buildProductRegistry();
    const addedCount  = syncNewItemsToProductInfo(reg, [TAB.K_MEDI, TAB.K_HIDIF]);
    buildSimTab(TAB.SIM_MEDI,  TAB.K_MEDI,  futureWeeks, reg);
    buildSimTab(TAB.SIM_HIDIF, TAB.K_HIDIF, futureWeeks, reg);
    safeAlert('✅ 완료! 시뮬-메디 / 시뮬-히디프 탭이 생성됐습니다.' +
      (addedCount > 0 ? '\n📋 품목정보 탭에 신규 품목 ' + addedCount + '개 행 추가됨 — 상태/임계치 확인해주세요!' : ''));
  } catch (e) {
    safeAlert('❌ 오류: ' + e.message);
    Logger.log(e.stack);
  }
}

function buildSimTab(simTabName, stockTabName, futureWeeks, reg) {
  const { all, dateColMap, productMap } = parseStockSheet(stockTabName);
  // [v3.14] 출고 칸 메모(거점 창고 일괄 출고 표시) — 못 읽으면 메모 없이 계산
  let stockNotes = null;
  try { stockNotes = readSheetNotesChunked_(SIM_SS.getSheetByName(stockTabName)); }
  catch (e) { Logger.log('[buildSimTab] ' + stockTabName + ' 메모 읽기 실패 — 일괄 출고 제외 없이 계산: ' + e.message); }
  const outAt = (ri, col) => outQtyExclBulk_(all[ri][col], stockNotes && stockNotes[ri] ? stockNotes[ri][col] : '');

  const STOCK_LABEL = stockTabName === TAB.K_MEDI ? '가용 재고' : '재고';
  const dateToWeekMap = buildDateToWeekMap();

  const todayDate = new Date();
  const todayLbl  = todayDate.getFullYear() + '/' + String(todayDate.getMonth() + 1).padStart(2, '0') + '/' + String(todayDate.getDate()).padStart(2, '0');
  const todayWeekKey = dateToWeekMap[todayLbl] || '';

  const sortedDates   = Object.entries(dateColMap).sort(([a], [b]) => a.localeCompare(b));
  const pastDates     = sortedDates.filter(([d]) => d <= todayLbl);
  const recentActCols = pastDates.slice(-7).map(([, col]) => col);

  // [v3.16] 탭을 새로 만들고 지우지 않는다(무거운 파일에서 타임아웃 원인).
  //  계산은 아래에서 메모리로 다 끝내고, 마지막에 기존 시뮬 탭에 값을 덮어쓴다.
  cleanupTmpTab_(simTabName + '_작성중');

  const weekLabels = futureWeeks.map(([wk, d]) => wk.replace('_W', ' W') + '\n(' + d + ')');
  // [v3.4] A1(마스터코드 머리글)에 업데이트 일시
  const header = ['마스터코드\n' + stampText_(), '구분', '제품명', '합계', '비고', '일출고\n평균', '금일\n재고', ...weekLabels];

  const dataRows = [];
  const discRowNums = [];
  let r = 2;
  const simCfg = readSimSettings_(stockTabName);   // [v3.10] 브랜드별 이벤트 기간 · 평시 기준 기간 ('시뮬설정' 탭)

  for (const master of Object.keys(productMap)) {
    const pm = productMap[master];
    if (pm.rows[STOCK_LABEL] === undefined) continue;

    // [변경] 마스터코드 하나가 아니라 (마스터/구마스터/EAN/이지어드민) 병렬 조회
    const info   = lookupProductInfo(reg, pm.codes, pm.productName);
    const pname  = info.name || pm.productName || master;
    const status = info.status || '';

    if (isExcludedFromForecast(status)) continue;
    if (info.threshold !== null && info.threshold !== undefined && info.threshold !== '') {
      const firstDate = futureWeeks[0]?.[0];
      const col = firstDate ? dateColMap[weekDateLabel(firstDate)] : undefined;
      const curStock = col !== undefined ? toNum(all[pm.rows[STOCK_LABEL]][col]) : 0;
      if (curStock <= info.threshold) continue;
    }

    const actualRowIdx = Object.entries(pm.rows).find(([label]) => {
      if (stockTabName === TAB.K_MEDI) return label.includes('B2C') && label.includes('출고');
      return label.includes('실출하');
    })?.[1];

    let actualDailyAvg = 0;
    if (actualRowIdx !== undefined && recentActCols.length > 0) {
      const actSum = recentActCols.reduce((s, col) => s + outAt(actualRowIdx, col), 0);   // [v3.14] 메모 달린 일괄 출고 제외
      actualDailyAvg = Math.round(actSum / recentActCols.length);
    }
    const weeklyDemand = actualDailyAvg * 7;

    const stockVals = futureWeeks.map(([wk]) => {
      const col = dateColMap[weekDateLabel(wk)];
      if (col !== undefined) {
        const v = toNum(all[pm.rows[STOCK_LABEL]][col]);
        if (v !== 0) return v;
      }
      for (const [dateLbl, c] of Object.entries(dateColMap)) {
        if (dateToWeekMap[dateLbl] !== wk) continue;
        const v = toNum(all[pm.rows[STOCK_LABEL]][c]);
        if (v !== 0) return v;
      }
      return 0;
    });

    const incomingRowIdxs = [];
    Object.keys(pm.rowsAll).forEach(lbl => {
      if (isIncomingLabel(lbl, stockTabName)) incomingRowIdxs.push(...pm.rowsAll[lbl]);
    });
    const incomingByWeek = {};
    incomingRowIdxs.forEach(idx => {
      for (const [dateLbl, col] of Object.entries(dateColMap)) {
        const wk = dateToWeekMap[dateLbl];
        if (!wk) continue;
        const v = toNum(all[idx][col]);
        if (v > 0) incomingByWeek[wk] = (incomingByWeek[wk] || 0) + v;
      }
    });
    const incomingVals = futureWeeks.map(([wk]) => incomingByWeek[wk] || 0);

    const todayCol = dateColMap[todayLbl] !== undefined ? dateColMap[todayLbl] : -1;
    let todayStock = 0;
    if (todayCol >= 0) {
      todayStock = toNum(all[pm.rows[STOCK_LABEL]][todayCol]);
      if (todayStock === 0) {
        for (const [dl, c] of Object.entries(dateColMap)) {
          if (Math.abs(c - todayCol) <= 3) {
            const v = toNum(all[pm.rows[STOCK_LABEL]][c]);
            if (v !== 0) { todayStock = v; break; }
          }
        }
      }
    }

    const thisWeekIncoming = todayWeekKey ? (incomingByWeek[todayWeekKey] || 0) : 0;

    // [v3.11] 시뮬재고 = 평시 적용 시뮬 (따로 줄을 늘리지 않고 기존 [시뮬재고]를 이걸로 바꿈)
    //  · 평시 일평균 = 평시 기준 기간(기본: 이벤트 전달)의 출고 합 ÷ 날짜 수
    //  · 이벤트 일평균 = 이벤트 시작일 ~ (종료일과 오늘 중 빠른 날)
    //  · 주별 출고 = 이벤트 종료일이 낀 주까지는 최근 7일 추세 → 그 다음 주부터는 평시 일평균 × 7
    //               (이벤트 설정이 없으면 처음부터 평시). 수동보정_물류팀 값은 쓰지 않는다.
    const outInRange = (from, to) => {
      if (actualRowIdx === undefined || !from || !to || from > to) return null;
      let sum = 0, days = 0;
      for (const [d, col] of sortedDates) {
        if (d < from || d > to) continue;
        sum += outAt(actualRowIdx, col); days++;   // [v3.14] 메모 달린 일괄 출고 제외
      }
      return days ? { sum: sum, days: days, avg: sum / days } : null;
    };
    const base = outInRange(simCfg.baseStart, simCfg.baseEnd);
    const baseAvg = base ? Math.round(base.avg) : null;
    const ev = simCfg.evStart ? outInRange(simCfg.evStart, simCfg.evEnd < todayLbl ? simCfg.evEnd : todayLbl) : null;
    const nowAvg = ev ? ev.avg : actualDailyAvg;
    const nowName = ev ? '이벤트' : '최근7일';
    const pct = (base && base.avg > 0) ? Math.round((nowAvg / base.avg - 1) * 100) : null;
    // [v3.14] 계산 구간(평시 기준 시작 ~ 오늘)에서 메모로 뺀 일괄 출고량
    let bulkExcl = 0;
    if (actualRowIdx !== undefined) {
      const from = [simCfg.baseStart, simCfg.evStart].filter(Boolean).sort()[0] || todayLbl;
      for (const [d, col] of sortedDates) {
        if (d < from || d > todayLbl) continue;
        bulkExcl += toNum(all[actualRowIdx][col]) - outAt(actualRowIdx, col);
      }
      for (const col of recentActCols) {   // 최근 7일이 위 구간 밖이어도 포함
        const d = sortedDates.find(([, c]) => c === col)?.[0];
        if (d && d < from) bulkExcl += toNum(all[actualRowIdx][col]) - outAt(actualRowIdx, col);
      }
    }
    // [v3.17f] 원본 재고시트(메디)의 '일 평균' 줄이 있으면 그 값으로 주마다 뺀다
    //  — 원본 '가용 재고'가 줄어드는 것과 같은 출고. 이번 주는 오늘 뒤 날짜만 · 칸이 비면 바로 앞 값을 이어 씀.
    const srcPlan = srcDailyPlan_(pm, all, sortedDates, dateToWeekMap, futureWeeks, todayLbl, stockTabName);
    const srcDaily = srcPlan ? srcPlan.daily : null;
    const compareText = (srcDaily !== null ? '원본 일평균 ' + srcDaily + ' · ' : '') + nowName + ' ' + Math.round(nowAvg) + ' / 평시 ' + (baseAvg === null ? '-' : baseAvg) +
                        (pct === null ? '' : ' (' + (pct >= 0 ? '+' : '') + pct + '%)') +
                        (bulkExcl > 0 ? ' · 일괄출고 ' + bulkExcl.toLocaleString() + ' 제외' : '');

    let planVals = futureWeeks.map(([wk]) => {
      const inEvent = simCfg.evEnd && weekDateLabel(wk) <= simCfg.evEnd;
      return (inEvent || baseAvg === null) ? weeklyDemand : baseAvg * 7;
    });
    if (srcPlan) planVals = srcPlan.vals;
    const simVals = [];
    let simStock = todayStock > 0 ? todayStock : (stockVals[0] || 0);
    for (let i = 0; i < futureWeeks.length; i++) {
      simStock = simStock + incomingVals[i] - planVals[i];
      simVals.push(simStock);
    }
    const soldOutIdx = simVals.findIndex(v => v < 0);
    const soldOutText = '품절예상: ' + (soldOutIdx < 0 ? '없음' : formatWeekLabel(futureWeeks[soldOutIdx][0]));
    const planLabel = '[출고예상]';

    const isDisc = status.includes('단종');

    // 출고예상 줄: 합계 = 최근7일 일평균, 비고 = 이벤트(또는 최근7일) vs 평시 비교, 일출고평균 = 평시 일평균
    dataRows.push([master, '[재고]',     pname, '',                                 status,      actualDailyAvg, todayStock,             ...stockVals]);
    dataRows.push([master, '[입고예정]', '',    incomingVals.reduce((a, b) => a + b, 0), '',      '',             thisWeekIncoming || '', ...incomingVals]);
    dataRows.push([master, planLabel,    '',    actualDailyAvg,                     compareText, srcDaily !== null ? srcDaily : (baseAvg === null ? '' : baseAvg), '',     ...planVals]);
    dataRows.push([master, '[시뮬재고]', pname, '',                                 soldOutText, '',             '',                     ...simVals]);

    if (isDisc) discRowNums.push({ r1: r, r4: r + 3 });
    r += SIM_BLOCK;
  }

  // [v3.16] 기존 시뮬 탭에 값만 덮어쓴다 (없으면 그때만 새로 만듦).
  //  서식은 그 다음에 건다 — 서식 중에 시간 초과가 나도 새 숫자는 이미 들어가 있다.
  const sh = getOrCreateTab_(simTabName);
  overwriteTab_(sh, [header].concat(dataRows));
  SpreadsheetApp.flush();

  try {
    formatSimTab_(sh, header, weekLabels, dataRows.length, discRowNums);
  } catch (e) {
    Logger.log('[buildSimTab] ' + simTabName + ' 서식 실패(숫자는 반영됨): ' + e.message);
  }
}

// [v3.6] 시뮬 탭 서식. 서버 호출 한 번이 무거우면 "스프레드시트 서비스 타임아웃"이 나서,
//  색 · 굵기는 칸별 배열로 한 번에, 마이너스 표시는 수식 규칙 하나로, 테두리는 50개씩 나눠 건다.
function formatSimTab_(sh, header, weekLabels, nData, discRowNums) {
  const W = header.length;
  // [v3.16] 탭을 재사용하므로 머리글 서식 · 틀 고정도 여기서 건다
  sh.getRange(1, 1, 1, W).setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
  if (sh.getFrozenRows() !== 1) sh.setFrozenRows(1);
  if (sh.getFrozenColumns() !== 5) sh.setFrozenColumns(5);
  if (nData > 0) {
    // 예전 실행의 품목 테두리 지우기 (품목 수가 바뀌면 칸이 어긋나므로)
    sh.getRange(2, 1, nData, W).setBorder(false, false, false, false, false, false);
    const bg = [], fw = [], fc = [];
    for (let i = 0; i < nData; i++) {
      const mod = i % SIM_BLOCK;
      const color = mod === 0 ? '#fff2cc' : (mod === 3 ? '#d9ead3' : null);
      const weight = (mod === 0 || mod === 3) ? 'bold' : 'normal';
      bg.push(new Array(W).fill(color));
      fw.push(new Array(W).fill(weight));
      fc.push(new Array(W).fill(null));
    }
    for (const { r1, r4 } of discRowNums) {
      [r1, r4].forEach(function (rn) {
        const i = rn - 2;
        if (i < 0 || i >= nData) return;
        bg[i][2] = '#f9cb9c'; fc[i][2] = '#b45309'; fw[i][2] = 'bold';
      });
    }
    const body = sh.getRange(2, 1, nData, W);
    body.setBackgrounds(bg);
    body.setFontWeights(fw);
    body.setFontColors(fc);
    body.setFontSize(10);

    // 조건부 서식: [시뮬재고] 행의 마이너스 — 범위 하나 + 수식 규칙 하나
    const negRange = sh.getRange(2, 8, nData, W - 7);
    sh.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND($B2="[시뮬재고]", H2<0)')
      .setBackground('#f4cccc').setFontColor('#cc0000')
      .setRanges([negRange]).build()]);

    sh.getRange(2, 4, nData, 1).setNumberFormat('#,##0');
    sh.getRange(2, 6, nData, 2).setNumberFormat('#,##0');
    sh.getRange(2, 8, nData, weekLabels.length).setNumberFormat('#,##0');
  }

  // [v3.16] 시트 끝까지가 아니라 데이터가 있는 줄까지만 필터
  if (!sh.getFilter()) sh.getRange(1, 1, nData + 1, W).createFilter();

  sh.setColumnWidth(1, 130); sh.setColumnWidth(2, 90); sh.setColumnWidth(3, 280);
  sh.setColumnWidth(4, 90);  sh.setColumnWidth(5, 110); sh.setColumnWidth(6, 75); sh.setColumnWidth(7, 80);
  sh.setColumnWidths(8, W - 7, 75);
  sh.getRange(1, 3, nData + 1, 1).setWrap(false);

  // 품목(4줄)마다 굵은 테두리 — 50개씩 나눠서
  const lastColL = columnLetter_(W);
  const boxes = [];
  for (let i = 0; i + SIM_BLOCK - 1 < nData; i += SIM_BLOCK) boxes.push('A' + (i + 2) + ':' + lastColL + (i + 1 + SIM_BLOCK));
  for (let k = 0; k < boxes.length; k += 50) {
    sh.getRangeList(boxes.slice(k, k + 50)).setBorder(
      true, true, true, true, null, null, '#555555', SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  }
}

// [v3.3] 시뮬레이션 탭 하나만 만든다 — 자동 실행에서 탭마다 실행을 나누려고 쓴다.
//  오류를 삼키지 않아서 '__자동실행기록__'에 실패 사유가 남는다.
function createSimTabMedi()  { createSimTabOne_(TAB.SIM_MEDI,  TAB.K_MEDI); }
function createSimTabHidif() { createSimTabOne_(TAB.SIM_HIDIF, TAB.K_HIDIF); }
function createSimTabOne_(simTabName, stockTabName) {
  const futureWeeks = getFutureWeeks();
  const reg         = buildProductRegistry();
  syncNewItemsToProductInfo(reg, [stockTabName]);
  buildSimTab(simTabName, stockTabName, futureWeeks, reg);
}


// ============================================================
//  포케스팅 아젠다
// ============================================================
function createFcstAgenda() {
  ensureDailyTrigger_();   // [v3.17c]
  try {
    createFcstAgenda_();
  } catch (e) {
    safeAlert('❌ 오류: ' + e.message);
    Logger.log(e.stack);
  }
}

// [v3.7] 본체 — 오류를 그대로 던진다(자동 실행 기록에 ❌와 사유가 남게). 메뉴는 위 createFcstAgenda.
function createFcstAgenda_() {
  {
    // [v3.13] 아젠다 = 시뮬 탭의 [시뮬재고] 기준.
    //  재고 탭을 다시 계산하지 않고 시뮬-메디 / 시뮬-히디프에 이미 나온 값을 그대로 읽는다.
    //  → 아젠다의 품절 주차가 시뮬재고와 항상 같다. (시뮬을 먼저 돌린 뒤 아젠다를 돌려야 최신)
    const dateToWeekMap = buildDateToWeekMap();
    const now = new Date();
    const todayLbl = now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0') + '/' + String(now.getDate()).padStart(2, '0');
    const todayWeekKey = dateToWeekMap[todayLbl];
    const todayWeekOrder = (todayWeekKey !== undefined) ? weekKeyOrder(todayWeekKey) : 0;

    const orderReview = [], scheduleAdj = [];

    [[TAB.SIM_MEDI, '메디테라피'], [TAB.SIM_HIDIF, '히디프']].forEach(function ([simTab, brand]) {
      const sh = SIM_SS.getSheetByName(simTab);
      if (!sh || sh.getLastRow() < 2) throw new Error(simTab + ' 탭이 없거나 비어 있어요. 시뮬레이션을 먼저 실행하세요.');
      const vals = readSheetValuesChunked_(sh);
      const hdr = vals[0];
      const FIRST_WEEK_COL = 7;   // H열부터 주차 (0부터 셈)
      // 머리글 "11 W2\n(11/16)" → 주차 키 "11_W2"
      const weekKeys = hdr.slice(FIRST_WEEK_COL).map(h => String(h).split('\n')[0].trim().replace(' W', '_W'));

      let item = null;
      const flush = () => {
        if (!item || !item.sim) return;
        const minusIdx = item.sim.findIndex(v => toNum(v) < 0);
        if (minusIdx < 0) return;
        const firstMinusWeek = weekKeys[minusIdx];
        const minusOrder = weekKeyOrder(firstMinusWeek);
        const isWithin8Weeks = (minusOrder - todayWeekOrder) <= 8;
        const inc = item.inc || [];
        const incIdx = [];
        for (let i = minusIdx; i < weekKeys.length; i++) if (toNum(inc[i]) > 0) incIdx.push(i);
        const hasFutureIncoming = incIdx.length > 0;
        const firstIncomingLabel = hasFutureIncoming ? formatWeekLabel(weekKeys[incIdx[0]]) : '-';
        const firstIncomingQty = hasFutureIncoming ? toNum(inc[incIdx[0]]) : '-';
        const futureTotalIncoming = incIdx.reduce((sum, i) => sum + toNum(inc[i]), 0);

        const row = [brand, item.master, item.name, item.status, formatWeekLabel(firstMinusWeek),
                     toNum(item.sim[minusIdx]), firstIncomingLabel, firstIncomingQty,
                     futureTotalIncoming > 0 ? futureTotalIncoming : '-'];
        if (hasFutureIncoming) scheduleAdj.push({ order: minusOrder, row });
        else if (isWithin8Weeks) orderReview.push({ order: minusOrder, row });
      };

      for (let r = 1; r < vals.length; r++) {
        const label = String(vals[r][1] || '').trim();
        if (label === '[재고]') {
          flush();
          item = { master: String(vals[r][0] || '').trim(), name: String(vals[r][2] || '').trim(),
                   status: String(vals[r][4] || '').trim(), inc: null, sim: null };
        } else if (item && label === '[입고예정]') {
          item.inc = vals[r].slice(FIRST_WEEK_COL);
        } else if (item && label === '[시뮬재고]') {
          item.sim = vals[r].slice(FIRST_WEEK_COL);
        }
      }
      flush();
    });

    orderReview.sort((a, b) => a.order - b.order);
    scheduleAdj.sort((a, b) => a.order - b.order);
    const orderReviewRows = orderReview.map(x => x.row);
    const scheduleAdjRows = scheduleAdj.map(x => x.row);

    // [v3.7] 기존 탭을 먼저 지우지 않는다 — 숨긴 '_작성중' 탭에 다 만든 뒤 바꿔 끼운다.
    //  (예전엔 지운 직후 새 탭 만들기가 시간 초과되면 아젠다 탭이 아예 사라졌다)
    // [v3.16] 탭을 새로 만들고 지우지 않는다 — 기존 아젠다 탭을 비우고 다시 채운다.
    const AGENDA_TAB = '포케스팅 아젠다';
    cleanupTmpTab_(AGENDA_TAB + '_작성중');
    const sh = getOrCreateTab_(AGENDA_TAB, 2);
    retry_('아젠다 탭 비우기', function () {
      const lr = Math.max(sh.getLastRow(), 1), lc = Math.max(sh.getLastColumn(), 9);
      const rg = sh.getRange(1, 1, lr, lc);
      rg.breakApart();
      rg.clear();
    });

    const COL_HEADERS = ['브랜드', '마스터코드', '품목명', '비고', '최초 마이너스 주차',
                         '예상 부족수량', '첫 입고예정 주차', '첫 입고예정 수량', '입고예정 합계'];
    let row = 1;

    sh.getRange(row, 1, 1, 9).merge().setValue('[' + stampText_() + ']  🚨 발주 검토 필요 품목 (오늘 기준 8주 이내 재고 마이너스 예상)')
      .setBackground('#f4cccc').setFontColor('#cc0000').setFontWeight('bold').setFontSize(12); row++;
    sh.getRange(row, 1, 1, 9).setValues([COL_HEADERS]).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold'); row++;
    if (orderReview.length > 0) {
      sh.getRange(row, 1, orderReview.length, 9).setValues(orderReviewRows);
      sh.getRange(row, 6, orderReview.length, 1).setBackground('#fee2e2').setFontColor('#cc0000').setFontWeight('bold');
      row += orderReview.length;
    } else {
      sh.getRange(row, 1, 1, 9).merge().setValue('✅ 8주 이내 발주 검토 필요 품목 없음')
        .setBackground('#d9ead3').setFontColor('#166534').setHorizontalAlignment('center'); row++;
    }
    row++;

    sh.getRange(row, 1, 1, 9).merge().setValue('⚠️ 일정 조율 필요 품목 (입고예정 전에 재고 마이너스 예상)')
      .setBackground('#fce8d5').setFontColor('#b45309').setFontWeight('bold').setFontSize(12); row++;
    sh.getRange(row, 1, 1, 9).setValues([COL_HEADERS]).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold'); row++;
    if (scheduleAdj.length > 0) {
      sh.getRange(row, 1, scheduleAdj.length, 9).setValues(scheduleAdjRows);
      sh.getRange(row, 6, scheduleAdj.length, 1).setBackground('#fef9c3').setFontColor('#854d0e').setFontWeight('bold');
      row += scheduleAdj.length;
    } else {
      sh.getRange(row, 1, 1, 9).merge().setValue('✅ 일정 조율 필요 품목 없음')
        .setBackground('#d9ead3').setFontColor('#166534').setHorizontalAlignment('center'); row++;
    }

    sh.getRange(1, 6, row, 1).setNumberFormat('#,##0');
    sh.getRange(1, 8, row, 2).setNumberFormat('#,##0');
    [120, 130, 250, 100, 150, 110, 130, 100, 110].forEach((w, i) => sh.setColumnWidth(i + 1, w));

    SpreadsheetApp.flush();

    safeAlert(`✅ 포케스팅 아젠다 완료!\n발주 검토: ${orderReview.length}건\n일정 조율: ${scheduleAdj.length}건`);
  }
}


// ============================================================
//  AP탭(구매팀 업무 한판) 입고일/수량 ↔ K-메디/K-히디프 입고예정 대조
// ============================================================
const AP_FILE_ID      = '1pmCAw1qqxUOlQGtYJhq672ieg1w0cGJMC-KiDB66fzs';
const AP_SHEET_NAME   = 'AP';
const AP_RESULT_SHEET = '입고일치확인';

/* → 아래 [v3.17] 판으로 옮김 */

function toDateLabel(v) {
  if (v instanceof Date) {
    return v.getFullYear() + '/' + String(v.getMonth() + 1).padStart(2, '0') + '/' + String(v.getDate()).padStart(2, '0');
  }
  const s = String(v || '').trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '/' + String(+m[2]).padStart(2, '0') + '/' + String(+m[3]).padStart(2, '0');
  return null;
}

// 마스터코드별 "입고예정" 날짜별 수량 + 모든 별칭 코드로 조회 가능한 인덱스
function buildIncomingByDateMap(stockTabName) {
  const { all, dateColMap, productMap } = parseStockSheet(stockTabName);
  const byCode = {};
  Object.keys(productMap).forEach(master => {
    const pm = productMap[master];
    const incomingByDate = {};
    Object.keys(pm.rowsAll).forEach(lbl => {
      if (!isIncomingLabel(lbl, stockTabName)) return;
      pm.rowsAll[lbl].forEach(rowIdx => {
        Object.entries(dateColMap).forEach(([dateLbl, col]) => {
          const v = toNum(all[rowIdx][col]);
          if (v > 0) incomingByDate[dateLbl] = (incomingByDate[dateLbl] || 0) + v;
        });
      });
    });
    const entry = { master, incomingByDate };
    pm.codes.forEach(c => { const t = codeToken(c); if (t && !byCode[t]) byCode[t] = entry; });
  });
  return { byCode };
}


// ============================================================
//  [진단용] 특정 코드가 포함된 행을 K-메디/K-히디프에서 찾아 원본 열 값을 로그로 출력
// ============================================================
function debugInspectItem() {
  const SEARCH = 'H0020AA2';   // ← 확인하고 싶은 코드로 바꾸고 실행

  [TAB.K_MEDI, TAB.K_HIDIF].forEach(function(tabName) {
    const sh = SIM_SS.getSheetByName(tabName);
    if (!sh) { Logger.log(tabName + ': 탭 없음'); return; }
    const all = sh.getDataRange().getValues();
    Logger.log('=== ' + tabName + ' (검색어: ' + SEARCH + ') ===');
    let found = 0;
    for (let r = 0; r < all.length; r++) {
      const rowPreview = all[r].slice(0, 10).map(function(v) {
        if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'MM/dd');
        return String(v);
      }).join(' | ');
      if (rowPreview.indexOf(SEARCH) >= 0) { found++; Logger.log('행 ' + (r + 1) + ': ' + rowPreview); }
    }
    Logger.log(tabName + ' 총 ' + found + '개 행 매칭됨');
  });
}


// ============================================================
//  [v3 · v3.17e] 재고시트 가져오기 (IMPORTRANGE 대신 값 직접 복사)
//   원본은 해마다 새 파일이다(STOCK_SRC). 날짜 칸은 그 날짜가 속한 해의 파일에서 가져온다
//   (2026년 날짜 = 2026 파일, 2027년 날짜 = 2027 파일). 품목 줄(왼쪽 코드 · 품목명 · 구분)은 '오늘이 속한 해'
//   파일 기준이고, 다른 해 파일의 날짜 칸은 마스터코드 + 구분으로 줄을 맞춰 붙인다.
//   → 12월 말에도 다음 해 1월 입고예정이 시뮬에 잡히고, 1월 초에도 지난 출고(최근 7일 · 평시 기간)를 계산한다.
//   새해 파일이 생기면 STOCK_SRC 에 { year, id, gid } 한 줄씩 더한다(탭 이름이 바뀌어도 gid 로 찾음).
// ============================================================
var STOCK_SRC = {
  'K-히디프': [
    { year: 2026, id: '1yLf66PpjP9IXgvq6Era7RoNWioaGCB10ZoE3kgSJrgs', tab: '[히디프]_KCTC_26.01', gid: 963391381 },
    { year: 2027, id: '1zHp-D6wxPhj36-s14Mp6WagLa2y5EtAX5eLsJXc0UE8', gid: 963391381 }      // 2027 HYU_Inventory
  ],
  'K-메디': [
    { year: 2026, id: '1dD0MHMVBxFN0efhT-MLe7oeww_n8NqJCARH3PLMnm-A', tab: 'A,N,B 재고_26.01', gid: 1047430116 },
    { year: 2027, id: '1mogVXEMAiiWl4LvVqoAR4f0RmW6KJ5F1cX7DqPCfN-A', gid: 1912555739 }     // [GSCM] 2027년 메디테라피 재고 현황
  ],
  'TW-메디': [
    { year: 2026, id: '1V1Xejmb8KQUeC8tuXl67Oh02NjE6aA517TEl3gSF1cs' },                      // 대만 재고-2023
    { year: 2027, id: '1vI_sN_bk_0GcWN4jcFNzzva2MmShzzWOAY40xIwbfs4', gid: 1450445876 }      // 대만 메디 재고-2027
  ],
  'TW-히디프': [
    { year: 2026, id: '1nfcmADo7-HYIyQk3oFUgrWvpYr-V0odCArHYZhZw2SM' },                      // 대만 히디프 재고
    { year: 2027, id: '1EpjuKi5ZGQuVOGLNKD7_2GGVPqKe_YcAoUWsa5e-7wI', gid: 2051563363 }      // 대만 히디프 재고 2027
  ],
  'HK-메디': [
    { year: 2027, id: '1TRyI5z3-UThqoPIe20XqvX5l_7e_pnLF4bFQxBkfrAs', gid: 456757532 }       // 홍콩 메디 재고 시트- 2027
  ]
};
var STOCK_JOBS = [
  { name: 'K-히디프', dstGid: 548187392 },
  { name: 'K-메디',   dstGid: 0 }
];
var STOCK_CHUNK = 5000;   // 한 번에 읽고 쓰는 줄 수

function thisYear_() { return Number(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy')); }

// 오늘이 속한 해 파일 먼저, 그다음 가까운 해(같으면 새 해) 순
function stockSrcOrder_(name) {
  var y = thisYear_();
  return (STOCK_SRC[name] || []).slice().sort(function (a, b) {
    return Math.abs(a.year - y) - Math.abs(b.year - y) || b.year - a.year;
  });
}

function importAllStock() {
  ensureDailyTrigger_();   // [v3.17c]
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('다른 가져오기가 실행 중입니다');
  var done = [], errors = [];
  try {
    STOCK_JOBS.forEach(function (job) {
      try { done.push(job.name + ': ' + importOne_(job)); }
      catch (e) { errors.push(job.name + ': ❌ ' + e.message); }
    });
  } finally {
    lock.releaseLock();
  }
  safeAlert('재고시트 가져오기\n' + done.concat(errors).join('\n'));
  if (errors.length) throw new Error(errors.join('\n'));   // 자동 실행이면 실패 메일로 알 수 있게
}

// [v3.5] 재고 탭 하나만 가져온다 — 자동 실행에서 탭마다 실행을 나눠 6분 한도를 피한다.
//  실패하면 오류를 던져서 '__자동실행기록__'에 ❌와 사유가 남는다.
function importStockOne(name) {
  var job = STOCK_JOBS.filter(function (j) { return j.name === name; })[0];
  if (!job) throw new Error('STOCK_JOBS 에 없는 탭: ' + name);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('다른 가져오기가 실행 중입니다');
  try {
    return name + ' ' + importOne_(job);
  } finally {
    lock.releaseLock();
  }
}

// 탭 번호(gid)로 찾기. 원본 파일에 읽을 수 없는 탭(다른 스크립트가 지웠다 만드는 탭 등)이 섞여 있어도
// "OOO 시트가 없습니다" 오류로 멈추지 않게 탭마다 따로 확인한다.
function sheetByGid_(ss, gid) {
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    try { if (sheets[i].getSheetId() === gid) return sheets[i]; } catch (e) { /* 읽을 수 없는 탭은 건너뜀 */ }
  }
  return null;
}

// 이름이 바뀐 원본 탭 찾기: '[히디프]_KCTC_26.01' → '[히디프]_KCTC' 로 시작하는 탭이 딱 하나면 그것
function sheetByPrefix_(ss, name) {
  var prefix = String(name).replace(/[_\s]*\d{2}\.\d{2}$/, '');
  if (!prefix || prefix === name) return null;
  var hit = [];
  ss.getSheets().forEach(function (s) {
    try { if (s.getName().indexOf(prefix) === 0) hit.push(s); } catch (e) { /* 건너뜀 */ }
  });
  return hit.length === 1 ? hit[0] : null;
}

// 원본 파일 · 탭 열기(탭 이름 → gid → 이름 앞부분). 원본이 탭을 지웠다 만드는 중일 수 있어 3번까지
function stockOpenSrc_(spec) {
  var lastErr = null;
  for (var attempt = 1; attempt <= 3; attempt++) {
    try {
      var ss2 = SpreadsheetApp.openById(spec.id);
      var s = (spec.tab ? ss2.getSheetByName(spec.tab) : null) ||
              (spec.gid != null ? sheetByGid_(ss2, spec.gid) : null) ||
              (spec.tab ? sheetByPrefix_(ss2, spec.tab) : null);
      if (!s) throw new Error('원본 탭이 없습니다: ' + (spec.tab || ('gid ' + spec.gid)) + ' (' + ss2.getName() + ')');
      return { ss: ss2, sh: s };
    } catch (e) {
      lastErr = e;
      if (/원본 탭이 없습니다/.test(e.message)) break;
      Utilities.sleep(4000);
    }
  }
  throw lastErr;
}

// 원본 하나 읽기: 왼쪽 열 + (그 해 날짜 중) 남길 기간의 날짜 열 + 그 칸 메모 + 줄 열쇠(마스터코드|구분)
//  primary 가 아니고 남길 날짜가 없으면 null
function stockReadSrc_(spec, keep, primary) {
  var o = stockOpenSrc_(spec), src = o.sh;
  var lastRow = src.getLastRow(), nCol = src.getLastColumn();
  if (lastRow < 1 || nCol < 1) throw new Error('원본이 비어 있습니다');
  var head = src.getRange(1, 1, Math.min(25, lastRow), nCol).getValues();
  var win = null;
  try { win = stockDateWindow_(head, nCol, keep, spec.year, spec.year); }
  catch (e) { win = null; Logger.log('[stockReadSrc_] 날짜 범위 찾기 실패: ' + e.message); }
  if (!win && !primary) return null;

  var leftW = win ? win.leftWidth : nCol;            // 날짜를 못 찾으면(주 원본) 예전처럼 전체 복사
  var dW = win ? win.wEnd - win.wStart + 1 : 0;
  var left = [], dates = [];
  try {
    for (var r = 1; r <= lastRow; r += STOCK_CHUNK) {
      var n = Math.min(STOCK_CHUNK, lastRow - r + 1);
      left = left.concat(src.getRange(r, 1, n, leftW).getValues());
      if (dW) dates = dates.concat(src.getRange(r, win.wStart + 1, n, dW).getValues());
    }
  } catch (e) { throw new Error('원본 값 읽기 실패(' + spec.year + '): ' + e.message); }

  // 셀 메모는 날짜 칸 것만(출고 칸 일괄 출고 표시용) — 못 읽어도 값 가져오기는 계속한다
  var notes = null, noteWarn = '';
  if (dW) {
    try {
      notes = [];
      for (var r2 = 1; r2 <= lastRow; r2 += STOCK_CHUNK) {
        var n2 = Math.min(STOCK_CHUNK, lastRow - r2 + 1);
        notes = notes.concat(src.getRange(r2, win.wStart + 1, n2, dW).getNotes());
      }
    } catch (e) { notes = null; noteWarn = '메모 못 가져옴(' + e.message + ')'; }
  }

  // 줄 열쇠: 머리글의 마스터코드 · 구분 열 → '마스터코드(위 줄에서 이어받음)|구분'
  var mCol = -1, lCol = -1, hRow = -1;
  for (var hr = 0; hr < Math.min(25, left.length) && hRow < 0; hr++) {
    for (var hc = 0; hc < left[hr].length; hc++) {
      var hv = String(left[hr][hc]).replace(/\s/g, '');
      if (mCol < 0 && hv === '마스터코드') mCol = hc;
      if (lCol < 0 && (hv === '구분' || hv === '배송일기준')) lCol = hc;
    }
    if (mCol >= 0 && lCol >= 0) hRow = hr;
    else { mCol = -1; lCol = -1; }
  }
  var keys = null;
  if (hRow >= 0) {
    keys = new Array(left.length).fill(null);
    var curM = '';
    for (var kr = hRow + 1; kr < left.length; kr++) {
      var mv = String(left[kr][mCol] || '').trim().toUpperCase();
      if (mv && !/^#/.test(mv)) curM = mv;
      var lv = String(left[kr][lCol] || '').replace(/\s/g, '');
      if (curM && lv) keys[kr] = curM + '|' + lv;
    }
  }
  return { spec: spec, name: o.ss.getName() + ' > ' + src.getName(), tabName: src.getName(), nCol: nCol,
           lastRow: lastRow, leftW: leftW, left: left, win: win, dW: dW, dates: dates, notes: notes,
           noteWarn: noteWarn, keys: keys, hRow: hRow };
}

function importOne_(job) {
  var keep = stockKeepRange_();
  var order = stockSrcOrder_(job.name);
  if (!order.length) throw new Error('STOCK_SRC 에 원본이 없습니다: ' + job.name);

  // 1) 주 원본(오늘이 속한 해 파일) — 못 열면 다음 해 파일을 주 원본으로
  var P = null, errs = [];
  for (var i = 0; i < order.length && !P; i++) {
    try { P = stockReadSrc_(order[i], keep, true); }
    catch (e) { errs.push(order[i].year + ' 파일: ' + e.message); }
  }
  if (!P) throw new Error('원본 열기 실패 — ' + errs.join(' / '));
  var dst = SIM_SS.getSheetByName(job.name) || sheetByGid_(SIM_SS, job.dstGid);
  if (!dst) throw new Error('받을 탭이 없습니다: ' + job.name);

  // 2) 다른 해 파일의 날짜 칸
  var blocks = [];
  if (P.dW) blocks.push({ S: P, map: null });
  var extraTxt = [];
  order.forEach(function (spec) {
    if (spec === P.spec || !P.win) return;
    var O = null;
    try { O = stockReadSrc_(spec, keep, false); }
    catch (e) { extraTxt.push('⚠️ ' + spec.year + ' 파일 못 읽음(' + e.message + ')'); return; }
    if (!O || !O.dW) return;                                  // 남길 기간에 그 해 날짜가 없음
    if (!P.keys || !O.keys) { extraTxt.push('⚠️ ' + spec.year + ' 파일 줄을 맞출 수 없음(마스터코드 · 구분 머리글 없음)'); return; }
    // 줄 맞추기: 머리글 위쪽은 날짜 행 기준 같은 거리, 품목 줄은 열쇠(같은 열쇠가 여럿이면 차례대로)
    var q = {};
    O.keys.forEach(function (k, r) { if (k) (q[k] = q[k] || []).push(r); });
    var map = new Array(P.lastRow).fill(-1), hit = 0, want = 0;
    for (var r = 0; r < P.lastRow; r++) {
      if (r <= P.hRow) {
        var sr = r - P.win.dateRow + O.win.dateRow;
        if (sr >= 0 && sr <= O.hRow && sr < O.lastRow) map[r] = sr;
      } else if (P.keys[r]) {
        want++;
        var list = q[P.keys[r]];
        if (list && list.length) { map[r] = list.shift(); hit++; }
      }
    }
    blocks.push({ S: O, map: map });
    extraTxt.push(spec.year + ' 파일 ' + O.win.fromLbl + '~' + O.win.toLbl + ' (줄 맞춤 ' + hit + '/' + want + ')');
  });
  blocks.sort(function (a, b) { return a.S.win.fromLbl < b.S.win.fromLbl ? -1 : 1; });

  var outCols = P.leftW + blocks.reduce(function (s, b) { return s + b.S.dW; }, 0);
  var dateRow = P.win ? P.win.dateRow : -1;
  var rows = [], notes = [], anyNote = false;
  for (var r3 = 0; r3 < P.lastRow; r3++) {
    var row = P.left[r3].slice(), nrow = new Array(P.leftW).fill('');
    blocks.forEach(function (b) {
      var S = b.S, sr = b.map ? b.map[r3] : r3;
      var vals = sr >= 0 ? S.dates[sr] : new Array(S.dW).fill('');
      if (r3 === dateRow) {
        // 날짜 행은 연도까지 정확한 날짜로 — 'MM/DD' 글자면 시뮬 · 통합재고가 연도를 잘못 짐작한다
        vals = vals.map(function (v, j) {
          var l = S.win.lbls[S.win.wStart + j];
          if (!l) return v;
          var p = l.split('/');
          return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
        });
      }
      row = row.concat(vals);
      var nv = (S.notes && sr >= 0) ? S.notes[sr] : new Array(S.dW).fill('');
      if (S.notes) anyNote = true;
      nrow = nrow.concat(nv);
    });
    rows.push(row);
    notes.push(nrow);
  }
  var noteWarn = blocks.map(function (b) { return b.S.noteWarn; }).filter(String).join(' · ');

  // 3) 받을 탭을 전부 비우고(예전에 넓게 복사한 열까지) 크기 맞추기 → 나눠서 쓴다
  try {
    if (dst.getMaxRows() < rows.length) dst.insertRowsAfter(dst.getMaxRows(), rows.length - dst.getMaxRows());
    if (dst.getMaxColumns() < outCols) dst.insertColumnsAfter(dst.getMaxColumns(), outCols - dst.getMaxColumns());
    var whole = dst.getRange(1, 1, dst.getMaxRows(), dst.getMaxColumns());
    whole.clearContent();
    whole.clearNote();
    for (var w = 0; w < rows.length; w += STOCK_CHUNK) {
      var part = rows.slice(w, w + STOCK_CHUNK);
      dst.getRange(w + 1, 1, part.length, outCols).setValues(part);
    }
    if (dateRow >= 0 && outCols > P.leftW)
      dst.getRange(dateRow + 1, P.leftW + 1, 1, outCols - P.leftW).setNumberFormat('MM/dd');
    SpreadsheetApp.flush();
  } catch (e) { throw new Error('받을 탭 쓰기 실패: ' + e.message); }

  if (anyNote) {
    try {
      for (var j = 0; j < notes.length; j += STOCK_CHUNK) {
        var np = notes.slice(j, j + STOCK_CHUNK);
        dst.getRange(j + 1, 1, np.length, outCols).setNotes(np);
      }
    } catch (e) { noteWarn = (noteWarn ? noteWarn + ' · ' : '') + '메모 쓰기 실패(' + e.message + ')'; }
  }
  if (noteWarn) Logger.log('[importOne_] ' + job.name + ': ' + noteWarn);

  var winText = P.win
    ? ' · ' + P.spec.year + ' 파일 ' + P.win.fromLbl + '~' + P.win.toLbl + ' (' + P.nCol + '열 → ' + outCols + '열)'
    : ' · 전체 ' + P.nCol + '열';
  var srcTxt = ' [원본 ' + P.name + ']';
  // A1에 업데이트 일시. 단, 원본 A1에 값이 있으면(헤더일 수 있음) 덮어쓰지 않고 메모로만 남긴다
  //  — 'EAN' 같은 헤더를 지우면 통합재고 · 시뮬레이션이 열을 못 찾는다.
  var a1 = dst.getRange(1, 1);
  if (String(rows[0][0]).trim() === '') a1.setValue(stampText_());
  a1.setNote('마지막 가져오기: ' +
    Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') + ' (' + rows.length + '줄)' +
    '\n' + P.name + (extraTxt.length ? '\n' + extraTxt.join('\n') : '') +
    (noteWarn ? '\n' + noteWarn : ''));
  return rows.length + '줄' + winText + (extraTxt.length ? ' + ' + extraTxt.join(' · ') : '') + srcTxt +
         (errs.length ? ' · ⚠️ ' + errs.join(' / ') : '') + (noteWarn ? ' · ⚠️ ' + noteWarn : '');
}

// [v3.15] 재고 탭에 남길 날짜 기간: 오늘 45일 전(또는 시뮬설정의 평시 · 이벤트 시작일 중 더 이른 날) ~ 오늘 330일 뒤
var STOCK_KEEP_PAST_DAYS = 45;
var STOCK_KEEP_FUTURE_DAYS = 330;   // 시뮬 45주 ≈ 315일
function stockKeepRange_() {
  var fmt = function (d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy/MM/dd'); };
  var now = new Date();
  var from = fmt(new Date(now.getTime() - STOCK_KEEP_PAST_DAYS * 864e5));
  try {
    [TAB.K_MEDI, TAB.K_HIDIF].forEach(function (t) {
      var c = readSimSettings_(t);
      [c.baseStart, c.evStart].forEach(function (d) { if (d && d < from) from = d; });
    });
  } catch (e) { /* 설정 탭 문제면 기본 45일 */ }
  return { from: from, to: fmt(new Date(now.getTime() + STOCK_KEEP_FUTURE_DAYS * 864e5)) };
}

// 원본 머리글(앞 25행)에서 날짜 행을 찾아 남길 열을 정한다. 못 찾으면 null(전체 복사).
//  leftWidth = 날짜가 연달아 시작되기 전까지의 왼쪽 열 수(코드 · 품목명 · 구분 …), wStart~wEnd = 남길 날짜 열(0부터)
//  [v3.17e] yearHint: 날짜가 'MM/DD' 글자일 때 원본 파일의 해(첫 날짜가 12월이면 그 앞 해부터) · onlyYear: 그 해 날짜만
function stockDateWindow_(head, nCol, keep, yearHint, onlyYear) {
  var dateRow = -1;
  for (var r = 0; r < head.length && dateRow < 0; r++) {
    var cnt = 0;
    for (var c = 0; c < nCol; c++) {
      var v = head[r][c];
      if (v instanceof Date || /^\d{1,2}\/\d{2}/.test(String(v).trim())) cnt++;
    }
    if (cnt > 20) dateRow = r;
  }
  if (dateRow < 0) return null;

  // 열마다 날짜 라벨(parseStockSheet 와 같은 규칙: 연도 없는 MM/DD 는 연도 추정)
  var lbls = new Array(nCol).fill(''), inferredYear = null, prevMonth = null;
  for (var c2 = 0; c2 < nCol; c2++) {
    var dv = head[dateRow][c2], mm = null, dd = null, yyyy = null;
    if (dv instanceof Date) { mm = dv.getMonth() + 1; dd = dv.getDate(); yyyy = dv.getFullYear(); }
    else {
      var m = String(dv).trim().match(/^(\d{1,2})\/(\d{2})/);
      if (m) { mm = parseInt(m[1], 10); dd = parseInt(m[2], 10); }
    }
    if (mm === null) continue;
    if (yyyy === null) {
      if (inferredYear === null) inferredYear = yearHint ? (mm === 12 ? yearHint - 1 : yearHint) : new Date().getFullYear();
      if (prevMonth !== null && mm < prevMonth - 1) inferredYear++;
      yyyy = inferredYear;
    } else inferredYear = yyyy;
    prevMonth = mm;
    lbls[c2] = yyyy + '/' + String(mm).padStart(2, '0') + '/' + String(dd).padStart(2, '0');
  }

  // 날짜가 5칸 이상 연달아 시작되는 곳 = 날짜 영역 시작
  var start = -1;
  for (var c3 = 0; c3 + 4 < nCol && start < 0; c3++) {
    if (lbls[c3] && lbls[c3 + 1] && lbls[c3 + 2] && lbls[c3 + 3] && lbls[c3 + 4]) start = c3;
  }
  if (start < 1) return null;

  var wStart = -1, wEnd = -1;
  for (var c4 = start; c4 < nCol; c4++) {
    if (!lbls[c4] || lbls[c4] < keep.from || lbls[c4] > keep.to) continue;
    if (onlyYear && lbls[c4].slice(0, 4) !== String(onlyYear)) continue;
    if (wStart < 0) wStart = c4;
    wEnd = c4;
  }
  if (wStart < 0) return null;
  return { leftWidth: start, wStart: wStart, wEnd: wEnd, fromLbl: lbls[wStart], toLbl: lbls[wEnd],
           dateRow: dateRow, lbls: lbls };
}

// [v3.4] 탭 A1에 넣는 업데이트 일시 문구
function stampText_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') + ' 업데이트';
}


// ============================================================
//  [v3.1] 매일 자동 실행 — 단계마다 실행을 나눠 6분 제한을 피한다
//   20시: 재고시트 가져오기 → 통합재고 → 시뮬레이션 → 포케스팅 아젠다
//   · 다음 단계 예약을 "단계 실행 전에" 해 둔다 → 한 단계가 6분을 넘겨 강제 종료돼도 다음 단계는 돈다
//   · 단계 간격 7분 → 앞 단계가 (끝났든 6분에 잘렸든) 반드시 끝난 뒤 다음 단계가 시작된다
//   · 단계마다 숨김 탭 '__자동실행기록__' 에 시작/완료/실패를 남긴다
// ============================================================
var DAILY_HOURS = [20];        // 자동 실행 시각. 오전 8시도 원하면 [8, 20]
var DAILY_GAP_MIN = 7;         // 단계 간격(분). Apps Script 1회 실행 한도 6분보다 길게
var DAILY_LOG_TAB = '__자동실행기록__';

var DAILY_CHAIN = [
  { name: 'K-히디프 가져오기', run: function () { importStockOne('K-히디프'); } },
  { name: 'K-메디 가져오기',   run: function () { importStockOne('K-메디'); } },
  { name: '통합재고',          run: function () { saveCurrentOrderSilent(); createConsolidatedInventory(); } },
  { name: '시뮬-메디',         run: function () { createSimTabMedi(); } },
  { name: '시뮬-히디프',       run: function () { createSimTabHidif(); } },
  { name: '포케스팅 아젠다',    run: function () { createFcstAgenda_(); } }
];

// 시간 트리거가 부르는 시작점: 1단계부터 다시 시작
function dailyStart() {
  PropertiesService.getScriptProperties().setProperty('DAILY_STEP', '0');
  dailyChain();
}

// 한 번에 한 단계만 실행한다. 다음 단계는 실행 "전에" 예약해 둔다
function dailyChain() {
  deleteTriggers_(['dailyChain']);   // 이미 실행된 1회용 트리거 정리
  ensureDailyTrigger_();             // [v3.17c] 매일 트리거가 없어졌으면 다시
  var props = PropertiesService.getScriptProperties();
  var i = Number(props.getProperty('DAILY_STEP') || 0);
  if (i >= DAILY_CHAIN.length) return;
  props.setProperty('DAILY_STEP', String(i + 1));
  if (i + 1 < DAILY_CHAIN.length) {
    ScriptApp.newTrigger('dailyChain').timeBased().after(DAILY_GAP_MIN * 60 * 1000).create();
  }

  var started = new Date();
  var logRow = dailyLog_(DAILY_CHAIN[i].name, '시작', '');
  var err = null;
  try { DAILY_CHAIN[i].run(); } catch (e) { err = e; }
  var sec = Math.round((new Date() - started) / 1000);
  dailyLogUpdate_(logRow, err ? '❌ 실패' : '✅ 완료', (err ? err.message + ' / ' : '') + sec + '초');
  if (err) throw err;   // 실패 메일이 가도록
}

// 기록 탭에 한 줄 추가하고 그 행 번호를 돌려준다(맨 위가 최신, 300줄까지만 보관)
function dailyLog_(step, status, memo) {
  try {
    var sh = SIM_SS.getSheetByName(DAILY_LOG_TAB);
    if (!sh) {
      sh = SIM_SS.insertSheet(DAILY_LOG_TAB);
      sh.getRange(1, 1, 1, 4).setValues([['시각', '단계', '결과', '메모']]).setFontWeight('bold');
      sh.hideSheet();
    }
    sh.insertRowBefore(2);
    sh.getRange(2, 1, 1, 4).setValues([[
      Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), step, status, memo]]);
    if (sh.getMaxRows() > 301) sh.deleteRows(302, sh.getMaxRows() - 301);
    SpreadsheetApp.flush();
    return 2;
  } catch (e) { Logger.log('[dailyLog_] ' + e.message); return 0; }
}

// 방금 남긴 '시작' 줄을 결과로 바꾼다. '시작'인 채로 남아 있으면 6분 초과로 잘린 것
function dailyLogUpdate_(row, status, memo) {
  if (!row) return;
  try { SIM_SS.getSheetByName(DAILY_LOG_TAB).getRange(row, 3, 1, 2).setValues([[status, memo]]); }
  catch (e) { Logger.log('[dailyLogUpdate_] ' + e.message); }
}

function deleteTriggers_(handlers) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (handlers.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}

// 예전 자동 실행(오전 8시/오후 8시 dailyAutoUpdate 등)은 지우고 새로 건다 — setDailyTrigger 가 부른다
function installDailyTrigger() {
  deleteTriggers_(['dailyAutoUpdate', 'createConsolidatedInventory',
                   'dailyStart', 'dailyChain', 'importAllStock', 'importHidiffStock']);
  DAILY_HOURS.forEach(function (h) {
    ScriptApp.newTrigger('dailyStart')
      .timeBased().atHour(h).nearMinute(0).everyDays(1).inTimezone('Asia/Seoul').create();
  });
}


// [v3.17d] K-메디 · K-히디프 탭 A1 메모('마지막 가져오기: yyyy-MM-dd HH:mm')가 오늘이 아니면 안내 글을 돌려준다
function stockCopyStale_(tabs) {
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  const bad = [];
  tabs.forEach(function (t) {
    try {
      const sh = SIM_SS.getSheetByName(t);
      const note = sh ? String(sh.getRange(1, 1).getNote() || '') : '';
      const m = note.match(/마지막 가져오기:\s*(\d{4}-\d{2}-\d{2})\s*(\d{2}:\d{2})?/);
      if (!m) bad.push('· ' + t + ': 마지막 가져오기 기록 없음');
      else if (m[1] !== today) bad.push('· ' + t + ': ' + m[1] + ' ' + (m[2] || '') + ' 에 가져온 것');
    } catch (e) {}
  });
  return bad.join('\n');
}

// [v3.17c] 매일 자동 실행 트리거(dailyStart)가 없으면 다시 건다. 실패해도 본 작업은 막지 않는다.
function ensureDailyTrigger_() {
  try {
    var has = ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'dailyStart';
    });
    if (has) return false;
    DAILY_HOURS.forEach(function (h) {
      ScriptApp.newTrigger('dailyStart')
        .timeBased().atHour(h).nearMinute(0).everyDays(1).inTimezone('Asia/Seoul').create();
    });
    dailyLog_('자동 실행', '⚠ 트리거 다시 걸음',
      '매일 ' + DAILY_HOURS.join(', ') + '시 dailyStart 가 없어서 다시 걸었다 · 실행한 사람 ' +
      (Session.getEffectiveUser().getEmail() || '?'));
    return true;
  } catch (e) { Logger.log('[ensureDailyTrigger_] ' + e.message); return false; }
}

// [v3.17c] 메뉴: 자동 실행 상태 보기(없으면 바로 다시 건다)
function showAutoRunStatus() {
  var made = ensureDailyTrigger_();
  var list = ScriptApp.getProjectTriggers().map(function (t) {
    return '· ' + t.getHandlerFunction() + ' (' + t.getEventType() + ')';
  });
  var last = [];
  try {
    var sh = SIM_SS.getSheetByName(DAILY_LOG_TAB);
    if (sh && sh.getLastRow() > 1) {
      last = sh.getRange(2, 1, Math.min(6, sh.getLastRow() - 1), 4).getDisplayValues()
        .map(function (r) { return '· ' + r[0] + '  ' + r[1] + '  ' + r[2] + (r[3] ? '  ' + r[3] : ''); });
    }
  } catch (e) {}
  safeAlert((made ? '⚠ 매일 자동 실행 트리거가 없어서 방금 다시 걸었습니다.\n\n' : '✅ 매일 자동 실행 트리거가 걸려 있습니다.\n\n') +
    '매일 ' + DAILY_HOURS.join(', ') + '시 (서울) · 단계 간격 ' + DAILY_GAP_MIN + '분\n\n' +
    '[지금 걸린 트리거]\n' + (list.join('\n') || '(없음)') + '\n\n' +
    '[최근 자동 실행 기록]\n' + (last.join('\n') || '(기록 없음)'));
}


// ============================================================
//  [v3.2] 일자별 출고 조회
//   '일자별 출고' 탭 B1에 날짜를 고르면 그 날짜의 품목별 출고수량(B2C / B2B / 라벨 부착 …)과
//   그 칸에 달린 메모를 K-메디 / K-히디프에서 모아 보여준다.
//   · 출고 행 = 구분에 '출고' · '출하' · '라벨'이 들어간 행 (단 '예정' · '평균'은 제외)
//   · 메모 = 재고시트 칸에 달린 메모(검은 삼각형). 재고시트 가져오기 때 함께 복사된다.
//   · 읽는 열은 마스터코드 / 품목명 / 구분 / 선택한 날짜 4개뿐이라 빠르다(onEdit 30초 제한 안).
// ============================================================
var DAILY_OUT_TAB = '일자별 출고';
var DAILY_OUT_HDR_ROW = 4;
var OUT_LABEL_RE = /(출고|출하|라벨)/;
var OUT_LABEL_EXCLUDE = /(예정|평균)/;

// 날짜 칸(B1)을 바꾸면 바로 다시 조회 (단순 트리거 — 따로 설치할 필요 없음)
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  if (sh.getName() !== DAILY_OUT_TAB || e.range.getRow() !== 1 || e.range.getColumn() !== 2) return;
  buildDailyOut();
}

function dailyOutSheet_() {
  var sh = SIM_SS.getSheetByName(DAILY_OUT_TAB);
  if (sh) return sh;
  sh = SIM_SS.insertSheet(DAILY_OUT_TAB, 0);   // 맨 앞에 만든다
  sh.getRange('A1').setValue('날짜 선택 →').setFontWeight('bold').setHorizontalAlignment('right');
  var today = new Date(); today.setHours(0, 0, 0, 0);
  sh.getRange('B1').setValue(today).setNumberFormat('yyyy-mm-dd')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build())
    .setBackground('#fff2cc').setFontWeight('bold');
  sh.getRange('C1').setValue('← 칸을 더블클릭하면 달력이 나와요').setFontColor('#888888');
  sh.setFrozenRows(DAILY_OUT_HDR_ROW);
  sh.setColumnWidth(1, 100); sh.setColumnWidth(2, 110); sh.setColumnWidth(3, 300);
  return sh;
}

function buildDailyOut() {
  var sh = dailyOutSheet_();
  var picked = sh.getRange('B1').getValue();
  var status = sh.getRange('A2');
  if (!(picked instanceof Date)) { status.setValue('⚠️ B1에 날짜를 넣어 주세요'); return; }
  var dateLbl = Utilities.formatDate(picked, 'Asia/Seoul', 'yyyy/MM/dd');
  status.setValue('조회 중… ' + dateLbl);
  SpreadsheetApp.flush();

  var labels = [], items = [], msgs = [];
  [TAB.K_MEDI, TAB.K_HIDIF].forEach(function (tabName) {
    try {
      var res = readOutForDate_(tabName, dateLbl);
      res.labels.forEach(function (l) { if (labels.indexOf(l) < 0) labels.push(l); });
      items = items.concat(res.items);
      msgs.push(tabName + ' ' + res.items.length + '개');
    } catch (e) {
      msgs.push(tabName + ' ⚠️ ' + e.message);
    }
  });

  // 출력: 브랜드 | 마스터코드 | 품목명 | 출고 구분별 수량… | 합계 | 메모
  var header = ['브랜드', '마스터코드', '품목명'].concat(labels).concat(['합계', '메모']);
  var out = items.map(function (it) {
    var sum = 0;
    var qs = labels.map(function (l) { var q = it.qty[l] || 0; sum += q; return q || ''; });
    return [it.brand, it.master, it.name].concat(qs).concat([sum, it.memos.join('\n')]);
  });

  var last = Math.max(sh.getLastRow(), DAILY_OUT_HDR_ROW);
  sh.getRange(DAILY_OUT_HDR_ROW, 1, last - DAILY_OUT_HDR_ROW + 1, Math.max(sh.getMaxColumns(), 1))
    .clearContent().setBackground(null).setFontWeight('normal').setFontColor(null);
  sh.getRange(DAILY_OUT_HDR_ROW, 1, 1, header.length).setValues([header])
    .setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  if (out.length) {
    sh.getRange(DAILY_OUT_HDR_ROW + 1, 1, out.length, header.length).setValues(out);
    sh.getRange(DAILY_OUT_HDR_ROW + 1, 4, out.length, labels.length + 1).setNumberFormat('#,##0');
    sh.getRange(DAILY_OUT_HDR_ROW + 1, header.length - 1, out.length, 1).setFontWeight('bold');
    sh.getRange(DAILY_OUT_HDR_ROW + 1, header.length, out.length, 1).setWrap(true);
  } else {
    sh.getRange(DAILY_OUT_HDR_ROW + 1, 1).setValue('이 날짜에 출고 수량 · 메모가 있는 품목이 없어요');
  }
  for (var c = 4; c < header.length; c++) sh.setColumnWidth(c, 95);
  sh.setColumnWidth(header.length, 360);

  status.setValue(dateLbl + ' 출고 ' + out.length + '개 품목 (' + msgs.join(' / ') + ') · 조회 ' +
                  Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm'));
}

// 재고 탭 하나에서 선택한 날짜의 출고 행 수량 + 메모를 품목별로 모은다
function readOutForDate_(tabName, dateLbl) {
  var sh = SIM_SS.getSheetByName(tabName);
  if (!sh) throw new Error('탭 없음');
  var nRows = sh.getLastRow(), nCols = sh.getLastColumn();
  var SCAN = Math.min(25, nRows);
  var head = sh.getRange(1, 1, SCAN, nCols).getValues();

  // 날짜 행 · 열 (parseStockSheet 와 같은 규칙: 20개 넘게 날짜가 있는 행, 연도 없는 MM/DD 는 연도 추정)
  var dateRow = -1;
  for (var r = 0; r < SCAN && dateRow < 0; r++) {
    var cnt = 0;
    for (var c = 0; c < nCols; c++) {
      var v = head[r][c];
      if (v instanceof Date || /^\d{1,2}\/\d{2}/.test(String(v).trim())) cnt++;
    }
    if (cnt > 20) dateRow = r;
  }
  if (dateRow < 0) throw new Error('날짜 행 없음');
  var dateCol = -1, inferredYear = null, prevMonth = null;
  for (var c2 = 0; c2 < nCols && dateCol < 0; c2++) {
    var dv = head[dateRow][c2], mm = null, dd = null, yyyy = null;
    if (dv instanceof Date) { mm = dv.getMonth() + 1; dd = dv.getDate(); yyyy = dv.getFullYear(); }
    else {
      var m = String(dv).trim().match(/^(\d{1,2})\/(\d{2})/);
      if (m) { mm = parseInt(m[1], 10); dd = parseInt(m[2], 10); }
    }
    if (mm === null) continue;
    if (yyyy === null) {
      if (inferredYear === null) inferredYear = new Date().getFullYear();
      if (prevMonth !== null && mm < prevMonth - 1) inferredYear++;
      yyyy = inferredYear;
    } else inferredYear = yyyy;
    prevMonth = mm;
    if (yyyy + '/' + String(mm).padStart(2, '0') + '/' + String(dd).padStart(2, '0') === dateLbl) dateCol = c2;
  }
  if (dateCol < 0) throw new Error(dateLbl + ' 날짜 열 없음');

  // 마스터코드 / 품목명 / 구분 열
  var masterCol = -1, nameCol = -1, labelCol = -1;
  for (var r2 = 0; r2 < SCAN; r2++) {
    for (var c3 = 0; c3 < nCols; c3++) {
      var h = String(head[r2][c3]).replace(/\n/g, ' ').trim();
      if (masterCol < 0 && (h === '마스터코드' || h === '마스터 코드')) masterCol = c3;
      if (nameCol   < 0 && (h === '품목명' || h === '상품명')) nameCol = c3;
      if (labelCol  < 0 && (h === '구분' || h === '배송일기준')) labelCol = c3;
    }
  }
  if (masterCol < 0 || labelCol < 0) throw new Error('마스터코드/구분 열 없음');

  function colVals(c) { return sh.getRange(1, c + 1, nRows, 1).getValues(); }
  var mVals = colVals(masterCol), lVals = colVals(labelCol);
  var nVals = nameCol >= 0 ? colVals(nameCol) : null;
  var qRange = sh.getRange(1, dateCol + 1, nRows, 1);
  var qVals = qRange.getValues(), qNotes = qRange.getNotes();

  var labels = [], byMaster = {}, order = [];
  var curMaster = '', curName = '';
  for (var i = dateRow + 1; i < nRows; i++) {
    var mc = String(mVals[i][0] || '').trim();
    if (mc && mc.length >= 4 && /^[A-Z]/.test(mc) && mc.indexOf('#') < 0 && mc.indexOf('/') < 0 && mc !== curMaster) {
      curMaster = mc; curName = '';
    }
    if (nVals && !curName) curName = String(nVals[i][0] || '').trim();
    if (!curMaster) continue;

    var label = String(lVals[i][0] || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
    if (!label || !OUT_LABEL_RE.test(label) || OUT_LABEL_EXCLUDE.test(label)) continue;
    var short = label.replace(/_물류팀$/, '');

    var qty = toNum(qVals[i][0]);
    var note = String(qNotes[i][0] || '').trim();
    if (!qty && !note) continue;

    var it = byMaster[curMaster];
    if (!it) { it = byMaster[curMaster] = { brand: tabName, master: curMaster, name: curName, qty: {}, memos: [] }; order.push(curMaster); }
    if (!it.name && curName) it.name = curName;
    if (labels.indexOf(short) < 0) labels.push(short);
    it.qty[short] = (it.qty[short] || 0) + qty;
    if (note) it.memos.push('[' + short + '] ' + note.replace(/\s*\n\s*/g, ' '));
  }
  return { labels: labels, items: order.map(function (k) { return byMaster[k]; }) };
}


// ============================================================
//  [진단용] 입고예정 확인 — 품목 하나가 재고 탭에서 어떻게 읽히는지 그대로 보여준다
//   CHECK_CODE 를 바꾸고 checkIncoming 을 실행 → 시트 탭에 결과 창
//   · 그 품목 블록의 구분(행 이름) 전부
//   · '입고' · 'RTF'가 들어간 행의 오늘 이후 날짜별 수량
//   · 아젠다가 실제로 입고예정으로 쳐 주는 행인지(○/✕)
// ============================================================
function checkIncoming() {
  const CHECK_CODE = 'H0082AA1';   // ← 확인할 마스터코드(또는 바코드 · 상품코드)로 바꾸고 실행

  const t = codeToken(CHECK_CODE);
  const now = new Date();
  const todayLbl = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy/MM/dd');
  const out = [];
  [TAB.K_MEDI, TAB.K_HIDIF].forEach(function (tabName) {
    let parsed;
    try { parsed = parseStockSheet(tabName); } catch (e) { out.push(tabName + ': 읽기 실패 ' + e.message); return; }
    const { all, dateColMap, productMap } = parsed;
    Object.keys(productMap).forEach(function (master) {
      const pm = productMap[master];
      if (!pm.codes.some(function (c) { return codeToken(c) === t; })) return;
      out.push('■ ' + tabName + ' / ' + master + ' / ' + (pm.productName || ''));
      out.push('구분: ' + Object.keys(pm.rowsAll).join(' | '));
      Object.keys(pm.rowsAll).forEach(function (lbl) {
        if (lbl.indexOf('입고') < 0 && lbl.indexOf('RTF') < 0) return;
        const vals = [];
        pm.rowsAll[lbl].forEach(function (ri) {
          Object.keys(dateColMap).sort().forEach(function (d) {
            if (d < todayLbl) return;
            const v = toNum(all[ri][dateColMap[d]]);
            if (v) vals.push(d.slice(5) + ' ' + v);
          });
        });
        out.push((isIncomingLabel(lbl, tabName) ? '○ ' : '✕ ') + lbl + ': ' + (vals.length ? vals.slice(0, 12).join(', ') : '(오늘 이후 값 없음)'));
      });
      const ds = Object.keys(dateColMap).sort();
      out.push('날짜 열: ' + (ds.length ? ds[0] + ' ~ ' + ds[ds.length - 1] : '없음'));
    });
  });
  if (!out.length) out.push(CHECK_CODE + ' 을(를) K-메디 / K-히디프에서 못 찾았어요');
  Logger.log(out.join('\n'));
  safeAlert(out.join('\n'));
}


// ============================================================
//  [v3.10] 시뮬 설정 — 브랜드별 이벤트 기간 · 평시 기준 기간
//   '시뮬설정' 탭: B열 = 메디(K-메디 → 시뮬-메디), C열 = 히디프(K-히디프 → 시뮬-히디프)
//   · 이벤트 시작/종료일: 둘 다 있어야 적용. 비우면 이벤트 없음([시뮬재고] = 처음부터 평시 출고)
//   · 평시 기준 시작/종료일: 비우면 자동으로 "이벤트 시작 전달"(이벤트가 없으면 지난달) 1일~말일
// ============================================================
var SIM_BLOCK = 4;   // 시뮬 탭 품목당 줄 수: 재고 · 입고예정 · 출고예상 · 시뮬재고(평시 적용)
var SIM_CFG_TAB = '시뮬설정';

function simSettingsSheet_() {
  let sh = SIM_SS.getSheetByName(SIM_CFG_TAB);
  if (sh && String(sh.getRange('B1').getValue()) === '값') {
    // 예전(브랜드 구분 없는) 설정 탭 → 히디프 열을 끼워 넣고, 넣어 둔 날짜는 두 브랜드에 똑같이 복사
    sh.insertColumnAfter(2);
    sh.getRange('B1:C1').setValues([['메디', '히디프']]);
    sh.getRange('C2:C5').setValues(sh.getRange('B2:B5').getValues());
    sh.getRange('C2:C5').setNumberFormat('yyyy-mm-dd').setBackground('#fff2cc')
      .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
    sh.getRange('A7:D8').clearContent();
    sh.setColumnWidth(3, 120); sh.setColumnWidth(4, 480);
  }
  if (sh) return sh;
  sh = SIM_SS.insertSheet(SIM_CFG_TAB);
  sh.getRange('A1:D1').setValues([['항목', '메디', '히디프', '설명']]).setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
  sh.getRange('A2:A5').setValues([['이벤트 시작일'], ['이벤트 종료일'], ['평시 기준 시작일'], ['평시 기준 종료일']]).setFontWeight('bold');
  sh.getRange('D2:D5').setValues([
    ['이벤트 기간 출고량을 평시와 비교합니다. 이벤트가 없으면 비워 두세요.'],
    ['이 날짜가 지난 주부터 [시뮬재고]에 평시 출고량을 적용합니다.'],
    ['비우면 이벤트 시작 전달(이벤트가 없으면 지난달) 1일로 자동'],
    ['비우면 그 달 말일로 자동']]).setFontColor('#666666');
  sh.getRange('B2:C5').setNumberFormat('yyyy-mm-dd').setBackground('#fff2cc')
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
  sh.setColumnWidth(1, 140); sh.setColumnWidth(2, 120); sh.setColumnWidth(3, 120); sh.setColumnWidth(4, 480);
  return sh;
}

function openSimSettings() {
  const sh = simSettingsSheet_();
  readSimSettings_(TAB.K_MEDI); readSimSettings_(TAB.K_HIDIF);   // 7 · 8행에 지금 적용될 기간 표시
  SIM_SS.setActiveSheet(sh);
  safeAlert('시뮬설정 탭에서 브랜드별 날짜를 넣은 뒤 📊 시뮬레이션을 다시 실행하세요.\n(매일 20시 자동 실행에도 반영됩니다)');
}

// stockTabName(K-메디 / K-히디프)에 맞는 열을 읽는다. 날짜는 'yyyy/MM/dd' 문자열(시뮬 날짜 키와 같은 꼴)
function readSimSettings_(stockTabName) {
  const sh = simSettingsSheet_();
  const isHidif = stockTabName === TAB.K_HIDIF;
  const col = isHidif ? 'C' : 'B';
  const v = sh.getRange(col + '2:' + col + '5').getValues().map(function (row) { return row[0]; });
  const fmt = function (d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy/MM/dd'); };
  const lbl = function (d) { return d instanceof Date ? fmt(d) : ''; };

  let evStart = lbl(v[0]), evEnd = lbl(v[1]);
  if (!evStart || !evEnd || evStart > evEnd) { evStart = ''; evEnd = ''; }   // 둘 다 있어야 적용

  let baseStart = lbl(v[2]), baseEnd = lbl(v[3]);
  if (!baseStart || !baseEnd || baseStart > baseEnd) {
    const ref = (v[0] instanceof Date && evStart) ? v[0] : new Date();
    const first = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    const last  = new Date(ref.getFullYear(), ref.getMonth(), 0);
    baseStart = fmt(first); baseEnd = fmt(last);
  }

  try {
    const row = isHidif ? 8 : 7;
    sh.getRange('A' + row + ':B' + row).setValues([[(isHidif ? '히디프' : '메디') + ' 적용값 →',
      '이벤트 ' + (evStart ? evStart + ' ~ ' + evEnd : '없음') + '  /  평시 기준 ' + baseStart + ' ~ ' + baseEnd]]);
    sh.getRange('A' + row).setFontColor('#888888');
  } catch (e) { /* 표시만 실패 — 무시 */ }
  return { evStart: evStart, evEnd: evEnd, baseStart: baseStart, baseEnd: baseEnd };
}

// ============================================================
//  [v3.17 — 2026-12-16] 통합재고: 메디 · 히디프 품목이 하나로 합쳐지는 문제 수정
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
  ensureDailyTrigger_();   // [v3.17c]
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
                          kctcQty: 0, move: 0, jsl: 0, acrossb: 0, fba: 0, twQty: 0, hkQty: 0, danJong: false };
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
  //  [v3.17e] 원본 파일은 해마다 바뀐다(STOCK_SRC) · 홍콩(HK-메디 · 2027~)도 같은 양식이라 같이 읽어 '홍콩 재고' 칸에.
  var twDateStr = '', hkDateStr = '';
  [TAB.TW_MEDI, TAB.TW_HIDIF, 'HK-메디'].forEach(function(twTabName) {
    var qf = twTabName === 'HK-메디' ? 'hkQty' : 'twQty';
    var T = null, why = '';
    try { T = twReadSrc_(twTabName); } catch (e) { why = e.message; }
    if (!T && qf === 'twQty') {
      // 원본을 못 읽으면 재고모음 안의 탭으로
      var sh = ss.getSheetByName(twTabName);
      if (sh && sh.getLastRow() > 1) { try { T = twReadSheet_(sh); } catch (e2) { why += ' / 탭: ' + e2.message; } }
      else why += ' / 탭 비어 있음';
    }
    if (!T) { sheetStatus.push(twTabName + ': ⚠️ 재고 못 읽음 (' + why + ')'); return; }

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
          if (totalRow === null) totalRow = { name: curName || (twTabName + (qf === 'hkQty' ? ' 홍콩창고 (통합)' : ' 대만창고 (통합)')), qty: qty3 };
          continue;
        }
        if (qty3 === 0) continue;
        var kn = twAliasKey(curName);
        if (kn) aliasHit++;
        else kn = itemKeyFor([], curName);
        var itn = touchItem(kn, [], curName);
        itn[qf] += qty3;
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
      it3[qf] += qty3;
    }

    var src = T.from + ' · ' + T.dateTxt + (T.exact ? '' : ' (오늘 날짜 열 없음 → 가장 가까운 지난 날짜)');
    if (total === 0 && totalRow) {
      var tk = 'TWTOTAL_' + twTabName;
      var tit = touchItem(tk, [], totalRow.name);
      tit[qf] += totalRow.qty;
      sheetStatus.push(twTabName + ': ⚠️ 품목별 코드열 없음 → 전체 합계 ' + totalRow.qty + '만 반영 [' + src + ']');
    } else {
      sheetStatus.push(twTabName + ': ' + total + '개 (기존품목 매칭 ' + matched + ' / 신규 ' + added + ' / 대만품목명 연결 ' + aliasHit +
                       ') 코드열=' + (codeCols.length ? codeCols.map(function(c) {
                         var h = String(hdr[c - 1] || '').replace(/\n/g, ' ').trim();
                         return columnLetter_(c) + (h ? '(' + h + ')' : '(무제목)');
                       }).join(',') : '없음') + ' [' + src + ']');
    }
    if (twTabName === TAB.TW_MEDI) twDateStr = T.dateTxt;
    if (qf === 'hkQty') hkDateStr = T.dateTxt;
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
                 '아마존 이동중', '아마존 JSL', '아마존 ACROSSB', '아마존 FBA', '대만 재고', '홍콩 재고', '총합계'];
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
  outSheet.getRange(1, headers.length + 1).clearContent();   // [v3.17e] 칸이 하나 늘어 예전 기준일 칸(N1) 지움
  outSheet.getRange(1, headers.length + 2).setValue(
    '기준일: ' + Utilities.formatDate(today, 'Asia/Seoul', 'yyyy-MM-dd HH:mm') +
    (twDateStr ? ' | 대만:' + twDateStr : '') + (hkDateStr ? ' | 홍콩:' + hkDateStr : '')
  );

  var allOrderVals = Object.keys(existingOrder).map(function(k) { return existingOrder[k]; });
  var maxOrder = allOrderVals.length > 0 ? Math.max.apply(null, allOrderVals) : 0;
  var normalRows = [], danJongRows = [];

  Object.keys(items).forEach(function(key) {
    var it = items[key];
    var total = it.kctcQty + it.move + it.jsl + it.acrossb + it.fba + it.twQty + it.hkQty;
    var order = lookupOrder(existingOrder, it.master, it.ean, it.code, it.name);
    if (!order) order = ++maxOrder;
    var displayName = it.danJong ? '[단종] ' + it.name : it.name;
    var row = [order, it.ean, it.code, it.master, displayName,
               it.kctcQty, it.move, it.jsl, it.acrossb, it.fba, it.twQty, it.hkQty, total];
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

  var twItems = 0, hkItems = 0;
  Object.keys(items).forEach(function(k) { if (items[k].twQty > 0) twItems++; if (items[k].hkQty > 0) hkItems++; });

  safeAlert(
    '완료! 총 ' + allRows.length + '개 품목 (중복 없음)\n' +
    '(단종: ' + danJongRows.length + '개 / 대만재고 있는 품목: ' + twItems + '개 / 홍콩재고: ' + hkItems + '개)\n' +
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
// [v3.17e] 원본 파일 목록은 STOCK_SRC('TW-메디' · 'TW-히디프' · 'HK-메디') — 해마다 파일이 바뀐다.
//  오늘 날짜 열이 있는 파일을 쓴다(오늘이 속한 해 파일 먼저). gid 탭을 먼저 보고, 없으면 양식이 맞는 첫 탭.
function twReadSrc_(name) {
  var order = stockSrcOrder_(name), errs = [], soft = null;
  if (!order.length) throw new Error('STOCK_SRC 에 원본이 없습니다: ' + name);
  for (var k = 0; k < order.length; k++) {
    var spec = order[k], ss2 = null;
    try { ss2 = SpreadsheetApp.openById(spec.id); }
    catch (e) { errs.push(spec.year + ' 파일 열기 실패: ' + e.message); continue; }
    var list = ss2.getSheets(), first = spec.gid != null ? sheetByGid_(ss2, spec.gid) : null;
    if (first) list = [first].concat(list.filter(function (x) { return x !== first; }));
    var got = null;
    for (var i = 0; i < list.length && !got; i++) {
      try {
        var T = twReadSheet_(list[i]);
        if (T) { T.from = ss2.getName() + ' > ' + list[i].getName(); got = T; }
      } catch (e) { errs.push(spec.year + ' ' + list[i].getName() + ': ' + e.message); }
    }
    if (!got) continue;
    if (got.exact) return got;          // 오늘 날짜 열이 있으면 바로
    if (!soft) soft = got;              // 없으면 가장 가까운 지난 날짜 — 다른 해 파일도 본 뒤
  }
  if (soft) return soft;
  throw new Error('재고 양식 탭을 못 찾음' + (errs.length ? ' (' + errs[0] + ')' : ''));
}

// 날짜 칸 값 → 그날 0시 Date (Date · '2026-12- 16' · '2026/12/16' 모양)
function twDateOf_(v) {
  if (v instanceof Date && !isNaN(v)) { var d = new Date(v); d.setHours(0, 0, 0, 0); return d; }
  var m = String(v || '').replace(/\s/g, '').match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// [v3.17e] 날짜 줄 한 줄 → 열마다 Date. 'MM/DD' 글자(연도 없음)는 첫 날짜를 오늘과 가장 가까운 해로 잡고
//  달이 줄어들면 다음 해로 넘긴다(2027 파일이 26년 12/21 부터 27년 12/31 까지 있어도 같은 날짜가 겹치지 않게)
function twRowDates_(row, from, to) {
  var out = [], y = null, prevM = null, now = new Date(); now.setHours(0, 0, 0, 0);
  for (var c = 0; c < to; c++) {
    out[c] = null;
    if (c < from) continue;
    var v = row[c];
    var d = twDateOf_(v);
    if (d) { y = d.getFullYear(); prevM = d.getMonth() + 1; out[c] = d; continue; }
    var m = String(v || '').replace(/\s/g, '').match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!m) continue;
    var mm = Number(m[1]), dd = Number(m[2]);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;
    if (y === null) {
      var best = null;
      [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].forEach(function (yy) {
        var t = Math.abs(new Date(yy, mm - 1, dd).getTime() - now.getTime());
        if (!best || t < best.t) best = { y: yy, t: t };
      });
      y = best.y;
    } else if (prevM !== null && mm < prevM - 1) y++;
    prevM = mm;
    out[c] = new Date(y, mm - 1, dd);
  }
  return out;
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
    var rowD = twRowDates_(top[r2], gubunCol, lastCol);
    for (var c2 = gubunCol; c2 < lastCol; c2++) {
      var d = rowD[c2];
      if (!d) continue;
      cnt++;
      if (d.getTime() === today.getTime()) hit = c2;
      else if (d.getTime() < today.getTime() && d.getTime() > prevT) { prevT = d.getTime(); prev = c2; }
    }
    if (cnt >= 5 && (!best || cnt > best.cnt)) best = { cnt: cnt, hit: hit, prev: prev, row: r2 };
  }
  if (!best || (best.hit < 0 && best.prev < 0)) throw new Error('날짜 줄 또는 오늘 날짜 열을 못 찾음');
  var qCol = best.hit >= 0 ? best.hit : best.prev;   // 0-based
  var qd = twRowDates_(top[best.row], gubunCol, lastCol)[qCol];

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
