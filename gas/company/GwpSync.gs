/* ------------------------------------------------------------------
   f260: GWP 기능별 보내기 · 받기(2026-11-06 담당자 — 회사용만)
   원칙: 구매팀이 입력하는 것 = 실행판 → GWP 보내기만 · 다른 부서가 입력하는 것 = GWP → 실행판 받기만
   보내기
     · 샘플 진행(②③ 소싱 · 샘플): 실행판 샘플 줄(샘플ID) → GWP samples — 업체 · 차수 · 요청일 · 전달예정일 · 수신일 · 상태 · 메모
       GWP 의 기존 샘플은 메모의 '실행판 S…' 로 찾아 고친다(처음 GWP 로 옮길 때 그렇게 넣어 둠). 검토 결과(요청부서 몫)는 안 건드린다
     · 일정(예정 vs 실제): sample_done · quote_done · vendor_selected — 구매팀 몫만
     · 부자재 확정(⑥ selection): 채택한 업체의 견적 → PATCH /projects/{id} { selection }
     · 회신 요청 · 발주(기존 gwprSync_ · gwpoSync_)도 이 1분 작업에서(예전 10분 작업은 새 판을 열 때까지 쉬어 한 번도 안 돌았다)
   받기
     · 요청부서 샘플 검토(검토 결과 · 의견 · 수정 요청) → 그 업체 진행 기록에 한 줄
     · GWP 반려 · 보완 요청(이력) → 프로젝트 비고에 한 줄
     · GWP 단계 · 디자인 확정 · 포장 사양 → _실행판_GWP받기 탭(실행판 화면에서 보여 준다)
   켜기: ?diag=gwpout(미리보기) → 적용 주소(한 번) — 그 뒤 1분 작업이 5분마다 바뀐 것만
   ------------------------------------------------------------------ */
var RB_GWPS_TAB = '_실행판_GWP보내기', RB_GWPS_HEAD = ['열쇠', '종류', 'GWP ID', 'GWP 프로젝트 ID', '실행판 프로젝트키', '이름', '해시', '보낸 시각', '오류'];
var RB_GWPIN_TAB = '_실행판_GWP받기', RB_GWPIN_HEAD = ['GWP 프로젝트 ID', 'GWP 코드', '실행판 프로젝트키', '단계', 'GWP 수정 시각', '받은 시각', '디자인 JSON', '포장 JSON', '검토 JSON', '반려 JSON'];

function gwpsTab_(name, head) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#d9e1f2'); sh.setFrozenRows(1); }
  return sh;
}
function gwpsDay_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = str_(v), m = /^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/.exec(s);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : null;
}
/** 연결된 프로젝트 { 실행판 프로젝트키: { gwp, code } } */
function gwpsLinks_() {
  var D = gwpDone_(), L = {};
  Object.keys(D).forEach(function (g) { if (D[g].projKey) L[D[g].projKey] = { gwp: g, code: D[g].code }; });
  return L;
}
/** 실행판 샘플 줄(연결된 프로젝트만) { 프로젝트키: [ { sid, vendor, make, kind, qty, req, due, got, st, note, round, opt, qtAt } ] } */
function gwpsRows_(L) {
  var T = wkTab_(RB.SAMPLE_TAB), i = T.i, out = {};
  var v = function (r, k) { var c = i[k]; return c == null ? '' : r[c]; };
  T.rows.forEach(function (r) {
    var pk = str_(v(r, '프로젝트ID')), sid = str_(v(r, '샘플ID')); if (!pk || !sid || !L[pk]) return;
    var rn = /(\d+)/.exec(str_(v(r, '차수')));
    (out[pk] = out[pk] || []).push({ sid: sid, vendor: str_(v(r, '업체명')), make: str_(v(r, '구성')), kind: str_(v(r, '구분')), qty: str_(v(r, '수량')),
      req: gwpsDay_(v(r, '요청일')), due: gwpsDay_(v(r, '전달예정일')), got: gwpsDay_(v(r, '전달일')), st: str_(v(r, '상태')), note: str_(v(r, '비고/피드백')),
      round: rn ? Number(rn[1]) : 1, opt: str_(v(r, '샘플안')), qtAt: gwpsDay_(v(r, '견적수신일')) });
  });
  return out;
}
/** 실행판 상태 → GWP 샘플 상태(GWP 값: 요청 · 제작 중 · 검토 중 · 반려 · 수정 요청 · 재샘플 진행 · 승인 완료) */
function gwpsSt_(x) {
  if (x.st === '채택') return '승인 완료';
  if (x.st === '드롭' || x.st === '탈락') return '반려';
  if (x.st === '수신' || x.got) return '검토 중';
  return '요청';
}
var GWPS_REVIEWER_ST = { '수정 요청': 1, '재샘플 진행': 1 };      // 요청부서가 GWP 에서 정한 상태 — 실행판 '검토 중' 으로 덮지 않는다

