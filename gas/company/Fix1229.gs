/**
 * f886 1회(2026-12-29 담당자 "우성도 우성플라테크로 바꾸고"): 샘플 업체명 '우성' → '우성플라테크'.
 *  1) _실행판_샘플 업체명 칸(샘플 가상 저장 거쳐 — Supabase 먼저인 경우도 같이)
 *  2) 그 프로젝트들의 진행 기록 · 요청 정보 · 견적(notes): 'tl:우성' → 'tl:우성플라테크', 견적 칸 '::우성(~~안)' → '::우성플라테크(~~안)',
 *     값 안의 업체명 '우성'(채택 업체 등) — 같은 프로젝트에 이미 '우성플라테크' 기록이 있으면 합친다
 *  3) _실행판_GWP견적 열쇠 · 업체 칸(다음 GWP 보내기가 새 견적을 또 만들지 않게)
 *  결과 속성 rb.fix1229a
 */
var RB_FIX1229A = { from: '우성', to: '우성플라테크' };
function fix1229a_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.fix1229a') || !deployedBuildOk_()) return;
  P.setProperty('rb.fix1229a', 'start ' + new Date().toISOString());
  RB_EDITOR_OK = true;
  var A = RB_FIX1229A.from, B = RB_FIX1229A.to, pks = {}, nRow = 0, nNote = 0, nQ = 0, err = [];
  // 1) 샘플 줄
  sampleVirtual_(function () {
    var sh = sheet_(RB.SAMPLE_TAB); if (!sh) throw new Error('샘플 탭 없음');
    var lock = sampleLock_(); waitLock_(lock, 60000);
    var hist = [];
    try {
      var C = sampleColsFast_(sh), K = C.K, n = sh.getLastRow() - C.hr;
      if (n < 1 || K.vendor < 0) return { n: 0 };
      var vals = sh.getRange(C.hr + 1, 1, n, C.lc).getValues(), rows = [];
      vals.forEach(function (r, i) {
        if (str_(r[K.vendor]).replace(/^'/, '') !== A) return;
        rows.push(i); if (str_(r[K.name])) pks[sampleRowKey_(r, K)] = str_(r[K.name]);
      });
      var colL = colLetterRB_(K.vendor + 1);
      for (var i = 0; i < rows.length; i += 400) sh.getRangeList(rows.slice(i, i + 400).map(function (k) { return colL + (C.hr + 1 + k); })).setValue(asText_(B));
      nRow = rows.length;
      if (nRow) hist.push({ kind: '설정', item: '샘플 업체명 정리', before: A, after: B + ' (' + nRow + '줄)', where: RB.SAMPLE_TAB, reason: '담당자 요청 12/29: 우성 = 우성플라테크' });
    } finally { lock.releaseLock(); }
    if (hist.length) { try { appendHist_(hist); } catch (eH) { /* 넘어간다 */ } }
    dropSampleCache_();
    return { ok: true, n: nRow };
  });
  // 2) 진행 기록 · 견적
  var vkA = 'tl:' + A.replace(/[\s()]/g, '').toLowerCase(), vkB = 'tl:' + B.replace(/[\s()]/g, '').toLowerCase();
  var reKey = new RegExp('(::)' + A + '(?=$|~~)');
  var walk = function (o) {
    if (typeof o === 'string') return o === A ? B : o;
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === 'object') { var out = {}; Object.keys(o).forEach(function (k) { var k2 = k === A ? B : k.replace(reKey, '$1' + B); var v = walk(o[k]); if (k2 !== k && out[k2] && typeof out[k2] === 'object' && typeof v === 'object') v = Array.isArray(v) ? out[k2].concat(v) : Object.assign({}, v, out[k2]); out[k2] = v; }); return out; }
    return o;
  };
  Object.keys(pks).forEach(function (pk) {
    try {
      editProgress_('p:' + pk, { id: 'p:' + pk, name: pks[pk] }, 'sample', function (st) {
        st.notes = st.notes || {};
        if (st.notes[vkA]) {
          var a = [], b = []; try { a = JSON.parse(st.notes[vkA]) || []; } catch (e1) { a = []; } try { b = JSON.parse(st.notes[vkB] || '[]') || []; } catch (e2) { b = []; }
          st.notes[vkB] = JSON.stringify(b.concat(a).sort(function (x, y) { return String(x.at) < String(y.at) ? -1 : 1; }).slice(-200)); delete st.notes[vkA]; nNote++;
        }
        Object.keys(st.notes).forEach(function (k) {
          if (k.indexOf('tl:') === 0) return;
          var s = st.notes[k]; if (typeof s !== 'string' || s.indexOf(A) < 0) return;
          var o; try { o = JSON.parse(s); } catch (e3) { return; }
          var s2 = JSON.stringify(walk(o)); if (s2 !== s) { st.notes[k] = s2; if (k === 'i:qt') nQ++; }
        });
        if (st.checks) st.checks = walk(st.checks);
      });
    } catch (eP) { err.push(pk + ' ' + String(eP && eP.message || eP).slice(0, 80)); }
  });
  // 3) GWP 견적 열쇠
  var nG = 0;
  try {
    var gs = ss_().getSheetByName(RB_GWPQ_TAB);
    if (gs && gs.getLastRow() > 1) {
      var gv = gs.getRange(2, 1, gs.getLastRow() - 1, 6).getValues(), ch = false;
      gv.forEach(function (r) { var k = str_(r[0]), k2 = k.replace(reKey, '$1' + B); if (k2 !== k) { r[0] = k2; ch = true; nG++; } if (str_(r[5]) === A) { r[5] = B; ch = true; } });
      if (ch) gs.getRange(2, 1, gv.length, 6).setValues(gv);
    }
  } catch (eG) { err.push('GWP견적 ' + String(eG && eG.message || eG).slice(0, 80)); }
  try { apiSampleViewsRebuild(); } catch (eV) { /* 보기 탭은 다음 저장 때 */ }
  P.setProperty('rb.fix1229a', 'done ' + new Date().toISOString() + ' 줄 ' + nRow + ' · 프로젝트 ' + Object.keys(pks).length + ' · 진행기록 ' + nNote + ' · 견적 ' + nQ + ' · GWP열쇠 ' + nG + (err.length ? ' · 오류 ' + err.join(' / ') : ''));
}

