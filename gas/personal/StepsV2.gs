/**
 * ============================================================
 * 발주 단계 새 순서(2026-10-29 담당자) — 1회 옮기기
 * ------------------------------------------------------------
 *  1단계 s2 '발주 준비 · 품의 상신': 신규 거래처(생략 가능) → 디자인팀 데이터 변경 확인 → BOM 확인(발주 상세 [BOM 보기]에서 변경 없음/있음)
 *                                     → 발주품의서 작성 · 상신 → 발주품의서 승인
 *  2단계 st79000037 '발주서 발송':    발주서 발송 → 포장물사양서 이관 → 데이터 파일 이관(생략 가능 · 이관일 · 표시 버튼)
 *  3단계 s6 생산진행상황:            그대로
 *  예전 2단계 s3(데이터 변경 검토 / 품의 상신)는 1단계로 합쳐 없앤다. 'BOM에 따라 품목코드 생성' · '디자인 검토 시트 업데이트'는 없앤다.
 *
 *  발주 건마다 진행 기록(체크 · 생략 · 변경 여부 · 표시 · 메모)의 항목 열쇠를 새 열쇠로 옮긴다:
 *    s3_0 → s2_q0(품의 상신) · s3_1 → s2_q1(품의 승인) · s3_3 → s2_d3(디자인팀 확인) · s3_2 · s2_1 → 화면에서만 없앰(기록은 그대로)
 *  예전에 1단계를 통째로 생략(_skip_s2)한 건은 항목별로: 신규 거래처 = 생략 · BOM 확인 = 변경 없음. 품의 체크는 원래 기록 그대로.
 *  단계 완료 시각: 새 1단계 완료 = 예전 2단계(s3) 완료 시각.
 *
 *  10분 작업(warmCaches)이 배포판과 같은 코드일 때 한 번만 돌린다(rb.steps.v2). 장부(1분마다 옮기는 체크)가 비었을 때만.
 *  옮긴 뒤에도 새로고침 안 한 화면이 옛 열쇠(s3_0 등)로 체크를 보내면 stepKeyAlias_ 가 새 열쇠로 바꾼다.
 * ============================================================
 */
var RB_STEPS_V2 = 'rb.steps.v2';
var RB_STEP_ALIAS = { 's3_0': 's2_q0', 's3_1': 's2_q1', 's3_3': 's2_d3' };
var RB_STEP_DROP = { 's3_2': 1, 's2_1': 1 };
var RB_V2_DONE = null;

function stepsV2Done_() {
  if (RB_V2_DONE !== null) return RB_V2_DONE;
  try { RB_V2_DONE = !!PropertiesService.getScriptProperties().getProperty(RB_STEPS_V2); } catch (e) { RB_V2_DONE = false; }
  return RB_V2_DONE;
}

/** 옛 항목 열쇠 → 새 열쇠(옮긴 뒤에만). 지운 항목이면 ''(부르는 쪽이 버린다). 접두어(sk: · cy: · cs: · fl:…:)도 같이 */
function stepKeyAlias_(k) {
  k = String(k || '');
  if (!stepsV2Done_() || k.indexOf('s3_') < 0 && k.indexOf('s2_1') < 0) return k;
  var m = /^(sk:|cy:|cs:|fl:)?(s[23]_[0-9a-z]+)(:.*)?$/.exec(k);
  if (!m) return k;
  var base = m[2];
  if (RB_STEP_DROP[base]) return '';
  if (RB_STEP_ALIAS[base]) return (m[1] || '') + RB_STEP_ALIAS[base] + (m[3] || '');
  return k;
}