/** 보낼 것 전부 [{ key, kind, gwp, pk, name, method, path, body, find }] · 못 보내는 것 skip */
function gwpsPlan_() {
  var L = gwpsLinks_(), out = [], skip = [];
  if (!Object.keys(L).length) return { list: out, skip: ['GWP 와 연결된 프로젝트가 없습니다'] };
  var V = gwpVendors_();
  var R = gwpsRows_(L), Pm = readProgress_('sample').map;
  var vselP = {}; try { vselP = JSON.parse(PropertiesService.getScriptProperties().getProperty('rb.gwp.vsel') || '{}') || {}; } catch (eV) { vselP = {}; }
  var qtSent = {}; try { var qs = gwpqTab_(), qn = qs.getLastRow() - 1; if (qn > 0) qs.getRange(2, 1, qn, 2).getValues().forEach(function (r) { if (str_(r[0]) && str_(r[1])) qtSent[str_(r[0])] = str_(r[1]); }); } catch (eQ) { /* 넘어간다 */ }
  var REQ = {}; try { var rq = wkTab_('_실행판_샘플요청서'); rq.rows.forEach(function (r) { var k = str_(r[rq.i['프로젝트키']]); if (k) REQ[k] = { po: gwpsDay_(r[rq.i['발주 마감(역산)']]), inn: gwpsDay_(r[rq.i['입고 마감(역산)']]) }; }); } catch (eR) { /* 넘어간다 */ }
  var today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  Object.keys(R).forEach(function (pk) {
    var g = L[pk], rows = R[pk];
    // ① 샘플 진행
    rows.forEach(function (x) {
      if (!x.vendor || x.vendor === '업체 미정') return;
      var vid = V[gwpqVkey_(x.vendor)];
      if (!vid) { skip.push(g.code + ' 샘플 ' + x.vendor + ' — GWP 업체 목록에 없음'); return; }
      var note = [x.make ? '[' + x.make + ']' : '', x.kind, x.opt ? x.opt + '안' : '', x.qty ? '수량 ' + x.qty : '', x.note, '실행판 ' + x.sid].filter(String).join(' · ');
      var body = { project_id: g.gwp, vendor_id: vid, round: x.round, status: gwpsSt_(x), requested_on: x.req, planned_arrival_date: x.due, arrived_on: x.got, purchasing_note: note.slice(0, 1000) };
      var cidS = gwpCompOf_(g.gwp, x.opt, x.make); if (cidS) body.component_id = cidS;      // f589
      out.push({ key: 's:' + x.sid, kind: '샘플', gwp: g.gwp, pk: pk, name: g.code + ' ' + x.vendor + (x.make ? ' · ' + x.make : '') + ' ' + x.round + '차 → ' + body.status, method: 'post', path: '/api/v1/samples', body: body, find: x.sid });
    });
    // ② 일정(구매팀 몫)
    var live = rows.filter(function (x) { return x.vendor && x.st !== '드롭' && x.st !== '탈락'; });
    var max = function (a) { a = a.filter(Boolean).sort(); return a.length ? a[a.length - 1] : null; };
    var sd = { planned_date: max(live.map(function (x) { return x.due; })), actual_date: live.length && live.every(function (x) { return x.got; }) ? max(live.map(function (x) { return x.got; })) : null };
    var qd = { actual_date: max(rows.map(function (x) { return x.qtAt; })) };
    var adopts = rows.filter(function (x) { return x.st === '채택'; }), adopt = adopts[0];
    var qOf = function (x) { var rec0 = Pm['p:' + pk], Q0 = {}; try { Q0 = JSON.parse(((rec0 || {}).notes || {})['i:qt'] || '{}') || {}; } catch (e0) { Q0 = {}; }
      return Object.keys(Q0).some(function (k) { var q0 = Q0[k]; return k.charAt(0) !== '_' && q0 && str_(q0.name) === x.vendor && String(q0.unit || q0.price || '').replace(/[^0-9.]/g, '') !== ''; }); };
    if (adopts.length > 1) adopt = adopts.filter(qOf)[0] || adopts[0];      // GWP 부자재 확정은 프로젝트에 하나 — 단가 있는 채택 업체를, 나머지는 사유에 적는다
    if (adopt && !vselP[pk]) {      // 채택한 날 = 그 업체 진행 기록에서 '채택' 한 줄(없으면 처음 본 날)
      var tl = []; try { tl = JSON.parse((((Pm['p:' + pk] || {}).notes) || {})['tl:' + adopt.vendor] || '[]') || []; } catch (eT) { tl = []; }
      var hit = (Array.isArray(tl) ? tl : []).filter(function (e) { return e && (str_(e.st) === '채택' || /^채택/.test(str_(e.text))); }).map(function (e) { return gwpsDay_(e.at); }).filter(Boolean).sort();
      vselP[pk] = hit.length ? hit[hit.length - 1] : today;
    }
    var vs = { actual_date: adopt ? vselP[pk] : null };
    [['sample_done', sd], ['quote_done', qd], ['vendor_selected', vs]].forEach(function (m) {
      var b = { project_id: g.gwp, milestone: m[0] }; Object.keys(m[1]).forEach(function (k) { if (m[1][k]) b[k] = m[1][k]; });
      if (Object.keys(b).length < 3) return;
      out.push({ key: 'd:' + pk + ':' + m[0], kind: '일정', gwp: g.gwp, pk: pk, name: g.code + ' ' + ({ sample_done: '샘플 완료', quote_done: '견적 완료', vendor_selected: '업체 선정' })[m[0]] + ' ' + (b.planned_date ? '예정 ' + b.planned_date + ' ' : '') + (b.actual_date ? '실제 ' + b.actual_date : ''), method: 'post', path: '/api/v1/schedules', body: b });
    });
    // ③ 부자재 확정(채택 업체 견적)
    if (adopt) {
      var vid2 = V[gwpqVkey_(adopt.vendor)], rec = Pm['p:' + pk], Q = {};
      try { Q = JSON.parse(((rec || {}).notes || {})['i:qt'] || '{}') || {}; } catch (eQt) { Q = {}; }
      var qk = Object.keys(Q).filter(function (k) { return k.charAt(0) !== '_' && Q[k] && str_(Q[k].name) === adopt.vendor && str_(Q[k].hide) !== '1' && str_(Q[k].st) !== '제외' && (!adopt.make || k.indexOf(adopt.make + '::') === 0 || str_(Q[k].make) === adopt.make); })[0]
        || Object.keys(Q).filter(function (k) { return k.charAt(0) !== '_' && Q[k] && str_(Q[k].name) === adopt.vendor; })[0];
      var q = qk ? Q[qk] : {}, num = qNum_;      // f826
      var unit = num(q.unit) != null ? num(q.unit) : num(q.price), moq = num(q.moq), qty = num(q.qty);
      if (!vid2) skip.push(g.code + ' 부자재 확정 ' + adopt.vendor + ' — GWP 업체 목록에 없음');
      else {
        var also = adopts.length > 1 ? '구성별 채택: ' + adopts.map(function (x) { return (x.make ? x.make + ' ' : '') + x.vendor; }).join(', ') : '';
        var sel = { vendor_id: vid2, quotation_id: qk ? (qtSent[pk + '|' + qk] || null) : null, reason: ['실행판에서 채택', also, str_(q.opin)].filter(String).join(' · '),
          final_unit_price: unit, currency: str_(q.cur) || 'KRW', final_moq: moq, final_amount: unit != null && (qty || moq) ? unit * (qty || moq) : null,
          mass_lead_days: num(q.dLead), planned_order_date: (REQ[pk] || {}).po || null, planned_delivery_date: (REQ[pk] || {}).inn || null };
        if (PropertiesService.getScriptProperties().getProperty('rb.gwp.sel') !== '1') { skip.push(g.code + ' 부자재 확정 ' + adopt.vendor + ' — GWP 에 등록 기능이 아직 없음(요청함)'); }
        else out.push({ key: 'v:' + pk, kind: '부자재 확정', gwp: g.gwp, pk: pk, name: g.code + ' ' + adopt.vendor + (adopt.make ? ' · ' + adopt.make : '') + ' · 단가 ' + (unit == null ? '-' : unit) + ' ' + sel.currency, method: 'patch', path: '/api/v1/projects/' + encodeURIComponent(g.gwp) + '/selection', body: sel });      // f548: GWP 가 /projects/{id}/selection 으로만 받는다(예전 길은 400 '수정할 수 없는 항목: selection')
      }
    }
  });
  // f471(2026-11-13 담당자): 실행판 [요청 정보]에서 고친 일정(희망 발주일 · 양산 완료 희망일 · 희망 납품일 · 출시 예정일 · 샘플 희망일)도 GWP 프로젝트에 — 예전엔 GWP → 실행판 받기만 해서 실행판에 적은 날짜가 GWP 에 안 갔다
  Object.keys(L).forEach(function (pk) {
    var g = L[pk], rec = Pm['p:' + pk], RQ = {};
    try { RQ = JSON.parse(((rec || {}).notes || {})['i:req'] || '{}') || {}; } catch (eRq) { RQ = {}; }
    var b = {}, map = { wantPo: 'desired_order_date', wantMass: 'desired_mass_production_date', wantIn: 'desired_delivery_date', launch: 'launch_date', wantSample: 'desired_sample_date' };      // f548: GWP 수정 칸 이름은 snake_case(requested_on · target_unit_price 와 같은 꼴) — camelCase 는 400
    Object.keys(map).forEach(function (k) { var d = gwpsDay_(RQ[k]); if (d) b[map[k]] = d; });
    if (!Object.keys(b).length) return;
    out.push({ key: 'q:' + pk, kind: '요청 일정', gwp: g.gwp, pk: pk, name: g.code + ' ' + Object.keys(b).map(function (k) { return k + ' ' + b[k]; }).join(' · '), method: 'patch', path: '/api/v1/projects/' + encodeURIComponent(g.gwp), body: b });
  });
  try { PropertiesService.getScriptProperties().setProperty('rb.gwp.vsel', JSON.stringify(vselP)); } catch (eS) { /* 넘어간다 */ }
  return { list: out, skip: skip };
}

