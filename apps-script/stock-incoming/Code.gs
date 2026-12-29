/**
 * 재고시트 입고예정 자동 반영 (구매업무한판 지급 줄 · 발주 DB 탭 → 재고시트)
 * ------------------------------------------------------------
 * · 원칙: 실행판의 입고예정이 맞는 값이다. 재고시트의 입고예정 줄을 실행판과 같게 맞춘다.
 *     - 메디: 'A,N,B 재고_26.01' 탭의 '입고 예정' 줄 (2027 = [GSCM] 2027년 메디테라피 재고 현황)
 *     - 히디프: '[히디프]_KCTC_26.01' 탭의 'RTF(구매팀)' 줄 (2027 = 2027 HYU_Inventory)
 * · 지급 줄 탭에서 종류 = '예정', 입고일 = 오늘 이후인 줄을(AP 와 같은 규칙으로 취소 · 종결 건 제외) SKU · 날짜별로 더한다.
 * · 2026-12-29(v2): 해마다 재고 파일이 따로다 — 입고일의 해에 맞는 파일 · 날짜 칸에 쓴다(27년 예정 = 2027 파일).
 *     예전처럼 26년 12/31 칸에 27년 예정을 합치지 않는다(다음 실행 때 12/31 칸 값 · 메모의 '27년 …' 줄이 빠지고 2027 파일로 옮겨짐).
 *     CONFIG 에 파일이 없는 해(2028~) 예정만 마지막 파일의 마지막 날짜 칸에 합치고 그 칸 메모에 세부 입고일을 적는다.
 *     해가 바뀌면 CONFIG files 에 새 해 파일 한 줄만 더한다(지난 해 파일은 그대로 둬도 됨 — 지난 날짜 칸은 안 건드림).
 * · 실행판 지급 줄이 한 번이라도 있는 SKU 만 다룬다. 그 SKU 는 오늘 이후 칸을 실행판과 같게(실행판에 없는 날짜 칸은 비움).
 *   실행판에 없는 품목, 지난 날짜 칸은 건드리지 않는다. 값만 바꾸므로 셀 메모 · 서식은 그대로 남는다.
 * · 실행판 예정 줄의 메모도 따라온다: 그 날짜 칸 메모에 메모 글 그대로(사람이 쓴 메모는 남기고, 지난번에 스크립트가 붙인 줄만 바꾼다).
 * · 바꾼 칸은 '[시스템] 입고예정 반영이력' 탭(이 스크립트가 붙은 시트)에 시각 · 품목 · 날짜(YY/MM/DD) · 이전값 · 새값으로 남긴다.
 * · 같은 코드를 메디 · 히디프 26년 재고시트 양쪽 Apps Script 에 그대로 넣는다(어느 시트인지 스스로 알아낸다).
 *   새 해 파일(2027)에는 넣지 않는다 — 26년 시트의 스크립트가 2027 파일까지 같이 맞춘다(두 곳에서 돌면 메모 줄이 겹칠 수 있음).
 * · 2027 파일 탭 모양(날짜 줄 · 코드 칸 · 구분 칸)은 스스로 찾는다(코드 칸 = M0151AA1 꼴 코드가 가장 많은 칸 · 구분 칸 = '입고 예정' 등 글이 있는 칸).
 */
