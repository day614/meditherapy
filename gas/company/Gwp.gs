/* ------------------------------------------------------------------
   GWP(신제품 개발 통합관리 · meditherapy-gwp.vercel.app) 신규 요청 가져오기(2026-10-30 담당자 · 회사용만)
   · 실행판은 GWP 를 읽기만 한다(GWP 데이터는 바꾸지 않음). 구매팀 입력은 실행판에서만.
   · 실행판 웹앱은 회사 계정 로그인이 필요해 GWP 가 밀어 넣을 수 없다 → 실행판이 GWP API 에서 가져온다.
   · [GWP 새 요청 가져오기] → 아직 안 가져온 요청 목록 → 구매 담당이 골라 가져오면 샘플 프로젝트 + 요청서(i:req)가 채워진다.
   · 같은 요청이 두 번 들어오지 않게 GWP 프로젝트 ID 를 _실행판_GWP연동 탭에 남긴다.
   설정(스크립트 속성 — 편집기 [프로젝트 설정] 또는 ?diag=gwpset):
     GWP_API_URL    신규 요청 목록 주소(예: https://meditherapy-gwp.vercel.app/api/requests) — ?since=날짜 를 붙여 부른다
     GWP_API_KEY    서버끼리 쓰는 비밀 키
     GWP_API_HEADER 키를 실을 헤더 이름(없으면 x-api-key · 'Bearer' 면 Authorization: Bearer 키)
     GWP_WEB        GWP 화면 주소(없으면 https://meditherapy-gwp.vercel.app) — 프로젝트 링크용
   API 응답 칸 이름은 아직 정해지지 않아(2026-10-30) 흔한 이름을 여럿 받아 맞춘다(gwpNorm_). 정해지면 GWP_F 만 고치면 된다.
   ------------------------------------------------------------------ */
var RB_GWP_TAB = '_실행판_GWP연동';
var RB_GWP_HEAD = ['GWP ID', 'GWP 코드', '실행판 프로젝트키', '제품명', '브랜드', 'GWP 수정 시각', '가져온 시각', '가져온 사람', '메모'];

/** GWP 칸 → 실행판 칸(2026-11-02 실제 응답 칸 이름을 앞에: gwpId · brandLabel · requestDeptLabel · requestedOn · promotionName · specSummary · desired*Date · statusLabel). 왼쪽 = 실행판 이름, 오른쪽 = GWP 응답에서 찾을 이름들(앞에 있는 것 먼저 · 대소문자 · _ 무시) */
var GWP_F = {
  id: ['gwpId', 'id', 'project_id', 'projectId', 'uuid', 'request_id'],
  // f152: 실행판 기초 데이터로 넣은 프로젝트의 실행판 프로젝트키(projects.external_id) — 오면 [가져오기] 목록에서 그 프로젝트와 바로 연결
  ext: ['externalId', 'external_id', 'external_key', 'externalKey', 'project_external_id', 'projectExternalId', 'sourceId', 'source_id', 'legacyId', 'legacy_id', 'rbKey', 'rb_key'],
  code: ['code', 'project_code', 'projectCode', 'gwp_code', 'no', 'project_no'],
  brand: ['brandLabel', 'brand', 'brand_name', 'brandName', '브랜드'],
  name: ['product_name', 'productName', 'name', 'title', 'project_name', 'projectName', '개발 제품명', '제품명'],
  itemCode: ['item_code', 'itemCode', 'product_code', 'productCode', 'sku', '품목코드'],
  dept: ['requestDeptLabel', 'request_dept', 'requestDept', 'requester_dept', 'department', 'dept', '요청부서'],
  reqBy: ['requester_name', 'requesterName', 'requester', 'request_owner', 'requested_by', 'requestedBy', '요청 담당자'],
  reqAt: ['requestedOn', 'request_date', 'requestDate', 'requested_at', 'requestedAt', 'created_at', 'createdAt', '요청일'],
  purpose: ['purpose', 'dev_purpose', 'development_purpose', '개발 목적', '제작 목적'],
  event: ['promotionName', 'event_name', 'eventName', 'event', '행사명'],
  target: ['target_customer', 'targetCustomer', '대상 고객'],
  spec: ['specSummary', 'commonSpec', 'common_spec', 'commonRequestSpec', 'common_request_spec', 'sourcingSpec', 'sourcing_spec', 'request_spec', 'requestSpec', 'spec', 'specification', '요청 사양'],
  tqty: ['expected_qty', 'expectedQty', 'target_qty', 'targetQty', 'quantity', 'qty', '예상 수량', '목표 수량'],
  tprice: ['targetUnitPrice', 'target_price', 'targetPrice', 'target_unit_price', '목표 단가'],      // f524: GWP 는 targetUnitPrice
  sampleQty: ['sample_qty', 'sampleQty', 'sample_quantity', '샘플 필요 수량'],
  sampleWant: ['desiredSampleDate', 'sample_due_date', 'sample_wish_date', 'sampleWishDate', 'sample_due', 'sample_hope_date', '샘플 희망일'],
  wantPo: ['desiredOrderDate', 'wish_order_date', 'wishOrderDate', 'desired_po_date', 'hope_order_date', 'order_wish_date', '희망 발주일'],
  wantMass: ['desiredMassProductionDate', 'wish_mass_date', 'mass_complete_date', 'desired_mass_date', 'production_wish_date', '양산 완료 희망일'],
  wantIn: ['desiredDeliveryDate', 'wish_delivery_date', 'wishDeliveryDate', 'desired_delivery_date', 'delivery_wish_date', 'hope_delivery_date', '희망 납품일'],
  launch: ['launch_date', 'launchDate', 'release_date', 'releaseDate', '출시 예정일'],
  etc: ['other_requests', 'otherRequests', 'etc', 'notes', 'memo', 'remark', '기타 요청사항'],
  status: ['statusLabel', 'status', 'stage', 'state', '요청 상태', '진행 단계'],
  updatedAt: ['updated_at', 'updatedAt', 'modified_at', '수정 시각'],
  parts: ['components', 'parts', 'items', 'makes', '구성']
};
/** 구성(용기 · 단상자 …)마다의 칸 — 실행판 요청서 '칸@구성'.
 *  f524(담당자: GWP 입력 양식이 바뀜 — 구성품마다 분류 · 이름 · 용량 · 재질 · 형태 · 입구 규격 · 색상·투명도 · 후가공 · 수량 · 목표 단가 · 요청 사양·메모):
 *  실행판 칸은 규격 · 소재 · 색상·인쇄 · 목표 단가 · 사양 메모라 — 용량 · 형태 · 입구 규격은 규격에, 색상·투명도 · 후가공은 색상·인쇄에,
 *  수량 · 요청 사양·메모 · 그 밖에 모르는 칸은 사양 메모에(빠지는 칸 없게) */
var GWP_PART_F = {
  make: ['name', 'componentName', 'component_name', 'title', 'label', 'part', 'make', '구성품명', '이름', '구성'],
  cat: ['comp_type', 'compType', 'category', 'categoryLabel', 'category_label', 'type', 'typeLabel', 'kind', 'group', 'component', '분류', '구분'],
  cap: ['capacity', 'volume', 'size', 'dimension', 'spec_size', '용량', '규격'],
  shape: ['shape', 'form', 'formType', 'form_type', 'type_detail', 'style', '형태'],
  neck: ['neckSize', 'neck_size', 'neck', 'mouthSize', 'mouth_size', 'mouth', 'opening', 'inletSize', 'inlet', '입구 규격', '입구규격'],
  material: ['material', 'materials', '재질', '소재'],
  color: ['colorTransparency', 'color_transparency', 'color', 'transparency', 'opacity', '색상', '색상 · 투명도', '투명도'],
  finish: ['postProcessing', 'post_processing', 'postProcess', 'finishing', 'finish', 'decoration', 'printing', 'print', '후가공', '인쇄'],
  qty: ['qty', 'quantity', 'expectedQty', 'expected_qty', '수량'],
  tprice: ['target_unit_price', 'targetUnitPrice', 'target_price', 'targetPrice', 'price', 'unitPrice', '목표 단가'],
  pack: ['packing', 'pack', 'packaging', '포장 방식'],      // f528: GWP 는 packing
  spec: ['spec_note', 'specNote', 'requestSpec', 'request_spec', 'requestNote', 'request_note', 'requestMemo', 'request_memo', 'spec', 'specification', 'memo', 'note', 'notes', 'description', 'remark', 'requirements', '요청 사양', '구성품 요청 사양', '메모']
};
/** 실행판 칸에 넣지 않는 GWP 구성품 칸(아이디 · 순서 · 시각 등) */
var GWP_COMP_KO = { container: '용기', bottle: '용기', tube: '튜브', jar: '단지', pump: '펌프', cap: '캡 · 마개', closure: '캡 · 마개', dropper: '스포이드', box: '단상자', carton: '단상자', outbox: '아웃박스', label: '라벨', sticker: '스티커', pouch: '파우치', opp: 'OPP', shopping_bag: '쇼핑백', bag: '파우치', device: '디바이스', other: '기타', etc: '기타' };
var GWP_PART_SKIP = /^(id|uuid|gwpid|projectid|project_id|sort|sortorder|sort_order|order|position|index|seq|createdat|created_at|updatedat|updated_at|deletedat|deleted_at|createdby|created_by|updatedby|updated_by|deletedby|deleted_by|componentid|component_id)$/i;      // f834: componentId 도 사양 메모에 안 넣는다

/*
 * GWP API 주소(2026-11-02 Ralf 님 — 실제 배포됨): 기본 주소 + 경로. 도메인을 gwp.meditherapy.co.kr 로 옮기면 스크립트 속성 GWP_BASE 만
 * 'https://gwp.meditherapy.co.kr/api/v1/execution' 로 넣으면 된다(경로 그대로). GWP_API_URL · GWP_REPLY_URL · GWP_ORDER_URL 을 넣으면 그 값이 먼저.
 * 키(GWP_API_KEY)는 GWP 설정 → API 연동 → API 키 발급(소유자 구매팀 · 권한 조회 + 등록·수정). 헤더는 x-api-key(Authorization: Bearer 도 됨)
 */
function gwpBase_() { return (str_(PropertiesService.getScriptProperties().getProperty('GWP_BASE')) || 'https://meditherapy-gwp.vercel.app/api/v1/execution').replace(/\/+$/, ''); }
function gwpHasKey_() { return !!str_(PropertiesService.getScriptProperties().getProperty('GWP_API_KEY')); }
function gwpProps_() {
  var P = PropertiesService.getScriptProperties();
  var url = str_(P.getProperty('GWP_API_URL')) || gwpBase_() + '/requests', key = str_(P.getProperty('GWP_API_KEY'));
  return { url: url, key: key, header: str_(P.getProperty('GWP_API_HEADER')) || 'x-api-key', web: (str_(P.getProperty('GWP_WEB')) || 'https://meditherapy-gwp.vercel.app').replace(/\/+$/, '') };
}
function gwpTab_() {
  var ss = ss_(), sh = ss.getSheetByName(RB_GWP_TAB);
  if (!sh) {
    sh = ss.insertSheet(RB_GWP_TAB);
    sh.getRange(1, 1, 1, RB_GWP_HEAD.length).setValues([RB_GWP_HEAD]).setFontWeight('bold').setBackground('#d9e1f2');
    sh.setFrozenRows(1);
  }
  return sh;
}
/** 가져온 GWP 요청 { GWP ID: { row, code, projKey, at } } */
function gwpDone_() {
  var sh = gwpTab_(), n = sh.getLastRow() - 1, out = {};
  if (n < 1) return out;
  sh.getRange(2, 1, n, RB_GWP_HEAD.length).getValues().forEach(function (r, i) {
    var id = str_(r[0]); if (id) out[id] = { row: i + 2, code: str_(r[1]), projKey: str_(r[2]), at: str_(r[6]) };
  });
  return out;
}