/** 새 단계 정의 — 지금 시트의 단계(링크 · 담당 · 표시 버튼 등)를 바탕으로 */
function stepsV2Build_(old) {
  var by = {}; old.forEach(function (s) { by[s.id] = s; });
  var s2 = by.s2, s3 = by.s3, s4 = by.st79000037;
  if (!s2 || !s3 || !s4) return null;
  var itemOf = function (st, k) { return (st.items || []).filter(function (it) { return String(it.k) === String(k); })[0] || {}; };
  var copy = function (o, extra) { var x = JSON.parse(JSON.stringify(o || {})); Object.keys(extra || {}).forEach(function (k) { if (extra[k] === undefined) delete x[k]; else x[k] = extra[k]; }); return x; };
  var links = []; (s2.links || []).concat(s3.links || []).forEach(function (l) { if (links.indexOf(l) < 0) links.push(l); });
  var n1 = {
    id: 's2', title: '발주 준비 · 품의 상신', owner: '구매팀',
    goal: '신규 거래처 · 디자인 데이터 · BOM을 확인하고 발주품의를 올려 승인받는다.',
    gate: 'BOM 확인(발주 상세 [BOM 보기]에서 변경 없음 / 변경 있음 저장)이 끝나야 품의를 상신할 수 있습니다.',
    skippable: false, resetOnEta: !!s2.resetOnEta, links: links,
    items: [
      copy(itemOf(s2, '2'), { k: '2', t: '신규 거래처 등록', o: true, chg: undefined, opts: undefined }),
      copy(itemOf(s3, '3'), { k: 'd3', t: '디자인팀 데이터 변경 확인', o: true }),
      copy(itemOf(s2, '0'), { k: '0', t: 'BOM 확인', o: undefined, chg: true, bom: true, opts: ['단가', '업체', '사양', '소요량', '자재 추가 · 빼기'],
        h: '[BOM 보기]에서 이 발주 차수 BOM을 보고 [변경 없음] 또는 고쳐서 [저장](변경 있음) — 고친 BOM은 이 발주 차수부터 적용됩니다.' }),
      copy(itemOf(s3, '0'), { k: 'q0', d: 'submitted' }),
      copy(itemOf(s3, '1'), { k: 'q1', d: 'approved' })
    ]
  };
  var d4 = itemOf(s4, '1'), p4 = itemOf(s4, '2'), o4 = itemOf(s4, '0');
  var n2 = copy(s4, {});
  n2.title = s4.title || '발주서 발송';
  n2.items = [copy(o4, { k: '0' }), copy(p4, { k: '2' }), copy(d4, { k: '1', o: true, chg: undefined, opts: undefined })];      // 발주서 발송은 변경 없음/있음 그대로(기존 '변경 없음'으로 끝난 건이 미완료로 바뀌지 않게)
  var rest = old.filter(function (s) { return ['s2', 's3', 'st79000037'].indexOf(s.id) < 0; });
  return [n1, n2].concat(rest);
}

/** 진행 기록 한 건의 열쇠 옮기기 — 바뀌었으면 true */
function stepsV2Row_(checks, notes, dates) {
  var ch = false;
  // 이미 품의를 올린(예전 2단계를 시작 · 끝낸) 건은 BOM 확인을 한 것으로 — 새 필수 항목 때문에 1단계로 되돌아가 보이지 않게
  var past = !!(dates['s:s3'] || checks.s3_0 || checks.s3_1 || checks['sk:s3_0'] || checks['sk:s3_1']);
  if (past && !checks.s2_0) {
    if (checks['cy:s2_0'] === 'Y') checks.s2_0 = 1; else if (checks['cy:s2_0'] !== 'N') checks['cy:s2_0'] = 'N';
    ch = true;
  }
  var move = function (from, to) {
    [['', ''], ['sk:', 'sk:'], ['cy:', 'cy:'], ['cs:', 'cs:']].forEach(function (p) {
      var a = p[0] + from;
      if (checks[a] !== undefined) { if (to && checks[p[1] + to] === undefined) checks[p[1] + to] = checks[a]; delete checks[a]; ch = true; }
    });
    Object.keys(checks).forEach(function (x) {
      if (x.indexOf('fl:' + from + ':') === 0) { if (to) checks['fl:' + to + ':' + x.slice(from.length + 4)] = checks[x]; delete checks[x]; ch = true; }
    });
    if (notes['c:' + from] !== undefined) { if (to && notes['c:' + to] === undefined) notes['c:' + to] = notes['c:' + from]; delete notes['c:' + from]; ch = true; }
  };
  Object.keys(RB_STEP_ALIAS).forEach(function (k) { move(k, RB_STEP_ALIAS[k].replace(/^s2_/, 's2_')); });
  // 없앤 항목(품목코드 생성 · 디자인 검토 시트)의 기록은 지우지 않고 그대로 둔다(화면에만 안 보임 — 2026-10-29 담당자: 기존 체크는 그대로)
  // 데이터 파일 이관: 변경 없음/있음 질문을 뺀다 — 예전 '변경 없음'(체크 · 생략 없이 끝난 것)은 '생략'으로 바꿔 끝난 채로
  var dk = 'st79000037_1';
  if (checks['cy:' + dk] === 'N' && !checks[dk] && !checks['sk:' + dk]) { checks['sk:' + dk] = 1; ch = true; }
  if (checks._skip_s2) {                     // 예전 1단계 통째로 생략 → 항목별
    delete checks._skip_s2; ch = true;
    if (!checks.s2_2) checks['sk:s2_2'] = 1;
    if (!checks.s2_0 && !checks['cy:s2_0']) checks['cy:s2_0'] = 'N';
  }
  if (checks._skip_s3) { delete checks._skip_s3; ch = true; }
  if (checks._hold_s3) { if (!checks._hold_s2) checks._hold_s2 = checks._hold_s3; delete checks._hold_s3; ch = true; }
  // 단계 완료 시각: 새 1단계(품의까지) = 예전 2단계 완료
  if (dates['s:s3'] !== undefined || dates['s:s2'] !== undefined) {
    if (dates['s:s3']) dates['s:s2'] = dates['s:s3']; else delete dates['s:s2'];
    delete dates['s:s3']; ch = true;
  }
  return ch;
}

