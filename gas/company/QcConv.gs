/* ---------- f687 견적서 변환기를 실행판 안으로 (2026-12-09 담당자 "왜 따로 만들었냐 — 옮겨") ----------
 * 예전: 따로 도는 Apps Script 웹앱(스크립트 1b2JGEg7…)을 팝업 iframe 으로 — 열 때마다 그 웹앱 doGet(몇 초).
 * 지금: 화면 묶음(RB_QC_UI — QcUi.js · 변환기 Index/Gen/Tpl/Main 그대로)을 Supabase rb_mc_pub 'qcui' 에 올려 두고 실행판 화면이 바로 받아
 *       iframe srcdoc 으로 띄움(같은 출처 — 서버 호출 없음 · 브라우저 기억). google.script.run 은 화면 qcRunner 가 실행판 서버 함수로 이어 줌.
 *       AI 읽기(apiQcReadPI)만 서버(키 · 외부 호출). 엑셀 양식 기억은 Supabase rb_mc_pub 'qc:tpl'(읽기는 화면이 바로). 임시 보관은 브라우저 저장소.
 * 키: 스크립트 속성 QC_GEMINI_API_KEY · QC_ANTHROPIC_API_KEY(변환기 화면 'AI 키' 칸에서 관리자 한 번). 회사만. */
var RB_QC_DOMAIN = 'meditherapy.co.kr';
var RB_QC_MODEL = 'claude-haiku-5-5';
function qcCheck_() {
  var email = Session.getActiveUser().getEmail() || '';
  if (email.split('@')[1] !== RB_QC_DOMAIN) throw new Error('메디테라피 구글 계정(@' + RB_QC_DOMAIN + ')으로 로그인해야 쓸 수 있습니다.');
  return email;
}
/** 화면 묶음 — 판이 바뀌면 Supabase 에 다시 올림 */
function apiQcUi() {
  qcCheck_();
  // f737: 판이 바뀐 뒤 처음 연 사람이 Supabase 올리기까지 기다려 35초 걸렸다 — 올리기는 1분 작업(journalDrain)이 한다
  return { v: RB_BUILD, h: RB_QC_UI };
}
function qcUiPub_(force) {
  if (typeof mcPubPut1_ !== 'function') return;
  var P = PropertiesService.getScriptProperties();
  if (!force && P.getProperty('rb.qcuiV') === RB_BUILD) return;
  if (mcPubPut1_('qcui', { v: RB_BUILD, h: RB_QC_UI })) P.setProperty('rb.qcuiV', RB_BUILD);
}
/** PI 이미지(JPEG base64 배열)와 PDF 텍스트를 Claude에 보내 JSON 문자열을 돌려줍니다. */
function apiQcReadPI(req) {
  qcCheck_();
  var gk = PropertiesService.getScriptProperties().getProperty('QC_GEMINI_API_KEY');
  var key = PropertiesService.getScriptProperties().getProperty('QC_ANTHROPIC_API_KEY');
  if (gk) {      // 2026-12-08 담당자: Gemini 무료 등급으로 — 붐빔 · 사용량 참이면 Claude 키가 있을 때 Claude 로 이어서
    try { return qcReadGemini_(req, gk); }
    catch (e) { if (!key || !/붐빕|사용량|AI 요청 실패/.test(String(e && e.message))) throw e; }
  }
  if (!key) throw new Error('관리자가 API 키를 아직 설정하지 않았습니다 (스크립트 속성 ANTHROPIC_API_KEY).');
  var content = (req.images || []).map(function (b64) {
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } };
  });
  content.push({ type: 'text', text: req.prompt });
  var body = {
    model: RB_QC_MODEL,
    max_tokens: 16000,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: content }]
  };
  var res = rbUf_('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2026-10-21'
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var data = JSON.parse(res.getContentText());
  if (code !== 200) throw new Error('AI 요청 실패 (' + code + '): ' + ((data.error && data.error.message) || ''));
  if (data.stop_reason === 'refusal') throw new Error('AI가 이 문서를 처리하지 않았습니다. 직접 입력을 써 주세요.');
  return (data.content || []).filter(function (b) { return b.type === 'text'; })
    .map(function (b) { return b.text; }).join('');
}

