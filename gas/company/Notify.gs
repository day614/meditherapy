/**
 * ============================================================
 * 슬랙 알림 — 신규 제품 코드 채번 (2026-11-10 담당자 · 회사용만)
 * ------------------------------------------------------------
 *  · 품목 DB 에 새 완제품 코드(예: M0247AA1)가 들어가면(appendItems_) 대기열에 넣고, 1분 작업(bomLaterDrainIn_)이 모아 보낸다.
 *    저장 응답 안에서는 슬랙을 부르지 않는다(잠금 안 · 느려짐).
 *  · 보낼 곳: 슬랙 Incoming Webhook 주소 — 스크립트 속성(slack.newCodeHook)에만 둔다(시트 · 화면에 안 나감).
 *    관리자 화면 [설정] → 슬랙 알림 칸에서 넣고 · 시험 보내기 · 끈다. 비어 있으면 아무것도 안 한다.
 *  · 새로 채번된 제품 코드만(2026-11-10 담당자): 코드 형식이 완제품(M0247AA1 — 영문 1 · 숫자 4 · 영문 2 · 번호)이고
 *    등록 출처가 채번(RB_SLACK_NEW_SRC)일 때. 품목 DB 에 빠져 있던 기존 코드를 넣는 등록(확인 후 등록 · 발주 등록 · 품목코드 입력 ·
 *    되돌리기 · 옮김 · 미사용)은 보내지 않는다.
 * 개인용(빈 시트판)에는 이 파일을 넣지 않는다 — 부르는 쪽은 typeof 로 있을 때만 부른다.
 * ============================================================
 */
var RB_SLACK_NEWCODE = 'slack.newCodeHook';
var RB_SLACK_NEW_SRC = /^(실행판 신제품 BOM|실행판 새 품목코드|신규코드 발급|실행판 신제품 등록|BOM 검사 · 코드 새로 채번|BOM 보기 · 새 코드|BOM 보기 · 제품코드|BOM 정정 · 새 번호)/;

function slackNewCodeHook_() {
  try { return PropertiesService.getScriptProperties().getProperty(RB_SLACK_NEWCODE) || ''; } catch (e) { return ''; }
}

/** appendItems_ 가 넣은 줄 → 완제품 코드만 대기열에(못 넣으면 바로 보낸다 · 실패는 넘어간다) */
function slackNewCodeLater_(rows, src) {
  if (!rows || !rows.length || !RB_SLACK_NEW_SRC.test(str_(src)) || /옮김|미사용/.test(str_(src)) || !slackNewCodeHook_()) return;
  var items = rows.filter(function (r) {
    return /^[A-Z]\d{4}[A-Z]{2}\d+$/.test(str_(r[0]).toUpperCase());       // 완제품 코드 형식만(구분 칸이 '완제품'이어도 형식이 아니면 뺀다)
  }).map(function (r) {
    return { code: str_(r[0]), name: str_(r[1]), brand: str_(r[2]), barcode: str_(r[6]), who: str_(r[10]).split('@')[0], src: str_(src), at: new Date().toISOString() };
  });
  if (!items.length) return;
  try { PropertiesService.getScriptProperties().setProperty('rb.slackQ', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + items.map(function (x) { return x.code; }).join(',').slice(0, 120)); } catch (eQ) { /* 넘어간다 */ }
  if (typeof bomLater_ === 'function' && bomLater_({ k: 'slackcode', items: items })) return;
  try { slackNewCodeSend_(items); } catch (e) { try { console.log('슬랙 신규 코드 알림 실패: ' + e.message); } catch (e2) { /* 넘어간다 */ } }
}

