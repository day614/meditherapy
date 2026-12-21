/**
 * ============================================================
 * 회사 맞춤 설정(2026-11-03 f164p3) — 다른 회사가 설치해 쓸 때 바꿀 수 있게 뺀 값
 * ------------------------------------------------------------
 *  예전엔 코드에 박혀 있던 회사 프로세스 값(단계 · 항목 이름으로 날짜 짐작, BOM 확인 항목 이름, 품의번호 · 결재문서번호 형식,
 *  중국 업체 통화 · 배수 · 선금, 업체별 지급일, AP 에서 뺄 진행상태, 입고예정 변경 때 다시 확인할 항목, 단계 새 순서 옮기기)을
 *  _실행판_설정 탭의 열쇠로 뺐다. 관리자 [설정] → [회사 맞춤]에서 바꾼다.
 *  · 열쇠가 설정 탭에 없으면 기본값(= 예전 동작) · 빈칸으로 저장하면 그 규칙을 쓰지 않는다(아래 off 설명).
 *  · 읽기는 시트를 따로 열지 않는다: readConfig_ 가 읽을 때 같이 담아 두고(customSeen_), 그 전이면 스크립트 속성(rb.custom)의 사본을 쓴다.
 * ============================================================
 */
var RB_CUSTOM = [
  { k: 'dates.words.submitted', def: '상신, 작성', g: '날짜 짐작', label: '상신일 항목 낱말', hint: '[상신일 · 승인일 칸을 띄울 단계]에서 이름에 이 낱말이 든 항목에 상신일을 붙입니다(쉼표로 구분). 빈칸이면 짐작하지 않음 — 단계 편집에서 항목마다 날짜를 직접 고르세요.' },
  { k: 'dates.words.approved', def: '승인', g: '날짜 짐작', label: '승인일 항목 낱말', hint: '위와 같은 단계에서 승인일을 붙일 항목 낱말.' },
  { k: 'dates.words.ordered', def: '발주서, 발송', g: '날짜 짐작', label: '발주일 단계 · 항목 낱말', hint: '[발주일 칸을 띄울 단계]를 비워 두면 이름에 이 낱말이 든 단계를 쓰고, 그 단계에서 이 낱말이 든 항목에 발주일을 붙입니다.' },
  { k: 'dates.reqRe', def: '데이터\\s*파일\\s*이관|디자인\\s*검토\\s*시트', g: '날짜 짐작', re: 1, label: '요청일 항목(정규식)', hint: '이름이 이 정규식에 맞는 항목에 요청일 칸을 붙입니다. 빈칸이면 붙이지 않음.' },
  { k: 'bom.itemRe', def: '^BOM\\s*확인', g: '단계 항목', re: 1, label: 'BOM 확인 항목(정규식)', hint: '1단계에서 이름이 이 정규식에 맞는 항목을 BOM 확인 항목으로 봅니다(품의 상신 전에 BOM 확인을 요구). 단계 편집에서 항목에 [BOM 확인]을 켜면 이름과 관계없이 그 항목. 빈칸 + 켠 항목 없음 = BOM 확인 안 함.' },
  { k: 'bom.viewRe', def: 'BOM', g: '단계 항목', re: 1, label: '[BOM 보기] 붙일 항목(정규식)', hint: '1단계에서 이름이 이 정규식에 맞는 첫 항목 옆에 [BOM 보기] 단추를 붙입니다(BOM 확인 항목이 있으면 그 항목).' },
  { k: 'eta.resetRe', def: '지급일|재고\\s*시트', g: '단계 항목', re: 1, label: '입고예정 변경 때 다시 확인할 항목(정규식)', hint: '[입고예정이 바뀌면 다시 확인]을 켠 단계에서 이름이 이 정규식에 맞는 항목의 체크만 풉니다. 빈칸이면 풀지 않음.' },
  { k: 'doc.noRe', def: '', g: '품의 · 결재', re: 1, label: '품의번호 형식(정규식)', hint: '품의번호를 넣을 때 이 정규식에 맞아야 합니다(예: ^[A-Z]+\\d*-). 빈칸이면 형식을 보지 않습니다.' },
  { k: 'doc.approvalWord', def: '', g: '품의 · 결재', label: '결재문서번호에만 있는 글자', hint: '이 글자가 든 값은 결재문서번호로 보고 품의번호 칸에 못 넣게 막습니다(예: 회사 이름). 빈칸이면 막지 않음.' },
  { k: 'doc.approvalRe', def: '\\d{4}-\\d+', g: '품의 · 결재', re: 1, label: '결재문서번호 형식(정규식)', hint: '[상신 완료]에서 넣는 결재문서번호가 이 정규식에 맞아야 합니다. 빈칸이면 형식을 보지 않습니다.' },
  { k: 'vendor.cnyWord', def: '중국', g: '통화 · 지급', label: '위안 업체 표시 낱말', hint: '업체명에 이 낱말이 들면 기본 통화 위안 · 부가세 0 · 아래 배수 · 선금 비율을 씁니다. 빈칸이면 업체명으로 짐작하지 않음(통화는 건마다 고름).' },
  { k: 'vendor.cnyMul', def: '200', g: '통화 · 지급', num: 1, label: '위안 업체 잔금 배수', hint: '새 발주에서 잔금을 비워 자동으로 잡을 때(위안 단가 × 수량) 원화로 바꾸는 배수. 비우면 200.' },
  { k: 'vendor.cnyPrePct', def: '30', g: '통화 · 지급', num: 1, label: '위안 업체 기본 선금 %', hint: '새 발주에서 위안 업체의 기본 선금 비율(%). 그 밖 업체는 0%.' },
  { k: 'pay.dayRule', def: '', g: '통화 · 지급', label: '업체별 지급일', hint: '업체명 낱말=지급일(일) — 쉼표로 여럿(예: ○○제약=15, ○○산업=10). 맞는 업체는 지급월의 그 날, 그 밖은 말일. 빈칸이면 모두 말일.' },
  { k: 'ap.excludeStates', def: '계획, 상신, 취소', g: '통화 · 지급', label: 'AP 에서 뺄 진행상태', hint: '발주 DB 진행상태가 이 값인 건은 AP(매입예정)에 넣지 않습니다(취소 건의 이미 받은 입고 줄은 넣음). 쉼표로 구분.' },
  { k: 'steps.autoV2', def: '1', g: '단계', label: '예전 회사 단계 새 순서로 옮기기', hint: '1 = 단계 ID s2 · s3 · st79000037 모양(첫 설치 양식)이면 10분 작업이 한 번 새 순서(발주 준비 · 품의 상신 / 발주서 발송 / 생산)로 옮깁니다. 0 = 옮기지 않음(단계를 직접 짠 회사).' }
];
var RB_CUSTOM_PROP = 'rb.custom';
var RB_CUSTOM_MEMO = null;

