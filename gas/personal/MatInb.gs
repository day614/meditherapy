/**
 * ============================================================
 * BOM 자재 입고(2026-11-16 담당자) — 발주 상세 [▸ BOM 자재 입고]  · 회사 · 개인용 공통
 * ------------------------------------------------------------
 *  · 이 발주(완제품 · 반제품 등 BOM 있는 품목) 차수의 BOM 자재마다 부분 입고(입고일 · 수량 · 메모)를 여러 번 적는다. 돈(금액)은 없다 — AP 금액에 안 들어간다.
 *  · 사급 자재는 그 자재코드 발주(사급 발주)에 연결하면 그 발주의 지급 줄을 보기만 한다(입고는 사급 발주에서만 — 두 번 세지 않게).
 *    연결 = { 발주ID · 자재코드 → 사급 발주ID }, '-' = 연결 안 함(여기서 적음), 없음 = 화면이 자동으로 고름.
 *  · 회사판: Supabase 가 원본(SQL m140_mat_inb · MatInbDb.js) — 화면은 rb_mat_save 를 바로 부르고, 이 서버 길(apiMatInbSave)도 같은 함수(rb_mat_save_srv).
 *    시트 탭(_실행판_자재입고 · _실행판_자재연결)은 1분 작업(matDbDrainIn_)이 맞추는 보기 · 백업용 사본.
 *  · 개인용(Supabase 없음) · 회사판 켜지기 전: 숨김 탭에 바로 읽고 쓴다(규칙은 SQL rb_mat_do 와 같다 — 문구 · 검사 · 판 확인).
 * ============================================================
 */
var RB_MAT_TAB = '_실행판_자재입고';
var RB_MAT_HEAD = ['줄ID', '발주ID', '자재코드', '입고일', '수량', '메모', '저장한 사람', '저장 시각', '고친 사람', '고친 시각', '판'];
var RB_MATL_TAB = '_실행판_자재연결';
var RB_MATL_HEAD = ['발주ID', '자재코드', '사급 발주ID', '저장한 사람', '저장 시각'];

function matDbUse_() { try { return typeof matDbOn_ === 'function' && matDbOn_(); } catch (e) { return false; } }

/** 화면: 한 발주 건의 자재 입고 줄 · 사급 연결 */
function apiMatInbGet(oid) {
  oid = str_(oid);
  if (!oid) throw new Error('발주 건을 알 수 없습니다.');
  if (matDbUse_()) return matDbGet_(oid);
  return matSheetState_(matSheetRead_(), oid);
}
/** 화면: 발주 엑셀(raw)용 — 모든 건의 자재 입고 줄 · 사급 연결(f641). 회사판은 Supabase 원본, 개인용 · 켜지기 전은 숨김 탭 */
function apiMatInbAll() {
  if (matDbUse_() && typeof matDbAll_ === 'function') {
    var A = matDbAll_('/rest/v1/rb_mat_inb?select=id,oid,code,d,qty,memo,by_email,at&order=oid,code,d,at,id');
    var B = matDbAll_('/rest/v1/rb_mat_link?select=oid,code,link,by_email,at&order=oid,code');
    return { lines: A.map(function (x) { return { id: str_(x.id), oid: str_(x.oid), code: str_(x.code).toUpperCase(), d: str_(x.d).slice(0, 10), qty: Number(x.qty) || 0, memo: str_(x.memo), by: str_(x.by_email), at: str_(x.at) }; }),
      links: B.map(function (x) { return { oid: str_(x.oid), code: str_(x.code).toUpperCase(), link: str_(x.link), by: str_(x.by_email), at: str_(x.at) }; }) };
  }
  var S = matSheetRead_();
  return { lines: S.lines.map(function (x) { return { id: x.id, oid: x.oid, code: x.code, d: x.d, qty: x.qty, memo: x.memo, by: x.by, at: x.at }; }),
    links: S.links.map(function (x) { return { oid: x.oid, code: x.code, link: x.link, by: x.by, at: x.at }; }) };
}
/** 화면: 저장 — op = add(줄 더하기) · set(고치기) · del(지우기) · link(사급 연결 바꾸기). 결과 = 그 건의 지금 값 */
function apiMatInbSave(op, args) {
  requireEditor_();
  args = args || {};
  var r = matDbUse_() ? matDbSave_(op, args) : matSheetSave_(str_(op), args);
  try { apRefreshSoon_(); } catch (eA) { /* 20시에 */ }      // f504: 자재 입고도 AP 탭 행(종류 자재입고)이라 1분 뒤 AP 다시 쓰기
  return r;
}

