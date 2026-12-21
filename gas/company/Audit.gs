/**
 * ============================================================
 * 데이터 점검(2026-11-03) — 읽기만 한다. "Supabase 먼저 저장 뒤 사람이 안 고쳤는데 바뀌거나 날아간 데이터가 있는지"
 * ------------------------------------------------------------
 * 1분 작업(journalDrain)이 1시간에 한 번(캐시 aud:at) 돌리고, 결과를 요약 파일(스크립트 속성 rb.perfDigestId — 없으면 안 돈다 · 만들지 않는다)의
 * '데이터 점검' 탭(맨 앞)에 쓴다. 맨 위 13줄 = 요약(점검 시각 · 항목별 한 줄), 16행부터 = 상세(예시 · 최대 20개씩).
 *  A) Supabase 사본 ↔ 실제 시트(칸 단위): 켜져 있고 · 맞추기 대기(큐)가 없고 · 시트 앞섬 표시가 없고 · 이 판 코드가 만든 사본일 때만.
 *     BOM = bom_rows + sheet_rows('_bomfml:줄ID' 수식) — BomShim 의 sbRecOf_ · sbRecNorm_ · sbRecDiff_ · bomSbLoadFast_ 그대로(줄ID 로 맞춤).
 *     지급 · 샘플 · 마감 · 이슈 · 품질 · 품목 링크 = sheet_rows(tab) — 각 Shim 의 lnCells_ · lnDec_ 인코딩 그대로(행 번호로 맞춤).
 *     읽는 동안 저장이 끼면(큐 · 앞섬 · 사본 표시가 바뀜) '다음에'. 다른 칸이 나오면 한 번 더 읽어 그래도 다른 칸만 적는다.
 *  B) 구조: 행 수(시트 vs 사본) · ID 열 중복 · 빈 ID · ID 만 남은 줄(나머지 칸이 전부 빈 줄).
 *  C) 기록된 실패: 맞추기 오류 속성(rb.brErr · rb.lrErr · rb.srErr · rb.crErr · rb.<탭>Err) · 발주 DB 장부 건너뜀(rb.pdSkip) · 자체 시험(rb.pdSelf) ·
 *     SQL 오류 · 시트 앞섬 표시 · 오래 남은 대기열/장부 · 깨진 장부 줄(drainHist_ 는 깨진 줄을 버린다) · 모르는 종류 장부 +
 *     _실행판_속도 의 저장 API 실패(X) 중 '데이터 못 씀'으로 보이는 것(안내 문구 · 네트워크 HTTP 0/401 · 화면 오류 제외).
 *  D) 사람 아닌 쓰기: _실행판_변경이력 · BOM변경이력에서 2026-11-02 이후 바꾼사람이 사람 메일이 아니거나(빈 칸 · 자동 …) 사유에 자동 표시가 있는 줄.
 *  E) 변경이력에 없는 변경: 발주 DB · BOM 탭 — 새벽 전체 사본(sheet_rows · 10분 작업이 2~5시에 올림)을 '어젯밤 시점'으로 보고
 *     지금 시트와 칸 단위로 비교(수식 칸 제외) → 바뀐 줄의 실행판ID(발주 DB) · 제품코드(BOM)가 그 뒤 변경이력(+ 아직 안 옮긴 장부)에 없으면 적는다.
 *     2026-11-02 ~ 어젯밤 사본 전은 이전 시점 사본이 없어 불가(결과에 적는다). 새 표는 만들지 않는다(사본이 매일 새벽 새로 생김).
 * 규칙: 시트 · Supabase · 스크립트 속성을 바꾸지 않는다(쓰는 곳은 요약 파일 탭 · 캐시뿐). sheet_() · bomSheet_() · bomCols_() · sheetCols_() ·
 *       bomLogTab_() 처럼 맞추기 · 열 만들기 · 이력 옮기기를 하는 함수는 부르지 않고 ss_().getSheetByName 으로 바로 읽는다.
 *       한 번(1분 작업 안)에 RB_AUD_BUDGET 의 절반이 지나면 새 단계를 시작하지 않고 다음 1분에 이어서(캐시 aud:run). 단계마다 try/catch.
 *       새 OAuth 범위 없음(SpreadsheetApp · UrlFetchApp · CacheService · PropertiesService 만).
 * ============================================================
 */
var RB_AUD_TAB = '데이터 점검';
var RB_AUD_SINCE = '2026-11-02';           // 이날(KST) 이후 — Supabase 먼저 저장을 켠 날
var RB_AUD_BUDGET = 25000;                 // 한 번에 쓰는 시간(ms) — 새 단계는 이 절반 안에서만 시작(단계 하나는 보통 10초 안)
var RB_AUD_EX = 20;                        // 항목마다 예시 최대 수
var RB_AUD_MEMO = null;                    // 한 실행 안에서 읽은 이력 탭(같은 실행의 다른 단계가 다시 읽지 않게)
var RB_AUD_T0 = 0;                         // 이번 실행에서 점검을 시작한 때
var RB_AUD_DID = 0;                        // 이번 실행에서 끝낸 단계 수(첫 단계는 그만두지 않는다 — 늘 같은 자리에서 멈추지 않게)
/** 무거운 읽기(다시 읽기 · E) 앞에서: 이번 실행 시간이 예산의 80%를 넘었으면 이 단계를 그만두고 다음 1분에 처음부터 */
function audLate_() { if (RB_AUD_DID > 0 && RB_AUD_T0 && Date.now() - RB_AUD_T0 > RB_AUD_BUDGET * 0.8) throw { audLate: true }; }

function audSinceMs_() { return new Date(RB_AUD_SINCE + 'T00:00:00+09:00').getTime(); }
/** 칸 값 → 시각(ms). 날짜 · 'yyyy-MM-dd HH:mm:ss'(KST) · ISO. 모르면 NaN */
function audTime_(v) {
  if (v instanceof Date) return v.getTime();
  var s = str_(v); if (!s) return NaN;
  if (/^\d{4}-\d\d-\d\d/.test(s)) return new Date(s.replace(' ', 'T') + (/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? '' : '+09:00')).getTime();
  return new Date(s).getTime();
}
function audKst_(ms, f) { try { return Utilities.formatDate(new Date(ms), 'Asia/Seoul', f || 'MM/dd HH:mm'); } catch (e) { return String(ms); } }
/** 보여 줄 값(짧게) */
function audShow_(v) {
  if (v instanceof Date) return audKst_(v.getTime(), 'yyyy-MM-dd HH:mm:ss');
  if (v === null || v === undefined) return '';
  var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 150 ? s.slice(0, 150) + '…' : s;
}
/** 속성 이름 속 13자리 시각 → 지난 ms(없으면 -1) */
function audAge_(key) { var m = String(key).match(/(\d{13})/); return m ? Date.now() - Number(m[1]) : -1; }
function audMin_(ms) { return ms < 0 ? '-' : Math.round(ms / 60000) + '분'; }
function audColName_(head, j) { var h = str_((head || [])[j]); var L = ''; try { L = colRB_(j + 1); } catch (e) { L = String(j + 1); } return L + (h ? ' ' + h.slice(0, 30) : ''); }
/** 탭 전체 값(맞추기 · 장부 겹치기 없이 실제 시트 그대로) */
function audRead_(sh) {
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  return lr && lc ? sh.getRange(1, 1, lr, lc).getValues() : [];
}
function audBlank_(row, skip) {
  for (var j = 0; j < row.length; j++) { if (skip && skip[j]) continue; if (str_(row[j]) !== '') return false; }
  return true;
}