/** 바뀐 것만 보내기 — apply 없으면 미리보기 */
/** f563: GWP 가 거절한(오류 칸이 찬) 줄 — 마지막으로 보낸 지 6시간 지났으면 다시 보낸다 */
function gwpsRetryDue_(t) {
  var ms = t instanceof Date ? t.getTime() : (function (s) { var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(s); return m ? new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+09:00').getTime() : 0; })(str_(t));
  return !ms || Date.now() - ms > 6 * 3600 * 1000;
}
function gwpsSync_(apply, deadline) {
  if (!gwpHasKey_()) return { 건너뜀: 'GWP 키 없음' };
  var P = gwpsPlan_(), sh = gwpsTab_(RB_GWPS_TAB, RB_GWPS_HEAD), n = sh.getLastRow() - 1, at = {}, taken = {};
  if (n > 0) sh.getRange(2, 1, n, RB_GWPS_HEAD.length).getValues().forEach(function (r, i) { if (str_(r[0])) { at[str_(r[0])] = { row: i + 2, id: str_(r[2]), hash: str_(r[6]), err: str_(r[8]), t: r[7] }; if (str_(r[2])) taken[str_(r[2])] = 1; } });
  var now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), origin = gwpqOrigin_(), plan = {}, sent = 0, err = [], GS = {}, left = 0;
  var gwpSamples = function (gid) { if (!GS[gid]) { try { GS[gid] = gwpqGet_('/api/v1/samples?project_id=' + encodeURIComponent(gid)); } catch (e) { GS[gid] = []; } } return GS[gid]; };
  P.list.forEach(function (o) {
    var h = gwpoHash_(JSON.stringify(o.body)), old = at[o.key];
    if (old && old.hash === h && !(old.err && gwpsRetryDue_(old.t))) return;      // f563: 거절된 건은 6시간마다 다시
    if (apply && deadline && Date.now() > deadline) { left++; return; }      // 시간이 다 되면 다음 1분 작업에서 이어서
    var id = old && old.id ? old.id : '', method = o.method, path = o.path, body = JSON.parse(JSON.stringify(o.body));
    if (o.kind === '샘플') {
      var cur = null;
      if (!id) cur = gwpSamples(o.gwp).filter(function (x) { return !taken[x.id] && new RegExp('실행판 ' + o.find + '(\\b|$)').test(str_(x.purchasing_note)); })[0] || null;
      else cur = gwpSamples(o.gwp).filter(function (x) { return x.id === id; })[0] || null;
      if (cur) { id = cur.id; if (GWPS_REVIEWER_ST[str_(cur.status)] && body.status === '검토 중') delete body.status; }
      if (id) { method = 'patch'; path = '/api/v1/samples/' + encodeURIComponent(id); }
    }
    (plan[o.kind] = plan[o.kind] || []).push((o.kind === '샘플' ? (id ? '고침 ' : '새로 ') : '') + o.name);
    if (!apply) return;
    var res = gwpSendComp_(origin + path, method, body);      // f589: 구성품 ID 같이(모르는 칸이면 빼고 다시)
    var code = res.getResponseCode(), ok = code >= 200 && code < 300, txt = String(res.getContentText() || '');
    if (ok && !id && o.kind === '샘플') { try { var j = JSON.parse(txt); id = str_((j.data && (j.data.id || (j.data[0] && j.data[0].id))) || j.id); } catch (eJ) { id = ''; } }
    if (id) taken[id] = 1;
    var hard = !ok && code >= 400 && code < 500 && code !== 429 && !(typeof gwpDownNote_ === 'function' && gwpDownNote_(code, txt));      // f614(mc): 402(GWP 사이트 꺼짐)는 내용 오류가 아니다 — 다시 켜지면 보낸다 · f264: 내용이 틀린 오류(GWP 에 프로젝트 없음 등)는 같은 내용이면 다시 안 보낸다 — 실행판에서 바뀌면 다시
    var line = [o.key, o.kind, id, o.gwp, o.pk, o.name, ok || hard ? h : (old ? old.hash : ''), now, ok ? '' : code + ' ' + txt.slice(0, 1500)];
    if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else { sh.appendRow(line); at[o.key] = { row: sh.getLastRow(), id: id, hash: line[6] }; }
    if (ok) sent++; else err.push(o.kind + ' ' + o.name + ' — ' + line[8]);
  });
  var cnt = {}; Object.keys(plan).forEach(function (k) { cnt[k] = plan[k].length; });
  return apply ? { 보냄: sent, 남음: left, 오류: err.slice(0, 15), 못보냄: P.skip.slice(0, 30) } : { 보낼것_수: cnt, 보낼것: plan, 못보냄: P.skip.slice(0, 40) };
}

/* ---------------- 받기 ---------------- */
var GWP_STAGE_KO = { request: '개발 요청', sourcing: '소싱·샘플', sample_review: '샘플 확인', comparing: '견적 비교', dev_check: '개발 점검', selection: '부자재 확정', design: '디자인 확정', ordering: '발주', production: '생산', received: '입고 완료', closed: '종료' };
/** GWP → 실행판(요청부서 검토 · 반려 · 단계 · 디자인 · 포장) — apply 없으면 미리보기 */
function gwpInSync_(apply, deadline) {
  if (!gwpHasKey_()) return { 건너뜀: 'GWP 키 없음' };
  var L = gwpsLinks_(), byG = {}; Object.keys(L).forEach(function (pk) { byG[L[pk].gwp] = pk; });
  if (!Object.keys(byG).length) return { 건너뜀: '연결된 프로젝트 없음' };
  var sh = gwpsTab_(RB_GWPIN_TAB, RB_GWPIN_HEAD), n = sh.getLastRow() - 1, at = {};
  if (n > 0) sh.getRange(2, 1, n, RB_GWPIN_HEAD.length).getValues().forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { row: i + 2, upd: str_(r[4]), rev: str_(r[8]), rej: str_(r[9]) }; });
  var PV = PropertiesService.getScriptProperties(), force = PV.getProperty('rb.gwpInV') !== 'f835';      // f564: 판이 바뀐 첫 바퀴는 전부(요청 정보 받기)
  var PJ = gwpqGet_('/api/v1/projects?limit=500'), now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), notes = [], rows = 0, left = 0;
  // f558: GWP 에서 바꾼 제품명 → 실행판 프로젝트명(목록만 보고 · 가져올 때 적어 둔 GWP 이름과 다를 때만 · 한 실행판 프로젝트에 GWP 둘이 붙은 건은 건너뜀)
  var renamed = [], nmOn = PV.getProperty('rb.gwpName') === 'on';      // 켜기 전엔 미리보기만 _실행판_GWP점검 'NAME' 줄에
  try { renamed = gwpNameSync_(PJ, byG, apply && nmOn); } catch (eNm) { renamed = ['오류 ' + eNm.message]; }
  if (apply && !nmOn && !PV.getProperty('rb.gwpNamePrev')) { PV.setProperty('rb.gwpNamePrev', '1'); try { var shN = ss_().getSheetByName('_실행판_GWP점검') || ss_().insertSheet('_실행판_GWP점검'); shN.getRange(shN.getLastRow() + 1, 1, 1, 3).setValues([['NAME', new Date().toISOString(), JSON.stringify({ 바꿀것: renamed, 예: PJ.slice(0, 3).map(function (p) { return { code: p.code, keys: Object.keys(p).join(','), name: gwpPick_(p, GWP_F.name) }; }) }).slice(0, 45000)]]); } catch (eP) { /* 넘어간다 */ } }
  try { PJ = PJ.slice().sort(function (a, b) { return str_(b.updated_at) < str_(a.updated_at) ? -1 : str_(b.updated_at) > str_(a.updated_at) ? 1 : 0; }); } catch (eSo) { /* 그대로 */ }      // f833: 최근에 바뀐 GWP 프로젝트부터(밀릴 때 새 요청이 먼저 채워지게)
  var REQM = null, reqN = 0;
  // f832: 판이 바뀐 첫 바퀴(force)는 50초씩 나눠 도는데 매번 처음부터 다시 읽어 끝나지 않았다 — 이번 바퀴에 읽은 프로젝트를 적어 두고 건너뛴다
  var FD = {}; if (force) { try { FD = JSON.parse(PV.getProperty('rb.gwpInDone.f835') || '{}') || {}; } catch (eFd) { FD = {}; } }
  var SID = {}; try { var R = gwpsRows_(L); Object.keys(R).forEach(function (pk) { R[pk].forEach(function (x) { SID[x.sid] = x; }); }); } catch (eR) { /* 넘어간다 */ }
  PJ.forEach(function (p) {
    var pk = byG[p.id]; if (!pk) return;
    var old = at[p.id], upd = str_(p.updated_at);
    if (old && old.upd === upd && (!force || FD[p.id])) return;          // GWP 에서 안 바뀐 프로젝트는 상세를 안 부른다(f556: 판이 바뀐 첫 바퀴는 전부 — 단계 진행 메모 다시 받기)
    if (apply && deadline && Date.now() > deadline) { left++; return; }
    var d = {}; try { var r = rbUf_(gwpqOrigin_() + '/api/v1/projects/' + encodeURIComponent(p.id), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true }); if (r.getResponseCode() !== 200) { if (typeof gwpDownSeen_ === 'function') gwpDownSeen_(r); return; } var dj = JSON.parse(r.getContentText() || '{}'); if (!dj || !dj.data) return; d = dj.data; } catch (eD) { return; }      // 2026-11-23: 오류 응답(4xx · 5xx)을 빈 프로젝트로 보고 연동 칸 · 검토 기록을 지우던 것 — 이번 바퀴는 건너뛴다
    if (apply && typeof mcGwpAttPub_ === 'function') { try { gwpCompPut_(p.id, d); mcGwpAttPub_(L, p.id, d); } catch (eMc) { /* 넘어간다 */ } }      // f614(mc): 바뀐 프로젝트 — 구성품 ID 기억 · 화면 첨부 사본을 같은 상세로
    // 요청부서 샘플 검토(실행판 샘플ID 가 메모에 있는 것만)
    var rev = {}; (d.samples || []).forEach(function (s) {
      var m = /실행판 (S[0-9A-Fa-f]+)/.exec(str_(s.purchasing_note)); if (!m || !(s.review_result || s.review_comment || s.revision_requests)) return;
      rev[m[1]] = [str_(s.review_result), str_(s.review_comment), str_(s.revision_requests)].join('|');
    });
    // f556: 단계 진행(advance)에 적은 메모(예: '소싱 부탁드립니다')도 받는다 — 예전엔 반려 · 보완만
    var rej = (d.history || []).filter(function (h) { return h && h.action && h.action !== 'create' && str_(h.reason); }).map(function (h) { return { id: h.id, at: str_(h.created_at).slice(0, 10), act: str_(h.action), why: str_(h.reason).slice(0, 500), who: str_(h.actor_name), to: str_(h.to_stage), from: str_(h.from_stage) }; });
    var oldRev = {}, oldRej = {}; try { oldRev = JSON.parse((old && old.rev) || '{}'); } catch (e1) { oldRev = {}; } try { (JSON.parse((old && old.rej) || '[]') || []).forEach(function (x) { oldRej[x.id] = 1; }); } catch (e2) { oldRej = {}; }
    var add = [];
    Object.keys(rev).forEach(function (sid) { if (oldRev[sid] === rev[sid]) return; var x = SID[sid], p3 = rev[sid].split('|');
      add.push({ nk: 'tl:' + (x ? x.vendor : ''), text: 'GWP 검토 — ' + [p3[0], p3[1], p3[2] ? '수정 요청: ' + p3[2] : ''].filter(String).join(' · ') + (x && x.make ? ' (' + x.make + ')' : ''), ok: !!x }); });
    var stK = function (x) { return GWP_STAGE_KO[x] || x; };
    rej.forEach(function (h) { if (!oldRej[h.id]) add.push({ nk: 'pmemo', text: 'GWP ' + (h.act === 'advance' ? '단계 진행' + (h.from || h.to ? '(' + [stK(h.from), stK(h.to)].filter(String).join(' → ') + ')' : '') : h.act === 'reject' || /반려|reject/i.test(h.act) ? '반려 · 보완 요청' : h.act) + ' — ' + h.why + (h.who ? ' (' + h.who + (h.at ? ' · ' + h.at.slice(5).replace('-', '/') : '') + ')' : ''), ok: true }); });
    add.filter(function (a) { return a.ok; }).forEach(function (a) { notes.push(str_(p.code) + ' ' + a.text); });
    // f564: 요청 정보(요청부서 몫 — 개발 목적 · 일정 · 구성품마다 사양)도 GWP → 실행판. 실행판에서 사람이 고친 칸은 그대로(gwpReqSync_)
    var reqSets = []; try { if (!REQM) REQM = readProgress_('sample').map; reqSets = gwpReqSync_(p, d, REQM['p:' + pk], add.filter(function (a) { return a.ok; }).map(function (a) { return a.text; }), force && old && old.upd === upd); } catch (eRq) { reqSets = []; }
    if (reqSets.length) notes.push(str_(p.code) + ' 요청 정보 ' + reqSets.filter(function (s) { return s.sub.indexOf('_g:') !== 0; }).length + '칸');
    if (!apply) return;
    if (reqSets.length) { var meAs = RB_ME_AS, edOk = RB_EDITOR_OK; RB_ME_AS = 'GWP'; RB_EDITOR_OK = true; try { apiSampleProjInfo(pk, { id: 'p:' + pk, name: '' }, 'req', reqSets); reqN++; } catch (eRs) { notes.push(str_(p.code) + ' 요청 정보 실패 ' + eRs.message); } finally { RB_ME_AS = meAs; RB_EDITOR_OK = edOk; } }
    if (add.length) gwpInNote_(pk, add.filter(function (a) { return a.ok; }));
    var line = [p.id, str_(p.code), pk, GWP_STAGE_KO[str_(p.stage)] || str_(p.stage_label) || str_(p.stage), upd, now, JSON.stringify(d.design || null).slice(0, 45000), JSON.stringify(d.packaging || []).slice(0, 45000), JSON.stringify(rev), JSON.stringify(rej).slice(0, 45000)];
    if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else sh.appendRow(line);
    rows++;
    if (force && apply) FD[p.id] = 1;
  });
  if (force && apply) { try { if (left) PV.setProperty('rb.gwpInDone.f835', JSON.stringify(FD)); else PV.deleteProperty('rb.gwpInDone.f835'); try { PV.deleteProperty('rb.gwpInDone'); } catch (eDd) { /* 없음 */ } } catch (eFs) { /* 넘어간다 */ } }
  if (apply) { try { CacheService.getScriptCache().remove('gwp:in2'); } catch (eC) { /* 넘어간다 */ } if (force && !left) PV.setProperty('rb.gwpInV', 'f835'); }
  return apply ? { 받은프로젝트: rows, 요청정보맞춤: reqN, 남음: left, 진행기록에_남김: notes.length, 이름바꿈: renamed } : { 받을것: notes, 이름바꿀것: renamed, 안내: '단계 · 디자인 · 포장 사양은 GWP 에서 바뀐 프로젝트만 받아 둡니다' };
}
/**
 * f564: GWP 요청 정보 → 실행판 요청 정보(요청부서가 GWP 에 적는 것 — 받기만).
 *  · 칸마다 지난번에 GWP 에서 받은 값을 '_g:칸' 에 적어 둔다. 실행판 값이 비었거나 지난번 받은 값 그대로면 GWP 새 값으로,
 *    실행판에서 사람이 다르게 고쳐 둔 칸은 건드리지 않는다(예전 f531: 연결만 한 프로젝트는 아예 안 받아 GWP 구성품이 하나만 들어왔다).
 *  · 구성품은 GWP 구성품 전부(같은 이름은 재질로 구별) + 실행판에서 더한 구성은 그대로 · 내용 없는 '기본' 은 뺀다.
 *  돌려줌: apiSampleProjInfo 의 sets
 */
