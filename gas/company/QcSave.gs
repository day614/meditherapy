
/* ---------- f665 견적서 변환기 → 실행판 시트 '견적변환' 탭 (2026-12-08) ----------
 * 변환기(다른 Apps Script · 실행판 팝업 안)가 결과를 postMessage 로 화면에 넘기면 화면이 apiQcSave 로 저장 — 변환기에 시트 권한이 필요 없다.
 * 품목 한 줄씩. 같은 협력사 · PI 번호 · 품목(시트 이름)이면 그 줄을 고친다(다시 저장해도 겹치지 않게). */
var QC_TAB = '견적변환';
var QC_HEAD = ['키', '저장 시각', '저장한 사람', '협력사', '견적번호', '견적일', '유효기간', '결제 조건', '납품 조건', '샘플 LT', '생산 LT', '총액',
  '품목', '제품명', '용량', '직경(mm)', '길이(mm)', '모델 번호', '수량', '단가', '맨사출', '색사출', '인쇄', '튜브 코팅', '캡 코팅', '증착', '박',
  '인쇄 도수', '인쇄 사양', '코팅(유광/무광)', '튜브 재질', '튜브 색상', '캡 재질', '캡 색상', '캡 사양', '색사출 내용', '캡 코팅 내용', '증착 건수', '증착 내용', '박 건수', '박 내용', '비고',
  '기준(인쇄/색사출/코팅/증착/박)', '원본 파일', '드라이브 폴더',
  '구분', '통화', '부가세', '품목 구분', '수량별 단가', '금형비', '인쇄판 · 동판비', '지그비', '기타 초기 비용',      // f666: 국내 견적서 — 뒤에 붙임(앞 칸 위치 그대로)
  '양식', '원지', '코팅', '형압', '톰슨', '접착', '기타 가공', '목형비', '박·형압 동판비', '원지 / 평량', '규격'];      // f670: 종이(단상자) 견적서 양식 — 뒤에 붙임
/** '견적변환' 탭(없으면 만듦 · 머리글은 늘 QC_HEAD) — 서버 길 저장 · 1분 작업 사본(QcDb.js)이 같이 씀 */
function qcRowSheet_(ss) {
  var sh = ss.getSheetByName(QC_TAB);
  if (!sh) {
    sh = ss.insertSheet(QC_TAB);
    sh.getRange(1, 1, 1, QC_HEAD.length).setValues([QC_HEAD]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#ffffff');
    sh.setFrozenRows(1); sh.hideColumns(1);
  } else {
    sh.getRange(1, 1, 1, QC_HEAD.length).setValues([QC_HEAD]);
  }
  return sh;
}
function qcTxtCols_() { return ['품목', '제품명', '견적번호', '인쇄 사양', '모델 번호', '규격', '원지 / 평량'].map(function (h) { return QC_HEAD.indexOf(h); }).filter(function (i) { return i >= 0; }); }
function apiQcSave(rows, hist) {
  requireEditor_();
  // 작업자 B(f748 뒤): 회사판은 Supabase 원본(rb_qc_srv — 화면 rb_qc_save 와 같은 함수) · 시트 탭은 1분 작업 사본(QcDb.js). 개인용은 이 파일 길 그대로
  if (typeof qcDbOn_ === 'function' && qcDbOn_()) return qcDbSrv_('save', { rows: rows, hist: Array.isArray(hist) ? hist : [] });
  var me = String(me_() || '');
  if (!Array.isArray(rows) || !rows.length) throw new Error('저장할 품목이 없습니다.');
  if (rows.length > 300) throw new Error('한 번에 300품목까지 저장할 수 있습니다.');
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    if (typeof qcDbOn_ === 'function' && qcDbOn_()) { lock.releaseLock(); return qcDbSrv_('save', { rows: rows, hist: Array.isArray(hist) ? hist : [] }); }      // 기다리는 사이 켜짐
    var ss = ss_(), sh = qcRowSheet_(ss);
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), who = me.split('@')[0];
    var n = sh.getLastRow() - 1, keys = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var added = 0, updated = 0, txt = qcTxtCols_();
    rows.forEach(function (o) {
      if (!o || typeof o !== 'object') return;
      var key = [o.supplier, o.piNo, o.shortName].map(function (v) { return String(v || '').trim().toLowerCase(); }).join('|');
      var vals = [key, now, who].concat(QC_HEAD.slice(3).map(function (h) { var v = o[h]; return v == null ? '' : typeof v === 'number' && isFinite(v) ? v : String(v).slice(0, 5000); }));
      var at = keys.indexOf(key), r = at >= 0 ? at + 2 : sh.getLastRow() + 1;
      txt.forEach(function (i) { sh.getRange(r, i + 1).setNumberFormat('@'); });
      sh.getRange(r, 1, 1, vals.length).setValues([vals]);
      if (at >= 0) updated++; else { keys.push(key); added++; }
    });
    var hn = Array.isArray(hist) && hist.length ? qcHistPut_(ss, hist, now, who) : 0;
    return { added: added, updated: updated, hist: hn, url: ss.getUrl() + '#gid=' + sh.getSheetId() };
  } finally { lock.releaseLock(); }
}