/** 칸 이름 비교용(대소문자 · _ · - · 띄어쓰기 무시) */
function gwpKey_(k) { return String(k == null ? '' : k).toLowerCase().replace(/[\s_\-·.]/g, ''); }
/** 객체 o 에서 이름들 중 처음 찾은 값. 한 단계 안쪽 객체(request · detail …)도 본다 */
function gwpPick_(o, names) {
  if (!o || typeof o !== 'object') return '';
  var idx = {};
  Object.keys(o).forEach(function (k) { idx[gwpKey_(k)] = k; });
  for (var i = 0; i < names.length; i++) {
    var k = idx[gwpKey_(names[i])];
    if (k != null && o[k] != null && o[k] !== '') return o[k];
  }
  var subs = Object.keys(o).filter(function (k) { return o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]); });
  for (var j = 0; j < subs.length; j++) { var v = gwpPick_(o[subs[j]], names); if (v !== '' && v != null) return v; }
  return '';
}
/** 날짜 → 'yyyy-MM-dd'(못 읽으면 글자 그대로) */
function gwpDate_(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = String(v).trim(), m = s.match(/^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  var d = new Date(s); return isNaN(d.getTime()) ? s : Utilities.formatDate(d, tz_(), 'yyyy-MM-dd');
}
function gwpTxt_(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(gwpTxt_).filter(String).join(', ');
  if (typeof v === 'object') return str_(v.name || v.label || v.title || v.value || '');
  return String(v).trim();
}
/** f831: GWP 상세(request.request_dept)는 영문 코드 — 한글 부서명으로(모르는 코드는 비움: 목록의 한글 라벨을 덮지 않게) */
var GWP_DEPT_KO = { product_dev: '상품개발팀', purchasing: '구매팀', design: '디자인팀' };
function gwpDept_(v) { v = str_(v); if (GWP_DEPT_KO[v]) return GWP_DEPT_KO[v]; return /^[a-z_]+$/.test(v) ? '' : v; }
/** GWP 요청 하나 → 실행판에서 쓰는 모양 */
function gwpNorm_(o) {
  var g = function (k) { return gwpPick_(o, GWP_F[k]); };
  var parts = g('parts'), P = [];
  if (Array.isArray(parts)) parts.forEach(function (p) {
    if (!p || typeof p !== 'object') { if (str_(p)) P.push({ make: str_(p) }); return; }
    // f528: GWP 상세(/projects/{id})의 구성품은 attrs 안에 용량 · 재질 · 형태 · 후가공 · 색상 — 겉으로 펴서 같은 규칙으로 읽는다 · 분류 영문 → 한글
    // f540: 목록 API(source request)의 attrs = 전체 항목 · 라벨 — 배열 [{ key, label, value }] · 객체 { 키: 값 | { label, value } } 둘 다 펴서 같은 규칙으로
    if (p.attrs && typeof p.attrs === 'object') {
      var q0 = {}, A0 = p.attrs; Object.keys(p).forEach(function (k) { if (k !== 'attrs') q0[k] = p[k]; });
      var putA = function (k, v) { if (v && typeof v === 'object' && !Array.isArray(v)) { k = str_(v.label || v.name || k); v = v.value != null ? v.value : (v.text != null ? v.text : ''); } if (k && (q0[k] == null || q0[k] === '')) q0[k] = v; };
      if (Array.isArray(A0)) A0.forEach(function (a) { if (a && typeof a === 'object') putA(str_(a.key || a.label || a.name), a); });
      else Object.keys(A0).forEach(function (k) { putA(k, A0[k]); });
      p = q0;
    }
    if (p.comp_type && GWP_COMP_KO[String(p.comp_type).toLowerCase()]) { p = Object.assign({}, p); p.comp_type = GWP_COMP_KO[String(p.comp_type).toLowerCase()]; }
    var x = {}, used = {};
    Object.keys(GWP_PART_F).forEach(function (f) {
      var idx = {}; Object.keys(p).forEach(function (k) { idx[gwpKey_(k)] = k; });
      for (var i = 0; i < GWP_PART_F[f].length; i++) { var k = idx[gwpKey_(GWP_PART_F[f][i])]; if (k != null && !used[k] && p[k] != null && p[k] !== '' && !(typeof p[k] === 'object' && !Array.isArray(p[k]) && !p[k].name && !p[k].label)) { var v = gwpTxt_(p[k]); if (v) { x[f] = v; used[k] = 1; break; } } }
    });
    // f524: 실행판 칸으로 묶기 — 규격 = 용량 · 형태 · 입구 규격 / 색상·인쇄 = 색상·투명도 · 후가공 / 사양 메모 = 요청 사양·메모 · 수량 · 모르는 칸
    if (x.cat && GWP_COMP_KO[String(x.cat).toLowerCase()]) x.cat = GWP_COMP_KO[String(x.cat).toLowerCase()];      // f834: 목록 API 분류(container · cap)도 한글로
    var o = { make: x.make || x.cat || '' };
    if (x.cat && x.make && x.make.indexOf(x.cat) < 0) o.make = x.make;      // 이름이 있으면 이름(분류는 사양 메모에)
    var capN = /^(.*?)\s*[(（]([^)）]{12,})[)）]\s*$/.exec(x.cap || '');      // f852: '150mL/200mL (용량 변경 가능성이 있어 …)' — 괄호 설명은 요청 사양·메모로
    if (capN) { x.cap = capN[1]; x.spec = [capN[2], x.spec].filter(Boolean).join('\n'); }
    o.size = [x.cap, x.shape ? '형태 ' + x.shape : '', x.neck ? '입구 ' + x.neck : ''].filter(Boolean).join(' · ');
    if (x.material) o.material = x.material;
    o.color = [x.color, x.finish ? '후가공 ' + x.finish : ''].filter(Boolean).join(' · ');
    if (x.tprice) o.tprice = String(x.tprice).replace(/[^0-9.]/g, '') || x.tprice;
    if (x.pack) o.pack = x.pack;
    var extra = [];
    Object.keys(p).forEach(function (k) {
      if (used[k] || GWP_PART_SKIP.test(k) || /^(source|typelabel|comptype|label)$/i.test(gwpKey_(k)) || p[k] == null || p[k] === '' || (Array.isArray(p[k]) && !p[k].length)) return;
      var v = typeof p[k] === 'object' && !Array.isArray(p[k]) ? JSON.stringify(p[k]).slice(0, 200) : gwpTxt_(p[k]);
      if (v && Object.keys(used).some(function (u) { return gwpTxt_(p[u]) === v; })) return;      // f540: attrs 라벨 칸이 이미 넣은 값과 같으면 두 번 안 쓴다
      if (v) extra.push(k + ': ' + v);
    });
    if (x.cat) o.cat = x.cat;      // f583: 분류(구성) — 가져올 때 업체 미정 줄의 구성
    if (x.qty) o.qty = x.qty;      // f565: 구성품 수량은 실행판 [수량] 칸에(예전엔 사양 메모에 '수량 …')
    o.spec = [x.cat && o.make !== x.cat ? '분류 ' + x.cat : '', x.spec, extra.join(' / ')].filter(Boolean).join('\n');
    Object.keys(o).forEach(function (k) { if (!o[k]) delete o[k]; });
    if (Object.keys(o).length) P.push(o);
  });
  var n = function (v) { var s = String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''); return s === '' || isNaN(Number(s)) ? gwpTxt_(v) : String(Number(s)); };
  return {
    id: gwpTxt_(g('id')), ext: gwpTxt_(g('ext')), code: gwpTxt_(g('code')), brand: gwpTxt_(g('brand')), name: gwpTxt_(g('name')), itemCode: gwpTxt_(g('itemCode')).toUpperCase(),
    dept: gwpDept_(gwpTxt_(g('dept'))), reqBy: gwpTxt_(g('reqBy')), reqAt: gwpDate_(g('reqAt')),
    purpose: gwpTxt_(g('purpose')), event: gwpTxt_(g('event')), target: gwpTxt_(g('target')),
    spec: gwpTxt_(g('spec')), tqty: n(g('tqty')), tprice: n(g('tprice')), sampleQty: n(g('sampleQty')), sampleWant: gwpDate_(g('sampleWant')),
    wantPo: gwpDate_(g('wantPo')), wantMass: gwpDate_(g('wantMass')), wantIn: gwpDate_(g('wantIn')), launch: gwpDate_(g('launch')),
    etc: gwpTxt_(g('etc')), status: gwpTxt_(g('status')), updatedAt: gwpTxt_(g('updatedAt')), parts: P, chk: gwpTxt_(o && (o.sourcingCheck && typeof o.sourcingCheck === 'object' ? (o.sourcingCheck.status || o.sourcingCheck.label) : o.sourcingCheck))
  };
}
/** API 응답 → 요청 배열(배열 그대로 · { data | requests | items | results | projects : [...] }) */
function gwpList_(j) {
  if (Array.isArray(j)) return j;
  if (j && typeof j === 'object') {
    var ks = ['data', 'requests', 'items', 'results', 'projects', 'rows'];
    for (var i = 0; i < ks.length; i++) { var v = j[ks[i]]; if (Array.isArray(v)) return v; if (v && typeof v === 'object' && !Array.isArray(v)) { var w = gwpList_(v); if (w.length) return w; } }
  }
  return [];
}
/** GWP API 부르기 — since = 'yyyy-MM-dd'(없으면 90일 전) */
function gwpFetch_(since) {
  var c = gwpProps_();
  if (!/^https:\/\//.test(c.url)) throw new Error('GWP 주소가 아직 없습니다 — 관리자가 GWP_API_URL(신규 요청 목록 주소)과 GWP_API_KEY 를 넣어야 합니다.');
  if (!c.key) throw new Error('GWP API 키가 아직 없습니다 — GWP 설정 → API 연동 → API 키 발급 뒤, 실행판 스크립트 속성 GWP_API_KEY 에 넣어 주세요.');
  var url = c.url + (c.url.indexOf('?') > -1 ? '&' : '?') + 'since=' + encodeURIComponent(since);
  var h = {};
  if (c.key) { if (/^bearer$/i.test(c.header) || /^authorization$/i.test(c.header)) h.Authorization = 'Bearer ' + c.key; else h[c.header] = c.key; }
  if (typeof gwpDown_ === 'function' && gwpDown_()) throw new Error(gwpDownMsg_());      // f614(mc): 꺼진 동안은 부르지 않는다(10분 뒤 다시)
  var res = rbUf_(url, { method: 'get', headers: h, muteHttpExceptions: true, followRedirects: true });
  var code = res.getResponseCode(), body = String(res.getContentText() || '');
  if (typeof gwpDownNote_ === 'function' && gwpDownNote_(code, body)) throw new Error(gwpDownMsg_());
  if (code === 401 || code === 403) throw new Error('GWP 가 접속 키를 받지 않았습니다(' + code + ') — GWP_API_KEY · GWP_API_HEADER 를 확인해 주세요.');
  if (code < 200 || code >= 300) throw new Error('GWP 응답 오류(' + code + '): ' + body.slice(0, 200));
  var j; try { j = JSON.parse(body); } catch (e) { throw new Error('GWP 응답이 JSON 이 아닙니다: ' + body.slice(0, 120)); }
  return gwpList_(j);
}

/** 화면: 아직 안 가져온 GWP 요청 목록 { list: [정리한 요청…], done: 가져온 수, since } */
function apiGwpPending(since, fresh) {
  requireEditor_();
  var s = gwpDate_(since);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { var d = new Date(); d.setDate(d.getDate() - 90); s = Utilities.formatDate(d, tz_(), 'yyyy-MM-dd'); }
  var list = gwpListCached_(s, !!fresh).filter(function (x) { return x.id && x.name; }), done = gwpDoneCached_();
  var all = list.length;
  list = list.filter(function (x) { return !done[x.id]; });
  // f152: GWP 가 실행판 프로젝트키(external_id)를 돌려주는 건(기초 데이터) → 그 프로젝트와 바로 연결하고 목록에서 뺀다
  var auto = [], linked = 0;
  if (list.some(function (x) { return x.ext; })) {
    try {
      var cfgS = readConfig_(), SR = cacheGet_(rowsCacheKey_('sample', cfgS)) || readSampleRows_(cfgS), keys = {};
      (SR || []).forEach(function (r) { if (r && r.projKey) keys[String(r.projKey).toLowerCase()] = r.projKey; });
      list = list.filter(function (x) { var pk = x.ext ? keys[String(x.ext).replace(/^'/, '').toLowerCase()] : ''; if (pk) { auto.push({ id: x.id, name: x.name, projKey: pk }); return false; } return true; });
      if (auto.length) { var rl = apiGwpLink(auto); linked = (rl.linked || []).length; }
    } catch (eA) { try { console.log('GWP 자동 연결 실패: ' + eA.message); } catch (e2) { /* 넘어간다 */ } }
  }
  list.sort(function (a, b) { return (b.reqAt || '') < (a.reqAt || '') ? -1 : 1; });
  return { list: list, total: all, done: all - list.length - linked, linked: linked, since: s };
}

/**
 * 화면: 고른 GWP 요청을 샘플 프로젝트로. items = [{ id, planAt(샘플 전달예정일 — 실행판 필수), owner }]
 * 서버가 GWP 에서 다시 읽어(화면이 보낸 값은 안 믿는다) 프로젝트 줄 + 요청서(i:req) + GWP 링크를 넣는다. 이미 가져온 건 건너뛴다
 */
/** f528: GWP 상세(/api/v1/projects/{id}) — 새 입력 양식 구성품(목록 API 에는 비어 옴) · 첨부(파일 이름 · 링크) */
function gwpDetail_(gid) {
  var r = rbUf_(gwpqOrigin_() + '/api/v1/projects/' + encodeURIComponent(gid), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { if (typeof gwpDownSeen_ === 'function' && gwpDownSeen_(r)) throw new Error(gwpDownMsg_()); throw new Error('GWP 상세 ' + r.getResponseCode()); }
  var j = JSON.parse(r.getContentText() || '{}'), d = (j && j.data) || j || {}, pj = d.project || {};
  var comps = Array.isArray(d.components) ? d.components : (Array.isArray(pj.components) ? pj.components : []);
  comps = comps.filter(function (c) { return c && !c.deleted_at; }).sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); });
  var att = (Array.isArray(d.attachments) ? d.attachments : []).filter(function (a) { return a && !a.deleted_at; });
  var req = d.request && typeof d.request === 'object' ? d.request : {};      // f831: 요청 사양 · 희망 발주일 · 납품일 · 출시일 · 목표 단가 · 샘플 수량은 상세의 request 에 있다
  return { parts: gwpNorm_({ components: comps }).parts, att: att, g: gwpNorm_(Object.assign({}, pj, req)) };
}
/**
 * f589(담당자: 견적 입력한 게 GWP 견적 비교(구성품별 탭)에 안 넘어감): GWP 견적 · 샘플은 구성품마다 — 보낼 때 component_id 를 붙인다.
 * 실행판 구성품 이름(가져올 때와 같은 이름 규칙 gwpPartSets_) → GWP 구성품 ID. 한 실행 안에서 프로젝트마다 한 번 읽는다.
 * 고르는 차례: 샘플안(= GWP 구성품) → 구성 → 그 프로젝트 구성품이 하나뿐이면 그것 · 못 고르면 없이(예전처럼)
 */
var RB_GWPC = {};
function gwpCompIds_(gid) {
  if (RB_GWPC[gid]) return RB_GWPC[gid];
  // f614(mc): 예전엔 보내기(5분마다 · 견적 15분마다)가 돌 때마다 연결된 프로젝트마다 GWP 상세를 다시 불렀다(시간당 수백 번 · gwpOutTick_ 64초).
  //  구성품 ID 는 6시간 기억 — GWP 에서 프로젝트가 바뀌면 받기(gwpInSync_)가 상세를 읽을 때 새로 적는다(gwpCompPut_). 실패(GWP 꺼짐 등)는 기억하지 않는다.
  var c = CacheService.getScriptCache(), ck = 'gwpc:comp:' + gid, hit = null;
  try { hit = JSON.parse(c.get(ck) || 'null'); } catch (eH) { hit = null; }
  if (hit && hit.map && hit.ids) return (RB_GWPC[gid] = hit);
  var out = { map: {}, ids: [] };
  try {
    if (typeof gwpDown_ === 'function' && gwpDown_()) return (RB_GWPC[gid] = out);
    var r = rbUf_(gwpqOrigin_() + '/api/v1/projects/' + encodeURIComponent(gid), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) { if (typeof gwpDownSeen_ === 'function') gwpDownSeen_(r); }
    else { var j = JSON.parse(r.getContentText() || '{}'), d = (j && j.data) || j || {}; out = gwpCompPut_(gid, d); }
  } catch (e) { out = { map: {}, ids: [] }; }
  return (RB_GWPC[gid] = out);
}
/** f614(mc): GWP 상세(d)에서 구성품 이름 → ID (예전 gwpCompIds_ 안의 규칙 그대로) · 6시간 기억 */
function gwpCompPut_(gid, d) {
  var M = {}, ids = [];
  try {
    var pj = (d && d.project) || {};
    var comps = (Array.isArray(d.components) ? d.components : (Array.isArray(pj.components) ? pj.components : [])).filter(function (c) { return c && !c.deleted_at && c.id; }).sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0); });
    ids = comps.map(function (c) { return c.id; });
    var parts = comps.map(function (c) { return (gwpNorm_({ components: [c] }).parts || [])[0] || { make: str_(c.name) }; });
    var names = parts.length ? gwpPartSets_({}, parts, function () { }) : [];
    names.forEach(function (n, i) { M[n] = ids[i]; });
    comps.forEach(function (c) { var nm = str_(c.name); if (nm && !M[nm]) M[nm] = c.id; });
  } catch (e) { return { map: {}, ids: [] }; }
  var out = { map: M, ids: ids };
  try { var s = JSON.stringify(out); if (s.length < 90000) CacheService.getScriptCache().put('gwpc:comp:' + gid, s, 21600); } catch (eC) { /* 넘어간다 */ }
  RB_GWPC[gid] = out;
  return out;
}
function gwpCompOf_(gid, opt, make) {
  var C = gwpCompIds_(gid), L = [str_(opt), str_(make)].filter(String);
  for (var i = 0; i < L.length; i++) { if (C.map[L[i]]) return C.map[L[i]]; var hit = Object.keys(C.map).filter(function (n) { return n.indexOf(L[i]) === 0 || L[i].indexOf(n) === 0; }); if (hit.length === 1) return C.map[hit[0]]; }
  return C.ids.length === 1 ? C.ids[0] : null;
}
/** 보내기 — component_id 를 GWP 가 모르는 칸이라고 거절하면(400 · 422) 빼고 한 번 더 */
function gwpSendComp_(url, method, body) {
  var res = rbUf_(url, { method: method, headers: gwprHeaders_(), payload: JSON.stringify(body), muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (body && body.component_id && (code === 400 || code === 422) && /component/i.test(String(res.getContentText() || ''))) {
    var b2 = JSON.parse(JSON.stringify(body)); delete b2.component_id;
    try { PropertiesService.getScriptProperties().setProperty('rb.gwpCompErr', new Date().toISOString() + ' ' + String(res.getContentText() || '').slice(0, 200)); } catch (eP) { /* 넘어간다 */ }
    res = rbUf_(url, { method: method, headers: gwprHeaders_(), payload: JSON.stringify(b2), muteHttpExceptions: true });
  }
  return res;
}
/** f528: 요청서에 넣을 구성 칸들(가져오기 · 다시 채우기 같은 규칙) */
function gwpPartSets_(g, parts, put) {
  var makes = [];
  if (parts.length && g.tprice && !parts.some(function (p) { return str_(p.tprice); })) parts[0].tprice = g.tprice;
  // f578(담당자: 이름이 같은 구성품은 첫 것도 재질로 — '… · 에그쉘' / '… · 스타드림 페러도트')
  var nmN = {}; parts.forEach(function (p, i) { var b = (str_(p.make) || (i ? '구성' + (i + 1) : '기본')).replace(/,/g, ' '); nmN[b] = (nmN[b] || 0) + 1; });
  parts.forEach(function (p, i) {
    var mk = (str_(p.make) || (i ? '구성' + (i + 1) : '기본')).replace(/,/g, ' ');
    if (nmN[mk] > 1 && str_(p.material) && makes.indexOf(mk + ' · ' + str_(p.material).replace(/,/g, ' ')) < 0) mk = mk + ' · ' + str_(p.material).replace(/,/g, ' ');
    if (makes.indexOf(mk) > -1) mk = mk + (str_(p.material) && makes.indexOf(mk + ' · ' + str_(p.material).replace(/,/g, ' ')) < 0 ? ' · ' + str_(p.material).replace(/,/g, ' ') : ' (' + (i + 1) + ')');      // f564: 같은 이름 구성품은 재질로 구별
    makes.push(mk);
    ['spec', 'tprice', 'size', 'material', 'color', 'qty', 'pack'].forEach(function (f) { put(f + '@' + mk, p[f]); });
  });
  return makes;
}
/** f852(담당자: 요청 사항에 안이 두 가지면 각 안의 요청 사항으로 들어가야지): GWP 요청 사양 '1. … 2. …' 를 항목으로 나눠
 *  구성품(안) 이름과 맞는 항목은 그 안의 요청 사양·메모로 · 어느 안과도 안 맞는 항목만 공통(요청 사양 맨 위)에 남긴다.
 *  돌려줌 { by: [안마다 항목 글], common: 남은 글, hit: 나눈 항목 수 } */
function gwpSplitSpec_(spec, parts) {
  var txt = str_(spec), out = { by: parts.map(function () { return ''; }), common: txt, hit: 0 };
  if (!txt || parts.length < 2) return out;
  var items = [], cur = null;
  txt.split(/\r?\n/).forEach(function (ln) {
    var m = /^\s*(?:\d+|[①-⑩]|[가-하])\s*[.)．]\s*(.*)$/.exec(ln);
    if (m) { cur = { t: m[1].trim() }; items.push(cur); }
    else if (cur && str_(ln)) cur.t += '\n' + ln.trim();
    else if (str_(ln)) { cur = null; items.push({ t: ln.trim(), loose: 1 }); }
  });
  if (items.filter(function (x) { return !x.loose; }).length < 1) return out;
  var tk = parts.map(function (p) { return str_(p.make).replace(/\(.*?\)/g, ' ').split(/[\s·,/]+/).filter(String); });
  var cnt = {}; tk.forEach(function (L) { L.forEach(function (w) { cnt[w] = (cnt[w] || 0) + 1; }); });
  var key = tk.map(function (L) { var o = L.filter(function (w) { return cnt[w] < parts.length; }); return { ws: o.filter(function (w) { return w.length > 1; }), whole: o.join('') }; });
  var com = [];
  items.forEach(function (x) {
    if (x.loose) { com.push(x.t); return; }      // 번호 없는 줄은 공통
    var flat = x.t.replace(/\s+/g, ''), sc = key.map(function (k) { var n = 0; if (k.whole && flat.indexOf(k.whole) > -1) n += 2; k.ws.forEach(function (w) { if (x.t.indexOf(w) > -1) n++; }); return n; });
    var best = Math.max.apply(null, sc), who = sc.filter(function (v) { return v === best; }).length;
    if (best > 0 && who === 1) { var i = sc.indexOf(best); out.by[i] = [out.by[i], x.t].filter(String).join('\n'); out.hit++; }
    else com.push(x.t);
  });
  if (!out.hit) return out;
  out.common = com.join('\n');
  return out;
}
/** f852: 이미 가져온 GWP 프로젝트 — 첫 안 요청 사양에 통째로 붙었던 공통 요청 사양을 안마다 나눠 다시 넣는다(사람이 고친 칸은 그대로) */
function gwpResplit_(apply, only) {
  var R = readProgress_('sample').map, res = [];
  Object.keys(R).forEach(function (id) {
    if (!/^p:/.test(id) || (only && id !== 'p:' + only)) return;
    var req; try { req = JSON.parse(((R[id] && R[id].notes) || {})['i:req'] || '{}') || {}; } catch (e) { return; }
    var gs = str_(req.gspec), mk = String(req._makes || '').split(',').map(function (x) { return x.trim(); }).filter(String);
    if (!gs || mk.length < 2) return;
    var sp = mk.map(function (m) { return { make: m }; }), S = gwpSplitSpec_(gs, sp);
    if (!S.hit) return;
    var first = str_(req['spec@' + mk[0]]), sets = [];
    var rest0 = first.indexOf(gs) === 0 ? first.slice(gs.length).replace(/^\s+/, '') : first;
    mk.forEach(function (m, i) {
      var curS = i === 0 ? rest0 : str_(req['spec@' + m]);
      if (S.by[i] && curS.indexOf(S.by[i]) < 0) sets.push({ sub: 'spec@' + m, val: [S.by[i], curS].filter(String).join('\n') });
      else if (i === 0 && rest0 !== first) sets.push({ sub: 'spec@' + m, val: rest0 });
    });
    if (S.common !== gs) sets.push({ sub: 'gspec', val: S.common });
    if (!sets.length) return;
    res.push({ id: id, name: (R[id] && R[id].name) || '', sets: sets });
    if (apply) apiSampleProjInfo(id.slice(2), { id: id, name: (R[id] && R[id].name) || '' }, 'req', sets);
  });
  return { apply: !!apply, n: res.length, list: res };
}
/** f528: 첨부 이름 줄 — GWP API 가 파일 주소를 주지 않아(link_url 비어 있음) 이름만 · GWP 화면에서 본다 */
function gwpAttNote_(att, web, gid) {
  var L = (att || []).map(function (a) { return str_(a.file_name || a.name) + (a.link_url ? ' ' + a.link_url : ''); }).filter(String);
  return L.length ? 'GWP 첨부 ' + L.length + '개(이미지 · 자료 — GWP 프로젝트 화면에서 보기 ' + web + '/projects/' + gid + '): ' + L.join(', ') : '';
}
/** f528: 이미 가져온 GWP 프로젝트 요청서에 구성품 · 첨부 이름을 다시 채운다(구성이 '기본' 하나뿐인 것만 · 사람이 고친 칸은 그대로) */
function gwpRefill_(gid, pk, name) {
  var dt = gwpDetail_(gid); if (!dt.parts.length && !dt.att.length) return 0;
  var g = gwpListCached_(gwpDefSince_(90), false).filter(function (x) { return x.id === gid; })[0] || { tprice: '', spec: '' };
  var rec = readProgress_('sample').map['p:' + str_(pk)], req = {};
  try { req = JSON.parse(((rec && rec.notes) || {})['i:req'] || '{}') || {}; } catch (e) { req = {}; }
  var cur = String(req._makes || '').split(',').map(function (x) { return x.trim(); }).filter(String);
  if (cur.length > 1 || (cur.length === 1 && cur[0] !== '기본')) return 0;
  var sets = [], put = function (k, v) { if (str_(v) && !str_(req[k])) sets.push({ sub: k, val: str_(v) }); };
  var parts = dt.parts.slice();
  if (parts.length && g.spec) { var S1 = gwpSplitSpec_(g.spec, parts); if (S1.hit) parts = parts.map(function (p, i) { return S1.by[i] ? Object.assign({}, p, { spec: [S1.by[i], p.spec].filter(String).join('\n') }) : p; }); else if (parts.length === 1) parts[0] = Object.assign({}, parts[0], { spec: [g.spec, parts[0].spec].filter(String).join('\n') }); }      // f852
  var makes = parts.length ? gwpPartSets_(g, parts, put) : [];
  if (makes.length) {
    sets.push({ sub: '_makes', val: makes.join(',') });
    ['spec', 'tprice'].forEach(function (f) { var v = str_(req[f + '@기본']); if (v && (v === str_(g.spec) || v === str_(g.tprice))) sets.push({ sub: f + '@기본', val: '' }); });      // 가져올 때 '기본'에 넣었던 GWP 값은 비운다(구성으로 옮김)
  }
  var an = gwpAttNote_(dt.att, gwpProps_().web, gid);
  if (an && String(req.etc || '').indexOf('GWP 첨부') < 0) sets.push({ sub: 'etc', val: [str_(req.etc), an].filter(String).join('\n') });
  if (!sets.length) return 0;
  apiSampleProjInfo(pk, { id: 'p:' + pk, name: name || '' }, 'req', sets);
  return sets.length;
}
/** f533(담당자: GWP 이미지는 GWP 화면 요청 탭에서 보인다 — 그 링크를 걸어 두면): 프로젝트 링크에 'GWP 요청서(이미지)' = {web}/projects/{id}?tab=request (GWP 로그인 필요) */
function gwpReqLink_(gid, pk) {
  var u = gwpProps_().web + '/projects/' + encodeURIComponent(gid) + '?tab=request', id = 'p:' + str_(pk).replace(/^'/, '');
  var rec = readProgress_('sample').map[id], cur = [];
  try { cur = JSON.parse(((rec && rec.notes) || {}).plinks || '[]') || []; } catch (e) { cur = []; }
  if (cur.indexOf(u) > -1) return 0;
  editProgress_(id, { id: id }, 'sample', function (st) {
    st.notes = st.notes || {};
    var c2 = [], nm = {};
    try { c2 = JSON.parse(st.notes.plinks || '[]') || []; } catch (e3) { c2 = []; }
    try { nm = JSON.parse(st.notes.plinkn || '{}') || {}; } catch (e4) { nm = {}; }
    if (c2.indexOf(u) < 0) c2.unshift(u);
    nm[u] = 'GWP 요청서(이미지)';
    st.notes.plinks = JSON.stringify(c2); st.notes.plinkn = JSON.stringify(nm);
  });
  try { dropSampleCache_(); } catch (e6) { /* 넘어간다 */ }
  return 1;
}


function apiGwpImport(items, since) {
  requireEditor_();
  items = (items || []).filter(function (x) { return x && str_(x.id); });
  if (!items.length) throw new Error('가져올 요청을 골라 주세요.');
  var s = gwpDate_(since); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { var d0 = new Date(); d0.setDate(d0.getDate() - 365); s = Utilities.formatDate(d0, tz_(), 'yyyy-MM-dd'); }
  var T = rbTimer_();         // 단계별 시간(f81 — 가져오기가 몇 분 걸렸다): 3초 넘으면 _실행판_속도에 남는다
  // f124: [가져오기] 목록을 띄울 때 받은 GWP 목록(서버 캐시 · 5분)을 먼저 쓴다 — 고른 건이 다 있으면 GWP 를 다시 부르지 않는다
  var by = {}, s90 = gwpDefSince_(90);
  gwpListCached_(s90, false).forEach(function (x) { if (x.id) by[x.id] = x; });
  if (items.some(function (it) { return !by[str_(it.id)]; })) gwpListCached_(s, true).forEach(function (x) { if (x.id) by[x.id] = x; });
  T.mark('GWP읽기');
  var done = gwpDone_(), c = gwpProps_(), who = me_().split('@')[0], out = [], skip = [], fail = [];
  items.forEach(function (it) {
    var g = by[str_(it.id)];
    if (!g) { fail.push(str_(it.id) + ': GWP 에서 찾지 못함'); return; }
    if (done[g.id]) { skip.push(g.name + ' (이미 ' + (done[g.id].at || '') + ' 가져옴)'); return; }
    var planAt = gwpDate_(it.planAt) || g.sampleWant;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(planAt)) { fail.push(g.name + ': 샘플 전달예정일이 없습니다'); return; }
    // 2026-11-23: 같은 요청을 두 사람이(또는 다시 눌러) 동시에 가져오면 샘플 프로젝트가 둘 생겼다 —
    //   짧은 잠금 안에서 '가져오는 중' 표시(10분)와 연동 탭을 다시 보고 잡는다. 아래 만들기는 각자 잠금을 쓰므로 바깥 잠금을 쥔 채 돌리지 않는다.
    var impC = CacheService.getScriptCache(), impK = 'gwpimp:' + g.id, impBusy = false, lkI = pdLock_();
    try {
      waitLock_(lkI, 20000);
      try {
        if (impC.get(impK) || gwpDone_()[g.id]) impBusy = true;
        else impC.put(impK, '1', 600);
      } finally { lkI.releaseLock(); }
    } catch (eI) { fail.push(g.name + ': 저장이 몰려 잠시 뒤 다시 해 주세요'); return; }
    if (impBusy) { skip.push(g.name + ' (이미 가져왔거나 다른 사람이 가져오는 중)'); return; }
    try {
      var link = c.web + '/projects/' + encodeURIComponent(g.id);
      // f583(담당자: 개발 요청에 사양(구성품)이 여럿이면 가져올 때부터 구성품마다 '업체 미정' 줄): 구성 = GWP 분류(없으면 기타) · 샘플안 = 구성품
      var dt0 = null; try { dt0 = gwpDetail_(g.id); } catch (eD0) { dt0 = null; }
      // f831(담당자: GWP 에 요청 사양을 가득 썼는데 실행판엔 하나도 없음): 목록 API 에 빠진 칸은 상세(request)에서 채운다
      if (dt0 && dt0.g) Object.keys(dt0.g).forEach(function (k) { if (k === 'parts' || k === 'id' || k === 'name') return; if (!str_(g[k]) && str_(dt0.g[k])) g[k] = dt0.g[k]; });
      var gp0 = g.parts.length ? g.parts : (dt0 && dt0.parts.length ? dt0.parts : []);
      var mk0 = gp0.length ? gwpPartSets_(g, gp0.map(function (p) { return Object.assign({}, p); }), function () { }) : [];
      var catOf = function (p) { var c = str_(p && p.cat); return c && !/^[a-z_]+$/i.test(c) ? c : '기타'; };
      var r = apiSampleNew({ name: g.name, code: g.itemCode, brand: g.brand, owner: str_(it.owner), reqAt: g.reqAt, planAt: planAt,
        qty: g.sampleQty, note: 'GWP ' + (g.code || g.id) + ' 신규 요청', link: link,
        make: mk0.length > 1 ? catOf(gp0[0]) : undefined, opt: mk0.length > 1 ? mk0[0].slice(0, 40) : undefined, rnd: mk0.length > 1 ? 1 : undefined });
      if (mk0.length > 1) {
        for (var mi = 1; mi < mk0.length; mi++) {
          try { apiSampleAdd(r.row, 0, { projKey: r.projKey, vendor: '', make: catOf(gp0[mi]), opt: mk0[mi].slice(0, 40), rnd: 1, planAt: planAt, reqAt: g.reqAt, qty: g.sampleQty, owner: str_(it.owner), meta: { id: 'p:' + r.projKey, name: g.name } }); }
          catch (eAd) { fail.push(g.name + ' 구성품 ' + mk0[mi] + ' 줄: ' + str_(eAd && eAd.message || eAd)); }
        }
      }
      T.mark('프로젝트만들기');
      var meta = { id: r.id, name: g.name, brand: brandFix_(g.brand), code: g.itemCode, owner: str_(it.owner) };
      var sets = [], put = function (k, v) { if (str_(v)) sets.push({ sub: k, val: str_(v) }); };
      put('dept', g.dept); put('reqBy', g.reqBy); put('reqAt', g.reqAt);
      put('purpose', [g.purpose, g.event ? '행사: ' + g.event : '', g.target ? '대상 고객: ' + g.target : ''].filter(String).join('\n'));
      put('gspec', g.spec);      // f835: 요청 사양 전문(요청 정보 맨 위)
      put('tqty', g.tqty); put('wantPo', g.wantPo); put('wantMass', g.wantMass); put('wantIn', g.wantIn); put('launch', g.launch);
      put('etc', g.etc);
      // f528: 새 입력 양식 구성품은 목록 API 에 비어 온다 — 상세(/projects/{id})에서 받는다 · 첨부(이미지 · 자료)는 이름을 기타 요청사항에
      var dt = dt0;
      var gp = g.parts.length ? g.parts : (dt && dt.parts.length ? dt.parts : []);
      var parts = gp.length ? gp.slice() : [{ make: '기본', spec: g.spec, tprice: g.tprice }];
      if (gp.length && g.spec) {      // f852: 요청 사양 '1. … 2. …' 중 안 이름과 맞는 항목은 그 안에 · 나머지만 공통(요청 사양) — 예전엔 통째로 첫 구성에
        var S0 = gwpSplitSpec_(g.spec, parts);
        if (S0.hit) { parts = parts.map(function (p, i) { return S0.by[i] ? Object.assign({}, p, { spec: [S0.by[i], p.spec].filter(String).join('\n') }) : p; }); sets = sets.filter(function (x) { return x.sub !== 'gspec'; }); put('gspec', S0.common); }
        else if (gp.length === 1) parts[0] = Object.assign({}, parts[0], { spec: [g.spec, parts[0].spec].filter(String).join('\n') });
      }
      var makes = gp.length ? gwpPartSets_(g, parts, put) : (function () { put('spec@기본', g.spec); put('tprice@기본', g.tprice); return ['기본']; })();
      // f535: 첨부 이름 줄은 넣지 않는다(GWP 링크는 프로젝트 [GWP] 단추에 이미 있다)
      put('_makes', makes.join(','));
      if (makes.length > 1) makes.forEach(function (m, mi) { put('_mkp:' + m, catOf(parts[mi])); });      // f583: 안 → 구성
      put('_gwp', g.code || g.id);
      put('_gwpChk', 'new');      // f829: 구매 담당자가 [확인]을 누를 때까지 NEW
      apiSampleProjInfo(r.projKey, meta, 'req', sets);
      T.mark('요청서');
      try { gwpAttSync_(g.id, r.projKey, true); } catch (eAt) { /* 10분 작업이 다시 */ }
      // f377: GWP 첨부 링크(샘플 이미지 · 요청 자료)도 프로젝트 링크로
      T.mark('첨부링크');
      gwpTab_().appendRow([g.id, g.code, r.projKey, g.name, g.brand, g.updatedAt, Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), who, g.status]);
      try { appendHist_([{ kind: '샘플', item: 'GWP 신규 요청 가져옴', name: g.name, after: (g.code || g.id) + ' → 프로젝트 ' + r.projKey, where: RB_GWP_TAB }], 'h'); } catch (eH) { /* 넘어간다 */ }
      done[g.id] = { at: 'now' };
      out.push({ id: g.id, code: g.code, name: g.name, projKey: r.projKey });
    } catch (e) { fail.push(g.name + ': ' + str_(e && e.message || e)); try { impC.remove(impK); } catch (eRm) { /* 10분 뒤 저절로 */ } }
  });
  try { dropSampleCache_(); } catch (eC) { /* 넘어간다 */ }
  try { CacheService.getScriptCache().removeAll(['gwp:done', 'gwp:linked']); } catch (eD) { /* 넘어간다 */ }      // 2026-11-25: 연결 목록(apiGwpLinked · 10분)도 — 방금 가져온 프로젝트 사진이 안 보였다
  T.mark('기록');
  return { imported: out, skipped: skip, failed: fail, timing: T.done() };
}