/** 10분 작업에서 부른다. 끝났으면 바로 돌아간다 */
function stepsV2Migrate_() {
  if (stepsV2Done_()) return { skip: 'done' };
  if (custom_('steps.autoV2') === '0') return { skip: 'custom off' };       // 회사 맞춤: 단계를 직접 짠 회사는 옮기지 않는다
  try { if (journalList_().some(function (x) { return !x.op.mode || x.op.mode === 'po'; })) return { skip: 'journal' }; } catch (eJ) { return { skip: 'journal?' }; }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skip: 'lock' }; lockWhoMark_('stepsV2Migrate_');
  var out = { rows: 0 };
  try {
    if (PropertiesService.getScriptProperties().getProperty(RB_STEPS_V2)) return { skip: 'done' };
    var old = readSteps_('po');
    if (!old.some(function (s) { return s.id === 's3'; })) {           // 이미 새 모양(손으로 바꿈 등) — 기록만
      PropertiesService.getScriptProperties().setProperty(RB_STEPS_V2, 'skip ' + new Date().toISOString()); RB_V2_DONE = true;
      return { skip: 'no s3' };
    }
    var neu = stepsV2Build_(old);
    if (!neu) return { skip: 'shape' };
    // 진행 기록 먼저(실패하면 단계는 그대로 — 옛 단계에 옛 열쇠 그대로 남는다)
    var sh = tab_(progTabName_('po'), RB.PROGRESS_HEAD), n = sh.getLastRow() - 1;
    if (n > 0) {
      var v = sh.getRange(2, 1, n, RB.PROGRESS_HEAD.length).getValues(), any = false;
      v.forEach(function (r) {
        if (!r[0]) return;
        var c = {}, no = {}, d = {};
        try { c = JSON.parse(r[6] || '{}') || {}; } catch (e1) { c = {}; }
        try { no = JSON.parse(r[7] || '{}') || {}; } catch (e2) { no = {}; }
        try { d = JSON.parse(r[10] || '{}') || {}; } catch (e3) { d = {}; }
        if (stepsV2Row_(c, no, d)) { r[6] = JSON.stringify(c); r[7] = JSON.stringify(no); r[10] = JSON.stringify(d); any = true; out.rows++; }
      });
      if (any) {
        sh.getRange(2, 7, n, 2).setValues(v.map(function (r) { return [r[6], r[7]]; }));
        sh.getRange(2, 11, n, 1).setValues(v.map(function (r) { return [r[10]]; }));
      }
    }
    writeSteps_(neu, 'po');
    PropertiesService.getScriptProperties().setProperty(RB_STEPS_V2, new Date().toISOString() + ' rows ' + out.rows);
    RB_V2_DONE = true;
    SpreadsheetApp.flush();
    try { CacheService.getScriptCache().put('rb:stepsv', '2', 21600); } catch (eSv) { /* 넘어간다 */ }
  } finally { lock.releaseLock(); }
  try { cacheGenBump_('meta'); cacheDrop_(metaKey_('po')); cacheDrop_(rowsCacheKey_('po')); cacheDrop_('prog:v2:po'); } catch (eC) { /* 넘어간다 */ }
  try { appendHist_([{ kind: '설정', item: '발주 단계 새 순서(1단계 발주 준비 · 품의 상신 / 2단계 발주서 발송 / 3단계 생산)', after: '진행 기록 ' + out.rows + '건 옮김', where: RB.T_PROGRESS }], 'h'); } catch (eH) { /* 넘어간다 */ }
  return out;
}