var IB = {
  AP_SS_ID: '1pmCAw1qqxUOlQGtYJhq672ieg1w0cGJMC-KiDB66fzs',   // 구매업무한판
  ORDER_TAB: '_실행판_발주',     // 발주 DB(실행판ID → 품목코드 · 진행상태) — 읽기만
  LINE_TAB: '_실행판_지급',      // 지급 줄 — 읽기만
  MEMO_KEY: 'ib.autoMemo',       // 칸마다 지난번에 붙인 실행판 메모(다음 반영 때 그 줄만 바꾼다)
  LOG_TAB: '[시스템] 입고예정 반영이력',
  TZ: 'Asia/Seoul',
  CONFIG: [
    { name: '메디', blockKind: '일 평균', kind: '입고 예정',
      files: [
        { year: 2026, ss: '1dD0MHMVBxFN0efhT-MLe7oeww_n8NqJCARH3PLMnm-A', gid: 1047430116, yearRow: 1, dateRow: 2, firstCol: 9, codeCol: 3, kindCol: 7 },
        { year: 2027, ss: '1mogVXEMAiiWl4LvVqoAR4f0RmW6KJ5F1cX7DqPCfN-A', gid: 1912555739 }   // 모양은 스스로 찾음
      ] },
    { name: '히디프', blockKind: '수요예측_물류팀', kind: 'RTF(구매팀)',
      files: [
        { year: 2026, ss: '1yLf66PpjP9IXgvq6Era7RoNWioaGCB10ZoE3kgSJrgs', gid: 963391381, yearRow: 1, dateRow: 2, firstCol: 9, codeCol: 3, kindCol: 7 },
        { year: 2027, ss: '1zHp-D6wxPhj36-s14Mp6WagLa2y5EtAX5eLsJXc0UE8', gid: 963391381 }
      ] }
  ]
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('입고예정 반영')
    .addItem('미리보기 (바뀔 칸 확인)', 'ibPreview')
    .addItem('지금 반영', 'ibRunNow')
    .addSeparator()
    .addItem('자동 반영 켜기 (1시간마다)', 'ibTriggerOn')
    .addItem('자동 반영 끄기', 'ibTriggerOff')
    .addToUi();
}

/** 자동 실행(트리거)이 부르는 함수 */
function ibAuto() {
  try { ibSync_(false); }
  catch (e) {      // 건너뛴 이유를 이력 탭에 한 줄 남긴다(다음 시간에 다시 시도)
    try { var ss = SpreadsheetApp.getActiveSpreadsheet(); ibLogSkip_(ss, e.message); } catch (e2) { /* 넘어간다 */ }
  }
}
function ibLogSkip_(ss, msg) {
  var lg = ss.getSheetByName(IB.LOG_TAB); if (!lg) return;
  lg.appendRow([Utilities.formatDate(new Date(), IB.TZ, 'yyyy-MM-dd HH:mm'), Session.getEffectiveUser().getEmail(), '(건너뜀)', '', '', String(msg).slice(0, 300), '', '', '']);
}

function ibPreview() {
  var r = ibSync_(true), ui = SpreadsheetApp.getUi();
  if (!r.changes.length && !(r.notes || []).length) { ui.alert('재고시트가 이미 실행판 입고예정과 같습니다.\n' + r.info.join('\n')); return; }
  var by = {};
  r.changes.forEach(function (c) { (by[c.code] = by[c.code] || []).push(c.d + ' ' + ib_n_(c.before) + '→' + ib_n_(c.after) + (c.formula ? '(수식)' : '')); });
  var lines = Object.keys(by).sort().map(function (k) { return k + ': ' + by[k].join(', '); });
  (r.notes || []).forEach(function (n) { lines.push(n.code + ': ' + n.d + ' 메모 갱신'); });
  ui.alert('바뀔 칸 ' + r.changes.length + '개 · 메모 ' + (r.notes || []).length + '개',
    r.info.join('\n') + '\n\n' + lines.slice(0, 40).join('\n') + (lines.length > 40 ? '\n… 외 ' + (lines.length - 40) + '줄' : ''), ui.ButtonSet.OK);
}

function ibRunNow() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('지금 반영', '실행판 입고예정(구매업무한판 지급 줄 탭)으로 재고시트(올해 · 다음 해 파일)를 맞춥니다. 진행할까요?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = ibSync_(false);
  ui.alert((r.changes.length || (r.notes || []).length ? r.changes.length + '칸 · 메모 ' + (r.notes || []).length + '개를 반영했습니다. 내역은 [' + IB.LOG_TAB + '] 탭에 있습니다.' : '바뀔 칸이 없습니다.') + '\n\n' + r.info.join('\n'));
}