/**
 * f151 화면: GWP 요청을 새로 만들지 않고 실행판에 이미 있는 샘플 프로젝트에 연결만 한다(GWP 초기 세팅 때 실행판 기존 건이 GWP 에 올라가 '새 요청'으로 보이던 것).
 * pairs = [{ id: GWP ID, projKey: 실행판 프로젝트키 | '' }] — projKey 가 비면 연결 없이 '이미 있음'으로 숨긴다. 연결한 건은 회신 대기 주고받기도 된다.
 */
function apiGwpLink(pairs) {
  requireEditor_();
  pairs = (pairs || []).filter(function (x) { return x && str_(x.id); });
  if (!pairs.length) throw new Error('연결할 요청을 골라 주세요.');
  var by = {};
  gwpListCached_(gwpDefSince_(90), false).forEach(function (x) { if (x.id) by[x.id] = x; });
  if (pairs.some(function (p) { return !by[str_(p.id)]; })) gwpListCached_(gwpDefSince_(365), true).forEach(function (x) { if (x.id) by[x.id] = x; });
  var lock = pdLock_(); waitLock_(lock);
  var out = [], skip = [], who = me_().split('@')[0], now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm');
  try {
    var done = gwpDone_(), rows = [];
    pairs.forEach(function (p) {
      var g = by[str_(p.id)] || { id: str_(p.id), code: '', name: str_(p.name), brand: '', updatedAt: '' };
      if (done[g.id]) { skip.push(g.name || g.id); return; }
      var pk = str_(p.projKey).replace(/^'/, '');
      rows.push([g.id, g.code, pk ? asText_(pk) : '', g.name, g.brand, g.updatedAt, now, who, pk ? '기존 프로젝트에 연결' : '실행판에 이미 있음 — 숨김']);
      done[g.id] = { at: now };
      out.push({ id: g.id, name: g.name, projKey: pk });
    });
    if (rows.length) { var sh = gwpTab_(); sh.getRange(sh.getLastRow() + 1, 1, rows.length, RB_GWP_HEAD.length).setValues(rows); }
  } finally { lock.releaseLock(); }
  try { CacheService.getScriptCache().removeAll(['gwp:done', 'gwp:linked']); } catch (eD) { /* 넘어간다 */ }      // 2026-11-25: 연결 목록(apiGwpLinked · 10분)도 — 방금 가져온 프로젝트 사진이 안 보였다
  // f157: 연결한 실행판 프로젝트에 GWP 페이지 링크도 붙인다(가져오기처럼 — 프로젝트 제목 줄 [GWP] 단추)
  var web = gwpProps_().web;
  out.forEach(function (x) { if (!x.projKey) return; try { sampleProjLinksSave_('p:' + x.projKey, { id: 'p:' + x.projKey }, [web + '/projects/' + encodeURIComponent(x.id)], true); x.link = 1; } catch (eL) { /* 다음 1분 작업(gwpLinksEnsure_)이 붙인다 */ } });
  if (out.some(function (x) { return x.projKey; })) { try { dropSampleCache_(); } catch (eC) { /* 넘어간다 */ } }
  if (out.length) { try { appendHist_([{ kind: '샘플', item: 'GWP 요청 기존 프로젝트 연결', after: out.length + '건 · ' + out.map(function (x) { return x.name + (x.projKey ? ' → ' + x.projKey : ' (숨김)'); }).join(', ').slice(0, 400), where: RB_GWP_TAB }], 'h'); } catch (eH) { /* 넘어간다 */ } }
  return { linked: out, skipped: skip };
}

/* ------------------------------------------------------------------
   회신 대기 ↔ GWP(2026-10-30 담당자) — GWP 에서 가져온 프로젝트의 '회신 대기'(요청부서 · 디자인팀 회신 …)를 GWP 로 보내고,
   GWP 에서 그 부서가 회신하면 실행판에 [회신 받음]으로 들어온다. 실행판에서 먼저 [회신 받음]을 누르면 GWP 에도 닫힘으로 보낸다.
   · 보내는 곳(스크립트 속성 GWP_REPLY_URL): POST = 회신 요청 올리기 · 고치기(key 로 덮어씀), GET ?since= = 바뀐 회신 요청 목록
     POST 본문 { key, projectId, projectCode, target, text, dueDate, requestedBy, requestedAt, status: 'open' | 'closed', reply }
     GET 응답  [{ key, status, reply, repliedBy, repliedAt, updatedAt }] (배열 · { data: [...] } 모두 받음)
   · 기록: _실행판_GWP회신 탭(대기 키마다 한 줄). 10분 작업이 보내고(새 대기 · 닫힘) 받는다(회신)
   ------------------------------------------------------------------ */
var RB_GWPR_TAB = '_실행판_GWP회신';
var RB_GWPR_HEAD = ['대기 키', 'GWP 프로젝트 ID', 'GWP 코드', '실행판 프로젝트키', '업체키', '대기 시각', '대상', '내용', '기한', '요청자', '상태', '보낸 시각', '회신', '회신자', '회신 시각', '오류'];
function gwprTab_() {
  var ss = ss_(), sh = ss.getSheetByName(RB_GWPR_TAB);
  if (!sh) { sh = ss.insertSheet(RB_GWPR_TAB); sh.getRange(1, 1, 1, RB_GWPR_HEAD.length).setValues([RB_GWPR_HEAD]).setFontWeight('bold').setBackground('#d9e1f2'); sh.setFrozenRows(1); }
  return sh;
}
function gwprUrl_() { return gwpHasKey_() ? (str_(PropertiesService.getScriptProperties().getProperty('GWP_REPLY_URL')) || gwpBase_() + '/reply-requests') : ''; }      // 키가 없으면 보내지 않는다(401 만 쌓임)
function gwprHeaders_() {
  var c = gwpProps_(), h = { 'Content-Type': 'application/json' };
  if (c.key) { if (/^bearer$/i.test(c.header) || /^authorization$/i.test(c.header)) h.Authorization = 'Bearer ' + c.key; else h[c.header] = c.key; }
  return h;
}
/** GWP 에서 가져온 프로젝트들의 회신 대기 전부 [{ key, gwp, code, projKey, vk, at, target, text, due, by, done, reply, doneBy, list, idx, nk }] */
function gwprWaits_() {
  var link = {}; var D = gwpDone_(); Object.keys(D).forEach(function (g) { if (D[g].projKey) link[D[g].projKey] = { gwp: g, code: D[g].code }; });
  if (!Object.keys(link).length) return [];
  var P = readProgress_('sample').map, out = [];
  Object.keys(link).forEach(function (pk) {
    var rec = P['p:' + pk]; if (!rec) return;
    var notes = rec.notes || {};
    Object.keys(notes).forEach(function (nk) {
      if (nk !== 'pmemo' && nk.indexOf('tl:') !== 0) return;
      var L = []; try { L = JSON.parse(notes[nk] || '[]'); } catch (e) { L = []; }
      (Array.isArray(L) ? L : []).forEach(function (x, i) {
        if (!x || !x.wait || !/요청부서|디자인/.test(str_(x.wait))) return;      // f266: GWP 로는 요청부서 · 디자인팀 회신만(업체 회신은 GWP 일이 아님)
        var vk = nk === 'pmemo' ? '' : nk.slice(3), txt = nk === 'pmemo' ? str_(x.t) : str_(x.text);
        out.push({ key: 'w:' + pk + ':' + (vk || 'p') + ':' + str_(x.at), gwp: link[pk].gwp, code: link[pk].code, projKey: pk, vk: vk, at: str_(x.at), target: str_(x.wait), text: txt,
          due: str_(x.due), by: str_(x.by || x.who), done: !!x.waitDone, reply: str_(x.waitReply), doneBy: str_(x.waitBy), nk: nk });
      });
    });
  });
  return out;
}
/** GWP 회신을 실행판 대기에 [회신 받음]으로 — 트리거에서 돈다(사람 확인 없이) */
function gwprApply_(w, reply, who) {
  var id = 'p:' + w.projKey, ok = false;
  editProgress_(id, { id: id }, 'sample', function (st) {
    st.notes = st.notes || {};
    var L = []; try { L = JSON.parse(st.notes[w.nk] || '[]'); } catch (e) { L = []; }
    L.forEach(function (x) {
      if (ok || !x || !x.wait || x.waitDone || str_(x.at) !== w.at) return;
      x.waitDone = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); x.waitBy = (str_(who) || 'GWP') + '(GWP)'; if (str_(reply)) x.waitReply = str_(reply).slice(0, 500);
      ok = true;
    });
    if (ok) st.notes[w.nk] = JSON.stringify(L);
  });
  if (ok) { try { dailyDirty_(); } catch (e2) { /* 넘어간다 */ } try { dropSampleCache_(); } catch (e3) { /* 넘어간다 */ } }
  return ok;
}
/** 보내기 · 받기 한 번 — apply 없으면 미리보기(무엇을 보낼지) */
function gwprSync_(apply) {
  var url = gwprUrl_(); if (!/^https:\/\//.test(url)) return { 건너뜀: 'GWP_REPLY_URL 없음' };
  var sh = gwprTab_(), n = sh.getLastRow() - 1, rows = n > 0 ? sh.getRange(2, 1, n, RB_GWPR_HEAD.length).getValues() : [], at = {};
  rows.forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { i: i, st: str_(r[10]) }; });
  var W = gwprWaits_(), now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), sent = 0, closed = 0, got = 0, err = [];
  var post = function (w, status) {
    var body = { key: w.key, projectId: w.gwp, projectCode: w.code, target: /디자인/.test(w.target) ? 'design' : 'requester', targetLabel: w.target, text: w.text, dueDate: w.due, requestedBy: w.by, requestedAt: w.at, status: status, reply: w.reply };      // f264: GWP 는 target = requester · design 만 받는다
    if (!apply) return true;
    var res = rbUf_(url, { method: 'post', headers: gwprHeaders_(), payload: JSON.stringify(body), muteHttpExceptions: true });
    if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) { err.push(w.key + ' ' + res.getResponseCode() + ' ' + String(res.getContentText() || '').slice(0, 80)); return false; }
    return true;
  };
  var put = function (w, st, extra) {
    var line = [w.key, w.gwp, w.code, w.projKey, w.vk, w.at, w.target, w.text, w.due, w.by, st, now].concat(extra || ['', '', '', '']);
    if (!apply) return;
    if (at[w.key]) { var r = at[w.key].i + 2; sh.getRange(r, 11, 1, 6).setValues([[st, now].concat((extra || ['', '', '', '']))]); }
    else { sh.appendRow(line); at[w.key] = { i: sh.getLastRow() - 2, st: st }; }
  };
  // ① 보내기: 새 대기(열림) · 실행판에서 먼저 회신 받은 것(닫힘)
  W.forEach(function (w) {
    var s = at[w.key] ? at[w.key].st : '';
    if (!w.done && !s) { if (post(w, 'open')) { put(w, '보냄'); sent++; } }
    else if (w.done && s === '보냄') { if (post(w, 'closed')) { put(w, '닫힘(실행판)', [w.reply, w.doneBy, now, '']); closed++; } }
  });
  // ② 받기: GWP 에서 회신한 것 → 실행판 [회신 받음]
  if (apply) {
    var P = PropertiesService.getScriptProperties(), since = P.getProperty('gwp.replySince') || '2026-01-01T00:00:00Z';
    var res = rbUf_(url + (url.indexOf('?') > -1 ? '&' : '?') + 'since=' + encodeURIComponent(since), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      var L = []; try { L = gwpList_(JSON.parse(res.getContentText() || '[]')); } catch (e) { L = []; err.push('회신 목록이 JSON 이 아님'); }
      var byKey = {}; W.forEach(function (w) { byKey[w.key] = w; });
      var maxAt = since;
      L.forEach(function (o) {
        var k = gwpTxt_(gwpPick_(o, ['key', 'external_key', 'externalKey'])), st = gwpTxt_(gwpPick_(o, ['status', 'state'])), rep = gwpTxt_(gwpPick_(o, ['reply', 'answer', 'response', '회신']));
        var who = gwpTxt_(gwpPick_(o, ['repliedBy', 'replied_by', 'replier', 'answeredBy'])), ua = gwpTxt_(gwpPick_(o, ['updatedAt', 'updated_at', 'repliedAt', 'replied_at']));
        if (ua && ua > maxAt) maxAt = ua;
        var w = byKey[k]; if (!w || w.done || !/^(replied|answered|closed|done|회신)/i.test(st) && !rep) return;
        if (gwprApply_(w, rep, who)) { put(w, '회신(GWP)', [rep, who, gwpTxt_(gwpPick_(o, ['repliedAt', 'replied_at'])) || now, '']); got++; }
      });
      P.setProperty('gwp.replySince', maxAt);
    } else err.push('회신 목록 ' + res.getResponseCode());
    if (sent || closed || got) { try { CacheService.getScriptCache().remove('gwpr:st'); } catch (eC) { /* 넘어간다 */ } }      // f611: 화면의 'GWP로 보냄 · 회신 없음 N일'
  }
  return { 보냄: sent, 닫힘: closed, 회신받음: got, 오류: err.slice(0, 10), 미리보기: apply ? undefined : W.filter(function (w) { return !w.done && !at[w.key]; }).map(function (w) { return w.code + ' ' + w.target + ' — ' + w.text; }) };
}