/* ---------- 들머리(1분 작업) ---------- */

/** 1분 작업이 부른다. force = 시간 표시 무시(하네스 · 관리자). 돌려줌: 한 단계 수 또는 'skip' */
function dataAudit_(force) {
  var t0 = Date.now(), c = CacheService.getScriptCache();
  var id = PropertiesService.getScriptProperties().getProperty('rb.perfDigestId'); if (!id) return 'skip';
  var st = null;
  try { st = JSON.parse(c.get('aud:run') || 'null'); } catch (e) { st = null; }
  if (!st || st.done) {
    if (!force && c.get('aud:at')) return 'skip';      // f484: 판마다 다시 돌던 것 뺌(배포가 잦아 매번 14~21초) — 1시간마다만
    c.put('aud:b', RB_BUILD, 21600);
    c.put('aud:at', '1', 3300);
    st = { at: Date.now(), i: 0, res: (st && st.res) || {}, done: false };     // 지난 결과는 새 결과로 바뀔 때까지 둔다(이어서 도는 동안에도 요약이 비지 않게)
  }
  RB_AUD_MEMO = {}; RB_AUD_T0 = t0;
  var steps = audSteps_(), did = 0;
  while (st.i < steps.length) {
    if (did && Date.now() - t0 >= RB_AUD_BUDGET / 2) break;           // 남은 단계는 다음 1분에
    var s = steps[st.i], t1 = Date.now(), r;
    RB_AUD_DID = did;
    try { r = s.fn(); } catch (e) {
      if (e && e.audLate) break;                                      // 시간이 모자람 — 이 단계는 다음 1분에 처음부터
      r = { level: '오류', a: '점검 실패: ' + String(e && e.message || e).slice(0, 200) };
    }
    r = r || {};
    r.label = r.label || s.label; r.at = Date.now(); r.ms = Date.now() - t1;
    st.res[s.k] = r; st.i++; did++;
  }
  if (st.i >= steps.length) st.done = true;
  st.last = Date.now();
  var js = JSON.stringify(st);
  if (js.length > 95000) { Object.keys(st.res).forEach(function (k) { var x = st.res[k]; if (x.ex) x.ex = x.ex.slice(0, 5); }); js = JSON.stringify(st); }
  try { c.put('aud:run', js, 21600); } catch (eC) { /* 넘어간다 — 다음엔 처음부터 */ }
  try { audWrite_(id, st, steps); } catch (eW) { try { console.log('데이터 점검 쓰기 실패: ' + eW.message); } catch (eW2) { /* 넘어간다 */ } }
  RB_AUD_MEMO = null; RB_AUD_T0 = 0;
  return did;
}

/** 단계(= 요약 한 줄) */
function audSteps_() {
  var S = [
    { k: 'bom', label: 'BOM(' + RB_BOM_TAB + ')', fn: audBom_ },
    { k: 'ln', label: '지급 줄(' + RB_LINE.TAB + ')', fn: function () { return audTab_(audDefLines_()); } },
    { k: 'sm', label: '샘플(' + RB.SAMPLE_TAB + ')', fn: function () { return audTab_(audDefSample_()); } },
    { k: 'cl', label: '마감(' + RB_CLOSE_TAB + ')', fn: function () { return audTab_(audDefClose_()); } }
  ];
  var D = tvDefs_();
  Object.keys(D).forEach(function (k) { S.push({ k: 'tv.' + k, label: D[k].label + '(' + D[k].tab + ')', fn: function () { return audTab_(audDefTv_(k)); } }); });
  S.push({ k: 'pd', label: '발주 DB(' + RB.STATUS_TAB + ')', fn: audPodb_ });
  S.push({ k: 'pg', label: '진행 기록(장부 j1:)', fn: audProg_ });
  S.push({ k: 'pr', label: 'C 기록된 실패(속성 · 장부)', fn: audProps_ });
  S.push({ k: 'pf', label: 'C 저장 실패(_실행판_속도)', fn: audPerf_ });
  S.push({ k: 'hs', label: 'D 사람 아닌 쓰기(변경이력)', fn: audHist_ });
  return S;
}

/* ---------- B: ID 열 ---------- */

/** v = 탭 값, hr = 머리글 행(1부터), idc = ID 칸(0부터 · 여럿이면 합친 열쇠). 돌려줌 { n, dup: [{id, rows}], noId: [행], blank: [행] } */
function audIds_(v, hr, idc) {
  var out = { n: 0, dup: [], noId: [], blank: [] }, seen = {}, skip = {};
  idc.forEach(function (c) { skip[c] = 1; });
  for (var i = hr; i < v.length; i++) {
    var row = v[i];
    if (audBlank_(row)) continue;
    out.n++;
    var parts = idc.map(function (c) { return str_(row[c]); });
    if (parts.some(function (x) { return x === ''; })) { out.noId.push(i + 1); continue; }
    var id = parts.join(' · ');
    if (seen[id]) seen[id].push(i + 1); else seen[id] = [i + 1];
    if (audBlank_(row, skip)) out.blank.push(i + 1);
  }
  Object.keys(seen).forEach(function (id) { if (seen[id].length > 1) out.dup.push({ id: id, rows: seen[id] }); });
  return out;
}
function audIdsText_(B, what) {
  return '줄 ' + B.n + ' · ' + what + ' 겹침 ' + B.dup.length + ' · 빈 ' + what + ' ' + B.noId.length + ' · ' + what + '만 남은 줄 ' + B.blank.length;
}
function audIdsEx_(R, B, what) {
  B.dup.slice(0, 8).forEach(function (d) { R.ex.push([R.label, '행 ' + d.rows.slice(0, 6).join(', '), what, d.id, '', 'B ' + what + ' 겹침(' + d.rows.length + '줄)']); });
  if (B.noId.length) R.ex.push([R.label, '행 ' + B.noId.slice(0, 15).join(', ') + (B.noId.length > 15 ? ' …' : ''), what, '', '', 'B 내용은 있는데 ' + what + ' 빈 줄 ' + B.noId.length]);
  if (B.blank.length) R.ex.push([R.label, '행 ' + B.blank.slice(0, 15).join(', ') + (B.blank.length > 15 ? ' …' : ''), what, '', '', 'B ' + what + '만 있고 나머지가 빈 줄 ' + B.blank.length]);
  if (B.dup.length) R.level = audWorse_(R.level, '문제');
  else if (B.noId.length || B.blank.length) R.level = audWorse_(R.level, '주의');
}
var RB_AUD_RANK = { 'OK': 0, '건너뜀': 1, '주의': 2, '오류': 3, '문제': 4 };
function audWorse_(a, b) { return (RB_AUD_RANK[b] || 0) > (RB_AUD_RANK[a] || 0) ? b : a; }