function gwpReqSync_(p, d, rec, notes, quiet) {
  var pj = (d && d.project) || {}, comps = Array.isArray(d && d.components) ? d.components : (Array.isArray(pj.components) ? pj.components : []);
  comps = comps.filter(function (c) { return c && !c.deleted_at; }).sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); });
  var src = Object.assign({}, p || {}, pj, (d && typeof d === 'object') ? Object.keys(d).reduce(function (o, k) { if (d[k] == null || typeof d[k] !== 'object') o[k] = d[k]; return o; }, {}) : {});
  if (d && d.request && typeof d.request === 'object') Object.keys(d.request).forEach(function (k) { if (d.request[k] != null && d.request[k] !== '') src[k] = d.request[k]; });      // f831: 요청 사양 · 일정 · 목표 단가 · 샘플 수량(상세 request) — 예전엔 빠져 받지 못했다
  src.components = comps;
  var g = gwpNorm_(src), want = {}, put = function (k, v) { if (str_(v)) want[k] = str_(v).slice(0, 2000); };
  put('dept', g.dept); put('reqBy', g.reqBy); put('reqAt', g.reqAt);
  put('purpose', [g.purpose, g.event ? '행사: ' + g.event : '', g.target ? '대상 고객: ' + g.target : ''].filter(String).join('\n'));
  put('tqty', g.tqty); put('wantPo', g.wantPo); put('wantMass', g.wantMass); put('wantIn', g.wantIn); put('launch', g.launch); put('etc', g.etc);
  put('gspec', g.spec);      // f835
  put('sampleQty', g.sampleQty); put('wantSample', g.sampleWant);      // f565: 샘플 필요 수량 · 샘플 희망일
  var makes = [];
  if (g.parts.length) { var parts = g.parts.slice(); if (g.spec) parts[0] = Object.assign({}, parts[0], { spec: [g.spec, parts[0].spec].filter(String).join('\n') }); makes = gwpPartSets_(g, parts, put); }
  var req = {}; try { req = JSON.parse(((rec && rec.notes) || {})['i:req'] || '{}') || {}; } catch (e) { req = {}; }
  var sets = [], chg = [];
  Object.keys(want).forEach(function (k) {
    var cur = str_(req[k]), last = str_(req['_g:' + k]), v = want[k];
    if (cur === v) { if (last !== v) sets.push({ sub: '_g:' + k, val: v }); return; }
    if (!last && /\ncomponentId: [0-9a-f-]{36}/.test(cur)) cur = '';      // f834: 예전 가져오기가 넣은 'componentId' · 영문 분류 줄 — GWP 값으로 바꾼다
    if (cur === '' || cur === last) { sets.push({ sub: k, val: v }); sets.push({ sub: '_g:' + k, val: v }); chg.push(gwpReqLabel_(k)); }
  });
  Object.keys(req).forEach(function (k0) {      // GWP 에서 지운 칸 — 실행판 값이 지난번 받은 값 그대로일 때만 같이 지운다
    if (k0.indexOf('_g:') !== 0) return; var k = k0.slice(3); if (want[k] != null) return;
    if (str_(req[k]) === str_(req[k0])) { sets.push({ sub: k, val: '' }); chg.push(gwpReqLabel_(k) + ' 지움'); }
    sets.push({ sub: k0, val: '' });
  });
  if (makes.length) {
    var has = function (mk) { return Object.keys(req).some(function (k) { return k.indexOf('_g:') !== 0 && k.slice(-(mk.length + 1)) === '@' + mk && str_(req[k]); }); };
    var cur0 = String(req._makes || '').split(',').map(function (x) { return x.trim(); }).filter(String);
    // f578: 예전에 GWP 에서 받은 구성(이름이 바뀐 것)은 뺀다 — 실행판에서 더한 구성만 남김 · 바뀐 이름의 '안 → 구성'(_mkp) 도 새 이름으로
    var gwpOwned = function (m) { return Object.keys(req).some(function (k) { return k.indexOf('_g:') === 0 && k.slice(-(m.length + 1)) === '@' + m; }); };
    // f579: 예전 이름 구성(같은 이름 구성품이 '이름 · 재질'로 바뀌기 전) · 구성품이 오기 전의 '기본' — 남은 칸을 새 구성으로 옮기고 지운다(안 3 '사양 미입력'으로 남던 것)
    var oldMk = {}; String(req._makes || '').split(',').forEach(function (x) { x = x.trim(); if (x) oldMk[x] = 1; });
    Object.keys(req).forEach(function (k) { if (k.charAt(0) === '_') return; var i = k.indexOf('@'); if (i > 0) oldMk[k.slice(i + 1)] = 1; });
    Object.keys(oldMk).forEach(function (m) {
      if (makes.indexOf(m) > -1) return;
      var tg = m === '기본' ? makes[0] : makes.filter(function (n) { return n.indexOf(m + ' · ') === 0; })[0];
      if (!tg) return;
      Object.keys(req).forEach(function (k) {
        if (k.charAt(0) === '_' || k.slice(-(m.length + 1)) !== '@' + m) return;
        var base = k.slice(0, k.length - m.length - 1), nk = base + '@' + tg, v = str_(req[k]), last = str_(req['_g:' + k]);
        if (v && v !== last) {      // 사람이 적은 값 — 새 구성 칸이 비면 그대로 · 사양 메모는 줄을 더한다(GWP 값과 겹치는 줄 · '분류' · '수량' 줄은 빼고)
          var have = want[nk] != null ? want[nk] : str_(req[nk]);
          if (!have) sets.push({ sub: nk, val: v });
          else if (base === 'spec') { var L0 = have.split('\n'); var add = v.split('\n').filter(function (ln) { ln = ln.trim(); return ln && L0.indexOf(ln) < 0 && !/^(분류|수량) /.test(ln); }); if (add.length) sets.push({ sub: nk, val: L0.concat(add).join('\n') }); }
        }
        sets.push({ sub: k, val: '' }); if (req['_g:' + k] != null) sets.push({ sub: '_g:' + k, val: '' });
      });
      if (str_(req['_mkp:' + m]) && !str_(req['_mkp:' + tg])) sets.push({ sub: '_mkp:' + tg, val: str_(req['_mkp:' + m]) });
      if (req['_mkp:' + m] != null) sets.push({ sub: '_mkp:' + m, val: '' });
      oldMk[m] = 'moved';
    });
    var next = makes.concat(cur0.filter(function (m) { return makes.indexOf(m) < 0 && oldMk[m] !== 'moved' && !gwpOwned(m) && (m !== '기본' || has(m)); }));
    cur0.filter(function (m) { return makes.indexOf(m) < 0 && gwpOwned(m); }).forEach(function (m) {
      var nw = makes.filter(function (n) { return n.indexOf(m + ' · ') === 0 && str_(req['_g:material@' + m]) && want['material@' + n] === str_(req['_g:material@' + m]); })[0];
      if (nw && str_(req['_mkp:' + m]) && !str_(req['_mkp:' + nw])) sets.push({ sub: '_mkp:' + nw, val: str_(req['_mkp:' + m]) });
      if (str_(req['_mkp:' + m])) sets.push({ sub: '_mkp:' + m, val: '' });
    });
    if (next.join(',') !== cur0.join(',')) { sets.push({ sub: '_makes', val: next.join(',') }); makes.filter(function (m) { return cur0.indexOf(m) < 0; }).forEach(function (m) { chg.push('구성 추가 [' + m + ']'); }); }
  }
  // f565: GWP 에서 바뀐 것 표시 — 실행판 화면(목록 · 요청 정보)에 'GWP 변경' · [확인] 누르면 지운다. 확인 전에 또 바뀌면 이어 붙인다
  if (!quiet && (chg.length || (notes && notes.length))) {      // f831: 판이 바뀐 첫 바퀴(빠졌던 칸 채우기)는 'GWP 에서 바뀜' 표시 안 함
    var nw = {}; try { nw = JSON.parse(req._gwpNew || '{}') || {}; } catch (eN) { nw = {}; }
    var uniq = function (a) { var o = []; a.forEach(function (x) { if (x && o.indexOf(x) < 0) o.push(x); }); return o; };
    nw.at = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'); nw.f = uniq((nw.f || []).concat(chg)).slice(-40); nw.n = uniq((nw.n || []).concat(notes || [])).slice(-10).map(function (x) { return String(x).slice(0, 120); });
    var js = JSON.stringify(nw); while (js.length > 1900 && (nw.n.length || nw.f.length)) { if (nw.n.length) nw.n.shift(); else nw.f.shift(); js = JSON.stringify(nw); }
    sets.push({ sub: '_gwpNew', val: js });
  }
  if (!str_(req._gwp) && (g.code || str_(p && p.code))) sets.push({ sub: '_gwp', val: g.code || str_(p.code) });
  return sets;
}
var GWP_REQ_LBL = { gspec: '요청 사양', dept: '요청부서', reqBy: '요청 담당자', reqAt: '요청일', purpose: '제작 목적', tqty: '목표 수량', sampleQty: '샘플 필요 수량', wantSample: '샘플 희망일', qty: '수량', wantPo: '희망 발주일', wantMass: '양산 완료 희망일', wantIn: '희망 납품일', launch: '출시 예정일', etc: '기타 요청사항',
  size: '규격', material: '재질', color: '색상 · 인쇄', pack: '포장 방식', tprice: '목표 단가', spec: '사양 메모' };