/** 이 단계 목록의 BOM 확인 항목 { st, i, key } — 없으면 null */
function bomCheckItem_(steps) {
  var bre = customRe_('bom.itemRe');           // 이름으로 찾기(회사 맞춤 — 기본 '^BOM\s*확인' · 빈칸이면 [BOM 확인]을 켠 항목만)
  for (var j = 0; j < (steps || []).length; j++) {
    var items = steps[j].items || [];
    for (var i = 0; i < items.length; i++) if (items[i] && (items[i].bom || (j === 0 && bre && bre.test(String(items[i].t || ''))))) return { st: steps[j], i: i, key: itemKey_(steps[j], i) };      // 단계 편집 화면이 bom 표시를 잃어도 이름으로
  }
  return null;
}
/** 발주 건 BOM 확인이 끝났는가 — 변경 없음, 또는 변경 있음 + 저장(체크) */
function bomCheckDone_(checks, key) {
  checks = checks || {};
  return !!checks[key] || checks['cy:' + key] === 'N';
}
/** 품의 상신 막기: ids 중 BOM 확인이 안 끝난 건(품목명) — 신제품 · BOM 확인 항목이 없는 설정이면 막지 않는다 */
/** 일회성 비용 코드(브랜드별 MZ0000 · HZ0000 · XZ0000) — BOM 이 없어 BOM 확인을 묻지 않는다. 건ID(품의번호|코드…)에서도 본다 */
function oneOffCode_(c) { return /^[A-Z]Z0000$/.test(str_(c).toUpperCase()); }
function oneOffId_(id) { var p = str_(id).split('|'); return p.length > 1 && oneOffCode_(p[1]); }
function bomCheckMissing_(ids, codeOf) {
  var steps = stepsFast_('po'), b = bomCheckItem_(steps);
  if (!b || !ids || !ids.length) return [];
  ids = ids.filter(function (id) { return !oneOffId_(id) && !(codeOf && oneOffCode_(codeOf[id])); });
  if (!ids.length) return [];
  var pm = {}; try { pm = readProgress_('po').map; } catch (e) { return []; }
  // [BOM 확인] 저장은 장부(1분 안에 시트로)에 먼저 들어간다 — 시트만 보면 방금 확인한 건도 '아직'으로 막혔다(2026-10-29 개인판)
  try { journalOverlay_(pm, 'po'); } catch (eJ) { /* 넘어간다 */ }
  return ids.filter(function (id) { var rec = pm[id] || pm[String(id).toLowerCase()]; return !bomCheckDone_(rec ? rec.checks : {}, b.key); });
}

/** 그 건 진행 기록에서 BOM 확인이 끝났는지(한 건) — 시트 한 줄 + 아직 안 옮긴 장부(progView_). 탭 전체를 읽지 않는다 */
function bomCheckDoneFor_(id, changes) {
  var b = bomCheckItem_(stepsFast_('po'));
  if (!b || oneOffId_(id)) return true;
  if (changes && (changes[b.key] || changes['cy:' + b.key] === 'N')) return true;      // 같은 저장 묶음에 BOM 확인이 같이 왔다
  var st; try { st = progView_('po', sampleProgIdFix_(id, 'po')); } catch (e) { return true; }
  return bomCheckDone_(st.checks, b.key);
}
/** 체크로 품의 상신(상신일이 붙은 항목)을 켜려 하면 BOM 확인부터 */
function bomGateChecks_(id, changes, meta) {
  if (oneOffId_(id) || (meta && oneOffCode_(meta.code))) return;
  var steps = stepsFast_('po'), b = bomCheckItem_(steps);
  if (!b) return;
  var sub = null;
  (b.st.items || []).forEach(function (it, i) { if (it && it.d === 'submitted') sub = itemKey_(b.st, i); });
  if (!sub || !changes[sub]) return;
  if (!bomCheckDoneFor_(id, changes)) throw new Error('BOM 확인이 아직입니다 — 발주 상세 1단계 [BOM 보기]에서 [변경 없음] 또는 고쳐서 [저장]한 뒤 품의를 상신해 주세요.');
}

/**
 * 2단계 '데이터 파일 이관'의 변경 없음/있음 질문을 뺀다(2026-10-29 담당자 — 변경 여부는 1단계 BOM 확인이 맡고,
 * 이 항목은 생략 가능 · 이관일 · 설정한 표시 버튼(mm.yyyy · 18층 · RNL)이 바로 보이게). 이미 새 순서로 옮긴 뒤에도 한 번(rb.steps.v2b).
 */
function stepsV2bFix_() {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.steps.v2b') || !stepsV2Done_()) return { skip: 1 };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { skip: 'lock' }; lockWhoMark_('stepsV2bFix_');
  try {
    var steps = readSteps_('po'), n = 0;
    steps.forEach(function (st) { (st.items || []).forEach(function (it) { if (it && /데이터\s*파일\s*이관/.test(String(it.t || '')) && it.chg) { delete it.chg; delete it.opts; it.o = true; n++; } }); });
    if (n) { writeSteps_(steps, 'po'); try { cacheGenBump_('meta'); cacheDrop_(metaKey_('po')); } catch (eC) { /* 넘어간다 */ } }
    P.setProperty('rb.steps.v2b', new Date().toISOString() + ' ' + n);
    return { n: n };
  } finally { lock.releaseLock(); }
}