/* ---------- A: sheet_rows 탭(지급 · 샘플 · 마감 · 이슈 · 품질 · 품목 링크) ---------- */

function audDefLines_() {
  return { label: '지급 줄(' + RB_LINE.TAB + ')', tab: RB_LINE.TAB, what: '줄ID', status: linesVirtualStatus_, hr: function () { return 1; },
    ids: function (head) { var j = head.map(str_).indexOf('줄ID'); return [j < 0 ? 1 : j]; } };
}
function audDefSample_() {
  return { label: '샘플(' + RB.SAMPLE_TAB + ')', tab: RB.SAMPLE_TAB, what: '샘플ID', status: sampleVirtualStatus_,
    hr: function (v) { for (var i = 0; i < Math.min(20, v.length); i++) { var j0 = v[i].join('|'); if (j0.indexOf('품목명') > -1 && j0.indexOf('담당자') > -1) return i + 1; } return 1; },
    ids: function (head) { for (var j = 0; j < head.length; j++) if (norm_(head[j]) === norm_('샘플ID')) return [j]; return []; } };
}
function audDefClose_() {
  return { label: '마감(' + RB_CLOSE_TAB + ')', tab: RB_CLOSE_TAB, what: 'ID', status: closeVirtualStatus_, hr: function () { return 1; }, ids: function () { return [0]; } };
}
function audDefTv_(k) {
  var d = tvDefs_()[k];
  return { label: d.label + '(' + d.tab + ')', tab: d.tab, what: d.key.length > 1 ? d.key.map(function (c) { return d.head[c - 1]; }).join('+') : d.head[0],
    status: function () { return tvVirtualStatus_(k); }, hr: function () { return 1; }, ids: function () { return d.key.map(function (c) { return c - 1; }); } };
}
/** 비교를 건너뛸 까닭(없으면 '') — Shim 이 사본을 믿는 조건과 같다(켬 · 큐 없음 · 앞섬 없음 · 이 판 사본) */
function audSkipWhy_(st, needMirror) {
  if (!st || !st.on) return '꺼짐 — 사본 비교 안 함';
  if (st.pending) return '맞추기 대기 중이라 건너뜀(' + st.pending + '건)';
  if (st.dirty) return '시트가 Supabase 보다 앞섬(전체 맞추기 대기) — 건너뜀: ' + String(st.dirty).slice(0, 60);
  if (needMirror && !st.mirror) return '사본 없음(전체 맞추기 전) — 건너뜀';
  return '';
}
function audStSig_(st) { return [st && st.on, st && st.pending, st && st.dirty, st && st.mirror].join('|'); }