function gwpReqLabel_(k) { var i = k.indexOf('@'), b = i > 0 ? k.slice(0, i) : k; return (i > 0 ? '[' + k.slice(i + 1) + '] ' : '') + (GWP_REQ_LBL[b] || b); }
/** 받은 내용을 실행판 진행 기록에(업체 = tl:업체 · 프로젝트 = pmemo) */
function gwpInNote_(pk, add) {
  var id = 'p:' + pk, today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  editProgress_(id, { id: id }, 'sample', function (st) {
    st.notes = st.notes || {};
    add.forEach(function (a) {
      var Lx = []; try { Lx = JSON.parse(st.notes[a.nk] || '[]'); } catch (e) { Lx = []; } if (!Array.isArray(Lx)) Lx = [];
      if (a.nk === 'pmemo') Lx.push({ at: today, t: a.text, who: 'GWP' }); else Lx.push({ at: today, text: a.text, due: '', st: '', who: 'GWP' });
      st.notes[a.nk] = JSON.stringify(Lx);
    });
  });
  try { dailyDirty_(); } catch (e2) { /* 넘어간다 */ } try { dropSampleCache_(); } catch (e3) { /* 넘어간다 */ }
}
/** 실행판 화면용: 그 프로젝트의 GWP 단계 · 디자인 · 포장(받아 둔 것) */
function apiGwpInfo(pk) {
  var M = gwpInAll_();
  var x = M[str_(pk)]; if (!x) return null;
  var J = function (s) { try { return JSON.parse(s || 'null'); } catch (e) { return null; } };
  return { code: x.code, stage: x.stage, at: x.at, design: J(x.design), pack: J(x.pack) };
}
/** f614(mc): GWP 받기 탭 전부 { 프로젝트키: { code, stage, at, design(JSON 글), pack(JSON 글) } } — apiGwpInfo · Supabase 사본(gwp:in)이 같이 쓴다 */
function gwpInAll_() {
  var c = CacheService.getScriptCache(), raw = c.get('gwp:in2'), M = null;
  if (raw) { try { M = JSON.parse(raw); } catch (e) { M = null; } }
  if (!M) {
    M = {}; var sh = ss_().getSheetByName(RB_GWPIN_TAB);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, RB_GWPIN_HEAD.length).getValues().forEach(function (r) { if (str_(r[2])) M[str_(r[2])] = { code: str_(r[1]), stage: str_(r[3]), at: r[5] instanceof Date ? Utilities.formatDate(r[5], tz_(), 'MM.dd HH:mm') : str_(r[5]).replace(/^\d{4}-(\d{2})-(\d{2})/, '$1.$2'), design: str_(r[6]), pack: str_(r[7]) }; });
    try { var s = JSON.stringify(M); if (s.length < 90000) c.put('gwp:in2', s, 600); } catch (e2) { /* 넘어간다 */ }
  }
  return M;
}