/* ------------------------------------------------------------------
   발주 · 입고 → GWP(2026-10-30 담당자) — GWP 에서 가져온 프로젝트에 연결한 발주(샘플 → 발주 연결 i:po)를 GWP ⑧ 발주 · 입고로 보낸다.
   발주 DB 줄 + 지급 줄(분할 입고 · 예정)을 한 덩어리로, 바뀌었을 때만(내용 해시) 다시 보낸다. 실행판이 정본 — GWP 는 받기만.
   · 보내는 곳(스크립트 속성 GWP_ORDER_URL): POST { key(실행판 발주 ID), projectId, projectCode, poNo, itemCode, itemName, batch, vendor,
     orderDate, qty, unitPrice, currency, amount, status, dueDate, receivedQty, remainingQty, channel, lines: [{ lineId, kind, date, qty, amount, payMonth, memo }], updatedAt }
     같은 key 면 덮어쓰기(upsert). 발주를 취소하면 status = '취소' 로 한 번 더 보낸다.
   · 기록: _실행판_GWP발주 탭(발주마다 한 줄 · 마지막으로 보낸 내용 해시)
   ------------------------------------------------------------------ */
var RB_GWPO_TAB = '_실행판_GWP발주', RB_GWPO_HEAD = ['실행판 발주 ID', 'GWP 프로젝트 ID', 'GWP 코드', '실행판 프로젝트키', '품목명', '상태', '내용 해시', '보낸 시각', '오류'];
function gwpoTab_() {
  var ss = ss_(), sh = ss.getSheetByName(RB_GWPO_TAB);
  if (!sh) { sh = ss.insertSheet(RB_GWPO_TAB); sh.getRange(1, 1, 1, RB_GWPO_HEAD.length).setValues([RB_GWPO_HEAD]).setFontWeight('bold').setBackground('#d9e1f2'); sh.setFrozenRows(1); }
  return sh;
}
function gwpoUrl_() { return gwpHasKey_() ? (str_(PropertiesService.getScriptProperties().getProperty('GWP_ORDER_URL')) || gwpBase_() + '/orders') : ''; }
function gwpoHash_(s) { var b = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8); return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
/** 보낼 발주 묶음 [{ key, gwp, code, projKey, body }] */
function gwpoOrders_() {
  var link = {}, D = gwpDone_(); Object.keys(D).forEach(function (g) { if (D[g].projKey) link[D[g].projKey] = { gwp: g, code: D[g].code }; });
  if (!Object.keys(link).length) return [];
  var Pm = readProgress_('sample').map, want = {};
  Object.keys(link).forEach(function (pk) {
    var rec = Pm['p:' + pk]; if (!rec) return;
    var L = {}; try { L = JSON.parse((rec.notes || {})['i:po'] || '{}'); } catch (e) { L = {}; }
    Object.keys(L || {}).forEach(function (oid) { if (oid && oid.charAt(0) !== '_') want[String(oid).toLowerCase()] = { pk: pk, oid: oid }; });
  });
  if (!Object.keys(want).length) return [];
  var T = wkTab_(RB.STATUS_TAB), pi = T.i, out = [], lines = {};
  var Y = wkTab_(RB_LINE.TAB), yi = Y.i;
  Y.rows.forEach(function (y) { var id = str_(y[yi['실행판ID']]).toLowerCase(); if (want[id]) (lines[id] = lines[id] || []).push(y); });
  var v = function (r, k) { var c = pi[k]; if (c == null) return ''; var x = r[c]; return x instanceof Date ? Utilities.formatDate(x, tz_(), 'yyyy-MM-dd') : str_(x); };
  var yv = function (r, k) { var c = yi[k]; if (c == null) return ''; var x = r[c]; return x instanceof Date ? Utilities.formatDate(x, tz_(), 'yyyy-MM-dd') : str_(x); };
  T.rows.forEach(function (r) {
    var id = v(r, '실행판ID').toLowerCase(), w = want[id]; if (!w) return;
    var n = function (k) { var s = v(r, k).replace(/,/g, ''); return s === '' || isNaN(Number(s)) ? s : Number(s); };
    var body = { key: v(r, '실행판ID'), projectId: link[w.pk].gwp, projectCode: link[w.pk].code, poNo: v(r, '품의번호'), itemCode: v(r, '품목코드'), itemName: v(r, '품목명'), batch: v(r, '발주차수'),
      vendor: v(r, '업체명'), orderDate: v(r, '발주일'), qty: n('발주수량'), unitPrice: n('단가'), currency: v(r, '통화') || 'KRW', amount: n('발주금액'), status: v(r, '진행상태'), dueDate: v(r, '입고목표'),
      receivedQty: n('입고수량'), remainingQty: n('발주잔량'), channel: v(r, '채널'),
      lines: (lines[id] || []).map(function (y) { var q = yv(y, '수량').replace(/,/g, ''), m = yv(y, '금액').replace(/,/g, '');
        return { lineId: yv(y, '줄ID'), kind: ({ '입고': 'received', '예정': 'planned' })[yv(y, '종류')] || yv(y, '종류'), date: yv(y, '입고일'), qty: q === '' ? '' : Number(q), amount: m === '' ? '' : Number(m), payMonth: yv(y, '지급월'), memo: yv(y, '메모') }; }) };
    out.push({ key: body.key, gwp: body.projectId, code: body.projectCode, projKey: w.pk, body: body });
  });
  return out;
}
/** 바뀐 발주만 보내기 — apply 없으면 미리보기 */
function gwpoSync_(apply) {
  var url = gwpoUrl_(); if (!/^https:\/\//.test(url)) return { 건너뜀: 'GWP_ORDER_URL 없음' };
  var sh = gwpoTab_(), n = sh.getLastRow() - 1, at = {};
  if (n > 0) sh.getRange(2, 1, n, RB_GWPO_HEAD.length).getValues().forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { row: i + 2, hash: str_(r[6]) }; });
  var O = gwpoOrders_(), now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), sent = 0, err = [], plan = [];
  O.forEach(function (o) {
    var j = JSON.stringify(o.body), h = gwpoHash_(j), old = at[o.key];
    if (old && old.hash === h) return;
    plan.push(o.body.itemName + ' ' + o.body.batch + ' (' + o.body.status + ')');
    if (!apply) return;
    o.body.updatedAt = now;
    var res = rbUf_(url, { method: 'post', headers: gwprHeaders_(), payload: JSON.stringify(o.body), muteHttpExceptions: true }), ok = res.getResponseCode() >= 200 && res.getResponseCode() < 300;
    var line = [o.key, o.gwp, o.code, o.projKey, o.body.itemName, o.body.status, ok ? h : (old ? old.hash : ''), now, ok ? '' : res.getResponseCode() + ' ' + String(res.getContentText() || '').slice(0, 100)];
    if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else { sh.appendRow(line); at[o.key] = { row: sh.getLastRow(), hash: line[6] }; }
    if (ok) sent++; else err.push(o.key + ' ' + line[8]);
  });
  return apply ? { 발주보냄: sent, 오류: err.slice(0, 10) } : { 보낼발주: plan };
}