/** 시트 값 ↔ sheet_rows 줄(Shim 과 같은 인코딩: lnCells_ · lnDec_) — 돌려줌 { n: 다른 칸 수, rows: 다른 행 수, ex, sheetN, sbN } */
function audCmpRows_(v, sbRows, head) {
  var nc = v.length ? v[0].length : 0, sbm = {}, out = { n: 0, rows: 0, ex: [], sheetN: 0, sbN: sbRows.length, dupRow: 0 };
  sbRows.forEach(function (x) { if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  sbRows.forEach(function (x) { var r = Number(x.row); if (sbm[r] !== undefined) out.dupRow++; sbm[r] = lnCells_((x.cells || []).map(lnDec_), nc); });
  var maxR = v.length;
  Object.keys(sbm).forEach(function (r) { if (Number(r) > maxR) maxR = Number(r); });
  for (var r = 1; r <= maxR; r++) {
    var a = r <= v.length ? lnCells_(v[r - 1], nc) : null, b = sbm[r] === undefined ? null : sbm[r];
    if (a) out.sheetN++;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    out.rows++;
    for (var j = 0; j < nc; j++) {
      var x = a ? a[j] : null, y = b ? b[j] : null;
      if (JSON.stringify(x) === JSON.stringify(y)) continue;
      out.n++;
      if (out.ex.length < RB_AUD_EX) out.ex.push([r, j, x, y]);
    }
  }
  return out;
}
/** 일반 탭 점검(A + B) */
function audTab_(D) {
  var R = { label: D.label, level: 'OK', a: '', b: '', c: '', ex: [] };
  var st0 = D.status(), sh = ss_().getSheetByName(D.tab);
  if (!sh) { R.level = '건너뜀'; R.a = '탭 없음'; return R; }
  var v = audRead_(sh), hr = D.hr(v), head = v[hr - 1] || [], idc = D.ids(head);
  // B
  if (idc.length) { var B = audIds_(v, hr, idc); R.b = audIdsText_(B, D.what); audIdsEx_(R, B, D.what); }
  else { R.b = D.what + ' 칸 없음'; R.level = audWorse_(R.level, '주의'); }
  if (st0 && st0.err) { R.c = '맞추기 오류: ' + String(st0.err).slice(0, 150); R.level = audWorse_(R.level, '주의'); }
  // A
  var why = audSkipWhy_(st0, true);
  if (why) { R.a = why; if (R.level === 'OK') R.level = '건너뜀'; return R; }
  var path = '/rest/v1/sheet_rows?select=row,cells&tab=eq.' + encodeURIComponent(D.tab) + '&order=row.asc';
  var cmp = audCmpRows_(v, sbGetAllRaw_(path), head);
  if (audStSig_(D.status()) !== audStSig_(st0)) { R.a = '점검 중 저장 · 맞추기가 있어 다음에'; return R; }
  if (cmp.n) {                    // 한 번 더(읽는 사이 다른 실행이 맞추기를 끝냈을 수 있다)
    audLate_();
    v = audRead_(sh);
    cmp = audCmpRows_(v, sbGetAllRaw_(path), v[hr - 1] || head);
    if (audStSig_(D.status()) !== audStSig_(st0)) { R.a = '점검 중 저장 · 맞추기가 있어 다음에'; return R; }
  }
  R.a = (cmp.n ? '다른 칸 ' + cmp.n + '(행 ' + cmp.rows + ')' : '일치') + ' · 시트 ' + cmp.sheetN + '줄 / 사본 ' + cmp.sbN + '줄' + (cmp.dupRow ? ' · 사본 행 번호 겹침 ' + cmp.dupRow : '');
  if (cmp.n || cmp.dupRow || cmp.sheetN !== cmp.sbN) R.level = audWorse_(R.level, '문제');
  cmp.ex.forEach(function (e) { R.ex.push([D.label, '행 ' + e[0], audColName_(head, e[1]), audShow_(e[2]), audShow_(e[3]), 'A 시트 ≠ 사본']); });
  return R;
}

/* ---------- BOM ---------- */

/** bomCols_ 와 같은 칸 찾기(읽기만 — bomCols_ 는 없는 칸을 시트에 만든다) */
function audBomCols_(headRow, lc) {
  var head = headRow.map(function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }), col = { lc: lc };
  Object.keys(RB_BOM_HEAD).forEach(function (k) { col[k] = head.indexOf(RB_BOM_HEAD[k]); });
  var alias = { unit: '내용물/자재', fx: '평균환율', search: '검색' };
  Object.keys(alias).forEach(function (k) { if (col[k] < 0) col[k] = head.indexOf(alias[k]); });
  return col;
}
function audBom_() {
  var R = { level: 'OK', a: '', b: '', c: '', ex: [] }, L = 'BOM(' + RB_BOM_TAB + ')';
  var st0 = bomVirtualStatus_(), sh = ss_().getSheetByName(RB_BOM_TAB);
  if (!sh) { R.level = '건너뜀'; R.a = 'BOM 탭 없음'; return R; }
  var v = audRead_(sh), lc = v.length ? v[0].length : 0;
  if (v.length < 2) { R.level = '건너뜀'; R.a = 'BOM 탭 비었음'; return R; }
  var head = v[1], C = audBomCols_(head, lc);
  var miss = ['product', 'id'].filter(function (k) { return C[k] < 0; });
  if (miss.length) { R.level = '주의'; R.b = 'BOM 2행에 칸 없음: ' + miss.map(function (k) { return RB_BOM_HEAD[k]; }).join(', '); return R; }
  var f = v.length > 2 ? sh.getRange(3, 1, v.length - 2, lc).getFormulasR1C1() : [];
  // B
  var B = audIds_(v, 2, [C.id]);
  var nProd = 0; for (var i = 2; i < v.length; i++) if (str_(v[i][C.product])) nProd++;
  R.b = audIdsText_(B, '줄ID');
  audIdsEx_(R, B, '줄ID');
  if (st0.err) { R.c = '맞추기 오류: ' + String(st0.err).slice(0, 150); R.level = audWorse_(R.level, '주의'); }
  // A
  var why = audSkipWhy_(st0, false);
  if (why) { R.a = why; if (R.level === 'OK') R.level = '건너뜀'; }
  else {
    var cmp = audBomCmp_(v, f, C, bomSbLoadFast_(), nProd);
    if (audStSig_(bomVirtualStatus_()) !== audStSig_(st0)) R.a = '점검 중 저장 · 맞추기가 있어 다음에';
    else {
      if (cmp.n) {
        audLate_();
        v = audRead_(sh); f = v.length > 2 ? sh.getRange(3, 1, v.length - 2, lc).getFormulasR1C1() : [];
        nProd = 0; for (var i2 = 2; i2 < v.length; i2++) if (str_(v[i2][C.product])) nProd++;
        cmp = audBomCmp_(v, f, C, bomSbLoadFast_(), nProd);
      }
      if (audStSig_(bomVirtualStatus_()) !== audStSig_(st0)) R.a = '점검 중 저장 · 맞추기가 있어 다음에';
      else {
        R.a = (cmp.n ? '다른 칸 ' + cmp.n + '(줄 ' + cmp.rows + ')' : '일치') + ' · 시트 ' + nProd + '줄 / 사본 ' + cmp.sbN + '줄' + (cmp.noF ? ' · 수식 모르는 줄 ' + cmp.noF : '');
        if (cmp.n || nProd !== cmp.sbN) R.level = audWorse_(R.level, '문제');
        cmp.ex.forEach(function (e) { R.ex.push([L].concat(e)); });
      }
    }
  }
  // E
  audLate_();
  try {
    var E = audSnapCmp_(RB_BOM_TAB, v, f, 2, C.id, 3);
    if (E.why) R.c = (R.c ? R.c + ' · ' : '') + 'E ' + E.why;
    else {
      var logged = audBomLogged_(E.since - 600000);
      var bad = E.changed.filter(function (x) { return !(logged[str_(x.now[C.product]).toUpperCase()] || logged[str_(x.old[C.product]).toUpperCase()]); });
      R.c = (R.c ? R.c + ' · ' : '') + 'E ' + audKst_(E.since) + ' 사본 뒤 바뀐 줄 ' + E.changed.length + ' · 그중 BOM변경이력에 없는 줄 ' + bad.length + ' (11-02~사본 전은 이전 시점 사본이 없어 불가)';
      if (bad.length) R.level = audWorse_(R.level, '주의');
      bad.slice(0, RB_AUD_EX).forEach(function (x) { R.ex.push([L, (x.row ? '행 ' + x.row + ' · ' : '') + x.id + ' · ' + str_(x.now[C.product] || x.old[C.product]), x.cols.map(function (j) { return audColName_(head, j); }).join(', ').slice(0, 200), x.cols.length ? audShow_(x.now[x.cols[0]]) : x.kind, x.cols.length ? audShow_(x.old[x.cols[0]]) : '', 'E 변경이력에 없는 변경(지금 / 어젯밤 사본)']); });
    }
  } catch (eE) { R.c = (R.c ? R.c + ' · ' : '') + 'E 실패: ' + String(eE.message || eE).slice(0, 120); }
  return R;
}
/** BOM 시트 ↔ bom_rows(+수식). BomShim 의 sbRecOf_ · sbRecNorm_ · sbRecDiff_ 그대로 — 줄ID 로 맞춘다(비었거나 겹친 줄은 sbSyncBom_ 처럼 R행번호) */
function audBomCmp_(v, f, C, sbRows, nProd) {
  var sheet = {}, seen = {}, out = { n: 0, rows: 0, ex: [], sbN: sbRows.length, noF: 0 };
  for (var i = 2; i < v.length; i++) {
    var r = v[i]; if (!str_(r[C.product])) continue;
    var o = sbRecOf_(r, C, i + 1, f[i - 2] || []);
    if (!o.id || seen[o.id]) o.id = 'R' + (i + 1) + (o.id ? '-' + o.id : '');
    seen[o.id] = 1; sheet[o.id] = sbRecNorm_(o, C);
  }
  var sb = {};
  sbRows.forEach(function (x) { var n = sbRecNorm_(x, C); n._f = x.fml !== undefined && x.fml !== null; if (!n._f) out.noF++; sb[str_(x.id)] = n; });
  var push = function (e) { out.n++; if (out.ex.length < RB_AUD_EX) out.ex.push(e); };
  Object.keys(sheet).forEach(function (id) {
    var a = sheet[id], b = sb[id];
    if (!b) { out.rows++; push(['행 ' + a.sheet_row + ' · ' + id, '(줄 전체)', str_(a.product) + ' ' + str_(a.code) + ' ' + str_(a.start_round), '(없음)', 'A 시트에만 있는 줄']); return; }
    var aa = a;
    if (!b._f) { aa = {}; Object.keys(a).forEach(function (k) { aa[k] = a[k]; }); aa.fml = {}; }
    var ch = sbRecDiff_(b, aa), ks = Object.keys(ch), moved = Number(a.sheet_row) !== Number(b.sheet_row);
    if (!ks.length && !moved) return;
    out.rows++;
    if (moved) push(['행 ' + a.sheet_row + ' · ' + id, '행 번호', String(a.sheet_row), String(b.sheet_row), 'A 줄 자리 다름']);
    ks.forEach(function (k) {
      var c = SB_BOM_MAP[k];
      push(['행 ' + a.sheet_row + ' · ' + id, RB_BOM_HEAD[k] || k, ch[k] === 'f' ? '수식 ' + str_((aa.fml || {})[k]) : audShow_(a[c]), ch[k] === 'f' ? '수식 ' + str_((b.fml || {})[k]) : audShow_(b[c]), ch[k] === 'f' ? 'A 수식 다름' : 'A 값 다름']);
    });
  });
  Object.keys(sb).forEach(function (id) { if (!sheet[id]) { out.rows++; push(['사본 행 ' + sb[id].sheet_row + ' · ' + id, '(줄 전체)', '(없음)', str_(sb[id].product) + ' ' + str_(sb[id].code) + ' ' + str_(sb[id].start_round), 'A 사본에만 있는 줄']); } });
  return out;
}
/** BOM변경이력(+ 아직 안 옮긴 이력 rb.lgp.*)에서 since 뒤 제품코드 · 자재코드 */
function audBomLogged_(since) {
  var set = {}, rows = audLogRows_(RB_BOM_LOG, 15, since);
  rows.forEach(function (r) { [r[2], r[7], r[8]].forEach(function (x) { var s = str_(x).toUpperCase(); if (s) set[s] = 1; }); });
  var P = PropertiesService.getScriptProperties().getProperties();
  Object.keys(P).forEach(function (k) {
    if (k.indexOf('rb.lgp.') !== 0) return;
    try { var x = JSON.parse(P[k]); [x[2], x[7], x[8]].forEach(function (y) { var s = str_(y).toUpperCase(); if (s) set[s] = 1; }); } catch (e) { /* 넘어간다 */ }
  });
  return set;
}

/* ---------- E: 새벽 사본(sheet_rows) ↔ 지금 시트 ---------- */

/**
 * tab 의 sheet_rows(새벽 전체 사본)와 지금 값 v 를 ID 칸(idc · 0부터)으로 맞춰 칸 단위로 비교. hr = 머리글 행(1부터).
 * f = 수식(값 v 의 r0 행부터 · 수식 칸은 빼고 본다). 돌려줌 { since, changed: [{ id, row, kind, cols: [칸], old: [], now: [] }] } 또는 { why }
 */
function audSnapCmp_(tab, v, f, hr, idc, r0) {
  var snap = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells,synced_at&tab=eq.' + encodeURIComponent(tab) + '&order=row.asc');
  if (!snap.length) return { why: '어젯밤 사본 없음 — 이전 시점 사본이 없어 불가' };
  var times = {};
  snap.forEach(function (x) { times[String(x.synced_at)] = 1; });
  var tk = Object.keys(times);
  if (tk.length > 1) return { why: '사본을 올리는 중(시각 ' + tk.length + '개) — 다음에' };
  var since = new Date(tk[0]).getTime();
  if (isNaN(since)) return { why: '사본 시각 모름' };
  var nc = v.length ? v[0].length : 0;
  snap.forEach(function (x) { if (x.cells && x.cells.length > nc) nc = x.cells.length; });
  var old = {}, now = {}, dupO = {}, dupN = {};
  snap.forEach(function (x) {
    if (Number(x.row) <= hr) return;
    var cells = (x.cells || []).map(lnDec_); while (cells.length < nc) cells.push('');
    var id = str_(cells[idc]); if (!id) return;
    if (old[id]) dupO[id] = 1; else old[id] = { row: Number(x.row), v: cells };
  });
  for (var i = hr; i < v.length; i++) {
    var id = str_(v[i][idc]); if (!id) continue;
    if (now[id]) dupN[id] = 1; else now[id] = { row: i + 1, v: v[i] };
  }
  var out = { since: since, changed: [] };
  Object.keys(now).forEach(function (id) {
    if (dupO[id] || dupN[id]) return;                  // 겹친 ID 는 B 가 적는다
    var a = now[id], b = old[id];
    if (!b) { out.changed.push({ id: id, row: a.row, kind: '새 줄', cols: [], old: [], now: a.v }); return; }
    var fr = f[a.row - r0] || [], cols = [];
    for (var j = 0; j < nc; j++) {
      if (fr[j]) continue;                             // 수식 칸(값은 다른 칸 · 환율 따라 바뀜)
      var x = sbCell_(j < a.v.length ? a.v[j] : ''), y = sbCell_(b.v[j]);
      if (typeof x === 'number' && typeof y === 'number' ? Math.abs(x - y) < 1e-9 : JSON.stringify(x) === JSON.stringify(y)) continue;
      cols.push(j);
    }
    if (cols.length) out.changed.push({ id: id, row: a.row, kind: '고침', cols: cols, old: b.v, now: a.v });
  });
  Object.keys(old).forEach(function (id) { if (!now[id] && !dupO[id]) out.changed.push({ id: id, row: 0, kind: '없어진 줄(사본 행 ' + old[id].row + ')', cols: [], old: old[id].v, now: [] }); });
  return out;
}

/* ---------- 이력 탭 읽기(꼬리만) ---------- */

/** 이력 탭에서 시각(1열)이 since 이후인 줄(ncol 칸). 한 실행 안에서는 한 번만 읽는다. 아직 안 옮긴 이력은 bomLogTab_ 처럼 옮기지 않는다(읽기만) */
function audLogRows_(tab, ncol, since) {
  var memo = RB_AUD_MEMO || {}, mk = tab + '|' + ncol;
  var m = memo[mk];
  if (!m || m.since > since) {
    var sh = ss_().getSheetByName(tab), rows = [];
    if (sh && sh.getLastRow() > 1) {
      var lr = sh.getLastRow(), from = Math.min(since, audSinceMs_());
      var t = sh.getRange(2, 1, lr - 1, 1).getValues(), k = t.length;
      while (k > 0) { var tm = audTime_(t[k - 1][0]); if (!isNaN(tm) && tm < from) break; k--; }      // 뒤에서부터 — 이력은 시각 순으로 붙는다
      if (k < t.length) rows = sh.getRange(2 + k, 1, t.length - k, Math.min(ncol, sh.getLastColumn())).getValues();
      rows.forEach(function (r, i) { r._row = 2 + k + i; });
    }
    m = { since: Math.min(since, audSinceMs_()), rows: rows };
    if (RB_AUD_MEMO) RB_AUD_MEMO[mk] = m;
  }
  return m.rows.filter(function (r) { var tm = audTime_(r[0]); return isNaN(tm) || tm >= since; });
}

/* ---------- 발주 DB ---------- */

function audPodb_() {
  var R = { level: 'OK', a: '', b: '', c: '', ex: [] }, L = '발주 DB(' + RB.STATUS_TAB + ')';
  var sh = ss_().getSheetByName(RB.STATUS_TAB);
  if (!sh) { R.level = '건너뜀'; R.a = '탭 없음'; return R; }
  var v = audRead_(sh), hr = statusHeadIn_(v.slice(0, 60), false);
  if (hr < 0) { R.level = '주의'; R.b = '머리글(품의번호 · 발주일) 못 찾음'; return R; }
  var head = v[hr - 1], idc = -1;
  head.forEach(function (h, j) { if (idc < 0 && String(h == null ? '' : h).replace(/\s/g, '') === RB_KEY.ID) idc = j; });
  if (idc < 0) { R.level = '주의'; R.b = RB_KEY.ID + ' 칸 없음'; return R; }
  var B = audIds_(v, hr, [idc]);
  R.b = audIdsText_(B, RB_KEY.ID);
  audIdsEx_(R, B, RB_KEY.ID);
  var pend = 0; try { pend = PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_PD) === 0; }).length; } catch (eP) { pend = -1; }
  R.a = 'Supabase 먼저 아님(장부 jd: ' + (podbLaterOn_() ? '켬' : '끔') + ' · 대기 ' + pend + ')';
  // f439: 발주 DB 를 Supabase 먼저로 옮기기 전 점검 — 10분 사본(sheet_rows)과 시트를 칸 단위로(사본은 최대 10분 늦을 수 있어 다르면 '주의')
  try {
    audLate_();
    var sbP = sbGetAllRaw_('/rest/v1/sheet_rows?select=row,cells,synced_at&tab=eq.' + encodeURIComponent(RB.STATUS_TAB) + '&order=row.asc') || [];
    var sAt = sbP.reduce(function (m, x) { var t = Date.parse(x.synced_at || ''); return t > m ? t : m; }, 0);
    var cmpP = audCmpRows_(v, sbP, head);
    R.a += ' · 사본 ' + (sAt ? audKst_(sAt) : '없음') + ' · ' + (cmpP.n ? '다른 칸 ' + cmpP.n + '(행 ' + cmpP.rows + ')' : '일치') + ' · 시트 ' + cmpP.sheetN + '줄 / 사본 ' + cmpP.sbN + '줄' + (cmpP.dupRow ? ' · 사본 행 번호 겹침 ' + cmpP.dupRow : '');
    if (cmpP.n || cmpP.dupRow || cmpP.sheetN !== cmpP.sbN) {
      R.level = audWorse_(R.level, '주의');
      cmpP.ex.forEach(function (e) { R.ex.push([L, '행 ' + e[0], audColName_(head, e[1]), audShow_(e[2]), audShow_(e[3]), 'A 시트 ≠ 10분 사본']); });
    }
  } catch (eA) { if (eA && eA.audLate) throw eA; R.a += ' · 사본 비교 실패: ' + String(eA.message || eA).slice(0, 80); }
  // E
  audLate_();
  try {
    var f = sh.getRange(1, 1, v.length, v[0].length).getFormulas();
    var E = audSnapCmp_(RB.STATUS_TAB, v, f, hr, idc, 1);
    if (E.why) R.c = 'E ' + E.why;
    else {
      var since = E.since - 600000, ids = {};
      audLogRows_(RB.T_AUDIT, RB.HIST_HEAD.length, since).concat(RB.T_AUDIT_SP ? audLogRows_(RB.T_AUDIT_SP, RB.HIST_HEAD.length, since) : []).forEach(function (r) { var s = str_(r[4]); if (s) ids[s] = 1; });      // f526: 소싱 변경이력 탭도
      var P = PropertiesService.getScriptProperties().getProperties();
      Object.keys(P).forEach(function (k) {
        if (k.indexOf(RB_H) !== 0) return;
        try { JSON.parse(P[k]).forEach(function (o) { if (o && o.id) ids[str_(o.id)] = 1; }); } catch (e) { /* 넘어간다 */ }
      });
      var bad = E.changed.filter(function (x) { return !ids[x.id]; });
      R.c = 'E ' + audKst_(E.since) + ' 사본 뒤 바뀐 줄 ' + E.changed.length + ' · 그중 변경이력에 없는 줄 ' + bad.length + ' (11-02~사본 전은 이전 시점 사본이 없어 불가)';
      if (bad.length) R.level = audWorse_(R.level, '주의');
      bad.slice(0, RB_AUD_EX).forEach(function (x) { R.ex.push([L, (x.row ? '행 ' + x.row + ' · ' : '') + x.id, x.cols.map(function (j) { return audColName_(head, j); }).join(', ').slice(0, 200), x.cols.length ? audShow_(x.now[x.cols[0]]) : x.kind, x.cols.length ? audShow_(x.old[x.cols[0]]) : '', 'E 변경이력에 없는 변경(지금 / 어젯밤 사본)']); });
    }
  } catch (eE) { R.c = 'E 실패: ' + String(eE.message || eE).slice(0, 120); }
  return R;
}

