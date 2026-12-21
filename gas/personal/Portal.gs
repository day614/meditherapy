/**
 * f730: 구매 포털 — 실행판 시트 '구매포털' 탭(담당자가 쓰던 링크 · 로그인 모음)을 실행판 [추가 기능 > 구매 포털] 에서 보고 고친다.
 *  - 위쪽 표(1행 머리글 '시트명 · 관리주체 · 비고' ~ 'ADMIN' 줄 앞): 링크 — A 이름(칸 링크) · B 관리주체 · C 비고
 *  - 'ADMIN' 줄 아래: 로그인 — A 이름(칸 링크) · B 관리주체 · C ID · D PW · E 비고
 *  - G~I: 업체 담당 표(구분 · 업체명 · 담당자) — 보기만, 고치는 길 없음(칸을 밀지 않는다)
 * 저장 권한이 있는 사람(편집자)은 누구나 링크 · 로그인을 더하고 고칠 수 있다. 비밀번호는 편집자에게만 보낸다(뷰어는 '***').
 * 설정의 링크(links.json)는 포털 링크 이름(portal)을 가리키면 그 주소를 따른다(화면 linkDefs).
 */
var RB_PORTAL_TAB = '구매포털';
var RB_PORTAL_CK = 'rb:portal2';

function portalSheet_(make) {
  var ss = ss_(), sh = ss.getSheetByName(RB_PORTAL_TAB);
  if (!sh && make) {
    sh = ss.insertSheet(RB_PORTAL_TAB);
    sh.getRange(1, 1, 1, 3).setValues([['시트명', '관리주체', '비고']]).setFontWeight('bold');
    sh.getRange(1, 7, 1, 3).setValues([['구분', '업체명', '담당자']]).setFontWeight('bold');
    sh.getRange(20, 1, 1, 5).setValues([['ADMIN', '관리주체', 'ID', 'PW', '비고']]).setFontWeight('bold');
  }
  return sh;
}