/* ------------------------------------------------------------------
   설정 화면 [GWP 연동](2026-11-02 f77): 편집기 스크립트 속성은 50개가 넘어 읽기 전용이라, 키를 실행판 설정 화면에서 넣는다.
   키는 스크립트 속성 GWP_API_KEY 에만(화면 · 시트 · 기록에 남기지 않음 — 화면에는 끝 4자리만)
   ------------------------------------------------------------------ */
function apiGwpStatus() {
  requireAdmin_();
  var k = str_(PropertiesService.getScriptProperties().getProperty('GWP_API_KEY'));
  return { hasKey: !!k, tail: k ? k.slice(-4) : '', base: gwpBase_() };
}
function apiGwpKeySet(key) {
  requireAdmin_();
  key = str_(key).trim();
  var P = PropertiesService.getScriptProperties();
  if (!key) { P.deleteProperty('GWP_API_KEY'); return apiGwpStatus(); }
  if (key.length < 12 || /\s/.test(key)) throw new Error('키 모양이 아닙니다 — GWP 에서 발급한 키 전체(gwp_ 로 시작)를 붙여 넣어 주세요.');
  P.setProperty('GWP_API_KEY', key);
  return apiGwpStatus();
}


/** 연결 시험: 신규 요청 · 회신 요청 GET 을 한 번씩. 응답 칸 이름은 '실행판 속도 요약' 파일의 'GWP 응답' 탭에도 남긴다(칸 이름 맞추기용) */
function apiGwpTest() {
  requireAdmin_();
  var c = gwpProps_(), out = {};
  if (!c.key) throw new Error('키를 먼저 저장해 주세요.');
  var h = {}; if (/^bearer$/i.test(c.header) || /^authorization$/i.test(c.header)) h.Authorization = 'Bearer ' + c.key; else h[c.header] = c.key;
  var d0 = new Date(); d0.setDate(d0.getDate() - 90);
  var since = Utilities.formatDate(d0, tz_(), 'yyyy-MM-dd'), samples = [];
  [['신규 요청', c.url], ['회신 요청', gwprUrl_()]].forEach(function (x) {
    if (!x[1]) { out[x[0]] = '주소 없음'; return; }
    try {
      var res = rbUf_(x[1] + (x[1].indexOf('?') > -1 ? '&' : '?') + 'since=' + since, { method: 'get', headers: h, muteHttpExceptions: true });
      var code = res.getResponseCode(), body = String(res.getContentText() || '');
      if (code < 200 || code >= 300) { out[x[0]] = '오류 ' + code + ': ' + body.slice(0, 150); return; }
      var j = JSON.parse(body), L = gwpList_(j);
      out[x[0]] = L.length + '건' + (L.length ? ' · 칸: ' + Object.keys(L[0]).join(', ').slice(0, 300) : '');
      samples.push([x[0], code, L.length, L.length ? Object.keys(L[0]).join(', ') : '', body.slice(0, 40000)]);
    } catch (e) { out[x[0]] = '실패: ' + e.message; }
  });
  try {
    var id = PropertiesService.getScriptProperties().getProperty('rb.perfDigestId');
    if (id && samples.length) {
      var ss = SpreadsheetApp.openById(id), sh = ss.getSheetByName('GWP 응답') || ss.insertSheet('GWP 응답');
      sh.clear(); sh.getRange(1, 1, 1, 5).setValues([['API', 'HTTP', '건수', '칸 이름', '응답(앞부분)']]);
      sh.getRange(2, 1, samples.length, 5).setValues(samples);
    }
  } catch (eS) { /* 넘어간다 */ }
  return out;
}

/* f124: GWP 목록 · 가져온 목록 캐시 — [가져오기]를 열 때마다 GWP(Vercel) 를 부르고 탭을 읽어 5~20초 걸렸다.
 * 1분 작업이 3분마다 미리 받아 둔다(gwpPrefetch_). 가져오기를 하면 가져온 목록 캐시는 지운다. */