/** 슬랙으로 한 번에 보낸다. 보낸 건수. 주소가 없으면 0 */
function slackNewCodeSend_(items) {
  var url = slackNewCodeHook_();
  if (!url || !items || !items.length) return 0;
  var esc = function (s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  // f329(2026-11-11 담당자): 바코드도 같이 — 보내는 때(1분 뒤) 품목 DB 에서 읽는다(채번 순간엔 비어 있을 때가 많다)
  var bc = {};
  try { var shI = sheet_(RB_ITEM.TAB), lrI = shI ? shI.getLastRow() : 0; if (lrI > 1) shI.getRange(2, 1, lrI - 1, 7).getValues().forEach(function (r) { var c = itemCodeKey_(r[0]); if (c) bc[c] = str_(r[6]); }); } catch (eB) { bc = {}; }
  var lines = items.slice(0, 30).map(function (x) {
    var b = bc[itemCodeKey_(x.code)] || str_(x.barcode);
    return '• `' + esc(x.code) + '` ' + esc(x.name) + (x.brand ? ' · ' + esc(x.brand) : '') + ' · 바코드 ' + (b ? '`' + esc(b) + '`' : '미입력') + (x.who ? ' — ' + esc(x.who) : '') + (x.src ? '  _(' + esc(x.src) + ')_' : '');
  });
  var men = ''; try { men = slackNewCodeMentions_(); } catch (eMn) { men = ''; }      // f587: 물류 · 운영기획 팀 호출
  var text = (men ? men + '\n' : '') + ':new: *신규 제품 코드 ' + items.length + '건 채번*\n' + lines.join('\n') + (items.length > 30 ? '\n… 외 ' + (items.length - 30) + '건' : '');
  var r = rbUf_(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ text: text }), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('슬랙 응답 ' + r.getResponseCode() + ' ' + String(r.getContentText() || '').slice(0, 200));
  try { PropertiesService.getScriptProperties().setProperty('rb.slackLast', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + items.map(function (x) { return x.code; }).join(',').slice(0, 120)); } catch (eL) { /* 넘어간다 */ }
  return items.length;
}

/**
 * f587(담당자): 신규 제품 코드 알림에 슬랙 사용자 그룹 호출 — @team_logistics_domestic @team_operation_planning
 * 슬랙은 그룹 호출을 그룹 ID(<!subteam^S…>)로만 알린다 — 슬랙 봇 토큰(slack.botToken · 권한 usergroups:read)이 있으면 이름으로 ID 를 찾아 6시간 기억,
 * 없거나 못 찾으면 글자 '@이름'만(알림은 안 울림). 기본 = 담당자가 준 그룹 ID 두 개(S0A440U6QJE · S0BF7D60EN4 — 2026-11-23) · 스크립트 속성 slack.newCodeGroups 로 바꿀 수 있다
 */
function slackNewCodeMentions_() {
  var P = PropertiesService.getScriptProperties(), L = String(P.getProperty('slack.newCodeGroups') || 'S0A440U6QJE, S0BF7D60EN4').split(/[,\s]+/).map(function (x) { return x.replace(/^@/, '').trim(); }).filter(String);
  if (!L.length) return '';
  var ids = {}, c = CacheService.getScriptCache(), hit = c.get('slk:sg');
  if (hit) { try { ids = JSON.parse(hit) || {}; } catch (e) { ids = {}; } }
  else if (P.getProperty('slack.botToken')) {
    try { (slackApi_('usergroups.list', {}).usergroups || []).forEach(function (g) { if (g && g.handle) ids[String(g.handle).toLowerCase()] = g.id; }); c.put('slk:sg', JSON.stringify(ids), 21600); }
    catch (e2) { try { P.setProperty('rb.slackGroupErr', String(e2.message).slice(0, 200)); } catch (e3) { /* 넘어간다 */ } }
  }
  return L.map(function (h) { if (/^S[A-Z0-9]{6,}$/.test(h)) return '<!subteam^' + h + '>'; var id = ids[h.toLowerCase()]; return id ? '<!subteam^' + id + '|@' + h + '>' : '@' + h; }).join(' ');
}
/** 1분 작업: 대기열에서 모은 것 보내기(실패하면 다시 대기열에 — 하루 지난 건 버린다) */
function slackNewCodeDrain_(items) {
  if (!items || !items.length) return;
  try { slackNewCodeSend_(items); }
  catch (e) {
    try { PropertiesService.getScriptProperties().setProperty('rb.slackErr', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + String(e.message).slice(0, 250)); } catch (eE) { /* 넘어간다 */ }
    var keep = items.filter(function (x) { return !x.at || Date.now() - Date.parse(x.at) < 86400000; });
    if (keep.length && typeof bomLater_ === 'function') bomLater_({ k: 'slackcode', items: keep });
    try { console.log('슬랙 신규 코드 알림 실패(다음 1분에): ' + e.message); } catch (e2) { /* 넘어간다 */ }
  }
}