function ibTriggerOn() {
  ibTriggerOff(true);
  ScriptApp.newTrigger('ibAuto').timeBased().everyHours(1).create();
  SpreadsheetApp.getUi().alert('자동 반영을 켰습니다(1시간마다).');
}
function ibTriggerOff(quiet) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'ibAuto') ScriptApp.deleteTrigger(t); });
  if (quiet !== true) SpreadsheetApp.getUi().alert('자동 반영을 껐습니다.');
}

/* ------------------------------------------------------------ */

function ib_n_(v) { return v ? Number(v).toLocaleString() : '빈칸'; }
function ibNum_(v) { return Number(String(v == null ? '' : v).replace(/[, ]/g, '')) || 0; }
function ib2_(n) { return ('0' + n).slice(-2); }
function ibCode_(v) { return String(v == null ? '' : v).toUpperCase().replace(/\s/g, ''); }

/**
 * 구매업무한판의 지급 줄 탭 + 발주 DB 탭 →
 *   want[해][SKU]['MM/dd'] = 수량, memo[해][SKU]['MM/dd'] = [메모], seen[SKU] (실행판 지급 줄이 있는 SKU)
 *  AP 와 같은 규칙: 취소 줄 제외 · 진행상태 계획/상신/취소 건 제외(취소 건이라도 입고 줄은 품목으로 셈) · 종결 건의 남은 예정 줄 제외
 *  올해는 오늘(mmdd) 이후만, 다음 해부터는 전부.
 */
function ibReadAp_(Y, mmdd) {
  var ssAp = SpreadsheetApp.openById(IB.AP_SS_ID);
  var shO = ssAp.getSheetByName(IB.ORDER_TAB), shL = ssAp.getSheetByName(IB.LINE_TAB);
  if (!shO || !shL) throw new Error('구매업무한판에서 ' + IB.ORDER_TAB + ' / ' + IB.LINE_TAB + ' 탭을 찾지 못했습니다.');
  var hdr = function (row) { return row.map(function (x) { return String(x).trim(); }); };
  var need = function (h, name, tab) { var k = h.indexOf(name); if (k < 0) throw new Error(tab + ' 탭에서 칸을 찾지 못했습니다: ' + name); return k; };
  var O = shO.getDataRange().getValues(), hO = hdr(O[0]);
  var oId = need(hO, '실행판ID', IB.ORDER_TAB), oCode = need(hO, '품목코드', IB.ORDER_TAB), oState = need(hO, '진행상태', IB.ORDER_TAB);
  var ord = {};
  for (var a = 1; a < O.length; a++) { var id = String(O[a][oId]).trim(); if (id) ord[id] = { code: ibCode_(O[a][oCode]), state: String(O[a][oState]).trim() }; }
  var v = shL.getDataRange().getValues(), h = hdr(v[0]);
  var cOid = need(h, '실행판ID', IB.LINE_TAB), cKind = need(h, '종류', IB.LINE_TAB), cDate = need(h, '입고일', IB.LINE_TAB), cQty = need(h, '수량', IB.LINE_TAB), cMemo = h.indexOf('메모');
  var want = {}, memo = {}, seen = {};
  for (var r = 1; r < v.length; r++) {
    var o = ord[String(v[r][cOid]).trim()], kind = String(v[r][cKind]).trim();
    if (!o || !o.code || !kind || kind === '취소') continue;
    var st = o.state;
    if (/^(계획|상신)$/.test(st) || (st === '취소' && kind !== '입고')) continue;
    var sku = o.code;
    seen[sku] = 1;
    if (kind !== '예정' || st === '종결') continue;
    var d = v[r][cDate], y, m, dd;
    if (d instanceof Date) { var ds = Utilities.formatDate(d, IB.TZ, 'yyyy-MM-dd').split('-'); y = +ds[0]; m = +ds[1]; dd = +ds[2]; }
    else { var mt = String(d).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); if (!mt) continue; y = +mt[1]; m = +mt[2]; dd = +mt[3]; }
    if (y < Y) continue;
    var k = ib2_(m) + '/' + ib2_(dd);
    if (y === Y && k < mmdd) continue;
    var q = ibNum_(v[r][cQty]);
    if (!q) continue;
    var mm = cMemo >= 0 ? String(v[r][cMemo] || '').replace(/\s+/g, ' ').trim() : '';
    want[y] = want[y] || {}; want[y][sku] = want[y][sku] || {};
    want[y][sku][k] = (want[y][sku][k] || 0) + q;
    if (mm) {
      memo[y] = memo[y] || {}; memo[y][sku] = memo[y][sku] || {}; memo[y][sku][k] = memo[y][sku][k] || [];
      if (memo[y][sku][k].indexOf(mm) < 0) memo[y][sku][k].push(mm);
    }
  }
  return { want: want, memo: memo, seen: seen };
}