function customDef_(k) { for (var i = 0; i < RB_CUSTOM.length; i++) if (RB_CUSTOM[i].k === k) return RB_CUSTOM[i]; return null; }

/** readConfig_ 가 설정 탭을 읽을 때마다 부른다 — 맞춤 값만 담아 두고, 스크립트 속성 사본이 다르면 고친다(시트를 더 열지 않는다) */
function customSeen_(map) {
  var o = {};
  RB_CUSTOM.forEach(function (d) { if (map && map[d.k] !== undefined) o[d.k] = String(map[d.k]); });
  RB_CUSTOM_MEMO = o;
  try {
    var js = JSON.stringify(o), P = PropertiesService.getScriptProperties();
    if ((P.getProperty(RB_CUSTOM_PROP) || '{}') !== js) P.setProperty(RB_CUSTOM_PROP, js);
  } catch (e) { /* 속성을 못 써도 이번 실행은 메모로 */ }
}
function customMap_() {
  if (RB_CUSTOM_MEMO) return RB_CUSTOM_MEMO;
  var o = null;
  try { var mc = cacheGet_(metaKey_('po')); if (mc && mc.cfg) { o = {}; RB_CUSTOM.forEach(function (d) { if (mc.cfg[d.k] !== undefined) o[d.k] = String(mc.cfg[d.k]); }); } } catch (e) { o = null; }
  if (!o) { try { o = JSON.parse(PropertiesService.getScriptProperties().getProperty(RB_CUSTOM_PROP) || '{}') || {}; } catch (e2) { o = {}; } }
  RB_CUSTOM_MEMO = o;
  return o;
}
/** 맞춤 값(글자) — 설정에 없으면 기본값 */
function custom_(k, cfg) {
  var src = cfg || customMap_();
  if (src && src[k] !== undefined && src[k] !== null) return String(src[k]);
  var d = customDef_(k);
  return d ? d.def : '';
}
function customList_(k, cfg) { return String(custom_(k, cfg)).split(/[,，\n]/).map(function (x) { return x.trim(); }).filter(String); }
/** 정규식 맞춤 값 — 빈칸 · 잘못된 식이면 null(규칙을 쓰지 않음) */
function customRe_(k, cfg, flags) {
  var s = custom_(k, cfg);
  if (!s) return null;
  try { return new RegExp(s, flags || ''); } catch (e) { return null; }
}
function customNum_(k, cfg) { var n = Number(String(custom_(k, cfg)).replace(/[, ]/g, '')); if (!(n >= 0) || custom_(k, cfg) === '') n = Number(customDef_(k).def); return n; }