/* f617: GWP 서버가 꺼져 있으면(402 DEPLOYMENT_DISABLED · 5xx · 연결 실패) 10분 동안 GWP 를 부르지 않는다
   — 2026-11-30 GWP 배포가 꺼져 1분 작업이 GWP 호출마다 3~5초씩 기다려 한 번에 109초(전체 216초)를 썼고, 그동안 저장 맞추기 · 보고서 미리 계산이 밀렸다 */
// f618: gwpDown_ · gwpDownNote_ · gwpDownMsg_ 는 McPub.js 하나로(f617 과 f614(mc) 가 같은 이름을 따로 만들었다 — 겹치면 하나가 덮음)
function gwpDownMark_(code, body) { return gwpDownNote_(code, body); }
function gwpDownErr_() { return new Error(gwpDownMsg_()); }
/** 한 번 찔러 보기 — 꺼져 있으면 true(10분 쉼 표시) */
function gwpProbeDown_() {
  if (gwpDown_()) return true;
  try {
    var r = rbUf_(gwpBase_() + '/checks?projectCode=__probe', { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
    return gwpDownMark_(r.getResponseCode(), String(r.getContentText() || '').slice(0, 500));
  } catch (e) { return gwpDownMark_(0, e.message); }
}

/* ---------------- 1분 작업에서(켠 뒤 · 5분마다) ---------------- */
function gwpOutTick_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('rb.gwp.out') !== '1' || !gwpHasKey_()) return;
  if (typeof gwpDown_ === 'function' && gwpDown_()) return;      // f614(mc): GWP 사이트 꺼짐(402 등) — 보내면 실패로 적혀 6시간 · 파일은 5번 뒤 영영 멈췄다. 10분 뒤 다시 본다
  var c = CacheService.getScriptCache(); if (c.get('gwp:outT')) return; c.put('gwp:outT', '1', 240);      // 겹쳐 돌지 않게
  if (gwpProbeDown_()) { try { P.setProperty('rb.gwp.last', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm') + ' ' + gwpDownMsg_()); } catch (eD) { /* 넘어간다 */ } return; }
  var dl = Date.now() + 50000, log = {}, more = false;      // 한 번에 50초까지만(1분 작업의 다른 일 · 저장을 막지 않게) — 남으면 다음 1분에 이어서
  try { log.회신 = gwprSync_(true); } catch (e1) { log.회신 = e1.message; }
  try { if (Date.now() < dl) log.발주 = gwpoSync_(true); } catch (e2) { log.발주 = e2.message; }
  try { if (Date.now() < dl) { log.보내기 = gwpsSync_(true, dl); if (log.보내기 && log.보내기.남음) more = true; } else more = true; } catch (e3) { log.보내기 = e3.message; }
  try { if (Date.now() < dl) { log.파일 = gwpfSync_(true, dl); if (log.파일 && log.파일.남음) more = true; } else more = true; } catch (e6) { log.파일 = e6.message; }      // f552: 샘플 사진 · 견적서 → GWP 첨부
  try { if (Date.now() < dl) { log.받기 = gwpInSync_(true, dl); if (log.받기 && log.받기.남음) more = true; } else more = true; } catch (e4) { log.받기 = e4.message; }
  if (more) c.remove('gwp:outT');      // 밀린 게 있으면 다음 1분에 바로 · 다 보냈으면 4분 쉰다(≈ 5분마다)
  if (typeof gwpDown_ === 'function' && gwpDown_()) c.remove('gwp:outT');      // f614(mc): 도중에 꺼짐 — 다시 켜진 뒤 바로 이어서
  try { P.setProperty('rb.gwp.last', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm') + ' ' + JSON.stringify(log).slice(0, 3000)); } catch (e5) { /* 넘어간다 */ }
}
/** ?diag=gwpout — 미리보기(무엇을 보내고 받을지) → 적용 주소: 한 번 보내고 받은 뒤 자동(5분마다)을 켠다 */
function gwpOutDiag_(apply) {
  var o = {};
  if (apply) {      // f263: 한 번에 다 보내면 웹 화면 시간(수 분)을 넘겨 안 열렸다 — 켜기만 하고, 보내기는 1분 작업이 50초씩 나눠서
    var P0 = PropertiesService.getScriptProperties(); P0.setProperty('rb.gwp.out', '1'); CacheService.getScriptCache().remove('gwp:outT');
    return { 자동: '켜짐', 안내: '1분 안에 보내기를 시작합니다. 밀린 것(약 200건)은 1분마다 나눠 보내 3~5분이면 끝납니다. 결과는 ?diag=gwpstat 에서' };
  }
  try { o.회신요청 = gwprSync_(apply); } catch (e1) { o.회신요청 = { 오류: e1.message }; }
  try { o.발주 = gwpoSync_(apply); } catch (e2) { o.발주 = { 오류: e2.message }; }
  try { o.보내기 = gwpsSync_(apply); } catch (e3) { o.보내기 = { 오류: e3.message }; }
  try { o.파일 = gwpfSync_(false); } catch (e6) { o.파일 = { 오류: e6.message }; }
  try { o.받기 = gwpInSync_(apply); } catch (e4) { o.받기 = { 오류: e4.message }; }
  return o;
}

/** ?diag=gwpstat — 자동 연동 상태 · 마지막 결과 · 보낸 기록 오류(읽기만) */
function gwpStat_() {
  var P = PropertiesService.getScriptProperties(), out = { 자동: P.getProperty('rb.gwp.out') === '1' ? '켜짐' : '꺼짐', 마지막: P.getProperty('rb.gwp.last') || '' };
  var sh = ss_().getSheetByName(RB_GWPS_TAB), cnt = {}, err = [];
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, RB_GWPS_HEAD.length).getValues().forEach(function (r) { var k = str_(r[1]); cnt[k] = (cnt[k] || 0) + 1; if (str_(r[8])) err.push(k + ' ' + str_(r[5]) + ' — ' + str_(r[8])); });
  var rr = ss_().getSheetByName('_실행판_GWP회신'); out.회신요청_보낸기록 = rr ? Math.max(0, rr.getLastRow() - 1) : 0;
  out.보낸기록 = cnt; out.오류 = err.slice(0, 30); out.오류_수 = err.length;
  return out;
}


/** f266: GWP 와 연결된 실행판 프로젝트키 목록(화면의 'GWP 회신 대기' 표시용) */
function apiGwpLinked() {
  var c = CacheService.getScriptCache(), v = c.get('gwp:linked'); if (v) { try { return JSON.parse(v); } catch (e) { /* 다시 */ } }
  var L = Object.keys(gwpsLinks_()); try { c.put('gwp:linked', JSON.stringify(L), 600); } catch (e2) { /* 넘어간다 */ }
  return L;
}

/** f558: GWP 제품명 바뀜 → 실행판 프로젝트명. 돌려줌 = ['코드 옛이름 → 새이름', …] */
function gwpNameSync_(PJ, byG, apply) {
  var sh = gwpTab_(), n = sh.getLastRow() - 1, out = []; if (n < 1) return out;
  var V = sh.getRange(2, 1, n, 4).getValues(), cnt = {};
  V.forEach(function (r) { var pk = str_(r[2]).replace(/^'/, ''); if (pk) cnt[pk] = (cnt[pk] || 0) + 1; });
  var at = {}; V.forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { row: i + 2, pk: str_(r[2]).replace(/^'/, ''), name: str_(r[3]) }; });
  PJ.forEach(function (p) {
    var o = at[str_(p.id)]; if (!o || !o.pk || !byG[p.id]) return;
    var nm = str_(gwpPick_(p, GWP_F.name)); if (!nm || nm === o.name) return;
    if (cnt[o.pk] > 1) { out.push(str_(p.code) + ' 건너뜀(실행판 프로젝트 하나에 GWP ' + cnt[o.pk] + '건) ' + o.name + ' → ' + nm); return; }
    out.push(str_(p.code) + ' ' + o.name + ' → ' + nm);
    if (!apply) return;
    RB_EDITOR_OK = true;
    var r = apiSampleRename(o.pk, nm);
    sh.getRange(o.row, 4).setValue(nm);
    try { appendHist_([{ kind: '샘플', item: 'GWP 제품명 바뀜 → 프로젝트명', name: nm, before: o.name, after: nm + ' (' + (r && r.n || 0) + '줄)', where: 'GWP ' + str_(p.code) }], 'h'); } catch (eH) { /* 넘어간다 */ }
  });
  if (apply && out.length) { try { CacheService.getScriptCache().removeAll(['gwp:done', 'gwp:linked']); } catch (eC) { /* 넘어간다 */ } }
  return out;
}