/** 재고 탭 모양: 날짜 칸(해 포함) · 코드 칸 · 구분 칸 · 품목 줄. CONFIG 에 칸 번호가 있으면 그대로, 없으면 찾는다. */
function ibLayout_(sh, f, cfg) {
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 3 || lc < 3) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭이 비어 있습니다.');
  var topN = Math.min(10, lr), tv = sh.getRange(1, 1, topN, lc).getValues(), td = sh.getRange(1, 1, topN, lc).getDisplayValues();
  var isD = function (val, disp) { return val instanceof Date || /^\d{1,2}\/\d{1,2}$/.test(String(disp).trim()); };
  var dateRow = f.dateRow, firstCol = f.firstCol;
  if (!dateRow) {
    var best = -1, bc = 0;
    for (var i = 0; i < topN; i++) { var n = 0; for (var j = 2; j < lc; j++) if (isD(tv[i][j], td[i][j])) n++; if (n > bc) { bc = n; best = i; } }
    if (bc < 20) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭에서 날짜 줄(MM/DD)을 찾지 못했습니다.');
    dateRow = best + 1;
  }
  var hv = tv[dateRow - 1], hd = td[dateRow - 1];
  if (!firstCol) { for (var j2 = 2; j2 < lc; j2++) if (isD(hv[j2], hd[j2])) { firstCol = j2 + 1; break; } }
  if (f.yearRow) {
    var ym = String(td[f.yearRow - 1][firstCol - 1]).match(/(\d{4})/);
    if (ym && Number(ym[1]) !== f.year) throw new Error(cfg.name + ' 재고 탭(gid ' + f.gid + ')이 ' + ym[1] + '년 탭입니다. CONFIG 의 ' + f.year + '년 줄을 고치세요.');
  }
  // 날짜 칸마다 해: Date 값이면 그 해, 'MM/DD' 글이면 첫 칸이 12월이면 지난해부터 · 달이 줄면 다음 해
  var cols = [], cy = null, pm = 0;
  for (var c = firstCol - 1; c < lc; c++) {
    var y, m, d;
    if (hv[c] instanceof Date) { var s = Utilities.formatDate(hv[c], IB.TZ, 'yyyy-MM-dd').split('-'); y = +s[0]; m = +s[1]; d = +s[2]; }
    else {
      var mt = String(hd[c]).trim().match(/^(\d{1,2})\/(\d{1,2})$/); if (!mt) continue;
      m = +mt[1]; d = +mt[2];
      if (cy === null) cy = m === 12 ? f.year - 1 : f.year; else if (m < pm) cy++;
      y = cy;
    }
    pm = m;
    cols.push({ c: c, y: y, k: ib2_(m) + '/' + ib2_(d) });
  }
  // 코드 칸 · 구분 칸
  var leftW = Math.max(1, firstCol - 1), lv = sh.getRange(1, 1, lr, leftW).getValues(), ld = sh.getRange(1, 1, lr, leftW).getDisplayValues();
  var kindCol = f.kindCol, codeCol = f.codeCol, kindTxt = f.kind || cfg.kind, blockTxt = f.blockKind || cfg.blockKind;
  if (!kindCol) {
    var bk = 0;
    for (var kc = 0; kc < leftW; kc++) { var nk = 0; for (var r = 0; r < lr; r++) { var t = String(ld[r][kc]).trim(); if (t === kindTxt || t === blockTxt) nk++; } if (nk > bk) { bk = nk; kindCol = kc + 1; } }
    if (!kindCol) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭에서 \'' + kindTxt + '\' / \'' + blockTxt + '\' 줄을 찾지 못했습니다.');
  }
  if (!codeCol) {
    var bcc = 0;
    for (var cc = 0; cc < leftW; cc++) {
      if (cc === kindCol - 1) continue;
      var nc = 0; for (var r2 = 0; r2 < lr; r2++) if (String(ld[r2][kindCol - 1]).trim() === blockTxt && /^[A-Z]{1,2}\d{4}[A-Z]{2}\d{1,2}$/.test(ibCode_(lv[r2][cc]))) nc++;
      if (nc > bcc) { bcc = nc; codeCol = cc + 1; }
    }
    if (!codeCol) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭에서 품목코드 칸을 찾지 못했습니다.');
  }
  // 품목 줄: 코드 칸은 품목 묶음 첫 줄(blockKind)의 값을 묶음 전체에 쓴다(병합 아래 숨은 옛 코드 무시)
  var rowOf = {}, cur = '';
  for (var i2 = 0; i2 < lr; i2++) {
    var kd = String(ld[i2][kindCol - 1]).trim();
    if (kd === blockTxt) cur = ibCode_(lv[i2][codeCol - 1]);
    if (cur && kd === kindTxt && rowOf[cur] == null) rowOf[cur] = i2;
  }
  if (!Object.keys(rowOf).length) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭에서 \'' + kindTxt + '\' 품목 줄을 하나도 못 찾았습니다(코드 ' + codeCol + '열 · 구분 ' + kindCol + '열).');
  return { lr: lr, cols: cols, rowOf: rowOf, dateRow: dateRow, codeCol: codeCol, kindCol: kindCol };
}