/** 화면에 넘길 맞춤 값(기본값을 채운 것) */
function customView_(cfg) {
  var o = {};
  RB_CUSTOM.forEach(function (d) { o[d.k] = custom_(d.k, cfg || customMap_()); });
  return o;
}
/** 관리자 화면 칸 정의(이름 · 묶음 · 설명 · 기본값) */
function customDefsView_() { return RB_CUSTOM.map(function (d) { return { k: d.k, g: d.g, label: d.label, hint: d.hint, def: d.def, re: !!d.re, num: !!d.num }; }); }

/** apiSaveConfig 에서: 맞춤 열쇠 값 검사 · 다듬기. 맞춤 열쇠가 아니면 undefined */
function customClean_(k, v) {
  var d = customDef_(k); if (!d) return undefined;
  v = String(v == null ? '' : v).trim().slice(0, 300);
  if (d.re && v) { try { new RegExp(v); } catch (e) { throw new Error(d.label + ' 정규식이 잘못됐습니다: ' + e.message); } }
  if (d.num && v !== '' && !(Number(v.replace(/[, ]/g, '')) >= 0)) throw new Error(d.label + ' 은(는) 숫자로 넣어 주세요.');
  if (k === 'pay.dayRule' && v) v.split(/[,，\n]/).forEach(function (p) { p = p.trim(); if (p && !/^[^=]+=\s*([1-9]|[12]\d|3[01])\s*$/.test(p)) throw new Error('업체별 지급일은 "업체 낱말=일(1~31)" 꼴로 넣어 주세요: ' + p); });
  return v;
}

/* ---------- 규칙 도움 함수 ---------- */
/** 위안 업체인가(업체명에 맞춤 낱말) — 낱말이 빈칸이면 아니다 */
function cnyVendor_(vendor) { var w = custom_('vendor.cnyWord'); return !!w && String(vendor == null ? '' : vendor).indexOf(w) > -1; }
/** 위안 업체 잔금 배수(예전 RB.CHINA_MULTIPLIER) */
function cnyMul_() { var n = customNum_('vendor.cnyMul'); return n > 0 ? n : RB.CHINA_MULTIPLIER; }
/** 업체별 지급일 — 맞는 규칙의 일(숫자), 없으면 0(말일) */
function payDayOf_(vendor) {
  var v = String(vendor == null ? '' : vendor), day = 0;
  customList_('pay.dayRule').some(function (p) { var m = /^([^=]+)=\s*(\d+)\s*$/.exec(p); if (m && v.indexOf(m[1].trim()) > -1) { day = Number(m[2]); return true; } return false; });
  return day;
}
/** 결재문서번호처럼 보이는 값(품의번호 칸에 넣으면 안 됨) */
function docApprovalLike_(v) { var w = custom_('doc.approvalWord'); return !!w && String(v || '').indexOf(w) > -1; }