/* ---------- 진행 기록(장부 j1: → _실행판_진행 · _실행판_샘플진행) ---------- */

function audProg_() {
  var R = { level: 'OK', a: '장부 방식(Supabase 사본 없음)', b: '', c: '', ex: [] }, parts = [];
  [[RB.T_PROGRESS, '진행'], [RB.T_SPROGRESS, '샘플진행']].forEach(function (t) {
    var sh = ss_().getSheetByName(t[0]);
    if (!sh) { parts.push(t[1] + ' 탭 없음'); return; }
    var v = audRead_(sh), B = audIds_(v, 1, [0]);
    parts.push(t[1] + ' ' + audIdsText_(B, '건ID'));
    var R2 = { label: t[0], level: R.level, ex: R.ex }; audIdsEx_(R2, B, '건ID'); R.level = R2.level;
  });
  R.b = parts.join(' / ');
  var all = PropertiesService.getScriptProperties().getProperties(), js = Object.keys(all).filter(function (k) { return k.indexOf(RB_J) === 0; });
  var oldest = js.reduce(function (a, k) { return Math.max(a, audAge_(k)); }, -1);
  R.c = '장부 대기 ' + js.length + (js.length ? ' · 가장 오래된 것 ' + audMin_(oldest) : '');
  if (oldest > 600000) R.level = audWorse_(R.level, '주의');
  return R;
}