function ibOpenTab_(f, cfg, active) {
  var ss = active && active.getId() === f.ss ? active : SpreadsheetApp.openById(f.ss);
  var sh = ss.getSheets().filter(function (x) { return x.getSheetId() === f.gid; })[0];
  if (!sh) throw new Error(cfg.name + ' ' + f.year + ' 재고 탭(gid ' + f.gid + ')을 찾지 못했습니다.');
  return sh;
}

function ibSync_(dry) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('다른 반영이 진행 중입니다. 잠시 뒤 다시 하세요.');
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet() || null;
    var cfg = IB.CONFIG.filter(function (c) { return ss && c.files.some(function (f) { return f.ss === ss.getId(); }); })[0];
    if (!cfg) throw new Error('이 스프레드시트는 CONFIG 에 없습니다.');
    var actYear = cfg.files.filter(function (f) { return f.ss === ss.getId(); })[0].year;
    var today = new Date(), Y = Number(Utilities.formatDate(today, IB.TZ, 'yyyy')), mmdd = Utilities.formatDate(today, IB.TZ, 'MM/dd');
    var files = cfg.files.filter(function (f) { return f.year >= Y; }).sort(function (a, b) { return a.year - b.year; });
    if (!files.length || files[0].year !== Y) throw new Error(Y + '년 ' + cfg.name + ' 재고 파일이 CONFIG 에 없습니다. files 에 한 줄 더하세요.');
    var maxYear = files[files.length - 1].year;

    var ap = ibReadAp_(Y, mmdd);
    var dp = PropertiesService.getDocumentProperties(), prev0 = {}, prev = {};
    try { prev0 = JSON.parse(dp.getProperty(IB.MEMO_KEY) || '{}'); } catch (eP) { prev0 = {}; }
    // 예전 열쇠(코드|MM/dd)는 이 시트의 해로
    Object.keys(prev0).forEach(function (k) { prev[k.split('|').length === 2 ? actYear + '|' + k : k] = prev0[k]; });

    var plans = [], changes = [], noteCh = [], nextMemo = {}, done = {}, info = [];
    files.forEach(function (f) {
      var sh = ibOpenTab_(f, cfg, ss), L = ibLayout_(sh, f, cfg), isMax = f.year === maxYear;
      var cols = L.cols.filter(function (x) { return x.y === f.year && (f.year > Y || x.k >= mmdd); });
      done[f.year] = 1;
      info.push(cfg.name + ' ' + f.year + ': ' + sh.getParent().getName() + ' · 품목 ' + Object.keys(L.rowOf).length + '개' + (f.codeCol ? '' : ' (날짜 ' + L.dateRow + '행 · 코드 ' + L.codeCol + '열 · 구분 ' + L.kindCol + '열)'));
      if (!cols.length) return;
      var c0 = cols[0].c, w = cols[cols.length - 1].c - c0 + 1, lastK = cols[cols.length - 1].k;
      var block = sh.getRange(1, c0 + 1, L.lr, w), vals = block.getValues(), fms = block.getFormulas(), notes = block.getNotes();
      var pl = { sh: sh, changes: [], notes: [] };
      var yWant = ap.want[f.year] || {}, yMemo = ap.memo[f.year] || {};
      Object.keys(L.rowOf).forEach(function (code) {
        if (!ap.seen[code]) return;                       // 실행판에 없는 품목은 건드리지 않는다
        var src = yWant[code] || {}, m = {}, later = null, laterMemo = null;
        Object.keys(src).forEach(function (k) { var kk = k > lastK ? lastK : k; m[kk] = (m[kk] || 0) + src[k]; });
        if (isMax) {                                      // CONFIG 에 파일이 없는 해 → 마지막 칸에 합치고 메모
          Object.keys(ap.want).forEach(function (yy) {
            if (+yy <= maxYear || !ap.want[yy][code]) return;
            Object.keys(ap.want[yy][code]).forEach(function (k) {
              var q = ap.want[yy][code][k], lk = yy + '-' + k.replace('/', '-');
              m[lastK] = (m[lastK] || 0) + q;
              later = later || {}; later[lk] = (later[lk] || 0) + q;
              var mm = ((ap.memo[yy] || {})[code] || {})[k]; if (mm) { laterMemo = laterMemo || {}; laterMemo[lk] = mm; }
            });
          });
        }
        var ri = L.rowOf[code];
        cols.forEach(function (cc) {
          var k = cc.c - c0, ov = ibNum_(vals[ri][k]), nv = m[cc.k] || 0;
          if (ov !== nv) pl.changes.push({ code: code, r: ri + 1, c: cc.c + 1, d: String(f.year).slice(2) + '/' + cc.k, before: ov, after: nv, formula: fms[ri][k] ? 1 : 0 });
        });
        cols.forEach(function (cc) {
          var k = cc.c - c0, key = f.year + '|' + code + '|' + cc.k, isLast = cc.k === lastK;
          var plain = ((yMemo[code] || {})[cc.k] || []).slice();
          if (isLast) Object.keys(yMemo[code] || {}).forEach(function (mk) { if (mk > lastK) plain = plain.concat(yMemo[code][mk]); });
          if (plain.length) nextMemo[key] = plain;
          var oldN = String(notes[ri][k] || ''), lt = isLast && isMax ? later : null;
          if (!oldN && !plain.length && !lt) return;
          var newN = ibNote_(oldN, lt, lt ? laterMemo : null, plain, prev[key], cc.k === '12/31');
          if (newN !== oldN) pl.notes.push({ code: code, r: ri + 1, c: cc.c + 1, d: String(f.year).slice(2) + '/' + cc.k, note: newN, had: oldN });
        });
      });
      plans.push(pl);
      changes = changes.concat(pl.changes); noteCh = noteCh.concat(pl.notes);
    });
    // 이번에 맞추지 않은 칸(지난 해 파일 · 실행판에 없는 품목)의 기록은 그대로 둔다
    Object.keys(prev).forEach(function (key) {
      var p = key.split('|');
      if ((!done[p[0]] || !ap.seen[p[1]]) && !nextMemo[key]) nextMemo[key] = prev[key];
    });
    var res = { changes: changes, notes: noteCh, info: info };
    if (dry) return res;
    if (!changes.length && !noteCh.length) { dp.setProperty(IB.MEMO_KEY, JSON.stringify(nextMemo)); return res; }

    plans.forEach(function (pl) {
      pl.changes.forEach(function (ch) { pl.sh.getRange(ch.r, ch.c).setValue(ch.after ? ch.after : ''); });
      pl.notes.forEach(function (n) { pl.sh.getRange(n.r, n.c).setNote(n.note); });
    });
    SpreadsheetApp.flush();
    dp.setProperty(IB.MEMO_KEY, JSON.stringify(nextMemo));
    ibLog_(ss, changes, noteCh);
    return res;
  } finally { lock.releaseLock(); }
}

