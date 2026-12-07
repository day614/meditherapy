/**
 * 견적서 변환기 — Google Apps Script 웹 앱
 * 배포: 웹 앱 / 실행 사용자: "웹 앱에 액세스하는 사용자" / 액세스: 회사 도메인 내 모든 사용자
 * 스크립트 속성: ANTHROPIC_API_KEY (프로젝트 설정 > 스크립트 속성)
 */
var ALLOWED_DOMAIN = 'meditherapy.co.kr';
var MODEL = 'claude-opus-5-5';

function doGet() {
  checkUser_();
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('견적서 변환기')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function checkUser_() {
  var email = Session.getActiveUser().getEmail() || '';
  if (email.split('@')[1] !== ALLOWED_DOMAIN) {
    throw new Error('메디테라피 구글 계정(@' + ALLOWED_DOMAIN + ')으로 로그인해야 쓸 수 있습니다.');
  }
  return email;
}

/** PI 이미지(JPEG base64 배열)와 PDF 텍스트를 Claude에 보내 JSON 문자열을 돌려줍니다. */
function readPI(req) {
  checkUser_();
  var key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('관리자가 API 키를 아직 설정하지 않았습니다 (스크립트 속성 ANTHROPIC_API_KEY).');
  var content = (req.images || []).map(function (b64) {
    return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } };
  });
  content.push({ type: 'text', text: req.prompt });
  var body = {
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'low' },
    fallbacks: 'default',
    messages: [{ role: 'user', content: content }]
  };
  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01'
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

/** 만든 엑셀들을 사용자의 구글 드라이브 폴더에 저장합니다. files: [{name, b64}] */
function saveToDrive(files, folderUrl) {
  checkUser_();
  var folder;
  var m = String(folderUrl || '').match(/folders\/([A-Za-z0-9_-]+)/);
  if (m) {
    folder = DriveApp.getFolderById(m[1]);
  } else {
    var it = DriveApp.getRootFolder().getFoldersByName('견적서 변환기');
    folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder('견적서 변환기');
  }
  var sub = folder.createFolder(files.subfolder || ('견적서_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmm')));
  (files.items || []).forEach(function (f) {
    var blob = Utilities.newBlob(Utilities.base64Decode(f.b64),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', f.name);
    sub.createFile(blob);
  });
  return sub.getUrl();
}

/** 스크립트 소유자(배포한 사람)인지 확인 */
function isOwner_() {
  var me = Session.getActiveUser().getEmail();
  try { return DriveApp.getFileById(ScriptApp.getScriptId()).getOwner().getEmail() === me; } catch (e) { return false; }
}

/** 화면이 처음 열릴 때: API 키가 있는지, 지금 사용자가 관리자인지 */
function getStatus() {
  checkUser_();
  return { hasKey: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), isOwner: isOwner_() };
}

/** 관리자만: 화면에서 API 키를 저장 (키는 스크립트 속성에만 보관) */
function setKey(key) {
  checkUser_();
  if (!isOwner_()) throw new Error('관리자만 설정할 수 있습니다.');
  key = String(key || '').trim();
  if (!/^sk-ant-/.test(key)) throw new Error('Claude API 키 형식(sk-ant-…)이 아닙니다.');
  PropertiesService.getScriptProperties().setProperty('ANTHROPIC_API_KEY', key);
  return true;
}