/**
 * f887 1회(2026-12-29 담당자 "구매 포털에 이거 추가해"): 2027 재고 시트 5개를 구매 포털 링크 표에 — 재고 묶음(미국 JSL 재고) 바로 아래에
 *  A~E 칸만 줄을 밀어 넣는다(업체 담당 표 G~I 는 그대로). 같은 시트 주소가 이미 있으면 건너뜀. 결과 속성 rb.fix1229b
 */
// RB_FIX1229B(이름 · 주소 · 관리주체 · 비고) 는 Fix1229Links.gs — 회사 시트 주소라 저장소에 안 올림
function fix1229b_() {
  var Pp = PropertiesService.getScriptProperties();
  if (Pp.getProperty('rb.fix1229b') || !deployedBuildOk_()) return;
  Pp.setProperty('rb.fix1229b', 'start ' + new Date().toISOString());
  var lock = LockService.getScriptLock(); waitLock_(lock, 30000);
  var added = [];
  if (typeof RB_FIX1229B === 'undefined') { Pp.setProperty('rb.fix1229b', 'skip 목록 없음'); return; }
  try {
    var sh = portalSheet_(true), P = portalRead_(), have = {};
    P.links.forEach(function (l) { var m = /\/d\/([\w-]+)/.exec(l.url || ''); if (m) have[m[1]] = 1; });
    var todo = RB_FIX1229B.filter(function (x) { return !have[/\/d\/([\w-]+)/.exec(x[1])[1]]; });
    if (todo.length) {
      var at = 0; P.links.forEach(function (l) { if (!at && l.name === '미국 JSL 재고') at = l.row + 1; });
      if (!at) P.links.forEach(function (l) { if (!at && /재고모음/.test(l.name)) at = l.row; });
      if (!at) at = P.adminRow || (P.last + 1);
      sh.getRange(at, 1, todo.length, 5).insertCells(SpreadsheetApp.Dimension.ROWS);      // A~E 만 밀기
      todo.forEach(function (x, i) {
        sh.getRange(at + i, 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(x[0]).setLinkUrl(x[1]).build());
        var rr = sh.getRange(at + i, 2, 1, 2); rr.setNumberFormat('@'); rr.setValues([[x[2], x[3]]]);
        added.push(x[0]);
      });
    }
  } finally { try { lock.releaseLock(); } catch (eL) { /* 넘어간다 */ } }
  try { cacheDrop_(RB_PORTAL_CK); cacheDrop_(RB_PORTAL_ALL); } catch (eC) { /* 넘어간다 */ }
  if (added.length) { try { appendHist_([{ kind: '설정', item: '구매 포털 링크 추가', after: added.join(' · '), where: '구매 포털' }], 'h'); } catch (eH) { /* 넘어간다 */ } }
  Pp.setProperty('rb.fix1229b', 'done ' + new Date().toISOString() + ' 추가 ' + added.length + ' ' + added.join(' · '));
}