/** 메모: 사람이 쓴 메모는 두고 —
 *  ① 'YY년 M월 D일 - N개 입고 예정' 줄(끝에 '(메모)' 붙은 것 포함) ② 지난번 붙인 실행판 메모 줄(prevPlain) 을 걷어낸 뒤
 *  이 날짜의 실행판 메모(plain) → CONFIG 에 파일이 없는 해 줄(later) 순서로 새로 붙인다 */
var IB_NOTE_LINE = /^\d{2}년 \d{1,2}월 \d{1,2}일 - [\d,]+개 입고 예정( \(.*\))?$/;
function ibNote_(old, later, laterMemo, plain, prevPlain, fixComma) {
  var drop = {}; (prevPlain || []).forEach(function (t) { drop[String(t).trim()] = 1; });
  var base = String(old || '').split('\n').map(function (l) { return fixComma ? l.replace(/,+\s*$/, '') : l; }).filter(function (l) {
    var t = l.trim();
    return !IB_NOTE_LINE.test(t) && !/^[▼▲] 실행판 자동/.test(t) && !drop[t];
  }).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  var parts = [base];
  if (plain && plain.length) parts.push(plain.join('\n'));
  var ks = Object.keys(later || {}).sort();
  if (ks.length) parts.push(ks.map(function (k) {
    var p = k.split('-'), mm = (laterMemo || {})[k];
    return String(p[0]).slice(2) + '년 ' + Number(p[1]) + '월 ' + Number(p[2]) + '일 - ' + Number(later[k]).toLocaleString() + '개 입고 예정' + (mm && mm.length ? ' (' + mm.join(', ') + ')' : '');
  }).join('\n'));
  return parts.filter(function (x) { return x; }).join('\n\n');
}

function ibLog_(ss, changes, noteCh) {
  var lg = ss.getSheetByName(IB.LOG_TAB);
  if (!lg) { lg = ss.insertSheet(IB.LOG_TAB); lg.appendRow(['시각', '실행자', '품목코드', '날짜', '이전값', '새값', '수식이었음', '행', '열']); lg.setFrozenRows(1); }
  var at = Utilities.formatDate(new Date(), IB.TZ, 'yyyy-MM-dd HH:mm'), who = Session.getEffectiveUser().getEmail();
  var rows = changes.map(function (c) { return [at, who, c.code, c.d, c.before || '', c.after || '', c.formula ? 'Y' : '', c.r, c.c]; });
  (noteCh || []).forEach(function (n) { rows.push([at, who, n.code, n.d + ' 메모', n.had, n.note, '', n.r, n.c]); });
  if (!rows.length) return;
  lg.getRange(lg.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}