/* ---------- C: 기록된 실패(스크립트 속성) ---------- */

function audProps_() {
  var R = { level: 'OK', a: '', b: '', c: '', ex: [] }, L = 'C 기록된 실패';
  var P = PropertiesService.getScriptProperties().getProperties(), errs = [], st = [];
  var one = function (name, key, isErr) { var x = str_(P[key]); if (x) (isErr ? errs : st).push([name, key, x]); };
  one('BOM 맞추기 오류', 'rb.brErr', 1); one('지급 줄 맞추기 오류', 'rb.lrErr', 1); one('샘플 맞추기 오류', 'rb.srErr', 1); one('마감 맞추기 오류', 'rb.crErr', 1);
  var D = tvDefs_();
  Object.keys(D).forEach(function (k) { one(D[k].label + ' 맞추기 오류', tvP_(k, 'err'), 1); });
  one('발주 DB 장부 — 덮지 않은 칸 · 못 찾은 줄', 'rb.pdSkip', 1);
  if (str_(P['rb.pdSelf']) && str_(P['rb.pdSelf']) !== 'ok') one('발주 DB 장부 자체 시험', 'rb.pdSelf', 1);
  one('Supabase SQL 오류', 'rb.sbMigErr', 1); one('BOM 양식 옮기기 실패', 'rb.bomv3fail', 1);
  one('BOM 시트 앞섬', RB_SB_DIRTY, 0); one('지급 탭 시트 앞섬', RB_LN_DIRTY, 0); one('샘플 탭 시트 앞섬', RB_SM_DIRTY, 0); one('마감 탭 시트 앞섬', RB_CL_DIRTY, 0);
  Object.keys(D).forEach(function (k) { one(D[k].label + ' 탭 시트 앞섬', tvP_(k, 'dirty'), 0); });
  // 대기열 · 장부: 수 · 가장 오래된 것 · 깨진 줄 · 모르는 종류
  var Q = [['BOM 맞추기', RB_REP], ['지급 맞추기', RB_LN_REP], ['샘플 맞추기', RB_SM_REP], ['마감 맞추기', RB_CL_REP], ['이슈 · 품질 · 링크 맞추기', 'rb.tv.'], ['BOM 이력 대기', RB_LGP],
    ['진행 기록 장부', RB_J], ['변경이력 장부', RB_H], ['발주 DB 장부', RB_PD]];
  var qs = [], stuck = 0, broken = 0, unk = 0;
  Q.forEach(function (q) {
    var ks = Object.keys(P).filter(function (k) { return k.indexOf(q[1]) === 0; });
    if (!ks.length) return;
    var oldest = ks.reduce(function (a, k) { return Math.max(a, audAge_(k)); }, -1);
    qs.push(q[0] + ' ' + ks.length + '(' + audMin_(oldest) + ')');
    if (oldest > 10 * 60000) { stuck++; R.ex.push([L, q[1] + '*', q[0], ks.length + '칸', '가장 오래된 것 ' + audMin_(oldest), 'C 10분 넘게 안 옮겨진 대기열/장부']); }
    if (q[1] === RB_J || q[1] === RB_H || q[1] === RB_PD) ks.forEach(function (k) {
      var o = null; try { o = JSON.parse(P[k]); } catch (e) { o = null; }
      if (!o) { broken++; R.ex.push([L, k, q[0], String(P[k]).slice(0, 120), '', 'C 깨진 장부 줄(옮길 때 버려짐)']); }
      else if (q[1] === RB_J && !RB_J_KINDS[o.kind]) { unk++; R.ex.push([L, k, q[0], 'kind=' + o.kind, '', 'C 모르는 종류 — 옮기지 않고 남음']); }
    });
  });
  errs.forEach(function (e) { R.ex.push([L, e[1], e[0], e[2].slice(0, 300), '', 'C 기록된 오류 · 건너뜀']); });
  st.forEach(function (e) { R.ex.push([L, e[1], e[0], e[2].slice(0, 300), '', 'C 상태(전체 맞추기 전까지 예전 길)']); });
  R.a = '오류 · 건너뜀 기록 ' + errs.length + (errs.length ? '(' + errs.map(function (e) { return e[0]; }).join(', ').slice(0, 200) + ')' : '');
  R.b = '시트 앞섬 ' + st.length + ' · 깨진 장부 ' + broken + ' · 모르는 종류 ' + unk;
  R.c = '대기 ' + (qs.join(' · ') || '없음') + ' · 새벽 전체 사본 ' + (str_(P['rb.sbAllLast']) || '-');
  if (errs.length || stuck || broken || unk) R.level = '주의';
  return R;
}