/* ---------- 검사(SQL rb_mat_txt · rb_mat_day · rb_mat_num 과 같은 규칙 · 같은 문구) ---------- */
function matTxt_(v) { return v == null ? '' : String(v).trim(); }
function matDay_(t) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) throw new Error('RB_MAT_BAD 입고일은 yyyy-mm-dd 로 적어 주세요(' + t + ').');
  var p = t.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2]) throw new Error('RB_MAT_BAD 없는 날짜입니다(' + t + ').');
  if (t < '2000-01-01' || t > '2100-12-31') throw new Error('RB_MAT_BAD 입고일이 이상합니다(' + t + ').');
  return t;
}
function matNum_(t) {
  var s = String(t == null ? '' : t).replace(/[, ]/g, '');
  if (!/^\d+(\.\d{1,4})?$/.test(s)) throw new Error('RB_MAT_BAD 수량은 0보다 큰 숫자로 적어 주세요(' + (t == null ? '' : t) + ').');
  var n = Number(s);
  if (!(n > 0)) throw new Error('RB_MAT_BAD 수량은 0보다 커야 합니다.');
  if (n > 1000000000) throw new Error('RB_MAT_BAD 수량이 너무 큽니다(' + t + ').');
  return n;
}
function matCode_(v) { return matTxt_(v).replace(/\s/g, '').toUpperCase(); }

