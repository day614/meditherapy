/**
 * 고정값 목록 — 새 발주 · 발주 수정에서 드롭다운으로만 고르는 항목.
 * 목록은 _실행판_설정(list.*)에 쉼표로 저장, 관리자 화면에서 고친다. 목록 밖 값은 저장을 막는다.
 */

var RB_CHOICE = {
  cat:     { key: 'list.cat',     label: '구분',       def: ['완제품', '부자재', '반제품', '부재료', '임가공', '일회성'] },
  brand:   { key: 'list.brand',   label: '브랜드',     def: ['메디', '히디프'] },
  channel: { key: 'list.channel', label: '채널',       def: ['B2C', 'B2B', 'D2C', 'run', 'new'] },
  team:    { key: 'list.team',    label: '발주요청팀', def: ['B2C', 'B2B', 'D2C'] }
};
/** 브랜드별 채널 — 브랜드를 고르면 그 브랜드 채널만 고를 수 있다. 설정 'list.channelByBrand' 에 '메디: B2B, B2C, D2C / 히디프: run, new' 꼴(줄바꿈 · / 로 구분) */
var RB_CH_BY_BRAND_KEY = 'list.channelByBrand';
var RB_CH_BY_BRAND_DEF = '메디: B2B, B2C, D2C / 히디프: run, new';
function chByBrandOf_(txt) {
  var out = {};
  String(txt == null || txt === '' ? RB_CH_BY_BRAND_DEF : txt).split(/[\n\/]/).forEach(function (part) {
    var m = part.match(/^\s*([^:：]+)[:：](.*)$/);
    if (!m) return;
    var b = m[1].trim(), l = splitList_(m[2]);
    if (b && l.length) out[b] = l;
  });
  return out;
}
function chByBrandText_(map) { return Object.keys(map).map(function (b) { return b + ': ' + map[b].join(', '); }).join(' / '); }

function splitList_(s) {
  var seen = {}, out = [];
  String(s || '').split(/[,\n]/).forEach(function (x) {
    x = x.trim();
    if (x && !seen[x]) { seen[x] = 1; out.push(x); }
  });
  return out;
}

/** { cat: [...], brand: [...], channel: [...], team: [...] } */
function choicesOf_(cfg) {
  cfg = cfg || readConfig_();
  var out = {};
  Object.keys(RB_CHOICE).forEach(function (k) {
    var v = splitList_(cfg[RB_CHOICE[k].key]);
    out[k] = v.length ? v : RB_CHOICE[k].def.slice();
  });
  out.chByBrand = chByBrandOf_(cfg[RB_CH_BY_BRAND_KEY]);
  Object.keys(RB_SCHOICE).forEach(function (k) { out[k] = splitList_(cfg[RB_SCHOICE[k].key]); });   // 비어 있으면 화면이 시트에 쓰인 값으로 보여 준다
  if (out.smake && out.smake.length && out.smake.indexOf('기타') < 0) out.smake.push('기타');      // 구성에는 늘 '기타'(2026-10-26)
  return out;
}

/** 샘플 구성 · 사양 · 구분 목록(2026-10-15) — 사용자가 정한 목록을 고르기 칸에 보여 준다. 비우면 시트에 쓰인 값. 목록 밖 값도 적을 수는 있다 */
var RB_SCHOICE = {
  smake: { key: 'list.sample.make', label: '샘플 구성' },
  sspec: { key: 'list.sample.spec', label: '샘플 사양' },
  skind: { key: 'list.sample.kind', label: '샘플 구분' },
  sdept: { key: 'list.sample.dept', label: '요청부서' }        // 신규 프로젝트 요청 정보 — 요청부서 고르기(2026-10-27)
};
function apiSetSampleChoices(lists) {
  requireEditor_();
  if (typeof csetDbOn_ === 'function' && csetDbOn_()) {      // 작업자 C: Supabase 원본(rb_cset) — 같은 규칙 · 이력 · 목록 사본은 SQL 이 한 트랜잭션, 설정 탭은 바로 맞춤
    var rS = csetSrv_('schoices', lists || {});
    if (rS) { try { csetDbSync_(true); } catch (eS) { /* 1분 작업이 */ } delete rS.direct; return rS; }
  }
  var lock = pdLock_();
  waitLock_(lock);
  try {
    var before = choicesOf_(), patch = {}, hist = [];
    Object.keys(RB_SCHOICE).forEach(function (k) {
      if (!lists || lists[k] == null) return;
      var v = splitList_(lists[k]).map(function (x) { return x.slice(0, 60); }).slice(0, 200);
      if (v.join(', ') === (before[k] || []).join(', ')) return;
      patch[RB_SCHOICE[k].key] = v.join(', ');
      hist.push({ kind: '설정', item: RB_SCHOICE[k].label + ' 목록', before: (before[k] || []).join(', '), after: v.join(', '), where: RB.T_CONFIG });
    });
    if (Object.keys(patch).length) {
      writeConfigNoLock_(patch);
      try { appendHist_(hist); } catch (e) { /* 넘어간다 */ }
    }
  } finally {
    lock.releaseLock();
  }
  try { if (typeof smConfPublish_ === 'function') smConfPublish_(true); } catch (eP) { /* 1분 작업이 10분 안에 */ }      // f581: 직접 저장 함수가 옛 목록(최대 10분)으로 막던 것
  return choicesOf_();
}