function gwpDefSince_(days) { var d = new Date(); d.setDate(d.getDate() - days); return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd'); }
function gwpListCached_(since, fresh) {
  var k = 'gwp:list:' + since;
  if (!fresh) { var hit = cacheGet_(k); if (hit && hit.length !== undefined) return hit; }
  var list = gwpFetch_(since).map(gwpNorm_);
  try { cachePut_(k, list, 300); } catch (e) { /* 넘어간다 */ }
  return list;
}
function gwpDoneCached_() {
  var hit = cacheGet_('gwp:done'); if (hit) return hit;
  var d = gwpDone_(); try { cachePut_('gwp:done', d, 600); } catch (e) { /* 넘어간다 */ }
  return d;
}
/**
 * f157: 연결 기록(_실행판_GWP연동)의 실행판 프로젝트에 GWP 페이지 링크가 없으면 붙인다 — 링크 없이 연결된 건(f151~f156) 채우기 · 연결 때 실패한 것.
 * 1분 작업에서 10분에 한 번, 한 번에 15건까지(프로젝트마다 진행 기록 한 번 쓰기)
 */
function gwpLinksEnsure_() {
  var c = CacheService.getScriptCache(); if (c.get('gwp:lnk2')) return 0; c.put('gwp:lnk2', '1', 600);
  var D = gwpDone_(), web = gwpProps_().web, P = readProgress_('sample').map, n = 0;
  Object.keys(D).some(function (g) {
    var pk = str_(D[g].projKey).replace(/^'/, ''); if (!pk) return false;
    var url = web + '/projects/' + encodeURIComponent(g), rec = P['p:' + pk], cur = [];
    try { cur = JSON.parse(((rec && rec.notes) || {}).plinks || '[]'); } catch (e) { cur = []; }
    if (cur.indexOf(url) > -1) return false;
    try { sampleProjLinksSave_('p:' + pk, { id: 'p:' + pk }, [url], true); n++; } catch (e2) { /* 다음에 */ }
    return n >= 15;
  });
  if (n) { try { dropSampleCache_(); } catch (e3) { /* 넘어간다 */ } c.remove('gwp:lnk2'); }      // 남았으면 다음 1분에 이어서
  // f377: 첨부 링크 — 연결된 GWP 프로젝트마다 6시간에 한 번 GWP 상세를 읽어(한 번에 10건까지) 새 첨부 링크를 프로젝트 링크로
  return n;
}
/** f380: 첨부 링크 맞추기 — 배포판 확인(deployedBuildOk_) 없이 1분 작업에서(10분에 한 번 · 한 번에 10건). GWP 를 읽고 진행 기록에 더하기만 한다 */
function gwpAttEnsure_() {
  if (!gwpHasKey_()) return;
  if (typeof gwpDown_ === 'function' && gwpDown_()) return;      // f614(mc): GWP 꺼짐 — 10분 뒤 다시
  var c = CacheService.getScriptCache(); if (c.get('gwp:att2')) return; c.put('gwp:att2', '1', 600);
  // f781: 프로젝트마다 '다음에 볼 때'를 스크립트 속성 하나에(예전 캐시 gwpatt3:* 는 자주 밀려나 10분마다 다시 불렀다 — 12/16 시간당 641번)
  //        성공 4시간 30분 · 429(GWP 호출 한도) 1시간 · 404(GWP 에 없음) 24시간 · 그 밖 실패 30분 뒤
  var PS = PropertiesService.getScriptProperties(), NX = {}; try { NX = JSON.parse(PS.getProperty('rb.gwpAttNext') || '{}') || {}; } catch (eN) { NX = {}; }
  var D = gwpDone_(), LS = typeof mcGwpAttPub_ === 'function' ? mcLinksOf_(D) : null, now = Date.now(), PUB = [];
  var LOG = [];
  try {
    var m = 0;
    Object.keys(D).some(function (g) {
      var pk = str_(D[g].projKey).replace(/^'/, ''); if (!pk || Number(NX[g] || 0) > now) return false;
      if (typeof gwpDown_ === 'function' && gwpDown_()) return true;
      // f614(mc): 같은 상세로 화면 첨부 사본(gwp:att:*)도 — GWP 첨부 주소가 6시간이라 4시간 30분마다(예전 6시간)
      try { var k = gwpAttSync_(g, pk, false); LOG.push([g, pk, 'ok ' + k]); NX[g] = now + (LS ? 16200 : 21600) * 1000; if (LS && RB_MC_RAW[g]) { try { PUB = PUB.concat(mcGwpAttRows_(LS, g, RB_MC_RAW[g].d)); gwpCompPut_(g, RB_MC_RAW[g].d); } catch (eP) { /* 넘어간다 */ } } }
      catch (eA) { var em = String(eA && eA.message || eA); LOG.push([g, pk, '실패 ' + em.slice(0, 200)]); NX[g] = now + (/ 429/.test(em) ? 3600 : / 404/.test(em) ? 86400 : 1800) * 1000; if (/ 429/.test(em)) return true; }      // 429 면 이번엔 그만(남은 것도 한도에 걸린다)
      return ++m >= 60;      // f382: 한 번에 다(프로젝트 40개 남짓 · 1건 1초 안팎)
    });
  } catch (eAt) { LOG.push(['', '', '전체 실패 ' + eAt.message]); }
  Object.keys(NX).forEach(function (g) { if (!D[g]) delete NX[g]; });
  try { PS.setProperty('rb.gwpAttNext', JSON.stringify(NX)); } catch (eS) { /* 넘어간다 */ }
  if (PUB.length) { try { mcPubPut_(PUB); } catch (ePu) { /* 넘어간다 */ } }      // f781: 첨부 사본은 한 번에(예전엔 프로젝트마다 한 번씩 — 시간당 448번)
  if (LOG.length) { try { var shL = ss_().getSheetByName('_실행판_GWP첨부점검') || ss_().insertSheet('_실행판_GWP첨부점검'); shL.clear(); LOG.unshift([Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm:ss'), '프로젝트키', '결과(첨부 링크 맞추기)']); shL.getRange(1, 1, LOG.length, 3).setValues(LOG); } catch (eW) { /* 넘어간다 */ } }
}
/*
 * f377 GWP 첨부 링크(2026-11-12 담당자 — 'GWP 요청 사항에 첨부되는 링크를 안 가져온다'):
 * GWP 신규 요청 목록에는 첨부가 없고 프로젝트 상세(GET /api/v1/projects/{id})의 attachments 에 있다 — { file_name, link_url, category, deleted_at … }.
 * 링크 첨부(link_url · url · file_url)만 프로젝트 링크(plinks)에 더하고 이름은 plinkn { 주소: 이름 } 에(화면 단추 이름). 지운 첨부(deleted_at)는 뺀다.
 * 사람이 실행판에서 지운 링크를 다시 넣지 않도록 한 번 넣은 첨부 id 는 plinkg 에 기억한다.
 */
function gwpAttList_(gid) {
  if (typeof gwpDown_ === 'function' && gwpDown_()) throw new Error(gwpDownMsg_());      // f614(mc)
  var r = rbUf_(gwpqOrigin_() + '/api/v1/projects/' + encodeURIComponent(gid), { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { if (typeof gwpDownSeen_ === 'function' && gwpDownSeen_(r)) throw new Error(gwpDownMsg_()); throw new Error('GWP 상세 ' + r.getResponseCode()); }
  var j = JSON.parse(r.getContentText() || '{}'), d = (j && j.data) || j || {}, A = d.attachments || (d.project && d.project.attachments) || [];
  if (typeof RB_MC_RAW !== 'undefined') RB_MC_RAW[gid] = { d: d };      // f614(mc): 같은 상세로 첨부 사본 · 구성품 ID 를 올린다(GWP 를 다시 안 부름)
  // f553: 올린 파일(스크린샷 · 사진 · 견적서)은 6시간짜리 주소라 프로젝트 링크 단추로 넣지 않는다 — 요청 정보 · 샘플에서 GWP 첨부로 보여 준다. 링크 첨부(link_url)만
  return (Array.isArray(A) ? A : []).filter(function (a) { return a && !a.deleted_at; }).map(function (a) {
    var n = str_(a.file_name || a.name || a.title).slice(0, 40), u = str_(a.link_url);
    if (gwpAttIsFile_(a) || !/^https?:\/\//i.test(u)) return { id: str_(a.id), file: 1, n: n };
    return { id: str_(a.id), u: u, n: n, cat: str_(a.category) };
  });
}
function gwpAttIsFile_(a) { return !!(a.url_expires_at || a.download_url || a.storage_path || a.path || a.mime_type || a.size || a.file_size || a.is_image === true || !str_(a.link_url)); }
function gwpAttSync_(gid, pk, fresh) {
  var A = gwpAttList_(gid), L = A.filter(function (x) { return !x.file; });
  var id = 'p:' + str_(pk).replace(/^'/, ''), rec = readProgress_('sample').map[id], notes = (rec && rec.notes) || {}, seen = {}, cur = [], nm0 = {};
  try { seen = JSON.parse(notes.plinkg || '{}') || {}; } catch (e) { seen = {}; }
  try { cur = JSON.parse(notes.plinks || '[]') || []; } catch (e2) { cur = []; }
  try { nm0 = JSON.parse(notes.plinkn || '{}') || {}; } catch (e7) { nm0 = {}; }
  // f553: 예전에 링크 단추로 들어간 GWP 올린 파일(이름이 같은 것 · 6시간 주소) 빼기
  var fileNm = {}; A.forEach(function (x) { if (x.file && x.n) fileNm[x.n] = 1; });
  var stale = cur.filter(function (u) { return nm0[u] && fileNm[str_(nm0[u])]; });
  var add = L.filter(function (x) { return !seen[x.id] && cur.indexOf(x.u) < 0; });
  var nmNew = L.filter(function (x) { return !seen[x.id]; });
  if (!nmNew.length && !stale.length) return 0;
  editProgress_(id, { id: id }, 'sample', function (st) {
    st.notes = st.notes || {};
    var c2 = [], nm = {}, sg = {};
    try { c2 = JSON.parse(st.notes.plinks || '[]') || []; } catch (e3) { c2 = []; }
    try { nm = JSON.parse(st.notes.plinkn || '{}') || {}; } catch (e4) { nm = {}; }
    try { sg = JSON.parse(st.notes.plinkg || '{}') || {}; } catch (e5) { sg = {}; }
    c2 = c2.filter(function (u) { if (nm[u] && fileNm[str_(nm[u])]) { delete nm[u]; return false; } return true; });
    A.forEach(function (x) { if (x.file) sg[x.id] = 1; });
    nmNew.forEach(function (x) { if (c2.indexOf(x.u) < 0) c2.push(x.u); if (x.n) nm[x.u] = x.n; sg[x.id] = 1; });
    st.notes.plinks = JSON.stringify(c2); st.notes.plinkn = JSON.stringify(nm); st.notes.plinkg = JSON.stringify(sg);
  });
  try { dropSampleCache_(); } catch (e6) { /* 넘어간다 */ }
  return add.length + stale.length;      // f553: 뺀 것도 바뀜으로(화면이 링크 단추를 다시 그린다)
}
/** 1분 작업: 3분마다 GWP 목록을 미리 받아 둔다(키가 있을 때만) */
function gwpPrefetch_() {
  if (!gwpHasKey_() || gwpDown_()) return;      // f617: GWP 꺼짐이면 쉼
  var c = CacheService.getScriptCache(); if (c.get('gwp:pf')) return; c.put('gwp:pf', '1', 170);
  gwpListCached_(gwpDefSince_(90), true);
  gwpDoneCached_();
}

/* f239: ?diag=gwpprobe — 지금 키로 GWP 견적 주소가 열리는지 읽기(GET · OPTIONS)로만 두드려 본다(2026-11-06 담당자: 지금 API 로 견적을 올릴 수 있는지).
   GWP 데이터는 안 바꾼다 · 키는 결과에 안 나온다 */
function gwpProbe_() {
  var c = gwpProps_(); if (!c.key) return { 오류: 'GWP 키가 없습니다(설정 → GWP 연동)' };
  var h = {}; if (/^bearer$/i.test(c.header) || /^authorization$/i.test(c.header)) h.Authorization = 'Bearer ' + c.key; else h[c.header] = c.key;
  var base = gwpBase_(), origin = (base.match(/^https:\/\/[^\/]+/) || [''])[0], D = gwpDone_(), gid = Object.keys(D)[0] || '';
  var urls = [
    ['GET', base], ['GET', base + '/orders'], ['GET', base + '/quotes'], ['OPTIONS', base + '/quotes'],
    ['GET', base + '/quotes?projectId=' + encodeURIComponent(gid)], ['GET', base + '/projects/' + encodeURIComponent(gid) + '/quotes'],
    ['GET', base + '/projects/' + encodeURIComponent(gid)],
    ['GET', origin + '/api/v1'], ['GET', origin + '/api/v1/openapi.json'], ['GET', origin + '/api/openapi.json'], ['GET', origin + '/openapi.json'], ['GET', origin + '/api/docs'], ['GET', origin + '/api-docs']
  ], out = { 기준주소: base, 연결된_GWP_프로젝트_예: gid, 결과: [] };
  urls.forEach(function (u) {
    try {
      var res = rbUf_(u[1], { method: u[0].toLowerCase(), headers: h, muteHttpExceptions: true, followRedirects: true });
      var hd = res.getAllHeaders ? res.getAllHeaders() : {}, ct = str_(hd['Content-Type'] || hd['content-type']), al = str_(hd.Allow || hd.allow || hd['Access-Control-Allow-Methods'] || hd['access-control-allow-methods']);
      out.결과.push({ 요청: u[0] + ' ' + u[1].replace(origin, ''), HTTP: res.getResponseCode(), 형식: ct.slice(0, 40), 허용: al, 응답: String(res.getContentText() || '').replace(/\s+/g, ' ').slice(0, 500) });
    } catch (e) { out.결과.push({ 요청: u[0] + ' ' + u[1].replace(origin, ''), 실패: e.message }); }
  });
  return out;
}

/* f240: ?diag=gwpprobe2 — /api/v1 안내 전체 + 견적(quotations) 목록 · 프로젝트 상세 모양을 읽기로만(칸 이름을 알려고) */
function gwpProbe2_() {
  var c = gwpProps_(); if (!c.key) return { 오류: 'GWP 키가 없습니다' };
  var h = {}; if (/^bearer$/i.test(c.header) || /^authorization$/i.test(c.header)) h.Authorization = 'Bearer ' + c.key; else h[c.header] = c.key;
  var origin = (gwpBase_().match(/^https:\/\/[^\/]+/) || [''])[0], gid = Object.keys(gwpDone_())[0] || '', out = {};
  var get = function (path, n) {
    try { var r = rbUf_(origin + path, { method: 'get', headers: h, muteHttpExceptions: true }); var t = String(r.getContentText() || '');
      try { return { HTTP: r.getResponseCode(), 응답: JSON.parse(t) }; } catch (eJ) { return { HTTP: r.getResponseCode(), 응답: t.slice(0, n || 800) }; } }
    catch (e) { return { 실패: e.message }; }
  };
  var cut = function (o) { if (o && o.응답 && o.응답.data && Array.isArray(o.응답.data)) o.응답.data = o.응답.data.slice(0, 2); return o; };
  out['GET /api/v1'] = get('/api/v1');
  out['GET /api/v1/quotations'] = cut(get('/api/v1/quotations?limit=2'));
  out['GET /api/v1/quotations?project_id'] = cut(get('/api/v1/quotations?project_id=' + encodeURIComponent(gid)));
  out['GET /api/v1/quotations?projectId'] = cut(get('/api/v1/quotations?projectId=' + encodeURIComponent(gid)));
  out['GET /api/v1/projects/{id}'] = get('/api/v1/projects/' + encodeURIComponent(gid));
  out['GET /api/v1/vendors'] = cut(get('/api/v1/vendors?limit=2'));
  out['GET /api-docs'] = get('/api-docs', 300);
  return out;
}

/* f256: ?diag=gwpprobe3 — 양방향 연동 설계용. GWP 의 모든 자료 모양을 읽기로만 본다(아무것도 안 바꿈).
   &pj=GWP 코드(예: GWP-2611-0280) 를 붙이면 그 프로젝트를, 없으면 실행판과 연결된 첫 프로젝트를 */
function gwpProbe3_(pj) {
  if (!gwpHasKey_()) return { 오류: 'GWP 키가 없습니다' };
  var origin = gwpqOrigin_(), h = gwprHeaders_(), D = gwpDone_(), gid = '';
  Object.keys(D).forEach(function (g) { if (!gid && (!pj || D[g].code === pj || g === pj)) gid = g; });
  if (!gid && /^[0-9a-f-]{36}$/.test(pj)) gid = pj;      // f258: 연결 안 된 GWP 프로젝트(예시)도 id 로
  var cut = function (o, d) {
    d = d || 0; if (d > 6) return '…';
    if (Array.isArray(o)) return o.slice(0, 3).map(function (x) { return cut(x, d + 1); }).concat(o.length > 3 ? ['… 모두 ' + o.length + '개'] : []);
    if (o && typeof o === 'object') { var r = {}; Object.keys(o).forEach(function (k) { r[k] = cut(o[k], d + 1); }); return r; }
    return typeof o === 'string' && o.length > 160 ? o.slice(0, 160) + '…' : o;
  };
  var get = function (m, path) {
    try { var r = rbUf_(origin + path, { method: m, headers: h, muteHttpExceptions: true }); var t = String(r.getContentText() || ''), hd = r.getAllHeaders ? r.getAllHeaders() : {};
      var al = str_(hd.Allow || hd.allow || hd['Access-Control-Allow-Methods'] || hd['access-control-allow-methods']);
      try { return { HTTP: r.getResponseCode(), 허용: al || undefined, 응답: cut(JSON.parse(t)) }; } catch (eJ) { return { HTTP: r.getResponseCode(), 허용: al || undefined, 응답: t.slice(0, 400) }; } }
    catch (e) { return { 실패: e.message }; }
  };
  var q = encodeURIComponent(gid), out = { 프로젝트: gid, 코드: gid && D[gid] ? D[gid].code : '' };
  out['프로젝트 상세'] = get('get', '/api/v1/projects/' + q);
  ['samples', 'schedules', 'purchase-orders', 'deliveries', 'quotations', 'vendors'].forEach(function (k) {
    out[k + ' (이 프로젝트)'] = get('get', '/api/v1/' + k + '?project_id=' + q);
    out[k + ' (전체 2개)'] = get('get', '/api/v1/' + k + '?limit=2');
  });
  out['projects (전체 2개)'] = get('get', '/api/v1/projects?limit=2');
  ['/api/v1/projects/' + q, '/api/v1/samples', '/api/v1/schedules', '/api/v1/purchase-orders', '/api/v1/deliveries'].forEach(function (u) { out['OPTIONS ' + u.replace(q, '{id}')] = get('options', u); });
  out['api-docs'] = get('get', '/api-docs');
  out['openapi'] = get('get', '/api/v1/openapi.json');
  return out;
}

/* f259: GWP 자료의 값 종류(읽기만) */
function gwpEnumProbe_() {
  var out = {}, cnt = function (L, ks) { var m = {}; L.forEach(function (o) { ks.forEach(function (k) { var v = k + '=' + String(o[k]); m[v] = (m[v] || 0) + 1; }); }); return m; };
  var g = function (p) { try { return gwpqGet_(p); } catch (e) { return [{ 오류: e.message }]; } };
  out.samples = cnt(g('/api/v1/samples?limit=1000'), ['status', 'review_result', 'review_dept', 'resample']);
  out.schedules = cnt(g('/api/v1/schedules?limit=2000'), ['milestone']);
  out.projects = cnt(g('/api/v1/projects?limit=500'), ['stage', 'stage_label', 'risk_level']);
  out.quotations = cnt(g('/api/v1/quotations?limit=1000'), ['status']);
  out.orders = cnt(g('/api/v1/purchase-orders?limit=500'), ['status']);
  return out;
}
/* f258: 실행판 전용 주소(회신 요청 · 발주)가 GWP 에 있는지 + 보낼 것 미리보기(읽기만 · 아무것도 안 보냄) */
function gwpExecProbe_() {
  var h = gwprHeaders_(), out = { 회신주소: gwprUrl_(), 발주주소: gwpoUrl_(), 기준주소: gwpBase_() };
  var get = function (u) { try { var r = rbUf_(u, { method: 'get', headers: h, muteHttpExceptions: true }); return { HTTP: r.getResponseCode(), 응답: String(r.getContentText() || '').slice(0, 1500) }; } catch (e) { return { 실패: e.message }; } };
  out['GET 회신'] = get(gwprUrl_() + '?since=2026-01-01T00:00:00Z');
  out['GET 발주'] = get(gwpoUrl_());
  out['GET 요청'] = get(gwpBase_() + '/requests?limit=1');
  try { out['회신 미리보기'] = gwprSync_(false); } catch (e1) { out['회신 미리보기'] = { 오류: e1.message }; }
  try { out['발주 미리보기'] = JSON.stringify(gwpoSync_(false)).slice(0, 3000); } catch (e2) { out['발주 미리보기'] = { 오류: String(e2.message) }; }
  try { out['회신 대기 수'] = gwprWaits_().length; out['발주 대상 수'] = gwpoOrders_().length; } catch (e3) { out.수 = e3.message; }
  return out;
}
/* f257: 점검 결과를 _실행판_GWP점검 탭에 한 번 적는다(1분 작업 · 읽기만) — 연동 설계용 */
function gwpProbe3Dump_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('rb.probe3') === 'f259') return;
  P.setProperty('rb.probe3', 'f259');
  var codes = ['ENUM'];      // f259: GWP 값 종류(상태 · 단계 · 일정 이름)
  var ss = ss_(), sh = ss.getSheetByName('_실행판_GWP점검') || ss.insertSheet('_실행판_GWP점검'); sh.clear();
  var rows = [];
  codes.forEach(function (c) {
    var t = ''; try { t = JSON.stringify(c === 'ENUM' ? gwpEnumProbe_() : c === 'EXEC' ? gwpExecProbe_() : gwpProbe3_(c)); } catch (e) { t = '오류 ' + e.message; }
    for (var i = 0; i < t.length; i += 45000) rows.push([c, i / 45000, t.slice(i, i + 45000)]);
  });
  sh.getRange(1, 1, 1, 3).setValues([['코드', '조각', 'JSON']]);
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

/* ------------------------------------------------------------------
   f241: 견적 비교 → GWP 견적(quotations) 보내기(2026-11-06 담당자 — GWP 대시보드 견적 비교에 안 올라감)
   · GWP API: GET /api/v1/quotations?project_id= · POST /api/v1/quotations · PATCH /api/v1/quotations/{id}
   · GWP 와 연결된 프로젝트(_실행판_GWP연동)의 견적 비교(i:qt)만 · 업체는 GWP 업체 목록(/api/v1/vendors)에서 이름으로 찾는다(없으면 건너뜀)
   · 같은 견적을 두 번 만들지 않게: 보낸 GWP 견적 id 를 _실행판_GWP견적 탭에 · 처음이면 GWP 에 같은 업체 · 차수 견적이 있는지 보고 있으면 고친다
   · ?diag=gwpq = 미리보기(아무것도 안 보냄) · ?diag=gwpq&apply=1 = 보내기
   ------------------------------------------------------------------ */
var RB_GWPQ_TAB = '_실행판_GWP견적', RB_GWPQ_HEAD = ['견적 열쇠', 'GWP 견적 ID', 'GWP 프로젝트 ID', '실행판 프로젝트키', '구성', '업체', '해시', '보낸 시각', '오류'];
function gwpqTab_() {
  var ss = ss_(), sh = ss.getSheetByName(RB_GWPQ_TAB);
  if (!sh) { sh = ss.insertSheet(RB_GWPQ_TAB); sh.getRange(1, 1, 1, RB_GWPQ_HEAD.length).setValues([RB_GWPQ_HEAD]).setFontWeight('bold').setBackground('#d9e1f2'); sh.setFrozenRows(1); }
  return sh;
}
function gwpqOrigin_() { return (gwpBase_().match(/^https:\/\/[^\/]+/) || [''])[0]; }
function gwpqGet_(path) {
  var r = rbUf_(gwpqOrigin_() + path, { method: 'get', headers: gwprHeaders_(), muteHttpExceptions: true });
  if ((r.getResponseCode() < 200 || r.getResponseCode() >= 300) && typeof gwpDownSeen_ === 'function') gwpDownSeen_(r);      // f614(mc)
  if (r.getResponseCode() < 200 || r.getResponseCode() >= 300) throw new Error('GWP ' + path + ' ' + r.getResponseCode() + ' ' + String(r.getContentText() || '').slice(0, 120));
  var j = JSON.parse(r.getContentText() || '{}'); return Array.isArray(j) ? j : (j.data || []);
}
function gwpqVkey_(s) { return String(s == null ? '' : s).toLowerCase().replace(/\(\s*주\s*\)|㈜|주식회사|\s|\(|\)/g, ''); }      // f563: (주) 를 통째로 먼저(예전엔 괄호만 지워 '주연우' ≠ '연우')
/** f563: GWP 업체 목록 전부 — 예전엔 limit 없이 불러 첫 쪽만 받아 그 뒤 업체는 '업체 목록에 없음'으로 샘플 · 견적이 안 갔다 */
function gwpVendors_() {
  // f614(mc): 10분 기억 — 보내기(5분) · 견적(15분)이 돌 때마다 업체 목록 전체를 다시 받았다
  var c = CacheService.getScriptCache(), hit = null; try { hit = JSON.parse(c.get('gwp:vendors') || 'null'); } catch (eH) { hit = null; }
  if (hit && typeof hit === 'object') return hit;
  var V0 = gwpVendors0_(); try { var s = JSON.stringify(V0); if (s.length < 90000 && Object.keys(V0).length) c.put('gwp:vendors', s, 600); } catch (eC) { /* 넘어간다 */ }
  return V0;
}
function gwpVendors0_() {
  var L = null, Q = ['?limit=1000', '?limit=500', ''];      // 큰 limit 을 GWP 가 거절하면 작게(마지막은 예전 그대로)
  for (var i = 0; i < Q.length && !L; i++) { try { L = gwpqGet_('/api/v1/vendors' + Q[i]); } catch (e) { if (i === Q.length - 1) throw e; } }
  var V = {}; (L || []).forEach(function (v) { if (v && v.name) V[gwpqVkey_(v.name)] = v.id; }); return V;
}
/** 보낼 견적 [{ key, gwp, pk, make, vendor, vendorId, body }] + 못 보내는 것(업체 없음 등) */
function gwpqPlan_() {
  var D = gwpDone_(), link = {}; Object.keys(D).forEach(function (g) { if (D[g].projKey) link[D[g].projKey] = g; });
  var out = [], skip = [];
  if (!Object.keys(link).length) return { list: out, skip: ['GWP 와 연결된 프로젝트가 없습니다'] };
  var V = gwpVendors_();
  var Pm = readProgress_('sample').map, today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  var num = qNum_;      // f826
  var yn = function (v) { v = str_(v); return v === '포함' ? true : v === '별도' ? false : null; };
  Object.keys(link).forEach(function (pk) {
    var rec = Pm['p:' + pk]; if (!rec) return;
    var Q = {}; try { Q = JSON.parse((rec.notes || {})['i:qt'] || '{}') || {}; } catch (e) { Q = {}; }
    var keys = Object.keys(Q).filter(function (k) { return k && k.charAt(0) !== '_' && Q[k] && typeof Q[k] === 'object'; });
    var makes = {}; keys.forEach(function (k) { var ci = k.indexOf('::'); makes[ci > 0 ? k.slice(0, ci) : str_(Q[k].make)] = 1; });
    var multi = Object.keys(makes).length > 1;
    keys.forEach(function (k, idx) {
      var q = Q[k], ci = k.indexOf('::'), mk = ci > 0 ? k.slice(0, ci) : str_(q.make), vn = str_(q.name);
      if (!vn || vn === '업체 미정') return;
      // f565: 단가를 항목(용기 · 펌프 · 부착 …)으로 나눠 적은 견적 — 예전엔 [단가] 칸만 보내 GWP 단가가 항목 합만큼 적었다 · 1회 비용 항목은 검토 의견에
      var puSum = 0, puHas = false, itemsTx = [];
      Object.keys(q).forEach(function (f) { var m = /^p([uf]):(.+)$/.exec(f), v = m ? num(q[f]) : null; if (v == null) return; if (m[1] === 'u') { puSum += v; puHas = true; itemsTx.push(m[2] + ' ' + v); } else itemsTx.push(m[2] + '(1회) ' + v); });
      var unit = num(q.unit) != null ? num(q.unit) : (puHas ? (num(q.price) || 0) + puSum : num(q.price));
      if (unit == null && num(q.moq) == null && !str_(q.country) && !str_(q.contact)) return;          // 아직 아무것도 안 적은 칸
      var vid = V[gwpqVkey_(vn)];
      if (!vid) { skip.push(vn + (mk ? ' (' + mk + ')' : '') + ' — GWP 업체 목록에 없음'); return; }
      var rn = /(\d+)/.exec(str_(q.round)), opt = str_(q.lbl) || str_(q.opt), op = [multi && mk ? '[' + mk + ']' : '', opt ? '[' + opt + '안]' : '', str_(q.opin), itemsTx.length ? '단가 내역: ' + (puHas && num(q.price) ? '기본 ' + num(q.price) + ' · ' : '') + itemsTx.join(' · ') : ''].filter(String).join(' ');
      var body = { project_id: link[pk], vendor_id: vid, round: rn ? Number(rn[1]) : 1, sort: idx,
        manufacturing_country: str_(q.country) || null, contact_name: str_(q.contact) || null, moq: num(q.moq), quote_qty: num(q.qty), unit_price: unit,
        currency: str_(q.cur) || 'KRW', sample_cost: num(q.fSample), mold_cost: num(q.fMold), plate_cost: num(q.fPlate), shipping_cost: num(q.fShip),
        vat_included: yn(q.vat), shipping_included: yn(q.shipIn), fx_rate: (str_(q.cur) || 'KRW') === 'KRW' ? 1 : num(q.rate), fx_date: today,
        sample_lead_days: num(q.dSample), mass_lead_days: num(q.dLead), available_delivery_date: /^\d{4}-\d{2}-\d{2}$/.test(str_(q.avail)) ? str_(q.avail) : null,
        payment_terms: str_(q.pay) || null, incoterms: str_(q.inco) || null, material_method: str_(q.mat) || null, quality_notes: str_(q.qual) || null,
        review_comment: op || null, status: str_(q.st) === '제외' || str_(q.hide) === '1' ? '제외' : '후보' };      // f250: 견적 비교에서 뺀 열은 제외로
      var cid = gwpCompOf_(link[pk], str_(q.gwpComp) || opt, mk); if (cid) body.component_id = cid;      // f589: 견적 열에서 고른 GWP 구성품 → 샘플안 → 구성
      out.push({ key: pk + '|' + k, gwp: link[pk], pk: pk, make: mk, vendor: vn, body: body });
    });
  });
  return { list: out, skip: skip };
}
/** 바뀐 견적만 보내기 — apply 없으면 미리보기(무엇을 만들고 고칠지) */
function gwpqSync_(apply) {
  if (!gwpHasKey_()) return { 건너뜀: 'GWP 키 없음' };
  var P = gwpqPlan_(), sh = gwpqTab_(), n = sh.getLastRow() - 1, at = {};
  if (n > 0) sh.getRange(2, 1, n, RB_GWPQ_HEAD.length).getValues().forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { row: i + 2, id: str_(r[1]), hash: str_(r[6]) }; });
  var exist = {}, now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), url = gwpqOrigin_() + '/api/v1/quotations', plan = [], sent = 0, err = [];
  var existOf = function (gid) { if (!exist[gid]) { exist[gid] = []; try { exist[gid] = gwpqGet_('/api/v1/quotations?project_id=' + encodeURIComponent(gid)); } catch (e) { exist[gid] = []; } } return exist[gid]; };
  P.list.forEach(function (o) {
    var b = JSON.parse(JSON.stringify(o.body)); delete b.fx_date;
    var h = gwpoHash_(JSON.stringify(b)), old = at[o.key];
    if (old && old.hash === h && old.id) return;
    var id = old && old.id ? old.id : '';
    // 처음 보내는 견적: GWP 에 같은 업체 · 차수 · 순서 견적이 있으면 그걸 고친다(같은 업체에 안 · 구성이 여럿이면 순서로 나눈다) · 이미 다른 열쇠가 가져간 GWP 견적은 안 쓴다
    if (!id) { var taken = {}; Object.keys(at).forEach(function (k) { if (at[k].id) taken[at[k].id] = 1; });
      var hit = existOf(o.gwp).filter(function (x) { return !taken[x.id] && x.vendor_id === o.body.vendor_id && Number(x.round) === Number(o.body.round) && Number(x.sort) === Number(o.body.sort); })[0]; if (hit) id = hit.id; }
    plan.push((id ? '고침 ' : '새로 ') + o.vendor + (o.make ? ' · ' + o.make : '') + ' · ' + o.body.round + '차 · 단가 ' + (o.body.unit_price == null ? '-' : o.body.unit_price) + ' ' + o.body.currency);
    if (!apply) return;
    var res = gwpSendComp_(id ? url + '/' + encodeURIComponent(id) : url, id ? 'patch' : 'post', o.body);      // f589: 구성품 ID 같이
    var code = res.getResponseCode(), ok = code >= 200 && code < 300, txt = String(res.getContentText() || '');
    if (ok && !id) { try { var j = JSON.parse(txt); id = str_((j.data && (j.data.id || (j.data[0] && j.data[0].id))) || j.id); } catch (eJ) { id = ''; } }
    var line = [o.key, id, o.gwp, o.pk, o.make, o.vendor, ok ? h : (old ? old.hash : ''), now, ok ? '' : code + ' ' + txt.slice(0, 150)];
    if (old) sh.getRange(old.row, 1, 1, line.length).setValues([line]); else { sh.appendRow(line); at[o.key] = { row: sh.getLastRow(), id: id, hash: line[6] }; }
    if (ok) sent++; else err.push(o.vendor + ' ' + line[8]);
  });
  return apply ? { 견적보냄: sent, 오류: err.slice(0, 10), 못보냄: P.skip } : { 보낼견적: plan, 못보냄: P.skip, 안내: '보내려면 주소 끝에 &apply=1' };
}

/* f244: ?diag=gwpq&pj=GWP코드 또는 GWP ID — 그 프로젝트 하나만: 실행판이 보내려는 견적 · 보낸 기록(오류) · GWP 에 실제로 있는 견적(읽기만) */
function gwpqProj_(pj) {
  pj = str_(pj); var D = gwpDone_(), gid = '';
  Object.keys(D).forEach(function (g) { if (g === pj || str_(D[g].code) === pj || g.indexOf(pj) === 0) gid = g; });
  if (!gid) return { 오류: '연결된 GWP 프로젝트를 못 찾았습니다: ' + pj };
  var pk = D[gid].projKey, P = gwpqPlan_(), mine = P.list.filter(function (o) { return o.gwp === gid; });
  var rec = (readProgress_('sample').map['p:' + pk] || {}), Q = {}; try { Q = JSON.parse((rec.notes || {})['i:qt'] || '{}') || {}; } catch (e) { Q = {}; }
  var sh = gwpqTab_(), n = sh.getLastRow() - 1, sent = [];
  if (n > 0) sh.getRange(2, 1, n, RB_GWPQ_HEAD.length).getValues().forEach(function (r) { if (str_(r[2]) === gid) sent.push({ 열쇠: str_(r[0]).split('|').slice(1).join('|'), GWP견적: str_(r[1]).slice(0, 8), 업체: str_(r[5]), 보낸시각: str_(r[7]), 오류: str_(r[8]) }); });
  var ex = []; try { ex = gwpqGet_('/api/v1/quotations?project_id=' + encodeURIComponent(gid)).map(function (x) { return { id: str_(x.id).slice(0, 8), 업체: x.vendor_name, 차수: x.round, 순서: x.sort, 단가: x.unit_price, 상태: x.status }; }); } catch (e2) { ex = [{ 오류: e2.message }]; }
  return { GWP프로젝트: gid + ' (' + str_(D[gid].code) + ')', 실행판프로젝트: pk,
    실행판_견적칸: Object.keys(Q).filter(function (k) { return k.charAt(0) !== '_'; }).map(function (k) { var q = Q[k] || {}; return k + ' · ' + str_(q.name) + ' · 단가 ' + str_(q.price) + ' · 차수 ' + str_(q.round) + ' · 담당 ' + str_(q.contact); }),
    보낼견적: mine.map(function (o) { return o.vendor + ' · ' + o.make + ' · ' + o.body.round + '차 · 순서 ' + o.body.sort + ' · 단가 ' + o.body.unit_price; }),
    못보냄: P.skip, 보낸기록: sent, GWP에있는견적: ex };
}

/* f247: 견적 저장 → 표시(gwpq:dirty) → 1분 작업이 바뀐 견적만 GWP 로. 표시가 없어도 15분마다 한 번(빠진 것 채우기) */
function gwpqMark_() { CacheService.getScriptCache().put('gwpq:dirty', '1', 3600); }
function gwpqDirtyRun_() {
  if (!gwpHasKey_()) return null;
  if (typeof gwpDown_ === 'function' && gwpDown_()) return null;      // f614(mc): GWP 꺼짐 — 표시(gwpq:dirty)는 그대로 두고 다시 켜지면 보낸다
  var c = CacheService.getScriptCache(), dirty = c.get('gwpq:dirty'), tick = c.get('gwpq:tick15');
  if (!dirty && tick) return null;
  c.remove('gwpq:dirty'); c.put('gwpq:tick15', '1', 900);          // 보내는 사이 또 저장하면 표시가 다시 생겨 다음 1분에 보낸다
  var r = gwpqSync_(true);
  try { if (r && (r.견적보냄 || (r.오류 && r.오류.length))) console.log('GWP 견적 ' + JSON.stringify(r).slice(0, 300)); } catch (eL) { /* 넘어간다 */ }
  return r;
}



/* f376: 첨부(샘플 이미지 · 요청 자료) 링크를 어디서 받는지 알아보는 1회 점검(읽기만 · GET) — 결과는 숨김 탭 _실행판_GWP첨부점검 */
function gwpAttProbe_() {
  var P = PropertiesService.getScriptProperties(); if (P.getProperty('rb.probeAtt') === 'f376' || !gwpHasKey_()) return;
  P.setProperty('rb.probeAtt', 'f376');
  var gid = 'd63f46d3-de74-43e3-95fd-04c621119647', q = encodeURIComponent(gid), origin = gwpqOrigin_(), h = gwprHeaders_(), out = {};
  var get = function (path) {
    try { var r = rbUf_(origin + path, { method: 'get', headers: h, muteHttpExceptions: true }); return { HTTP: r.getResponseCode(), 응답: String(r.getContentText() || '').slice(0, 20000) }; }
    catch (e) { return { 실패: e.message }; }
  };
  ['/api/v1/projects/' + q, '/api/v1/projects/' + q + '/attachments', '/api/v1/projects/' + q + '/files', '/api/v1/projects/' + q + '/documents', '/api/v1/projects/' + q + '/references',
    '/api/v1/attachments?project_id=' + q, '/api/v1/files?project_id=' + q, '/api/v1/documents?project_id=' + q, '/api/v1/project-files?project_id=' + q, '/api/v1/execution/requests/' + q,
    '/api/v1', '/api/v1/openapi.json'].forEach(function (p) { out[p] = get(p); });
  try { var L = gwpList_(JSON.parse(get('/api/v1/execution/requests?since=2026-11-01').응답 || '{}')); out['신규 요청 원본(이 건)'] = L.filter(function (x) { return JSON.stringify(x).indexOf(gid) > -1; }); } catch (eL) { out['신규 요청 원본'] = '오류 ' + eL.message; }
  var t = JSON.stringify(out), ss = ss_(), sh = ss.getSheetByName('_실행판_GWP첨부점검') || ss.insertSheet('_실행판_GWP첨부점검'); sh.clear();
  var rows = [['조각', 'JSON']]; for (var i = 0; i < t.length; i += 45000) rows.push([i / 45000, t.slice(i, i + 45000)]);
  sh.getRange(1, 1, rows.length, 2).setValues(rows); try { sh.hideSheet(); } catch (eH) { /* 넘어간다 */ }
}
/** f383 화면: 프로젝트를 열면 그 자리에서 GWP 첨부 링크를 맞춘다(기다리지 않게). 5분 안에 다시 열면 GWP 를 다시 부르지 않는다. 돌려줌 { added, links, names } | null(GWP 프로젝트 아님) */
function apiGwpAttNow(pk) {
  pk = str_(pk).replace(/^'/, ''); if (!pk || !gwpHasKey_()) return null;
  var D = gwpDone_(), gid = '';
  Object.keys(D).some(function (g) { if (str_(D[g].projKey).replace(/^'/, '') === pk) { gid = g; return true; } return false; });
  if (!gid || gwpDown_()) return null;      // f617: GWP 꺼짐이면 건너뜀
  var c = CacheService.getScriptCache(), added = 0;
  if (typeof gwpDown_ === 'function' && gwpDown_()) return { added: 0 };      // f614(mc): GWP 꺼짐 — 부르지 않는다(1분 작업이 다시 켜진 뒤 맞춘다)
  if (!c.get('gwpattnow:' + gid)) { if (canEdit_()) { added = gwpAttSync_(gid, pk, true); c.put('gwpattnow:' + gid, '1', 300); if (typeof mcGwpAttPub_ === 'function' && RB_MC_RAW[gid]) { try { mcGwpAttPub_(mcLinksOf_(D), gid, RB_MC_RAW[gid].d); } catch (eP) { /* 넘어간다 */ } } } }
  if (!added) return { added: 0 };
  var n = (readProgress_('sample').map['p:' + pk] || {}).notes || {}, J = function (s, d) { try { return JSON.parse(s || d); } catch (e) { return JSON.parse(d); } };
  return { added: added, links: J(n.plinks, '[]'), names: J(n.plinkn, '{}') };
}

/* ------------------------------------------------------------------
   f611(담당자): 회신 대기에 'GWP 로 보낸 날 · 회신 없이 며칠' + [GWP 다시 요청]
   · 다시 요청 = 같은 key 로 status 'open' 을 한 번 더 POST(remind: true · remindCount · remindedAt · remindedBy)
     — GWP 쪽에서 remind 를 받아 요청부서에 알림을 다시 띄우는지는 GWP 쪽 확인 필요(받기만 하고 덮어쓰기면 알림 없음)
   · 기록: _실행판_GWP회신 탭 17 · 18열(다시 요청 시각 · 다시 요청 횟수)
   ------------------------------------------------------------------ */
var RB_GWPR_HEAD2 = ['다시 요청 시각', '다시 요청 횟수'];
function gwprCell_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd HH:mm') : str_(v); }
function gwprRows18_(sh) {
  var n = sh.getLastRow() - 1; if (n < 1) return [];
  var w = Math.min(18, sh.getMaxColumns());
  return sh.getRange(2, 1, n, w).getValues().map(function (r) { while (r.length < 18) r.push(''); return r; });
}
/** 화면용: 그 프로젝트의 회신 대기별 GWP 상태 { 대기키: { st, sent, rs, rn } } */
function apiGwpWaitState(pk) {
  pk = str_(pk);
  return gwprStateAll_()[pk] || {};
}
/** f614(mc): 회신 대기 상태 전부 { 프로젝트키: { 대기키: {st,sent,rs,rn} } } — apiGwpWaitState · Supabase 사본(gwp:wait)이 같이 쓴다 */
function gwprStateAll_() {
  var c = CacheService.getScriptCache(), raw = c.get('gwpr:st'), M = null;
  if (raw) { try { M = JSON.parse(raw); } catch (e) { M = null; } }
  if (!M) {
    M = {}; var sh = ss_().getSheetByName(RB_GWPR_TAB);
    if (sh) gwprRows18_(sh).forEach(function (r) {
      var k = str_(r[0]), p = str_(r[3]).replace(/^'/, ''); if (!k || !p) return;
      (M[p] = M[p] || {})[k] = { st: str_(r[10]), sent: gwprCell_(r[11]), rs: gwprCell_(r[16]), rn: Number(r[17]) || 0 };
    });
    try { var s = JSON.stringify(M); if (s.length < 90000) c.put('gwpr:st', s, 300); } catch (e2) { /* 넘어간다 */ }
  }
  return M;
}
/** [GWP 다시 요청] — arg { keys: [대기키] } 또는 { pks: [프로젝트키] }(그 프로젝트의 회신 없는 대기 전부). 돌려줌 { ok, skip, err } */
function apiGwpRemind(arg) {
  requireEditor_();
  arg = arg || {};
  var url = gwprUrl_(); if (!/^https:\/\//.test(url)) throw new Error('GWP 회신 요청 주소가 없습니다(GWP 키 · GWP_REPLY_URL)');
  var K = {}, PK = {}; (arg.keys || []).forEach(function (k) { if (str_(k)) K[str_(k)] = 1; }); (arg.pks || []).forEach(function (p) { if (str_(p)) PK[str_(p)] = 1; });
  if (!Object.keys(K).length && !Object.keys(PK).length) return { ok: [], skip: [], err: [] };
  var c = CacheService.getScriptCache(), dk = 'gwprem:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([Object.keys(K).sort(), Object.keys(PK).sort()]))).slice(0, 20);
  if (c.get(dk)) throw new Error('방금 다시 요청했습니다 — 1분 뒤에 다시 누르세요');
  c.put(dk, '1', 60);      // 두 번 눌러 두 번 가지 않게
  var sh = gwprTab_();
  if (sh.getMaxColumns() < 18) sh.insertColumnsAfter(sh.getMaxColumns(), 18 - sh.getMaxColumns());
  if (!str_(sh.getRange(1, 17).getValue())) sh.getRange(1, 17, 1, 2).setValues([RB_GWPR_HEAD2]).setFontWeight('bold').setBackground('#d9e1f2');
  var rows = gwprRows18_(sh), at = {}; rows.forEach(function (r, i) { if (str_(r[0])) at[str_(r[0])] = { i: i, r: r }; });
  var now = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm'), who = me_(), out = { ok: [], skip: [], err: [] }, t0 = Date.now();
  gwprWaits_().forEach(function (w) {
    var mine = !!K[w.key]; if (!mine && !PK[w.projKey]) return;
    var a = at[w.key], st = a ? str_(a.r[10]) : '', nm = w.code + ' ' + w.target + ' — ' + str_(w.text).slice(0, 30);
    if (w.done) { if (mine) out.skip.push(nm + ' (이미 회신 받음)'); return; }
    if (st !== '보냄') { out.skip.push(nm + (st ? ' (' + st + ')' : ' (아직 GWP 로 안 감 — 10분 안에 올라갑니다)')); return; }
    if (Date.now() - t0 > 200000) { out.skip.push(nm + ' (시간이 모자라 다음에)'); return; }
    var cnt = (Number(a.r[17]) || 0) + 1;
    var body = { key: w.key, projectId: w.gwp, projectCode: w.code, target: /디자인/.test(w.target) ? 'design' : 'requester', targetLabel: w.target, text: w.text, dueDate: w.due, requestedBy: w.by, requestedAt: w.at, status: 'open', reply: '',
      remind: true, remindCount: cnt, remindedAt: now, remindedBy: who, sentAt: gwprCell_(a.r[11]) };
    try {
      var res = rbUf_(url, { method: 'post', headers: gwprHeaders_(), payload: JSON.stringify(body), muteHttpExceptions: true }), code = res.getResponseCode();
      if (code < 200 || code >= 300) { out.err.push(nm + ' — ' + code + ' ' + String(res.getContentText() || '').slice(0, 80)); return; }
      sh.getRange(a.i + 2, 17, 1, 2).setValues([[now, cnt]]); out.ok.push(nm + (cnt > 1 ? ' (' + cnt + '번째)' : ''));
    } catch (e) { out.err.push(nm + ' — ' + str_(e && e.message || e).slice(0, 120)); }
  });
  c.remove('gwpr:st');
  return out;
}