/** 관리자: 알림 주소 저장(빈칸 = 끄기) */
function apiSlackHookSet(url) {
  requireAdmin_();
  // 붙여 넣은 글 안에서 주소만 뽑는다(앞뒤 빈칸 · 보이지 않는 글자 · curl 예시째로 붙여도) — 2026-11-10 정확히 붙여도 막힌 일
  var raw = String(url == null ? '' : url).replace(/[\u200B-\u200D\uFEFF\s]+/g, ' ').trim();
  var m = raw.match(/https:\/\/hooks\.slack\.com\/(services|triggers|workflows)\/[A-Za-z0-9_\/-]+/);
  url = m ? m[0] : '';
  if (raw && !url) throw new Error('슬랙 웹훅 주소(https://hooks.slack.com/services/…)가 보이지 않습니다 — Incoming Webhooks 화면의 Webhook URL [Copy] 로 복사해 넣어 주세요. (받은 글 앞부분: ' + raw.slice(0, 30).replace(/(services\/)\S+/, '$1…') + ')');
  var P = PropertiesService.getScriptProperties(), was = !!P.getProperty(RB_SLACK_NEWCODE);
  if (url) P.setProperty(RB_SLACK_NEWCODE, url); else P.deleteProperty(RB_SLACK_NEWCODE);
  try { writeAudit_(RB.T_CONFIG, 1, 1, '슬랙 신규 제품 코드 알림', was ? '켬' : '끔', url ? '켬(주소 바꿈)' : '끔'); } catch (e) { /* 넘어간다 */ }
  return { on: !!url };
}

/** 관리자: 시험 보내기 */
function apiSlackHookTest() {
  requireAdmin_();
  if (!slackNewCodeHook_()) throw new Error('슬랙 알림 주소가 비어 있습니다 — 먼저 저장해 주세요.');
  slackNewCodeSend_([{ code: 'TEST0000AA1', name: '알림 시험 — 실행판 설정에서 보냄', who: (me_() || '').split('@')[0] }]);
  return { ok: true };
}

/* ============================================================
 * f584(2026-11-23 담당자): 소싱 — 담당자별 '일주일 안에 샘플을 줘야 하는(전달예정일) 품목' 슬랙 알림 · 매일 오후 4시
 *  · 대상: 샘플 회차 줄 중 상태 진행중 · 샘플 수신일(전달일) 빈칸 · 전달예정일이 오늘 ~ 7일 뒤(이미 지난 것은 '기한 지남'으로 같이)
 *    완료 · 드롭한 프로젝트는 뺀다. 담당자(샘플 줄 담당) 별로 묶어 한 메시지.
 *  · 보낼 곳: 스크립트 속성 slack.sampleHook(없으면 신규 제품 코드 알림 주소와 같은 채널)
 *  · 1분 작업이 오후 4시가 지나면 하루 한 번(rb.slackDueDay = 보낸 날) · 실패하면 저녁 8시까지 다음 1분에 다시
 * ============================================================ */