/* ---------- C: _실행판_속도 저장 실패 ---------- */

var RB_AUD_SAVE_RX = /^api(AddInbound|BomAddType|BomCodeSet|BomCommonSet|BomCostSetMany|BomFix|BomLink(Add|Del)|BomReorder|BomReview(CloseAll|Fix|RegAll)|BomSave|BomSemiShare|BomSetCompOff|BomSetXAll|BomUndo|Bulk(ApprovalNo|Date|Doc|Hide|Items|OrderDate|Owner|Step)|Close(Delete|ExpSet|Remain|Save)|CreateOrder|Daily(Hide|Issues|SaveRep|Unlock)|DismissEtaReset|EditOrder|Gwp(Import|Link)|HfSet|Issue(Add|Delete|Edit|Feedback|Reopen)|Item(DbSave|Delete|Register)|Nego(Pick|QtySet)|OldAck|Po(Cancel|PendAdd|PendDrop|Redraft|Submit)|Quality(Add|Delete|Edit)|RestoreEtaReset|Sample(Add|BulkSet|DeleteRow|Done|EditRow|Log|New|ProjEdit|ProjInfo|ProjMemo|Project|Remap|Rename|Status|WaitDone)|Save(Config|Lines|Links|Notice|Steps)|Set(Change|Checks?|Choices|Code|Cur|Date|Flag|Note|SampleChoices|State)|VendorAdd|WriteSheet|WriteStatus)/;
var RB_AUD_NET_RX = /HTTP 0\b|\b401\b|NetworkError|network|네트워크|Failed to fetch|응답 없음|인터넷|연결이 끊|ERR_|timeout of/i;
var RB_AUD_DATA_RX = /맞추지 못|쓰기도 실패|올리지 못|저장하지 못|못 썼|내부 순서 오류|Exception|Service|Internal|server error|서버 오류|TypeError|ReferenceError|RangeError|is not a function|is not defined|Cannot read|undefined|시간이 초과|exceeded|Maximum execution|too many|너무 많|한도/i;
var RB_AUD_HINT_RX = /주세요|하세요|없습니다|입니다|않습니다|권한|이미 |바뀌었|다른 사람|확인해|먼저/;
function audPerf_() {
  var R = { level: 'OK', a: '', b: '', c: '', ex: [] }, L = 'C 저장 실패';
  var sh = ss_().getSheetByName(RB_PERF_TAB);
  if (!sh || sh.getLastRow() < 2) { R.a = '속도 기록 없음'; return R; }
  var n = Math.min(sh.getLastRow() - 1, 6000), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getValues(), since = audSinceMs_();
  var cnt = { data: 0, other: 0, hint: 0, net: 0, screen: 0, read: 0 }, kinds = {};
  v.forEach(function (r) {
    if (str_(r[4]) !== 'X') return;
    var at = audTime_(r[0]); if (!isNaN(at) && at < since) return;
    var job = str_(r[2]), msg = str_(r[5]);
    try { var o = JSON.parse(msg); if (o && o['오류'] !== undefined) msg = str_(o['오류']); } catch (e) { /* 글자 그대로 */ }
    if (/^화면오류/.test(job)) { cnt.screen++; return; }
    if (!RB_AUD_SAVE_RX.test(job)) { cnt.read++; return; }
    if (RB_AUD_NET_RX.test(msg) && !/Supabase/.test(msg)) { cnt.net++; return; }
    var kind = RB_AUD_DATA_RX.test(msg) ? 'data' : (RB_AUD_HINT_RX.test(msg) ? 'hint' : (/Supabase/.test(msg) ? 'data' : 'other'));      // 안내 문구('맞추는 중입니다 — 다시 해 주세요')는 빼고
    cnt[kind]++;
    if (kind === 'hint') return;
    kinds[job] = (kinds[job] || 0) + 1;
    if (R.ex.length < RB_AUD_EX) R.ex.push([L, audShow_(r[0]), str_(r[1]) + ' ' + job, msg.slice(0, 300), '', kind === 'data' ? 'C 데이터 못 씀으로 보임' : 'C 기타 실패(확인 필요)']);
  });
  R.a = '데이터 못 씀으로 보임 ' + cnt.data + ' · 기타 ' + cnt.other + (Object.keys(kinds).length ? ' (' + Object.keys(kinds).map(function (k) { return k + ' ' + kinds[k]; }).join(', ').slice(0, 200) + ')' : '');
  R.b = '뺀 것: 안내 문구 ' + cnt.hint + ' · 네트워크 ' + cnt.net + ' · 화면 오류 ' + cnt.screen + ' · 읽기 실패 ' + cnt.read;
  R.c = RB_AUD_SINCE + ' 이후 · 최근 ' + n + '줄 중';
  if (cnt.data) R.level = '문제'; else if (cnt.other) R.level = '주의';
  return R;
}