/* ---------- 시트 길 ---------- */
function matCellIso_(v) {
  if (v instanceof Date) return v.toISOString();
  return str_(v);
}
function matCellDay_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  return str_(v).slice(0, 10);
}
function matSheetRead_() {
  var sh = tab_(RB_MAT_TAB, RB_MAT_HEAD), lr = sh.getLastRow(), lines = [];
  if (lr > 1) sh.getRange(2, 1, lr - 1, RB_MAT_HEAD.length).getValues().forEach(function (x, i) {
    if (!str_(x[0]) || !str_(x[1])) return;
    lines.push({ r: i + 2, id: str_(x[0]), oid: str_(x[1]), code: str_(x[2]).toUpperCase(), d: matCellDay_(x[3]), qty: Number(String(x[4]).replace(/,/g, '')) || 0, memo: str_(x[5]),
      by: str_(x[6]), at: matCellIso_(x[7]), updBy: str_(x[8]), updAt: matCellIso_(x[9]) || null, ver: Number(x[10]) || 1 });
  });
  var shl = tab_(RB_MATL_TAB, RB_MATL_HEAD), ll = shl.getLastRow(), links = [];
  if (ll > 1) shl.getRange(2, 1, ll - 1, RB_MATL_HEAD.length).getValues().forEach(function (x, i) {
    if (!str_(x[0]) || !str_(x[1]) || !str_(x[2])) return;
    links.push({ r: i + 2, oid: str_(x[0]), code: str_(x[1]).toUpperCase(), link: str_(x[2]), by: str_(x[3]), at: matCellIso_(x[4]) });
  });
  return { sh: sh, shl: shl, lines: lines, links: links };
}
/** SQL rb_mat_state 와 같은 모양(줄 순서: 자재코드 · 입고일 · 저장 시각 · ID) */
function matSheetState_(S, oid) {
  var L = S.lines.filter(function (x) { return x.oid === oid; }).map(function (x) {
    return { id: x.id, code: x.code, d: x.d, qty: x.qty, memo: x.memo, by: x.by, at: x.at, updBy: x.updBy, updAt: x.updAt, ver: x.ver };
  });
  L.sort(function (a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : a.d < b.d ? -1 : a.d > b.d ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
  var links = {};
  S.links.forEach(function (x) { if (x.oid === oid) links[x.code] = { link: x.link, by: x.by, at: x.at }; });
  return { oid: oid, lines: L, links: links };
}
function matSheetSave_(op, a) {
  var oid = matTxt_(a.oid), id = matTxt_(a.id), code = matCode_(a.code), me = str_(me_()).toLowerCase() || '(알 수 없음)';
  if (!oid || oid.length > 80) throw new Error('RB_MAT_BAD 발주 건을 알 수 없습니다.');
  if (['add', 'set', 'del', 'link'].indexOf(op) < 0) throw new Error('RB_MAT_BAD 모르는 저장(' + op + ').');
  var base = /^\d+$/.test(matTxt_(a.ver)) ? Number(matTxt_(a.ver)) : null, memo = '', d = '', q = 0;
  if (op === 'add' || op === 'set') {
    memo = matTxt_(a.memo);
    if (memo.length > 300) throw new Error('RB_MAT_BAD 메모는 300자까지입니다.');
    d = matDay_(matTxt_(a.d));
    q = matNum_(matTxt_(a.qty));
  }
  if (op !== 'link' && !/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new Error('RB_MAT_BAD 입고 줄 ID 가 이상합니다.');
  if ((op === 'add' || op === 'link') && (!code || code.length > 40)) throw new Error('RB_MAT_BAD 자재코드가 없습니다.');
  var lock = LockService.getScriptLock();
  waitLock_(lock, 30000);
  try {
    var S = matSheetRead_(), now = new Date().toISOString(), out = function (x) { var st = matSheetState_(matSheetRead_(), oid); Object.keys(x || {}).forEach(function (k) { st[k] = x[k]; }); return st; };
    var cur = S.lines.filter(function (x) { return x.id === id; })[0] || null;
    var who = function (c) { return c.updBy || c.by; };
    if (op === 'add') {
      if (cur) {
        if (cur.oid === oid && cur.code === code && cur.d === d && cur.qty === q && cur.memo === memo) return out({ op: op, id: id, again: 1 });
        throw new Error('RB_MAT_BAD 같은 입고 줄 ID 가 이미 있습니다 — 다시 불러온 뒤 적어 주세요.');
      }
      var lk = (S.links.filter(function (x) { return x.oid === oid && x.code === code; })[0] || {}).link || '';
      if (lk && lk !== '-') throw new Error('RB_MAT_LINKED 이 자재는 사급 발주(' + lk + ')에 연결돼 있어 여기서 입고를 적지 않습니다 — 그 발주에서 입고를 등록하거나 연결을 풀어 주세요.');
      var r = S.sh.getLastRow() + 1; if (r > S.sh.getMaxRows()) S.sh.insertRowsAfter(S.sh.getMaxRows(), 1);
      var rg = S.sh.getRange(r, 1, 1, RB_MAT_HEAD.length); rg.setNumberFormat('@');
      rg.setValues([[id, oid, code, d, String(q), memo, me, now, '', '', '1']]);
    } else if (op === 'set') {
      if (!cur || cur.oid !== oid) throw new Error('RB_MAT_GONE 그사이 지워진 입고 줄입니다 — 다시 불러왔습니다.');
      if (cur.d === d && cur.qty === q && cur.memo === memo) return out({ op: op, id: id, same: 1 });
      if (base !== null && base !== cur.ver) throw new Error('RB_MAT_CHANGED 그사이 ' + who(cur) + '님이 이 입고 줄을 고쳤습니다 — 다시 불러왔으니 확인 후 다시 고쳐 주세요.');
      var rs = S.sh.getRange(cur.r, 4, 1, 8); rs.setNumberFormat('@');
      rs.setValues([[d, String(q), memo, cur.by, cur.at, me, now, String(cur.ver + 1)]]);
    } else if (op === 'del') {
      if (!cur) return out({ op: op, id: id, again: 1 });
      if (cur.oid !== oid) throw new Error('RB_MAT_BAD 다른 발주 건의 입고 줄입니다.');
      if (base !== null && base !== cur.ver) throw new Error('RB_MAT_CHANGED 그사이 ' + who(cur) + '님이 이 입고 줄을 고쳤습니다 — 다시 불러왔으니 확인 후 지워 주세요.');
      S.sh.deleteRow(cur.r);
    } else {
      var link = matTxt_(a.link);
      if (link.length > 80) throw new Error('RB_MAT_BAD 연결할 발주가 이상합니다.');
      if (link === oid) throw new Error('RB_MAT_BAD 자기 발주에는 연결할 수 없습니다.');
      var L0 = S.links.filter(function (x) { return x.oid === oid && x.code === code; })[0] || null;
      if (link && link !== '-') {
        var n = S.lines.filter(function (x) { return x.oid === oid && x.code === code; }).length;
        if (n > 0) throw new Error('RB_MAT_HAS_LINES 이 자재에 여기서 적은 입고가 ' + n + '줄 있습니다 — 같은 입고가 두 번 세어지지 않게 먼저 지운 뒤 연결해 주세요.');
      }
      if ((L0 ? L0.link : '') === link) return out({ op: op, same: 1 });
      if (!link) S.shl.deleteRow(L0.r);
      else if (L0) { var rl = S.shl.getRange(L0.r, 3, 1, 3); rl.setNumberFormat('@'); rl.setValues([[link, me, now]]); }
      else {
        var r2 = S.shl.getLastRow() + 1; if (r2 > S.shl.getMaxRows()) S.shl.insertRowsAfter(S.shl.getMaxRows(), 1);
        var rg2 = S.shl.getRange(r2, 1, 1, RB_MATL_HEAD.length); rg2.setNumberFormat('@'); rg2.setValues([[oid, code, link, me, now]]);
      }
    }
    SpreadsheetApp.flush();
    return out({ op: op, id: id || null });
  } finally {
    lock.releaseLock();
  }
}