/** Gemini(무료 등급) — 쓸 모델 목록: 키로 받은 Flash 모델을 새 버전부터(하루 기억). 붐비면(503) 다음 모델로 */
function qcGeminiModels_(key, fresh) {
  var pp = PropertiesService.getScriptProperties();
  var c = pp.getProperty('QC_GEMINI_MODELS'), at = Number(pp.getProperty('QC_GEMINI_MODEL_AT') || 0);
  if (!fresh && c && Date.now() - at < 86400000) { try { return JSON.parse(c); } catch (e) {} }
  var list = [];
  try {
    var r = rbUf_('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      list = (JSON.parse(r.getContentText()).models || []).filter(function (m) {
        var n = String(m.name || '');
        return /flash/.test(n) && !/image|tts|live|audio|exp|thinking|embed|8b/.test(n) && (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0;
      }).map(function (m) { return String(m.name).replace(/^models\//, ''); });
      var ver = function (n) { var m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : 0; };
      var rank = function (n) { return (/lite/.test(n) ? 2 : 0) + (/preview/.test(n) ? 1 : 0); };
      list.sort(function (a, b) { return (rank(a) - rank(b)) || (ver(b) - ver(a)) || (a.length - b.length); });
    }
  } catch (e) {}
  // 2026-12-08: 목록에는 있어도 '새 사용자에게 더는 안 줌'(404)인 모델 — GEMINI_GONE 에 남겨 다시 쓰지 않는다
  var gone = {}; try { gone = JSON.parse(pp.getProperty('QC_GEMINI_GONE') || '{}') || {}; } catch (e) {}
  list = list.filter(function (m) { return !gone[m]; });
  list = list.slice(0, 5);
  ['gemini-flash-latest', 'gemini-flash-lite-latest'].forEach(function (a) { if (list.indexOf(a) < 0 && !gone[a]) list.push(a); });      // 늘 있는 별칭 — 다른 모델이 다 막혀도
  pp.setProperty('QC_GEMINI_MODELS', JSON.stringify(list)); pp.setProperty('QC_GEMINI_MODEL_AT', String(Date.now()));
  return list;
}

function qcReadGemini_(req, key) {
  var parts = (req.images || []).map(function (b64) { return { inline_data: { mime_type: 'image/jpeg', data: b64 } }; });
  parts.push({ text: req.prompt });
  // 2026-12-08: 기본 '생각' 이 길어 한 장에 수십 초 — 생각 최소(2.5 는 budget 0 · 그 뒤 모델은 level minimal). 설정을 모르는 모델이면(400) 빼고 다시
  var noThink = {};
  var payloadFor = function (m) {
    var gc = { temperature: 0, responseMimeType: 'application/json' };
    if (!noThink[m]) gc.thinkingConfig = /gemini-2\.5/.test(m) ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' };
    return JSON.stringify({ contents: [{ role: 'user', parts: parts }], generationConfig: gc });
  };
  // 2026-12-08 (판 18): 한 장에 267초 — 붐비는 모델(503)을 3초 쉬고 또 부르고, 다음 장도 같은 모델부터 다시 시도했다.
  // → 지난번에 된 모델(GEMINI_OK)부터 · 503/500 이면 그 모델을 10분 동안 뒤로(GEMINI_BAD) 미루고 바로 다음 모델 · 한 바퀴 다 실패하면 한 번만 더.
  // 시도마다 모델 · 응답 코드 · 걸린 ms 를 화면에 돌려주고 최근 30번은 스크립트 속성 GEMINI_LOG 에 남긴다.
  var pp = PropertiesService.getScriptProperties(), now0 = Date.now();
  var all = qcGeminiModels_(key), ok = pp.getProperty('QC_GEMINI_OK') || '', bad = {};
  try { bad = JSON.parse(pp.getProperty('QC_GEMINI_BAD') || '{}') || {}; } catch (e) { bad = {}; }
  var order = function (list) {
    var good = list.filter(function (m) { return !(bad[m] > now0); }), slow = list.filter(function (m) { return bad[m] > now0; });
    if (ok && good.indexOf(ok) > 0) { good.splice(good.indexOf(ok), 1); good.unshift(ok); }
    return good.concat(slow);
  };
  var models = order(all).filter(function (m) { return !(bad[m] > now0 + 120000); });      // 한도가 찬 모델(오래 막힘)은 아예 안 부름
  if (!models.length) models = order(all);
  var code = 0, data = {}, last = '', t0 = Date.now(), refreshed = false, tries = [], text = null, used = '';
  var imgKB = Math.round((req.images || []).reduce(function (s, b) { return s + String(b).length; }, 0) * 3 / 4 / 1024);
  outer:
  for (var round = 0; round < 2 && text === null; round++) {
    for (var i = 0; i < models.length; i++) {
      if (Date.now() - t0 > (round ? 150000 : 200000)) break outer;
      var m = models[i], a = Date.now();
      var res = rbUf_('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
        method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: payloadFor(m), muteHttpExceptions: true
      });
      code = res.getResponseCode();
      try { data = JSON.parse(res.getContentText()); } catch (e) { data = {}; }
      tries.push({ m: m, c: code, ms: Date.now() - a });
      if (code === 200) {
        var cand = (data.candidates || [])[0];
        if (!cand) { qcGeminiLog_(pp, tries, imgKB, req, 'blocked'); throw new Error('AI가 이 문서를 처리하지 않았습니다(' + ((data.promptFeedback && data.promptFeedback.blockReason) || '답 없음') + '). 직접 입력을 써 주세요.'); }
        text = ((cand.content && cand.content.parts) || []).filter(function (p) { return p.text && !p.thought; }).map(function (p) { return p.text; }).join('');
        used = m; break outer;
      }
      last = m + ' ' + code + ': ' + ((data.error && data.error.message) || '');
      if (code === 400 && !noThink[m] && /think/i.test(last)) { noThink[m] = true; i--; continue; }
      if (code === 402) { qcGeminiLog_(pp, tries, imgKB, req, 'stop'); throw new Error('Gemini 키의 프로젝트에 선불 크레딧이 없습니다(402) — 모델을 바꿔도 같습니다. AI Studio(ai.studio/projects)에서 그 프로젝트 크레딧을 충전하거나, 결제가 없는 무료 프로젝트에서 만든 키로 바꿔 넣어 주세요.'); }
      if (code === 400 || code === 401 || code === 403) { qcGeminiLog_(pp, tries, imgKB, req, 'stop'); throw new Error('AI 요청 실패 (Gemini ' + last + ')'); }
      if (code === 404) {      // 없어진 모델 — 다시 안 씀 · 안내에 적힌 새 모델(models/X)이 있으면 그것부터 · 목록 새로 받아 이어서
        try { var gone = JSON.parse(pp.getProperty('QC_GEMINI_GONE') || '{}') || {}; gone[m] = Date.now(); pp.setProperty('QC_GEMINI_GONE', JSON.stringify(gone)); } catch (e) {}
        if (ok === m) { ok = ''; pp.deleteProperty('QC_GEMINI_OK'); }
        var sug = (last.match(/use models\/([a-z0-9.\-]+)/i) || [])[1];
        var rest = models.slice(i + 1).filter(function (x) { return x !== m; });
        if (!refreshed) { refreshed = true; qcGeminiModels_(key, true).forEach(function (x) { if (rest.indexOf(x) < 0) rest.push(x); }); }
        if (sug && sug !== m) { rest = rest.filter(function (x) { return x !== sug; }); rest.unshift(sug); }
        models = models.slice(0, i + 1).concat(rest); continue;
      }
      if (code === 503 || code === 500 || code === 504) bad[m] = Date.now() + 600000;      // 붐빔 — 10분 동안 뒤로
      if (code === 429) {      // 2026-12-08 무료 한도 아끼기: 하루 한도면 그 모델은 한도가 다시 차는 때(미국 서부 자정 ≈ 08:00 UTC)까지 안 부름 · 분당 한도면 1분
        var nx = new Date(); nx.setUTCHours(8, 0, 0, 0); if (nx.getTime() <= Date.now()) nx.setUTCDate(nx.getUTCDate() + 1);
        bad[m] = /per ?day|PerDay|daily/i.test(last) ? nx.getTime() : Date.now() + 60000;
      }
    }
    if (!tries.some(function (x) { return x.c >= 500; })) break;      // 한 바퀴 더는 구글 쪽 붐빔(5xx) 때만 — 한도(429)는 다시 불러도 같다
    if (text === null && round === 0) Utilities.sleep(2000);
  }
  try { pp.setProperty('QC_GEMINI_BAD', JSON.stringify(bad)); if (used) pp.setProperty('QC_GEMINI_OK', used); } catch (e) {}
  qcGeminiLog_(pp, tries, imgKB, req, used ? 'ok' : 'fail');
  // 옛 화면(판 17 전)은 글자만 받는다 — 새 화면만 req.meta 로 시간 기록을 달라고 한다
  if (text !== null) return req.meta ? { text: text, meta: { model: used, ms: Date.now() - t0, tries: tries, imgKB: imgKB } } : text;
  // 2026-12-08: '붐빕니다'만 보여서 까닭을 몰랐다 — 모델마다 응답 코드를 같이(429 = 무료 사용량 · 503 = 구글 쪽 붐빔 · 404 = 없어진 모델)
  var tl = ' [시도: ' + tries.map(function (x) { return x.m.replace('gemini-', '') + ' ' + x.c; }).join(', ') + ']';
  var c429 = tries.filter(function (x) { return x.c === 429; }).length, c5 = tries.filter(function (x) { return x.c >= 500; }).length;
  if (c429 && c429 >= c5) throw new Error('Gemini 무료 사용량이 찼습니다. 1분쯤 뒤에, 그래도 안 되면 내일 다시 눌러 주세요 — 하루 무료 한도면 Claude 키를 넣으면 이어서 읽습니다.' + tl);
  if (c5) throw new Error('Gemini 가 지금 붐빕니다(구글 서버 503). 잠시 뒤 다시 눌러 주세요.' + tl);
  throw new Error('AI 요청 실패 (Gemini ' + last + ')' + tl);
}
function qcGeminiLog_(pp, tries, imgKB, req, how) {
  try {
    var L = JSON.parse(pp.getProperty('QC_GEMINI_LOG') || '[]');
    L.push({ at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm:ss'), how: how, img: (req.images || []).length, kb: imgKB, pc: String(req.prompt || '').length,
      t: tries.map(function (x) { return x.m.replace('gemini-', '') + ':' + x.c + ':' + Math.round(x.ms / 1000) + 's'; }).join(' ') });
    pp.setProperty('QC_GEMINI_LOG', JSON.stringify(L.slice(-30)));
  } catch (e) {}
}

/** 만든 엑셀들을 사용자의 구글 드라이브 폴더에 저장합니다. files: [{name, b64}] */
function apiQcSaveDrive(files, folderUrl) {
  qcCheck_();
  var folder;
  var m = String(folderUrl || '').match(/folders\/([A-Za-z0-9_-]+)/);
  if (m) {
    try { folder = DriveApp.getFolderById(m[1]); } catch (e) { throw new Error('저장 폴더를 열 수 없습니다(권한이 없거나 없는 폴더). 폴더 주인에게 편집 권한을 받거나 아래 칸의 폴더 링크를 바꿔 주세요.'); }
  } else {
    var it = DriveApp.getRootFolder().getFoldersByName('견적서 변환기');
    folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder('견적서 변환기');
  }
  // 판 20: subfolder 가 '' 면 하위 폴더 없이 그 폴더에 바로(파일 이름 = 업체명_품목명_견적일)
  var sub = files.subfolder === '' ? folder : folder.createFolder(files.subfolder || ('견적서_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmm')));
  (files.items || []).forEach(function (f) {
    var blob = Utilities.newBlob(Utilities.base64Decode(f.b64),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', f.name);
    sub.createFile(blob);
  });
  return sub.getUrl();
}

/** 스크립트 소유자(배포한 사람)인지 확인 */
function qcIsOwner_() {
  var me = Session.getActiveUser().getEmail();
  try { return DriveApp.getFileById(ScriptApp.getScriptId()).getOwner().getEmail() === me; } catch (e) { return false; }
}

/** 화면이 처음 열릴 때: API 키가 있는지, 지금 사용자가 관리자인지 */
function apiQcStatus() {
  qcCheck_();
  var pp = PropertiesService.getScriptProperties(), g = !!pp.getProperty('QC_GEMINI_API_KEY');
  return { hasKey: g || !!pp.getProperty('QC_ANTHROPIC_API_KEY'), ai: g ? 'Gemini' : 'Claude', isOwner: qcIsOwner_(), at: +(pp.getProperty('QC_KEY_AT') || 0) };      // f716 at: 키 저장한 때
}

/** 관리자만: 화면에서 API 키를 저장 (키는 스크립트 속성에만 보관) */
function apiQcSetKey(key) {
  qcCheck_();
  if (!qcIsOwner_()) throw new Error('관리자만 설정할 수 있습니다.');
  key = String(key || '').trim();
  var pp = PropertiesService.getScriptProperties();
  if (!key) throw new Error('키를 붙여 넣어 주세요.');
  if (!/^sk-ant-/.test(key)) {      // Claude 키가 아니면 Gemini(Google AI Studio) 키로 보고 구글에 확인 — 앞글자 형식은 보지 않음
    var r = rbUf_('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) {
      var em = ''; try { em = (JSON.parse(r.getContentText()).error || {}).message || ''; } catch (e) {}
      throw new Error('Gemini 키로 확인되지 않습니다(' + r.getResponseCode() + (em ? ' · ' + em.slice(0, 120) : '') + '). AI Studio 의 API 키를 통째로 다시 복사해 주세요.');
    }
    pp.setProperty('QC_GEMINI_API_KEY', key); pp.setProperty('QC_KEY_AT', String(Date.now())); pp.deleteProperty('QC_GEMINI_MODEL_AT'); pp.deleteProperty('QC_GEMINI_MODEL');
    return 'Gemini';
  }
  pp.setProperty('QC_ANTHROPIC_API_KEY', key); pp.setProperty('QC_KEY_AT', String(Date.now()));
  return 'Claude';
}


/* 2026-12-08 담당자 "엑셀은 AI 없이": 업체 엑셀 양식 기억(칸 위치) — 모두 같이 쓰도록 스크립트 속성에 2500자씩 */
function apiQcTplList() {
  qcCheck_();
  var p = PropertiesService.getScriptProperties().getProperties(), n = Number(p.QC_qt_n || 0), s = '';
  for (var i = 0; i < n; i++) s += p['QC_qt_' + i] || '';
  return s || '[]';
}
function apiQcTplSave(json) {
  qcCheck_();
  json = String(json || '[]');
  if (json.length > 200000) throw new Error('양식 기억이 너무 큽니다.');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var pp = PropertiesService.getScriptProperties(), old = Number(pp.getProperty('QC_qt_n') || 0), o = {}, n = Math.ceil(json.length / 2500);
    for (var i = 0; i < n; i++) o['QC_qt_' + i] = json.slice(i * 2500, (i + 1) * 2500);
    o.QC_qt_n = String(n);
    pp.setProperties(o);
    for (var j = n; j < old; j++) pp.deleteProperty('QC_qt_' + j);
    try { if (typeof mcPubPut1_ === 'function') mcPubPut1_('qc:tpl', { j: json, at: new Date().toISOString() }); } catch (eP) { /* 화면은 서버 길 */ }
    return n;
  } finally { lock.releaseLock(); }
}