/** 칸의 링크 주소(리치 텍스트 링크 · =HYPERLINK · 글자 자체가 주소) */
function portalUrlOf_(rich, formula, text) {
  var u = '';
  try { if (rich) { u = rich.getLinkUrl() || ''; if (!u) { var rs = rich.getRuns(); for (var i = 0; i < rs.length && !u; i++) u = rs[i].getLinkUrl() || ''; } } } catch (e) { u = ''; }
  if (!u && formula) { var m = /HYPERLINK\(\s*"([^"]+)"/i.exec(String(formula)); if (m) u = m[1]; }
  if (!u && /^https?:\/\//i.test(String(text || '').trim())) u = String(text).trim();
  return u;
}

function portalRead_() {
  var sh = portalSheet_(false);
  if (!sh) return { links: [], logins: [], vendors: [], adminRow: 0, last: 0 };
  var last = Math.max(sh.getLastRow(), 1), n = Math.min(last, 600);
  var rg = sh.getRange(1, 1, n, 9), v = rg.getDisplayValues(), f = sh.getRange(1, 1, n, 1).getFormulas(), rt = sh.getRange(1, 1, n, 1).getRichTextValues();
  var adminRow = 0;
  for (var i = 1; i < n; i++) if (String(v[i][0]).trim().toUpperCase() === 'ADMIN') { adminRow = i + 1; break; }
  var links = [], logins = [], vendors = [];
  for (var r = 1; r < n; r++) {
    var row = r + 1, a = String(v[r][0] || '').trim();
    if (String(v[r][7] || '').trim()) vendors.push({ row: row, kind: String(v[r][6] || '').trim(), vendor: String(v[r][7] || '').trim(), staff: String(v[r][8] || '').trim() });
    if (!a || row === adminRow) continue;
    var url = portalUrlOf_(rt[r][0], f[r][0], a);
    if (!adminRow || row < adminRow) links.push({ row: row, name: a, url: url, owner: String(v[r][1] || '').trim(), note: String(v[r][2] || '').trim() });
    else logins.push({ row: row, name: a, url: url, owner: String(v[r][1] || '').trim(), id: String(v[r][2] || '').trim(), pw: String(v[r][3] || ''), note: String(v[r][4] || '').trim() });
  }
  return { links: links, logins: logins, vendors: vendors, adminRow: adminRow, last: last };
}

/** f737: 포털 시트 읽기 10분 캐시(고치면 portalDone_ 가 버림) — 열 때마다 시트 · 칸 링크(리치 텍스트)를 읽어 4~9초 걸렸다 */
var RB_PORTAL_ALL = 'rb:portalAll';
function portalReadCached_() {
  var c = null; try { c = cacheGet_(RB_PORTAL_ALL); } catch (e) { c = null; }
  if (c && c.links) return c;
  var P = portalRead_(); try { cachePut_(RB_PORTAL_ALL, P, 600); } catch (e2) { /* 넘어간다 */ }
  return P;
}
/** 화면: 포털 전체. 비밀번호는 편집자만 */
function apiGetPortal() {
  var P = portalReadCached_(), ed = canEdit_();
  var adm = false; try { adm = isAdmin_(readConfig_()); } catch (eA) { adm = false; }
  return { links: P.links, vendors: P.vendors, canEdit: ed, isAdmin: adm,
    logins: P.logins.map(function (x) { var o = Object.assign({}, x); if (!ed) o.pw = o.pw ? '***' : ''; return o; }),
    at: Date.now() };
}

/** 화면 · 설정용: 링크 이름 → 주소만(비밀번호 없음 · 10분 캐시) */
function apiGetPortalLinks() {
  var c = cacheGet_(RB_PORTAL_CK); if (c) return c;
  var P = portalReadCached_(), out = { links: P.links.concat(P.logins).map(function (x) { return { name: x.name, url: x.url }; }), at: Date.now() };
  cachePut_(RB_PORTAL_CK, out, 600);
  return out;
}

/**
 * 편집자: 링크 · 로그인 더하기 · 고치기 · 지우기
 * op = { kind:'link'|'login', row?(고칠 때), was?(그 줄 원래 이름 — 그사이 바뀌었으면 막음), del?, name, url, owner, note, id, pw }
 */
function apiPortalSave(op) {
  op = op || {};
  if (op.kind === 'vendor') return portalVendorSave_(op);
  requireEditor_();
  var kind = op.kind === 'login' ? 'login' : 'link';
  var name = String(op.name || '').trim(), url = String(op.url || '').trim();
  if (!op.del && !name) throw new Error('이름을 적어 주세요.');
  if (url && !/^https?:\/\//i.test(url)) throw new Error('주소는 http:// 또는 https:// 로 시작해야 합니다.');
  var lock = LockService.getScriptLock();
  waitLock_(lock, 30000);
  try {
    var sh = portalSheet_(true), P = portalRead_(), adminRow = P.adminRow;
    if (!adminRow) { adminRow = Math.max(P.last + 2, 20); sh.getRange(adminRow, 1, 1, 5).setValues([['ADMIN', '관리주체', 'ID', 'PW', '비고']]).setFontWeight('bold'); }
    var row = Number(op.row) || 0;
    if (row) {
      if (row < 2 || row === adminRow || (kind === 'link' ? row > adminRow : row < adminRow)) throw new Error('줄 위치가 맞지 않습니다 — 새로고침 뒤 다시 해 주세요.');
      var now = String(sh.getRange(row, 1).getDisplayValue() || '').trim();
      if (String(op.was || '').trim() !== now) throw new Error('그사이 다른 사람이 이 줄을 고쳤습니다(지금: ' + (now || '빈 줄') + ') — 새로고침 뒤 다시 해 주세요.');
      if (op.del) { sh.getRange(row, 1, 1, kind === 'link' ? 3 : 5).clearContent(); return portalDone_(kind, now, '지움'); }
    } else {
      if (op.del) throw new Error('지울 줄이 없습니다.');
      if (kind === 'link') {
        for (var r = 2; r < adminRow && !row; r++) if (!String(sh.getRange(r, 1).getDisplayValue() || '').trim()) row = r;
        if (!row) { sh.getRange(adminRow, 1, 1, 5).insertCells(SpreadsheetApp.Dimension.ROWS); row = adminRow; }      // A~E 칸만 한 줄 밀기(업체 담당 표 G~I 는 그대로)
      } else {
        var lastA = adminRow, colA = sh.getRange(1, 1, Math.max(sh.getLastRow(), adminRow), 1).getDisplayValues();
        for (var k = adminRow; k < colA.length; k++) if (String(colA[k][0] || '').trim()) lastA = k + 1;
        for (var r2 = adminRow + 1; r2 <= lastA && !row; r2++) if (!String(colA[r2 - 1][0] || '').trim()) row = r2;
        if (!row) row = lastA + 1;
      }
    }
    var a = sh.getRange(row, 1);
    var rv = SpreadsheetApp.newRichTextValue().setText(name);
    if (url) rv = rv.setLinkUrl(url);
    a.setRichTextValue(rv.build());
    var rest = kind === 'link' ? [[String(op.owner || '').trim(), String(op.note || '').trim()]]
      : [[String(op.owner || '').trim(), String(op.id == null ? '' : op.id), String(op.pw == null ? '' : op.pw), String(op.note || '').trim()]];
    var rr = sh.getRange(row, 2, 1, rest[0].length);
    rr.setNumberFormat('@'); rr.setValues(rest);      // ID · 비밀번호가 숫자로 바뀌지 않게(사업자번호 등)
    return portalDone_(kind, name, Number(op.row) ? '고침' : '추가');
  } finally { try { lock.releaseLock(); } catch (eL) { /* 넘어간다 */ } }
}

function portalDone_(kind, name, what) {
  cacheDrop_(RB_PORTAL_CK); cacheDrop_(RB_PORTAL_ALL);
  try { if (typeof appendHist_ === 'function') appendHist_([{ kind: '설정', item: '구매 포털 ' + (kind === 'login' ? '로그인 ' : kind === 'vendor' ? '업체 담당 ' : '링크 ') + what, after: name, where: '구매 포털' }], 'h'); } catch (eH) { /* 이력 실패는 넘어간다 */ }
  var out = apiGetPortal(); out.msg = '[' + name + '] ' + what; return out;
}

/** f731: 업체 담당 표(G 구분 · H 업체명 · I 담당자) — 관리자만 더하고 고치고 지움 */
function portalVendorSave_(op) {
  requireAdmin_();
  var vendor = String(op.vendor || '').trim();
  if (!op.del && !vendor) throw new Error('업체명을 적어 주세요.');
  var lock = LockService.getScriptLock();
  waitLock_(lock, 30000);
  try {
    var sh = portalSheet_(true), row = Number(op.row) || 0;
    if (row) {
      if (row < 2) throw new Error('줄 위치가 맞지 않습니다 — 새로고침 뒤 다시 해 주세요.');
      var now = String(sh.getRange(row, 8).getDisplayValue() || '').trim();
      if (String(op.was || '').trim() !== now) throw new Error('그사이 다른 사람이 이 줄을 고쳤습니다(지금: ' + (now || '빈 줄') + ') — 새로고침 뒤 다시 해 주세요.');
      if (op.del) { sh.getRange(row, 7, 1, 3).clearContent(); return portalDone_('vendor', now, '지움'); }
    } else {
      if (op.del) throw new Error('지울 줄이 없습니다.');
      var n = Math.max(sh.getLastRow(), 2), h = sh.getRange(1, 8, n, 1).getDisplayValues(), last = 1;
      for (var i = 1; i < n; i++) if (String(h[i][0] || '').trim()) last = i + 1;
      for (var r = 2; r <= last && !row; r++) if (!String(h[r - 1][0] || '').trim()) row = r;
      if (!row) row = last + 1;
    }
    var rg = sh.getRange(row, 7, 1, 3);
    rg.setNumberFormat('@');
    rg.setValues([[String(op.kind2 || '').trim(), vendor, String(op.staff || '').trim()]]);
    return portalDone_('vendor', vendor, Number(op.row) ? '고침' : '추가');
  } finally { try { lock.releaseLock(); } catch (eL) { /* 넘어간다 */ } }
}