/** p 에 들어 있는(빈칸 아닌) 고정값 항목이 목록 안인지. 밖이면 throw. */
var RB_CHOICES_MEMO = null;
function checkChoices_(p) {
  // 한 번 실행되는 동안 목록은 한 번만 만든다. 설정 캐시가 있으면 설정 탭을 열지 않는다.
  // (예전에는 지급 줄마다 설정 탭을 다시 읽어, 채널이 든 줄이 많으면 저장이 그만큼 느려졌다)
  if (!RB_CHOICES_MEMO) {
    var mc = cacheGet_(metaKey_('po'));
    RB_CHOICES_MEMO = choicesOf_(mc && mc.cfg ? mc.cfg : null);
  }
  var ch = RB_CHOICES_MEMO;
  if (p && p.brand != null) p.brand = brandFix_(p.brand);      // 옛 이름(메디테라피)은 메디로
  var bad = checkChoicesBad_(p, ch);
  // 작업자 C: 목록 원본이 Supabase 면 캐시(meta:)가 방금 저장 전 값일 수 있다 — 막기 전에 원본으로 한 번 더
  if (bad.length && typeof csetDbOn_ === 'function' && csetDbOn_() && !RB_CHOICES_MEMO._fresh) {
    try { RB_CSET_MEMO = null; RB_CHOICES_MEMO = choicesOf_(readConfig_()); RB_CHOICES_MEMO._fresh = 1; bad = checkChoicesBad_(p, RB_CHOICES_MEMO); } catch (eF) { /* 아래 오류로 */ }
  }
  if (bad.length) throw new Error(bad.join(' · ') + ' 은(는) 목록에 없는 값입니다. 드롭다운에서 골라 주세요(목록은 관리자 화면에서 바꿉니다).');
}
function checkChoicesBad_(p, ch) {
  var bad = [];
  Object.keys(RB_CHOICE).forEach(function (k) {
    if (!p || p[k] == null) return;
    var v = str_(p[k]);
    if (v && ch[k].indexOf(v) < 0) bad.push(RB_CHOICE[k].label + ' "' + v + '"');
  });
  // 브랜드 · 채널을 같이 넣으면(새 발주 등) 그 브랜드 채널인지도 본다
  if (p && str_(p.brand) && str_(p.channel) && ch.chByBrand && ch.chByBrand[str_(p.brand)] && ch.chByBrand[str_(p.brand)].indexOf(str_(p.channel)) < 0) {
    bad.push('채널 "' + str_(p.channel) + '"(' + str_(p.brand) + ' 채널은 ' + ch.chByBrand[str_(p.brand)].join(', ') + ')');
  }
  return bad;
}

/** 관리자: 목록 저장. lists: { cat: '완제품, 부자재', ... } */
function apiSetChoices(lists) {
  requireAdmin_();
  if (typeof csetDbOn_ === 'function' && csetDbOn_()) {      // 작업자 C: Supabase 원본(rb_cset)
    var rC = csetSrv_('choices', lists || {});
    if (rC) { try { csetDbSync_(true); } catch (eS) { /* 1분 작업이 */ } delete rC.direct; return rC; }
  }
  // 이전 목록 읽기 → 쓰기를 한 잠금 안에서(두 관리자가 동시에 저장하면 이력의 '이전 값'이 어긋났다)
  var lock = pdLock_();
  waitLock_(lock);
  var out; try { out = setChoicesLocked_(lists); } finally { lock.releaseLock(); }
  try { if (typeof odListsPublish_ === 'function') odListsPublish_(true); } catch (eP) { /* 1분 작업이 10분 안에 */ }      // f581: 발주 수정 직접 저장이 옛 목록으로 막지 않게
  return out;
}
function setChoicesLocked_(lists) {
  var patch = {}, before = choicesOf_();
  Object.keys(RB_CHOICE).forEach(function (k) {
    if (!lists || lists[k] == null) return;
    var v = splitList_(lists[k]);
    if (!v.length) throw new Error(RB_CHOICE[k].label + ' 목록이 비었습니다.');
    patch[RB_CHOICE[k].key] = v.join(', ');
  });
  if (lists && lists.chByBrand != null) {
    var mp = chByBrandOf_(lists.chByBrand), master = (patch[RB_CHOICE.channel.key] ? splitList_(patch[RB_CHOICE.channel.key]) : before.channel);
    Object.keys(mp).forEach(function (b) { mp[b].forEach(function (c) { if (master.indexOf(c) < 0) throw new Error('브랜드별 채널의 "' + c + '"(' + b + ')는 채널 목록에 없습니다. 채널 목록에 먼저 넣어 주세요.'); }); });
    patch[RB_CH_BY_BRAND_KEY] = chByBrandText_(mp);
  }
  writeConfigNoLock_(patch);
  var after = choicesOf_();
  appendHist_(Object.keys(patch).filter(function (key) { return key !== RB_CH_BY_BRAND_KEY; }).map(function (key) {
    var k = Object.keys(RB_CHOICE).filter(function (x) { return RB_CHOICE[x].key === key; })[0];
    return { kind: '설정', item: RB_CHOICE[k].label + ' 목록', before: before[k].join(', '), after: after[k].join(', '), where: RB.T_CONFIG };
  }));
  return after;
}