var RB_SLACK_SAMPLEHOOK = 'slack.sampleHook';
function slackSampleHook_() { return ''; }      // f585(담당자): 채널(전사 방)로 보내지 않는다 — 담당자 각자 DM 으로만(slackDueDm_)
/** 담당자별 목록 { 담당: [ { d, late, name, vendor, make, opt, rnd } ] } · 날짜 범위 */
function slackSampleDueList_() {
  var sh = sheet_(RB.SAMPLE_TAB); if (!sh) return { by: {}, n: 0 };
  var C = sampleColsFast_(sh), K = C.K, n = sh.getLastRow() - C.hr; if (n < 1) return { by: {}, n: 0 };
  var vals = sh.getRange(C.hr + 1, 1, n, C.lc).getValues(), PM = {};
  try { PM = readProgress_('sample').map || {}; } catch (eP) { PM = {}; }
  var t = new Date(), today = new Date(t.getFullYear(), t.getMonth(), t.getDate()), end = new Date(today.getTime() + 7 * 864e5);
  // f586(담당자): 담당 미지정 · 업체 미정 줄은 기한 상관없이 '공통'으로 모든 담당자에게 · 그 밖은 담당자별 일주일 안(기한 지남 포함)
  var by = {}, cnt = 0, common = [], owners = {};
  vals.forEach(function (r) {
    if (!str_(r[K.name])) return;
    if (K.status >= 0 && str_(r[K.status]) && str_(r[K.status]) !== '진행중') return;
    if (K.doneAt >= 0 && str_(r[K.doneAt])) return;
    var pk = sampleRowKey_(r, K), rec = PM['p:' + pk];
    if (rec && rec.checks && rec.checks._done) return;          // 완료 · 드롭 프로젝트
    var who0 = K.owner >= 0 ? str_(r[K.owner]) : '', ven0 = K.vendor >= 0 ? str_(r[K.vendor]) : '';
    var noWho = !who0 || who0 === '미지정', noVen = !ven0 || ven0 === '업체 미정' || ven0 === '미정';
    if (!noWho) owners[who0] = 1;
    var d = K.planAt >= 0 ? toDate_(r[K.planAt]) : null; if (d) d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var it = { d: d, late: !!d && d < today, name: str_(r[K.name]), vendor: ven0 || '업체 미정', who: noWho ? '담당 미지정' : who0,
      make: K.make >= 0 ? str_(r[K.make]) : '', opt: K.opt >= 0 ? str_(r[K.opt]) : '', rnd: K.rnd >= 0 ? str_(r[K.rnd]) : '' };
    if (noWho || noVen) { common.push(it); return; }
    if (!d || d > end) return;
    (by[who0] = by[who0] || []).push(it); cnt++;
  });
  var byD = function (a, b) { return (a.d ? a.d.getTime() : 9e15) - (b.d ? b.d.getTime() : 9e15); };
  Object.keys(by).forEach(function (w) { by[w].sort(byD); }); common.sort(byD);
  return { by: by, n: cnt, from: today, to: end, common: common, owners: Object.keys(owners) };
}
function slackSampleDueText_(L) {
  var esc = function (s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var md = function (d) { return Utilities.formatDate(d, 'Asia/Seoul', 'MM/dd') + '(' + '일월화수목금토'.charAt(Number(Utilities.formatDate(d, 'Asia/Seoul', 'u')) % 7) + ')'; };
  var head = ':package: *샘플 전달 예정 — 일주일 안 (' + Utilities.formatDate(L.from, 'Asia/Seoul', 'MM/dd') + ' ~ ' + Utilities.formatDate(L.to, 'Asia/Seoul', 'MM/dd') + ')*';
  var md2 = function (x) { return x.d ? (x.late ? ':warning: ' + md(x.d) + ' 기한 지남 · ' : md(x.d) + ' ') : '기한 없음 · '; };
  var comTx = (L.common && L.common.length) ? '\n\n*담당 미지정 · 업체 미정 — 모두 확인* (' + L.common.length + '건)\n' + L.common.slice(0, 40).map(function (x) {
      var lbl = [x.make, x.rnd ? x.rnd + (String(x.rnd).match(/차$/) ? '' : '차') : '', x.opt ? '안 ' + x.opt : ''].filter(String).join(' · ');
      return '• ' + md2(x) + esc(x.name) + ' · ' + esc(x.vendor) + ' · ' + esc(x.who) + (lbl ? ' · ' + esc(lbl) : '');
    }).join('\n') + (L.common.length > 40 ? '\n… 외 ' + (L.common.length - 40) + '건' : '') : '';
  if (!L.n) return head + '\n일주일 안에 전달 예정인 샘플이 없습니다.' + comTx;
  var whos = Object.keys(L.by).sort(function (a, b) { return a === '미지정' ? 1 : b === '미지정' ? -1 : a.localeCompare(b); });
  return head + '\n' + whos.map(function (w) {
    var X = L.by[w], late = X.filter(function (x) { return x.late; }).length;
    return '\n*' + esc(w) + '* — ' + X.length + '건' + (late ? ' (기한 지남 ' + late + ')' : '') + '\n' + X.slice(0, 40).map(function (x) {
      var lbl = [x.make, x.rnd ? x.rnd + (String(x.rnd).match(/차$/) ? '' : '차') : '', x.opt ? '안 ' + x.opt : ''].filter(String).join(' · ');
      return (x.late ? '• :warning: ' + md(x.d) + ' 기한 지남 · ' : '• ' + md(x.d) + ' ') + esc(x.name) + ' · ' + esc(x.vendor) + (lbl ? ' · ' + esc(lbl) : '');
    }).join('\n') + (X.length > 40 ? '\n… 외 ' + (X.length - 40) + '건' : '');
  }).join('\n') + comTx;
}
/** 보내기 — 보낸 건수(주소 없으면 -1) */
function slackSampleDueSend_() {
  var url = slackSampleHook_(); if (!url) return -1;
  var L = slackSampleDueList_(), text = slackSampleDueText_(L);
  var r = rbUf_(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ text: text.slice(0, 38000) }), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error('슬랙 응답 ' + r.getResponseCode() + ' ' + String(r.getContentText() || '').slice(0, 200));
  return L.n;
}
/** 1분 작업: 오후 4시가 지나면 하루 한 번 */
function slackSampleDueTick_() {
  var now = new Date(), hh = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H')), day = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
  if (hh < 16 || hh >= 20) return;
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty('rb.slackDueDay') === day || !slackDueDmOn_()) return;
  var c = CacheService.getScriptCache(); if (c.get('slack:dueTry')) return; c.put('slack:dueTry', '1', 50);
  try { var n = slackDueDmSend_(); P.setProperty('rb.slackDueDay', day); P.setProperty('rb.slackDueLast', Utilities.formatDate(now, 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + n + '건'); }
  catch (e) { P.setProperty('rb.slackDueErr', Utilities.formatDate(now, 'Asia/Seoul', 'MM/dd HH:mm') + ' ' + String(e.message).slice(0, 250)); }
}
/** 관리자: 지금 한 번 보내기(시험) */
function apiSlackSampleDueTest() {
  requireAdmin_();
  if (!slackDueDmOn_()) throw new Error('담당자 DM 설정(슬랙 봇 토큰 · 담당자 슬랙 메일)이 아직 없습니다 — 설정 후 보낼 수 있습니다.');
  return { n: slackDueDmSend_(true) };
}
/* ---------- f585: 담당자 각자 DM(슬랙 봇 토큰 slack.botToken · 담당자 → 슬랙 메일/ID 표 slack.dueMap) ----------
 * 봇 토큰: 슬랙 앱(권한 chat:write · users:read.email)을 만들어 설치한 xoxb- 토큰 — 스크립트 속성에만(화면 · 시트에 안 나감)
 * 표: 한 줄에 '담당자 이름 = 슬랙 메일(또는 U로 시작하는 슬랙 ID)'. 표에 없는 담당자는 보내지 않고 rb.slackDueSkip 에 남긴다 */