/* ---------- D: 사람 아닌 쓰기 ---------- */

var RB_AUD_AUTO_RX = /자동|바로잡|트리거|1분 작업|10분 작업|1회/;
/** 바꾼사람 · 사유 → 사람 아닌 쓰기 종류('' = 사람) */
function audWhoKind_(who, text) {
  who = str_(who);
  if (!who) return '바꾼사람 빈 칸(트리거 · 자동)';
  if (who.indexOf('@') < 0) return '메일 아님: ' + who.slice(0, 30);
  var m = String(text || '').match(RB_AUD_AUTO_RX);
  return m ? '메일이지만 자동 표시(' + m[0] + ')' : '';
}
function audHist_() {
  var R = { level: 'OK', a: '', b: '', c: '', ex: [] }, L = 'D 사람 아닌 쓰기', since = audSinceMs_(), owner = '';
  try { owner = str_(owner_()).toLowerCase(); } catch (eO) { owner = ''; }
  var by = {}, nAll = 0, nOwner = 0, per = {};
  var take = function (src, rows, whoC, textCs, show) {
    rows.forEach(function (r) {
      nAll++;
      var who = str_(r[whoC]), text = textCs.map(function (c) { return str_(r[c]); }).join(' '), k = audWhoKind_(who, text);
      if (!k) { if (owner && who.toLowerCase() === owner) nOwner++; return; }
      k = src + ' · ' + k;
      by[k] = (by[k] || 0) + 1;
      per[k] = per[k] || 0;
      if (per[k] < 4 && R.ex.length < RB_AUD_EX) { per[k]++; R.ex.push([L, src + ' 행 ' + (r._row || '?'), k, show(r), audShow_(r[0]), 'D 사람 아닌 쓰기']); }
    });
  };
  take('변경이력', audLogRows_(RB.T_AUDIT, RB.HIST_HEAD.length, since).concat(RB.T_AUDIT_SP ? audLogRows_(RB.T_AUDIT_SP, RB.HIST_HEAD.length, since) : []), 1, [3, 11, 12, 13], function (r) { return [str_(r[2]), str_(r[3]), str_(r[4]), str_(r[8]), audShow_(r[9]) + ' → ' + audShow_(r[10])].join(' | ').slice(0, 300); });
  take('BOM변경이력', audLogRows_(RB_BOM_LOG, 15, since), 1, [5, 11], function (r) { return [str_(r[2]), str_(r[5]), str_(r[7]), audShow_(r[9]) + ' → ' + audShow_(r[10]), str_(r[11])].join(' | ').slice(0, 300); });
  var ks = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }), n = ks.reduce(function (a, k) { return a + by[k]; }, 0);
  R.a = '사람 아닌 쓰기 ' + n + '줄 / ' + RB_AUD_SINCE + ' 이후 ' + nAll + '줄';
  R.b = ks.map(function (k) { return k + ' ' + by[k]; }).join(' · ').slice(0, 400) || '없음';
  R.c = owner ? '스크립트 주인 메일 줄 ' + nOwner + '(사람 · 트리거 구분 안 됨 — 사람으로 셈)' : '';
  if (n) R.level = '주의';
  return R;
}

/* ---------- 요약 파일에 쓰기 ---------- */

function audWrite_(id, st, steps) {
  var W = 6, now = Date.now(), cnt = { '문제': 0, '주의': 0 }, top = [], det = [];
  steps.forEach(function (s) {
    var r = st.res[s.k];
    if (!r) { top.push([s.label, '아직', '', '', '', '']); return; }
    if (cnt[r.level] !== undefined) cnt[r.level]++;
    top.push([r.label || s.label, r.level || '', r.a || '', r.b || '', r.c || '', audKst_(r.at || now, 'MM/dd HH:mm') + ' · ' + (r.ms || 0) + 'ms']);
    (r.ex || []).forEach(function (e) { det.push(e); });
  });
  var head = ['데이터 점검 ' + audKst_(now, 'MM/dd HH:mm') + ' — 문제 ' + cnt['문제'] + ' · 주의 ' + cnt['주의'] + (st.done ? '' : ' · 진행 ' + st.i + '/' + steps.length + '(다음 1분에 이어서)'),
    '판정', 'A 사본↔시트(칸 단위)', 'B 구조(행 수 · ID)', 'C 기타 · E 변경이력에 없는 변경', '점검 시각 · 걸린 시간'];
  var rows = [head].concat(top);
  while (rows.length < 14) rows.push(['', '', '', '', '', '']);
  rows[13] = ['읽기만 함(시트 · Supabase · 속성을 바꾸지 않음) · 1시간마다 · 상세는 16행부터', '', '', '', '', ''];
  rows.push(['', '', '', '', '', '']);
  rows.push(['— 상세 —', '행 · ID', '열 · 항목', '시트 값(지금)', '사본 값(Supabase · 어젯밤 사본)', '종류']);
  det.forEach(function (e) { rows.push(e); });
  if (!det.length) rows.push(['(예시 없음)', '', '', '', '', '']);
  rows = rows.map(function (r) { r = r.slice(0, W); while (r.length < W) r.push(''); return r.map(function (x) { return x === null || x === undefined ? '' : (typeof x === 'string' ? x.slice(0, 1000) : x); }); });
  var ss = SpreadsheetApp.openById(id), t = ss.getSheetByName(RB_AUD_TAB) || ss.insertSheet(RB_AUD_TAB, 0);
  t.clearContents();
  t.getRange(1, 1, rows.length, W).setValues(rows);
}