/**
 * 브랜드 이름 하나로(2026-10-28 담당자) — 발주 · 샘플 브랜드 '메디테라피' 는 '메디' 로 쓴다.
 * BOM 의 브랜드(품목코드 첫 글자 M 짐작)는 그대로 둔다.
 */
var RB_BRAND_ALIAS = { '메디테라피': '메디' };
function brandFix_(v) { var s = str_(v); return RB_BRAND_ALIAS.hasOwnProperty(s) ? RB_BRAND_ALIAS[s] : s; }
/** 1회: 발주 · 샘플 · 진행 · 지급 · 품목 탭의 브랜드 칸과 브랜드 목록 설정에서 옛 이름을 바꾼다(다시 돌아도 바꿀 게 없으면 그만) */
var RB_BRAND_FIX_PROP = 'fix.brand1028';

/* f843(담당자 "전체화면 업체명 통일화"): 업체명 통일 규칙 — 화면(PageHtml vnFix)과 같다. 저장할 때 업체명을 이 이름으로 · 동시 수정 확인도 같은 업체면 같은 값으로 */
var RB_VN_MAP = {"씨엔씨":"씨앤씨인터내셔널","씨엔씨인터내셔널":"씨앤씨인터내셔널","우성":"우성플라테크","씨앤씨":"씨앤씨인터내셔널","웰코스춘천공장":"웰코스","코스메카코리아":"코스메카","다원전자":"다원","신원피엔피":"신원피앤피","펌택코리아":"펌텍코리아","펌택":"펌텍코리아","ips":"아이피에스","hc에이치씨":"에이치씨","럭스팩코리아":"럭스팩","창신플라텍":"창신","에이바이오머티리얼즈":"에이바이오","그린피엔엘":"위드그린피엔엘","승명":"승명실업","성진":"성진인쇄","콜마":"한국콜마",
    "중국히어로":"중국 HERO","중국hero":"중국 HERO","중국acetec":"중국 ACE-TEC","guangdongacetec":"중국 ACE-TEC","중국guangdongacetec":"중국 ACE-TEC","중국tinda":"중국 TINDA","tindaguangzhouplastic":"중국 TINDA","중국tindaguangzhouplastic":"중국 TINDA",
    "중국qiaolei":"중국 QIAOLEI","guangdongqiaoleipackagingtechnology":"중국 QIAOLEI","중국guangdongouxinmaypacktech":"중국 옥시메이","guangdongouxinmaypacktech":"중국 옥시메이","중국aoxinmei":"중국 옥시메이","중국옥시메이":"중국 옥시메이","중국oux":"중국 옥시메이",
    "중국hongxin":"중국 홍씬","중국홍씬":"중국 홍씬","홍씬":"중국 홍씬","중국shangaofeng":"중국 SHANGAOFENG"};
function vnFix_(s) {
  if (typeof s !== 'string' || !s) return s;
  var t = s.replace(/\s+/g, ' ').trim(), t0 = t;
  t = t.replace(/^(\(주\)|㈜|주식회사|\(유\)|유한회사)\s*/, '').replace(/\s*(\(주\)|㈜|주식회사|\(유\)|유한회사)$/, '').replace(/,?\s*(co\.?\s*,?\s*(ltd|limited)\.?|limited|inc\.?|corp\.?)$/i, '').trim() || t0;
  var k = t.toLowerCase().replace(/[\s.,·_\-()（）\[\]]/g, '');
  if (RB_VN_MAP.hasOwnProperty(k)) return RB_VN_MAP[k];
  var D = typeof vnDyn_ === 'function' ? vnDyn_() : {}; if (D.hasOwnProperty(k)) return D[k];      // f847: 새 업체 검토에서 '기존 업체로 합치기' 한 이름
  var m = /^중국\s*[_(（]?\s*(.*?)\s*[)）]?$/.exec(t);
  if (m && m[1] && !/[()]/.test(m[1])) return '중국 ' + (/[a-z]/i.test(m[1]) ? m[1].toUpperCase() : m[1]);
  return t;
}