function slackDueDmOn_() { return !!PropertiesService.getScriptProperties().getProperty('slack.botToken'); }      // f586: 표 없이도(모든 담당자 — 이름으로 찾는다)
function slackDueMap_() { var m = {}; String(PropertiesService.getScriptProperties().getProperty('slack.dueMap') || '').split(/\n|,/).forEach(function (ln) { var i = ln.indexOf('='); if (i > 0) { var k = ln.slice(0, i).trim(), v = ln.slice(i + 1).trim(); if (k && v) m[k.toLowerCase()] = v; } }); return m; }
function slackApi_(method, body) {
  var tok = PropertiesService.getScriptProperties().getProperty('slack.botToken');
  var r = rbUf_('https://slack.com/api/' + method, { method: 'post', contentType: 'application/json; charset=utf-8', headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify(body || {}), muteHttpExceptions: true });
  var j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) { j = {}; }
  if (!j.ok) throw new Error('슬랙 ' + method + ' ' + (j.error || r.getResponseCode()));
  return j;
}
function slackUserId_(v) {
  if (/^[UW][A-Z0-9]{6,}$/.test(v)) return v;
  var c = CacheService.getScriptCache(), k = 'slk:u:' + v.toLowerCase(), hit = c.get(k); if (hit) return hit;
  var r = rbUf_('https://slack.com/api/users.lookupByEmail?email=' + encodeURIComponent(v), { headers: { Authorization: 'Bearer ' + PropertiesService.getScriptProperties().getProperty('slack.botToken') }, muteHttpExceptions: true });
  var j = {}; try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) { j = {}; }
  if (!j.ok || !j.user) throw new Error(v + ' 슬랙 사용자를 못 찾음(' + (j.error || r.getResponseCode()) + ')');
  c.put(k, j.user.id, 21600); return j.user.id;
}
/** 담당자마다 그 사람 목록만 DM. onlyMe(시험) = 부른 관리자 본인 몫만 · 없으면 전체 요약을 본인에게. 보낸 건수 */
function slackDueDmSend_(onlyMe) {
  var L = slackSampleDueList_(), M = slackDueMap_(), sent = 0, skip = [], errs = [];
  var one = function (w) { var o = { n: (L.by[w] || []).length, from: L.from, to: L.to, by: {}, common: L.common }; if (L.by[w]) o.by[w] = L.by[w]; return slackSampleDueText_(o); };
  if (onlyMe) {
    var me = (me_() || '').toLowerCase(), mine = Object.keys(M).filter(function (k) { return String(M[k]).toLowerCase() === me; })[0];
    var txt = mine && L.by[Object.keys(L.by).filter(function (w) { return w.toLowerCase() === mine; })[0]] ? one(Object.keys(L.by).filter(function (w) { return w.toLowerCase() === mine; })[0]) : '(시험) 담당자 DM 미리보기 — 내 몫이 없어 전체를 보냅니다\n' + slackSampleDueText_(L);
    var uid = slackUserId_(me); var ch = slackApi_('conversations.open', { users: uid }).channel.id; slackApi_('chat.postMessage', { channel: ch, text: txt }); return 1;
  }
  // f586(담당자: 모든 담당자에게 보낸다): 표 → 실행판 메일 목록(관리자 · 저장 권한)에서 이름으로 → 슬랙 사용자 이름으로 → 이름@회사 도메인.
  //  그래도 못 찾은 담당자 · 담당 미지정 몫은 관리자(배포자)에게 DM 으로 모아 보낸다(빠지는 사람 없게)
  var cfg = {}; try { cfg = readConfig_(); } catch (eC) { cfg = {}; }
  var mails = String((cfg['admin.emails'] || '') + ',' + (cfg['edit.emails'] || '')).split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(function (x) { return /@/.test(x); });
  var KO = { '데이': 'day', '제이든': 'jayden', '노바': 'nova', '베카': 'becca' }, users = null;
  var resolve = function (w) {
    if (M[w.toLowerCase()]) return slackUserId_(M[w.toLowerCase()]);
    var nm = (KO[w] || w).toLowerCase().replace(/\s/g, ''), hit = mails.filter(function (m) { return m.split('@')[0].replace(/[._-]/g, '') === nm.replace(/[._-]/g, ''); })[0];
    if (hit) { try { return slackUserId_(hit); } catch (e1) { /* 다음 */ } }
    if (users === null) { users = []; try { var cur = '', g = 0; do { var j = slackApi_('users.list', { limit: 500, cursor: cur }); users = users.concat(j.members || []); cur = (j.response_metadata || {}).next_cursor || ''; } while (cur && ++g < 5); } catch (e2) { users = []; } }
    var key = function (s) { return String(s || '').toLowerCase().replace(/\s/g, ''); }, cands = [key(w), key(KO[w] || '')].filter(String);
    var u = users.filter(function (x) { if (!x || x.deleted || x.is_bot) return false; var p = x.profile || {}; return [x.name, x.real_name, p.display_name, p.real_name].some(function (s) { return cands.indexOf(key(s)) > -1; }); })[0];
    if (u) return u.id;
    var dom = (String(owner_() || '').split('@')[1] || 'meditherapy.co.kr');
    if (/^[a-z0-9._-]+$/.test(nm)) return slackUserId_(nm + '@' + dom);
    throw new Error('슬랙 사용자를 못 찾음');
  };
  var left = [], ALL = L.owners.filter(function (w) { return L.by[w] || (L.common && L.common.length); });
  ALL.forEach(function (w) {
    try { var uid = resolve(w), ch = slackApi_('conversations.open', { users: uid }).channel.id; slackApi_('chat.postMessage', { channel: ch, text: one(w) }); sent++; }
    catch (e) { skip.push(w); errs.push(w + ' ' + String(e.message).slice(0, 80)); left.push(w); }
  });
  // f587(담당자): 못 찾은 담당자 몫을 관리자에게 대신 보내지 않는다 — 누구를 못 찾았는지만 rb.slackDueSkip 에
  var P = PropertiesService.getScriptProperties();
  P.setProperty('rb.slackDueSkip', Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm') + ' 표에 없음: ' + (skip.join(', ') || '없음') + (errs.length ? ' · 오류: ' + errs.join(' / ') : ''));
  if (errs.length && !sent) throw new Error(errs.join(' / '));
  return sent;
}
/** 관리자: 봇 토큰 · 담당자 표 저장(토큰 빈칸이면 그대로 둠 · '끄기'면 지움) */
function apiSlackDueSet(token, map) {
  requireAdmin_();
  var P = PropertiesService.getScriptProperties();
  token = String(token == null ? '' : token).trim();
  if (token === '끄기') P.deleteProperty('slack.botToken');
  else if (token) { if (!/^xoxb-[A-Za-z0-9-]+$/.test(token)) throw new Error('슬랙 봇 토큰(xoxb-…) 모양이 아닙니다.'); P.setProperty('slack.botToken', token); }
  if (map != null) P.setProperty('slack.dueMap', String(map).slice(0, 4000));
  return { on: slackDueDmOn_(), hasToken: !!P.getProperty('slack.botToken'), map: P.getProperty('slack.dueMap') || '' };
}
function apiSlackDueGet() { requireAdmin_(); var P = PropertiesService.getScriptProperties(); return { on: slackDueDmOn_(), hasToken: !!P.getProperty('slack.botToken'), map: P.getProperty('slack.dueMap') || '', last: P.getProperty('rb.slackDueLast') || '', skip: P.getProperty('rb.slackDueSkip') || '', err: P.getProperty('rb.slackDueErr') || '' }; }