/* ---------- f673 견적서 변환 이력 (2026-12-08 담당자: 저장한 견적서는 이력으로 · 저장 안 한 건 날림) ----------
 * 숨김 탭 _실행판_견적변환이력 — 견적서 하나 한 줄(키 = 변환기가 붙인 hid). JSON 은 다시 열기용(참고 이미지 뺌). */
var QC_HIST_TAB = '_실행판_견적변환이력';
var QC_HIST_HEAD = ['키', '저장 시각', '저장한 사람', '협력사', '견적번호', '견적일', '구분', '품목 수', '품목', '총액', '프로젝트 연동', 'JSON'];
function qcHistSheet_(ss) {
  var sh = ss.getSheetByName(QC_HIST_TAB);
  if (!sh) { sh = ss.insertSheet(QC_HIST_TAB); sh.getRange(1, 1, 1, QC_HIST_HEAD.length).setValues([QC_HIST_HEAD]).setFontWeight('bold'); sh.setFrozenRows(1); try { sh.hideSheet(); } catch (e) {} }
  return sh;
}
function qcHistPut_(ss, hist, now, who) {
  var sh = qcHistSheet_(ss), n = sh.getLastRow() - 1;
  var keys = n > 0 ? sh.getRange(2, 1, n, 1).getValues().map(function (r) { return String(r[0]); }) : [], c = 0;
  hist.slice(0, 100).forEach(function (h) {
    if (!h || typeof h !== 'object') return;
    var hid = String(h.hid || '').replace(/[^\w-]/g, '').slice(0, 40); if (!hid) return;
    var js = String(h.json || ''); if (js.length > 49000) js = '';
    var vals = [hid, now, who, h.supplier, h.piNo, h.date, h.kind, Number(h.n) || 0, h.items, h.total, h.link, js].map(function (v) { return v == null ? '' : typeof v === 'number' ? v : String(v).slice(0, 49000); });
    var at = keys.indexOf(hid), r = at >= 0 ? at + 2 : sh.getLastRow() + 1;
    if (at >= 0 && !vals[10]) vals[10] = sh.getRange(r, 11).getValue();      // 연동 표시는 지우지 않음
    sh.getRange(r, 1, 1, 11).setNumberFormat('@'); sh.getRange(r, 8).setNumberFormat('0');
    sh.getRange(r, 1, 1, vals.length).setValues([vals]);
    if (at < 0) keys.push(hid); c++;
  });
  return c;
}
/** 프로젝트 연동 뒤처럼 이력만 고칠 때 */
function apiQcHistPut(hist) {
  requireEditor_();
  if (typeof qcDbOn_ === 'function' && qcDbOn_()) return qcDbSrv_('hput', { hist: Array.isArray(hist) ? hist : [] });      // 작업자 B: Supabase 원본
  var lock = LockService.getScriptLock(); waitLock_(lock);
  try {
    if (typeof qcDbOn_ === 'function' && qcDbOn_()) { lock.releaseLock(); return qcDbSrv_('hput', { hist: Array.isArray(hist) ? hist : [] }); }
    return { n: qcHistPut_(ss_(), Array.isArray(hist) ? hist : [], Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), String(me_() || '').split('@')[0]) }; }
  finally { lock.releaseLock(); }
}
/** 이력 목록(새 것 먼저 · 300개) — JSON 은 빼고, 다시 열 때 apiQcHistGet */
function apiQcHist() {
  if (typeof qcDbOn_ === 'function' && qcDbOn_()) return qcDbHistList_();      // 작업자 B: 켜지면 Supabase 원본(시트 사본은 1분 늦음)
  var sh = ss_().getSheetByName(QC_HIST_TAB); if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, QC_HIST_HEAD.length).getValues();
  return v.filter(function (r) { return r[0]; }).map(function (r) {
    return { hid: String(r[0]), at: r[1] instanceof Date ? Utilities.formatDate(r[1], 'Asia/Seoul', 'yyyy-MM-dd HH:mm') : String(r[1]), who: String(r[2]), supplier: String(r[3]), piNo: String(r[4]), date: String(r[5]), kind: String(r[6]), n: Number(r[7]) || 0, items: String(r[8]), total: String(r[9]), link: String(r[10]), can: !!r[11] };
  }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; }).slice(0, 300);
}
function apiQcHistGet(hid) {
  if (typeof qcDbOn_ === 'function' && qcDbOn_()) return qcDbHistGet_(hid);
  var sh = ss_().getSheetByName(QC_HIST_TAB); if (!sh || sh.getLastRow() < 2) throw new Error('이력이 없습니다.');
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, QC_HIST_HEAD.length).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(hid)) { if (!v[i][11]) throw new Error('이 견적서는 내용이 커서 이력에 저장되지 않았습니다.'); return String(v[i][11]); }
  throw new Error('이력에서 찾지 못했습니다.');
}
