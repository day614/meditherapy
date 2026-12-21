/**
 * ============================================================
 * BOM — Supabase 먼저 저장(2026-11-02 · '가상 시트')
 * ------------------------------------------------------------
 * 구글 시트 호출 한 번이 0.5~9초라 BOM 저장이 15~25초 걸렸다. 스크립트 속성 SB_BOM_FIRST = '1' 이면:
 *  ① 잠금을 잡고 Supabase bom_rows 전체(0.4~1초)를 읽어 메모리 시트(시트 흉내 BomShim_)에 sheet_row 자리대로 놓는다(2행 머리글 포함).
 *  ② 예전 저장 코드(apiBomSaveCore_ · apiBomFixManyCore_ · 되돌리기 …)를 그대로 돌린다 — bomSheet_() 가 이 흉내 시트를 준다.
 *     BOM변경이력 · 품목 DB · 이력 등 다른 탭은 예전처럼 실제 시트에 쓴다(덧붙이기라 빠르다).
 *  ③ 끝나면 바뀐 줄(줄ID 기준)만 Supabase 에 올리고 · 지우고, BOM 캐시를 흉내 시트에서 다시 만들고, '시트 맞추기' 일을 대기열(rb.br.*)에 넣는다.
 *  ④ 1분 작업(bomLaterDrain_ → bomRepDrain_)이 잠금 안에서 실제 BOM 탭을 Supabase 와 같게 맞춘다
 *     (줄ID 로 찾아 바뀐 칸만 · 새 줄은 원래 저장처럼 본뜬 줄을 복사한 뒤 값 · 지운 줄은 시트에서 삭제 · 수식은 수식대로).
 *  · 시트를 바로 읽거나 쓰는 길(가상 저장이 아닌 모든 것)은 bomSheet_() 가 먼저 대기열을 비운다 — 옛 시트를 읽지 않게.
 *  · 시트에 바로 저장했거나(잠금을 쥐고 실제 BOM 탭을 받음) 사람이 BOM 탭을 고치면 'rb.sbdirty' 표시 → 1분 작업이
 *    시트 → Supabase 전체 맞추기(sbSyncBom_)를 마칠 때까지 가상 저장을 쓰지 않는다(예전 길로).
 *  · Supabase 쓰기가 실패하면 흉내 시트 내용을 그 자리에서 실제 시트에 쓴다(느리지만 시트 · 이력이 어긋나지 않게).
 * 수식(fml)은 sheet_rows(tab='_bomfml:줄ID')에 둔다 — Supabase.js sbFmlStrip_/sbFmlMerge_(SQL 필요 없음 · f99)   — 줄마다 수식 { 칸 이름(id · cost …): R1C1 수식 }
 * 끄기: SB_BOM_FIRST 를 지우고 1분 기다린다(남은 맞추기는 1분 작업이 끝낸다).
 * f192: ①의 Supabase 읽기는 판(rb.bomSnapVer)이 같으면 캐시 사본(gzip)으로 — 아래 'Supabase BOM 사본' 참고.
 * ============================================================
 */
var RB_BV = null;                 // 가상 저장 상태 { sh, snap, state: 'tx' | 'post' }
var RB_SBF = null;                // SB_BOM_FIRST(한 실행에 한 번 읽음)
var RB_LOCK_OBJ = null;           // waitLock_ 이 잡은 잠금 — 지금 쥐고 있는지 볼 때
var RB_REP_BUSY = false;          // 실제 시트를 맞추는 중(bomSheet_ 가 다시 맞추지 않게)
var RB_REP_NONE = false;          // 잠금 안에서 '맞출 일 없음'을 이미 봤다
var RB_DIRTY_DONE = false;        // 이 실행에서 rb.sbdirty 를 이미 적었다
var RB_REP = 'rb.br.';            // 시트 맞추기 대기열(스크립트 속성)
var RB_SB_DIRTY = 'rb.sbdirty';   // 시트가 Supabase 보다 앞섬(전체 맞추기 전까지 가상 저장 안 함)
var RB_BOM_HEADP = 'rb.bomHead';  // 실제 BOM 탭 2행 머리글(흉내 시트 칸 자리)

/** 가상 저장을 쓰는지(스크립트 속성 SB_BOM_FIRST = '1' · Supabase 키 있음) */
function bomSbFirstOn_() {
  if (RB_SBF === null) {
    try { RB_SBF = str_(PropertiesService.getScriptProperties().getProperty('SB_BOM_FIRST')) === '1' && !!sbKey_(); } catch (e) { RB_SBF = false; }
  }
  return RB_SBF;
}
/** 이 실행이 지금 스크립트 잠금을 쥐고 있는지(waitLock_ · bomLock_ 로 잡은 것) */
function bomHoldsLock_() {
  if (RB_BOM_HELD) return true;
  try { return !!(RB_LOCK_OBJ && RB_LOCK_OBJ.hasLock()); } catch (e) { return false; }
}
/** 시트가 Supabase 보다 앞섰다 — 1분 작업이 전체 맞추기를 할 때까지 가상 저장을 쓰지 않는다 */
function bomSbDirty_(why) {
  if (RB_DIRTY_DONE) return;
  try { PropertiesService.getScriptProperties().setProperty(RB_SB_DIRTY, new Date().toISOString() + ' ' + str_(why).slice(0, 80)); RB_DIRTY_DONE = true; } catch (e) { /* 넘어간다 */ }
  try { if (typeof bomGatePublish_ === 'function') bomGatePublish_(true); } catch (eG) { /* 1분 작업이 다시 */ }      // f355: 직접 저장(rb_bom_save)도 바로 멈추게
}
function bomRepKeys_() {
  try { return PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf(RB_REP) === 0; }).sort(); } catch (e) { return []; }
}
/** BOM 탭 그대로(맞추기 · 가상 저장 없이) */
function bomRealSheet_() {
  var ss = bomSS_(), sh = ss.getSheetByName(RB_BOM_TAB) || ss.getSheetByName(RB_BOM_V2_TAB);
  if (!sh) throw new Error('BOM 시트에 BOM 탭이 없습니다.');
  return sh;
}
/**
 * bomSheet_() 가 실제 BOM 탭을 내주기 전에: 맞출 일이 남았으면 먼저 맞춘다(잠금 안). 잠금을 쥔 쪽(시트에 바로 쓰는 저장)이면 rb.sbdirty 도.
 */
function bomRepEnsure_() {
  try { if (typeof bomDbDrainIn_ === 'function') bomDbDrainIn_(); } catch (eDj) { /* 1분 작업이 */ }      // f355: 화면이 Supabase 에 직접 저장한 BOM(rb_tab_job bom) → 맞추기 대기열로 먼저
  var held = bomHoldsLock_();
  if (!(held && RB_REP_NONE)) {
    if (bomRepKeys_().length) {
      if (held) bomRepDrain_();
      else {
        var l = pdLock_();
        if (!repTryLock_(l, 'BOM')) return;
        var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
        try { bomRepDrain_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
      }
    }
    if (held) RB_REP_NONE = true;          // 잠금을 쥐고 있는 동안엔 다른 실행이 대기열에 넣지 못한다
  }
  if (held) bomSbDirty_('시트에 바로 저장');
}

/* ---------- 머리글(흉내 시트 칸 자리) ---------- */

/** 실제 BOM 탭 머리글을 스크립트 속성에 적어 둔다(바뀌었을 때만) */
function bomHeadNote_(sh) {
  try {
    bomCols_(sh);
    var mm = (bomCols_.mm || {})[sh.getSheetId()];
    if (!mm || !mm.head) return;
    var s = JSON.stringify({ t: sh.getName(), h: mm.head }), P = PropertiesService.getScriptProperties();
    if (P.getProperty(RB_BOM_HEADP) !== s) P.setProperty(RB_BOM_HEADP, s);
  } catch (e) { /* 넘어간다 */ }
}
/** { t: 탭 이름, h: [머리글…] } — 없으면 시트에서 한 번 읽는다 */
function bomHeadGet_() {
  var P = PropertiesService.getScriptProperties(), s = P.getProperty(RB_BOM_HEADP);
  if (!s) { bomHeadNote_(bomRealSheet_()); s = P.getProperty(RB_BOM_HEADP); }
  try { var o = JSON.parse(s || 'null'); return o && o.h && o.h.length ? o : null; } catch (e) { return null; }
}

/* ---------- Supabase 읽기(여러 쪽 한 번에) ---------- */

/** PostgREST 는 한 번에 1,000줄까지 — 1,000줄씩 세 쪽을 한꺼번에(fetchAll) 받는다. path 는 order 를 꼭 넣는다 */
function sbGetAll_(path) {
  var r = sbGetAllRaw_(path);
  return /^\/rest\/v1\/bom_rows/.test(path) && /select=\*/.test(path) ? sbFmlMerge_(r) : r;
}
function sbGetAllRaw_(path) {
  if (typeof RB_SB_PREF !== 'undefined' && RB_SB_PREF && RB_SB_PREF[path]) { var pre = RB_SB_PREF[path]; delete RB_SB_PREF[path]; return pre; }      // f711: sbPrefetch_ 가 미리 받아 둔 것(한 번만)
  var k = sbKey_(); if (!k) throw new Error('Supabase 키가 없습니다 — [설정] → [Supabase]에 service_role 키를 넣어 주세요.');
  var h = { apikey: k, Authorization: 'Bearer ' + k }, out = [], size = 1000, off = 0;
  var base = sbUrl_() + path + (path.indexOf('?') > -1 ? '&' : '?');
  for (var g = 0; g < 30; g++) {
    var reqs = [];
    for (var i = 0; i < 3; i++) reqs.push({ url: base + 'limit=' + size + '&offset=' + (off + i * size), method: 'get', headers: h, muteHttpExceptions: true });
    var res = (typeof sbFetchAllRetry_ === 'function' ? sbFetchAllRetry_(reqs) : rbUfAll_(reqs)), full = true;
    res.forEach(function (r) {
      var code = r.getResponseCode(), txt = String(r.getContentText() || '');
      if (code < 200 || code >= 300) throw new Error('Supabase get ' + path.split('?')[0] + ' 오류 ' + code + ': ' + txt.slice(0, 300));
      var a = txt ? JSON.parse(txt) : [];
      out = out.concat(a);
      if (a.length < size) full = false;
    });
    if (!full) return out;
    off += 3 * size;
  }
  throw new Error('Supabase 줄이 너무 많습니다.');
}
/** f711: 여러 path 를 한 번의 fetchAll 로(path 마다 1000줄 × 3쪽) — 3000줄 넘는 path 는 안 담는다(sbGetAllRaw_ 가 예전대로 다시). 받은 것은 sbGetAllRaw_ 가 한 번 쓴다 */
var RB_SB_PREF = null;
function sbPrefetch_(paths) {
  var k = sbKey_(); if (!k || !paths || !paths.length) return 0;
  var h = { apikey: k, Authorization: 'Bearer ' + k }, reqs = [];
  paths.forEach(function (p) { var base = sbUrl_() + p + (p.indexOf('?') > -1 ? '&' : '?'); for (var i = 0; i < 3; i++) reqs.push({ url: base + 'limit=1000&offset=' + (i * 1000), method: 'get', headers: h, muteHttpExceptions: true }); });
  var res = typeof sbFetchAllRetry_ === 'function' ? sbFetchAllRetry_(reqs) : rbUfAll_(reqs), n = 0;
  RB_SB_PREF = RB_SB_PREF || {};
  paths.forEach(function (p, j) {
    var out = [], ok = true, last = 1000;
    for (var i = 0; i < 3 && ok; i++) {
      var r = res[j * 3 + i], code = r.getResponseCode(); if (code < 200 || code >= 300) { ok = false; break; }
      var txt = String(r.getContentText() || ''), a = txt ? JSON.parse(txt) : []; out = out.concat(a); last = a.length;
      if (a.length < 1000) break;
    }
    if (ok && last < 1000) { RB_SB_PREF[p] = out; n++; }
  });
  return n;
}
/** PostgREST in.(…) 값 */
function sbIn_(list) { return encodeURIComponent('(' + list.map(function (x) { return '"' + String(x).replace(/["\\]/g, '') + '"'; }).join(',') + ')'); }

/* ---------- 줄 ↔ Supabase 한 줄 ---------- */

/** 시트 한 줄(값 r · R1C1 수식 fr) → bom_rows 한 줄(sbSyncBom_ 과 같은 모양). fr 이 있으면 fml 도 */
function sbRecOf_(r, C, rowNum, fr) {
  var o = { sheet_row: rowNum };
  Object.keys(SB_BOM_MAP).forEach(function (k) { if (C[k] >= 0) o[SB_BOM_MAP[k]] = sbVal_(k, r[C[k]]); });
  o.product = str_(r[C.product]).toUpperCase();
  if (fr) {
    var f = {};
    Object.keys(SB_BOM_MAP).forEach(function (k) { if (C[k] >= 0 && fr[C[k]]) f[k] = String(fr[C[k]]); });
    o.fml = f;
  }
  return o;
}
/** Supabase 에서 받은 한 줄을 비교용 모양으로(숫자 칸은 숫자 · 나머지는 글자 · 빈 값 null) */
function sbRecNorm_(x, C) {
  var o = { sheet_row: Number(x.sheet_row), fml: x.fml || {} };
  Object.keys(SB_BOM_MAP).forEach(function (k) {
    if (C[k] < 0) return;
    var c = SB_BOM_MAP[k], v = x[c];
    o[c] = v == null || v === '' ? null : (SB_NUM[k] ? Number(v) : String(v));
  });
  o.product = str_(x.product).toUpperCase();
  return o;
}
function sbSame_(a, b) {
  if (a == null || a === '') return b == null || b === '';
  if (b == null || b === '') return false;
  if (typeof a === 'number' || typeof b === 'number') return Math.abs(Number(a) - Number(b)) < 1e-7;
  return String(a) === String(b);
}
/** 두 줄에서 바뀐 칸 { 칸 이름: 'v'(값) | 'f'(수식) } — 행 번호는 빼고 */
function sbRecDiff_(a, b) {
  var out = {}, fa = a.fml || {}, fb = b.fml || {};
  Object.keys(SB_BOM_MAP).forEach(function (k) {
    var c = SB_BOM_MAP[k];
    if (str_(fa[k]) !== str_(fb[k])) out[k] = 'f';
    else if (!sbSame_(a[c], b[c])) out[k] = 'v';
  });
  return out;
}
/** Supabase 값 → 시트 칸 값 */
function sbCellOf_(k, x) {
  if (x == null) return '';
  if (SB_NUM[k]) { var n = Number(x); return isNaN(n) ? '' : n; }
  if (k === 'ord' && /^-?\d+(\.\d+)?$/.test(String(x))) return Number(x);
  return String(x);
}

/* ---------- 수식(A1 · R1C1) ---------- */

var RB_A1_RX = /(^|[^A-Za-z0-9_.$'"])((?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(])/g;
var RB_RC_RX = /(^|[^A-Za-z0-9_.$'"])((?:'[^']+'|[A-Za-z_][A-Za-z0-9_.]*)!)?R(\[-?\d+\]|\d+)?C(\[-?\d+\]|\d+)?(?::R(\[-?\d+\]|\d+)?C(\[-?\d+\]|\d+)?)?(?![A-Za-z0-9_(\[])/g;
function bomColNum_(s) { var n = 0; String(s).split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n; }
/** 수식에서 글자("…") 바깥만 바꾼다 */
function bomFxOutside_(f, fn) {
  return String(f).split(/("(?:[^"]|"")*")/).map(function (part, i) { return i % 2 ? part : fn(part); }).join('');
}
/** A1 수식의 칸 참조마다 fn({ sheet, ca, c, ra, r }) → 새 참조 글자(null = 그대로). 범위(A1:B5)는 두 끝을 따로 */
function bomA1Map_(f, fn) {
  return bomFxOutside_(f, function (s) {
    return s.replace(RB_A1_RX, function (all, pre, sheet, ca1, c1, ra1, r1, ca2, c2, ra2, r2) {
      var one = function (ca, c, ra, r) { var o = fn({ sheet: sheet || '', ca: !!ca, c: bomColNum_(c), ra: !!ra, r: Number(r) }); return o == null ? ca + c + ra + r : o; };
      return pre + (sheet || '') + one(ca1, c1, ra1, r1) + (c2 ? ':' + one(ca2, c2, ra2, r2) : '');
    });
  });
}
function bomA1Ref_(o) { return (o.ca ? '$' : '') + colRB_(o.c) + (o.ra ? '$' : '') + o.r; }
/** A1 → R1C1(그 칸 기준, 구글 시트 getFormulasR1C1 모양: R[0]C[-5]) */
function bomA1ToR1C1_(f, row, col) {
  if (!f) return '';
  return bomA1Map_(f, function (o) { return 'R' + (o.ra ? o.r : '[' + (o.r - row) + ']') + 'C' + (o.ca ? o.c : '[' + (o.c - col) + ']'); });
}
/** R1C1 → A1(그 칸 기준) */
function bomR1C1ToA1_(f, row, col) {
  if (!f) return '';
  return bomFxOutside_(f, function (s) {
    return s.replace(RB_RC_RX, function (all, pre, sheet, rr1, cc1, rr2, cc2) {
      var one = function (rr, cc) {
        var ra = !!rr && rr.charAt(0) !== '[', ca = !!cc && cc.charAt(0) !== '[';
        var r = !rr ? row : (ra ? Number(rr) : row + Number(rr.slice(1, -1))), c = !cc ? col : (ca ? Number(cc) : col + Number(cc.slice(1, -1)));
        return bomA1Ref_({ ca: ca, c: c, ra: ra, r: r });
      };
      return pre + (sheet || '') + one(rr1, cc1) + (rr2 !== undefined || cc2 !== undefined ? ':' + one(rr2, cc2) : '');
    });
  });
}
/** 복사(copyTo): 상대 참조만 dr 행 · dc 칸 옮긴다 */
function bomA1Shift_(f, dr, dc) {
  return bomA1Map_(f, function (o) {
    if (o.sheet) return null;
    return bomA1Ref_({ ca: o.ca, c: o.ca ? o.c : o.c + dc, ra: o.ra, r: o.ra ? o.r : o.r + dr });
  });
}
/** 줄 끼우기 · 지우기: 같은 탭 참조의 행 번호를 시트처럼 옮긴다(map(r) → 새 행 · 0 이면 #REF!) */
function bomA1Rows_(f, map) {
  var bad = false;
  var g = bomA1Map_(f, function (o) {
    if (o.sheet) return null;
    var r = map(o.r);
    if (!r) { bad = true; return '#REF!'; }
    return bomA1Ref_({ ca: o.ca, c: o.c, ra: o.ra, r: r });
  });
  return bad ? '=#REF!' : g;
}
/**
 * 수식 계산(흉내 시트용 · 사칙 · % · ^ · & · 비교 · SUM MAX MIN ROUND ROUNDUP ROUNDDOWN ABS IF N).
 * get(행, 칸) → 칸 값. 모르는 함수 · 다른 탭 참조면 던진다(부르는 쪽이 저장해 둔 값을 쓴다).
 */
function bomFxEval_(f, get) {
  var s = String(f).replace(/^\s*=/, ''), p = 0;
  var err = function (m) { throw new Error('수식 계산 못함(' + m + '): ' + f); };
  var ws = function () { while (p < s.length && /\s/.test(s.charAt(p))) p++; };
  var num = function (v) {
    if (typeof v === 'number') return v;
    if (v === '' || v == null) return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (Array.isArray(v)) { if (v.length === 1) return num(v[0]); err('범위'); }
    var n = Number(String(v).replace(/,/g, '').trim());
    if (isNaN(n)) err('글자 ' + v);
    return n;
  };
  var scal = function (v) { return Array.isArray(v) ? (v.length === 1 ? v[0] : err('범위')) : v; };
  var flat = function (a) { var o = []; a.forEach(function (x) { if (Array.isArray(x)) x.forEach(function (y) { if (typeof y === 'number') o.push(y); }); else o.push(num(x)); }); return o; };
  var cmp = function (a, b, op) {
    a = scal(a); b = scal(b);
    var x = typeof a === 'number' || typeof b === 'number' ? num(a) : str_(a), y = typeof a === 'number' || typeof b === 'number' ? num(b) : str_(b);
    return op === '=' ? x === y : op === '<>' ? x !== y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : x >= y;
  };
  var rnd = function (x, n, mode) { var m = Math.pow(10, n || 0), v = x * m; v = mode === 'up' ? (v < 0 ? -Math.ceil(-v - 1e-9) : Math.ceil(v - 1e-9)) : mode === 'down' ? (v < 0 ? -Math.floor(-v + 1e-9) : Math.floor(v + 1e-9)) : (v < 0 ? -Math.round(-v) : Math.round(v)); return v / m; };
  var expr, call;
  var prim = function () {
    ws();
    var c = s.charAt(p), rest = s.slice(p), m;
    if (!c) err('끝');
    if (c === '(') { p++; var v = expr(); ws(); if (s.charAt(p) !== ')') err(')'); p++; return v; }
    if (c === '"') { var q = p + 1, out = ''; while (q < s.length) { if (s.charAt(q) === '"') { if (s.charAt(q + 1) === '"') { out += '"'; q += 2; continue; } break; } out += s.charAt(q++); } p = q + 1; return out; }
    if (/[\d.]/.test(c) && (m = rest.match(/^\d*\.?\d+(?:[eE][+-]?\d+)?/))) { p += m[0].length; return Number(m[0]); }
    if ((m = rest.match(/^([A-Za-z][A-Za-z0-9_.]*)\s*\(/))) { p += m[0].length; return call(m[1].toUpperCase()); }
    if ((m = rest.match(/^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![A-Za-z0-9_!(])/))) {
      p += m[0].length;
      var c1 = bomColNum_(m[1]), r1 = Number(m[2]);
      if (!m[3]) return get(r1, c1);
      var c2 = bomColNum_(m[3]), r2 = Number(m[4]), arr = [];
      for (var rr = Math.min(r1, r2); rr <= Math.max(r1, r2); rr++) for (var cc = Math.min(c1, c2); cc <= Math.max(c1, c2); cc++) arr.push(get(rr, cc));
      return arr;
    }
    if ((m = rest.match(/^(TRUE|FALSE)(?![A-Za-z0-9_])/i))) { p += m[0].length; return m[1].toUpperCase() === 'TRUE'; }
    return err('모르는 글자 ' + c);
  };
  var post = function () { var a = prim(); for (;;) { ws(); if (s.charAt(p) !== '%') return a; p++; a = num(a) / 100; } };
  var un = function () { ws(); var c = s.charAt(p); if (c === '-') { p++; return -num(un()); } if (c === '+') { p++; return num(un()); } return post(); };
  var pw = function () { var a = un(); for (;;) { ws(); if (s.charAt(p) !== '^') return a; p++; a = Math.pow(num(a), num(un())); } };
  var mul = function () { var a = pw(); for (;;) { ws(); var c = s.charAt(p); if (c !== '*' && c !== '/') return a; p++; var b = num(pw()); if (c === '/' && b === 0) err('0으로 나눔'); a = c === '*' ? num(a) * b : num(a) / b; } };
  var add = function () { var a = mul(); for (;;) { ws(); var c = s.charAt(p); if (c !== '+' && c !== '-') return a; p++; var b = num(mul()); a = c === '+' ? num(a) + b : num(a) - b; } };
  var cat = function () { var a = add(); for (;;) { ws(); if (s.charAt(p) !== '&') return a; p++; a = str_(scal(a)) + str_(scal(add())); } };
  expr = function () { var a = cat(); for (;;) { ws(); var m = s.slice(p).match(/^(<>|<=|>=|=|<|>)/); if (!m) return a; p += m[1].length; a = cmp(a, cat(), m[1]); } };
  call = function (name) {
    var a = []; ws();
    if (s.charAt(p) === ')') p++;
    else for (;;) { a.push(expr()); ws(); if (s.charAt(p) === ',') { p++; continue; } if (s.charAt(p) === ')') { p++; break; } err('인수'); }
    var fl = flat(a);
    if (name === 'SUM') return fl.reduce(function (x, y) { return x + y; }, 0);
    if (name === 'MAX') return fl.length ? Math.max.apply(null, fl) : 0;
    if (name === 'MIN') return fl.length ? Math.min.apply(null, fl) : 0;
    if (name === 'ABS') return Math.abs(num(a[0]));
    if (name === 'N') return typeof scal(a[0]) === 'number' ? scal(a[0]) : 0;
    if (name === 'ROUND') return rnd(num(a[0]), a.length > 1 ? num(a[1]) : 0, '');
    if (name === 'ROUNDUP') return rnd(num(a[0]), a.length > 1 ? num(a[1]) : 0, 'up');
    if (name === 'ROUNDDOWN') return rnd(num(a[0]), a.length > 1 ? num(a[1]) : 0, 'down');
    if (name === 'IF') { var t = scal(a[0]); return (typeof t === 'boolean' ? t : num(t) !== 0) ? (a.length > 1 ? a[1] : true) : (a.length > 2 ? a[2] : false); }
    return err('함수 ' + name);
  };
  var v = expr(); ws();
  if (p < s.length) err('남은 글자');
  v = scal(v);
  return typeof v === 'boolean' ? v : v;
}

/* ============================================================
 * 시트 흉내(BomShim_) — BOM 저장 코드가 쓰는 Sheet · Range 기능만. 줄 = { v: 값[], f: A1 수식[], d: 고친 줄, src: 복사해 온 줄 }
 * 고친 줄의 수식 칸만 다시 계산한다(안 고친 줄은 Supabase 에 있던 값 그대로 — 시트가 계산해 둔 값).
 * ============================================================ */
function BomShim_(name, head, rows) {
  this.name = name; this.nc = head.length; this.R = []; this.ro = false; this.evalFail = 0;
  var hrow = this._row(2), hi = {};
  head.forEach(function (h, i) { hrow.v[i] = h; hi[String(h).replace(/\s+/g, ' ').trim()] = i; });
  var self = this;
  (rows || []).forEach(function (x) {
    var r = Number(x.sheet_row), o = self._row(r);
    o.r0 = r;                                          // f192: 읽은 자리(끝맺기 — 안 고치고 안 밀린 줄인지)
    Object.keys(SB_BOM_MAP).forEach(function (k) {
      var c = hi[RB_BOM_HEAD[k]];
      if (c === undefined) return;
      o.v[c] = sbCellOf_(k, x[SB_BOM_MAP[k]]);
      var f = x.fml && x.fml[k];
      if (f) o.f[c] = bomR1C1ToA1_(f, r, c + 1);
    });
  });
  this.mr = this.R.length + 500;          // 빈 줄(시트 격자 끝까지)
}
BomShim_.prototype._new = function () { var a = [], b = []; for (var i = 0; i < this.nc; i++) { a.push(''); b.push(''); } return { v: a, f: b, d: true, src: null }; };
BomShim_.prototype._row = function (r) {
  while (this.R.length < r) { var o = this._new(); o.d = false; this.R.push(o); }
  return this.R[r - 1];
};
BomShim_.prototype._w = function () {
  if (this.ro) throw new Error('BOM 가상 저장이 이미 끝났습니다(내부 순서 오류) — 다시 저장해 주세요.');
};
BomShim_.prototype._val = function (r, c, seen) {
  var o = this.R[r - 1];
  if (!o || c < 1 || c > this.nc) return '';
  var f = o.f[c - 1];
  if (!f || !o.d) return o.v[c - 1];
  var key = r + ':' + c, self = this;
  seen = seen || {};
  if (seen[key]) { this.evalFail++; return o.v[c - 1]; }
  seen[key] = 1;
  try { var v = bomFxEval_(f, function (rr, cc) { return self._val(rr, cc, seen); }); delete seen[key]; return v; }
  catch (e) { delete seen[key]; this.evalFail++; return o.v[c - 1]; }
};
BomShim_.prototype._set = function (r, c, val) {
  var o = this._row(r);
  if (r > this.mr) this.mr = r;
  if (typeof val === 'string' && val.length > 1 && val.charAt(0) === '=') { o.f[c - 1] = val; }
  else { o.v[c - 1] = val instanceof Date ? val : (val == null ? '' : val); o.f[c - 1] = ''; }
  o.d = true;
};
BomShim_.prototype._setF = function (r, c, f) {
  var o = this._row(r);
  if (r > this.mr) this.mr = r;
  f = String(f || '');
  if (f && f.charAt(0) !== '=') f = '=' + f;
  o.f[c - 1] = f; o.d = true;
};
BomShim_.prototype._fixRows = function (map) {
  this.R.forEach(function (o) { for (var i = 0; i < o.f.length; i++) if (o.f[i]) { var g = bomA1Rows_(o.f[i], map); if (g !== o.f[i]) { o.f[i] = g; o.d = true; } } });
};
BomShim_.prototype.getName = function () { return this.name; };
BomShim_.prototype.getSheetName = BomShim_.prototype.getName;
BomShim_.prototype.getSheetId = function () { return -1; };
BomShim_.prototype.getIndex = function () { return 1; };
BomShim_.prototype.getParent = function () {
  var self = this;
  return { getSheets: function () { return [self]; }, getSheetByName: function (n) { return n === self.name ? self : null; }, getId: function () { return 'bom-shim'; } };
};
BomShim_.prototype.getLastRow = function () {
  for (var i = this.R.length - 1; i >= 0; i--) {
    var o = this.R[i];
    for (var j = 0; j < this.nc; j++) if ((o.v[j] !== '' && o.v[j] != null) || o.f[j]) return i + 1;
  }
  return 0;
};
BomShim_.prototype.getLastColumn = function () { return this.nc; };
BomShim_.prototype.getMaxRows = function () { return Math.max(this.mr, this.R.length); };
BomShim_.prototype.getMaxColumns = function () { return this.nc; };
BomShim_.prototype.getFrozenRows = function () { return 2; };
BomShim_.prototype.getRange = function (a, b, c, d) {
  if (typeof a === 'string') {
    var m = a.replace(/\$/g, '').match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
    if (!m) throw new Error('흉내 시트: 범위 ' + a);
    var c1 = bomColNum_(m[1]), r1 = Number(m[2]), c2 = m[3] ? bomColNum_(m[3]) : c1, r2 = m[4] ? Number(m[4]) : r1;
    return new BomShimRange_(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
  if (!(a >= 1) || !(b >= 1)) throw new Error('흉내 시트: 범위 행 · 칸이 올바르지 않습니다(' + a + ',' + b + ')');
  var nr = c == null ? 1 : c, nc = d == null ? 1 : d;
  if (!(nr >= 1) || !(nc >= 1)) throw new Error('흉내 시트: 범위 크기가 올바르지 않습니다(' + nr + 'x' + nc + ')');
  return new BomShimRange_(this, a, b, nr, nc);
};
BomShim_.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(1, this.getLastRow()), this.nc); };
BomShim_.prototype.insertRowsAfter = function (r, n) {
  this._w(); n = n || 1;
  if (r < this.R.length) {
    var add = []; for (var i = 0; i < n; i++) add.push(this._new());
    this._fixRows(function (x) { return x > r ? x + n : x; });
    Array.prototype.splice.apply(this.R, [r, 0].concat(add));
  }
  this.mr = Math.max(this.mr, this.R.length) + n;
};
BomShim_.prototype.insertRowAfter = function (r) { this.insertRowsAfter(r, 1); };
BomShim_.prototype.insertRowsBefore = function (r, n) { this.insertRowsAfter(r - 1, n); };
BomShim_.prototype.insertRowBefore = function (r) { this.insertRowsAfter(r - 1, 1); };
BomShim_.prototype.deleteRows = function (r, n) {
  this._w(); n = n || 1;
  var lo = r, hi = r + n - 1;
  if (r - 1 < this.R.length) this.R.splice(r - 1, n);
  this._fixRows(function (x) { return x < lo ? x : (x > hi ? x - n : 0); });
  this.mr = Math.max(1, this.mr - n);
};
BomShim_.prototype.deleteRow = function (r) { this.deleteRows(r, 1); };
BomShim_.prototype.insertColumnsAfter = function (c, n) {
  this._w(); n = n || 1;
  if (c < this.nc) throw new Error('흉내 시트: 중간에 칸을 끼울 수 없습니다.');
  this.nc += n;
  this.R.forEach(function (o) { for (var i = 0; i < n; i++) { o.v.push(''); o.f.push(''); } });
};
BomShim_.prototype.insertColumnAfter = function (c) { this.insertColumnsAfter(c, 1); };
BomShim_.prototype.createTextFinder = function (q) {
  var self = this, rx = false, fm = false, mc = false, whole = false;
  var f = {
    useRegularExpression: function (b) { rx = !!b; return f; }, matchFormulaText: function (b) { fm = !!b; return f; },
    matchCase: function (b) { mc = !!b; return f; }, matchEntireCell: function (b) { whole = !!b; return f; },
    findAll: function () {
      var re = rx ? new RegExp(whole ? '^(?:' + q + ')$' : q, mc ? '' : 'i') : null, out = [];
      self.R.forEach(function (o, i) {
        for (var j = 0; j < self.nc; j++) {
          var t = fm ? o.f[j] : String(self._val(i + 1, j + 1));
          if (!t) continue;
          var hit = re ? re.test(t) : (whole ? (mc ? t === q : t.toUpperCase() === String(q).toUpperCase()) : (mc ? t : t.toUpperCase()).indexOf(mc ? q : String(q).toUpperCase()) > -1);
          if (hit) out.push(self.getRange(i + 1, j + 1));
        }
      });
      return out;
    }
  };
  return f;
};
['setColumnWidth', 'setColumnWidths', 'hideColumns', 'showColumns', 'setFrozenRows', 'setFrozenColumns', 'autoResizeColumns', 'hideSheet', 'showSheet', 'setConditionalFormatRules', 'activate'].forEach(function (m) {
  BomShim_.prototype[m] = function () { return this; };
});
BomShim_.prototype.getConditionalFormatRules = function () { return []; };
BomShim_.prototype.getFilter = function () { return null; };

function BomShimRange_(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
BomShimRange_.prototype._each = function (fn) { for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) fn(this.r + i, this.c + j, i, j); };
BomShimRange_.prototype._grid = function (fn) { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; };
BomShimRange_.prototype.getRow = function () { return this.r; };
BomShimRange_.prototype.getColumn = function () { return this.c; };
BomShimRange_.prototype.getNumRows = function () { return this.nr; };
BomShimRange_.prototype.getNumColumns = function () { return this.nc; };
BomShimRange_.prototype.getLastRow = function () { return this.r + this.nr - 1; };
BomShimRange_.prototype.getLastColumn = function () { return this.c + this.nc - 1; };
BomShimRange_.prototype.getSheet = function () { return this.sh; };
BomShimRange_.prototype.getA1Notation = function () { return colRB_(this.c) + this.r + (this.nr > 1 || this.nc > 1 ? ':' + colRB_(this.c + this.nc - 1) + (this.r + this.nr - 1) : ''); };
BomShimRange_.prototype.getValues = function () { var sh = this.sh; return this._grid(function (r, c) { return sh._val(r, c); }); };
BomShimRange_.prototype.getValue = function () { return this.sh._val(this.r, this.c); };
BomShimRange_.prototype.getDisplayValues = function () {
  var sh = this.sh;
  return this._grid(function (r, c) { var v = sh._val(r, c); return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy. M. d') : (v == null ? '' : String(v)); });
};
BomShimRange_.prototype.getDisplayValue = function () { return this.getDisplayValues()[0][0]; };
BomShimRange_.prototype.getFormulas = function () { var sh = this.sh; return this._grid(function (r, c) { var o = sh.R[r - 1]; return (o && o.f[c - 1]) || ''; }); };
BomShimRange_.prototype.getFormula = function () { return this.getFormulas()[0][0]; };
BomShimRange_.prototype.getFormulasR1C1 = function () { var sh = this.sh; return this._grid(function (r, c) { var o = sh.R[r - 1], f = (o && o.f[c - 1]) || ''; return f ? bomA1ToR1C1_(f, r, c) : ''; }); };
BomShimRange_.prototype.getFormulaR1C1 = function () { return this.getFormulasR1C1()[0][0]; };
BomShimRange_.prototype.setValues = function (vals) {
  var sh = this.sh; sh._w();
  if (!vals || vals.length !== this.nr || vals.some(function (row) { return !row || row.length !== this.nc; }, this)) throw new Error('흉내 시트: 값 크기가 범위(' + this.nr + 'x' + this.nc + ')와 다릅니다.');
  this._each(function (r, c, i, j) { sh._set(r, c, vals[i][j]); });
  return this;
};
BomShimRange_.prototype.setValue = function (v) { var sh = this.sh; sh._w(); this._each(function (r, c) { sh._set(r, c, v); }); return this; };
BomShimRange_.prototype.setFormula = function (f) {
  var sh = this.sh, r0 = this.r, c0 = this.c; sh._w();
  this._each(function (r, c) { sh._setF(r, c, r === r0 && c === c0 ? f : bomA1Shift_(f, r - r0, c - c0)); });
  return this;
};
BomShimRange_.prototype.setFormulas = function (fs) { var sh = this.sh; sh._w(); this._each(function (r, c, i, j) { if (fs[i][j]) sh._setF(r, c, fs[i][j]); else sh._set(r, c, ''); }); return this; };
BomShimRange_.prototype.setFormulaR1C1 = function (f) { var sh = this.sh; sh._w(); this._each(function (r, c) { sh._setF(r, c, bomR1C1ToA1_(f, r, c)); }); return this; };
BomShimRange_.prototype.setFormulasR1C1 = function (fs) { var sh = this.sh; sh._w(); this._each(function (r, c, i, j) { if (fs[i][j]) sh._setF(r, c, bomR1C1ToA1_(fs[i][j], r, c)); else sh._set(r, c, ''); }); return this; };
BomShimRange_.prototype.clearContent = function () { var sh = this.sh; sh._w(); this._each(function (r, c) { if (sh.R[r - 1]) sh._set(r, c, ''); }); return this; };
BomShimRange_.prototype.clear = BomShimRange_.prototype.clearContent;
BomShimRange_.prototype.copyTo = function (dest, opt) {
  var sh = this.sh, t = opt == null ? '' : String(opt);
  sh._w();
  if (/FORMAT|VALIDATION|COLUMN_WIDTHS|CONDITIONAL/.test(t)) return;        // 서식만 — 흉내 시트엔 서식이 없다
  var valsOnly = /VALUES/.test(t), src = [], dr = dest.r - this.r, dc = dest.c - this.c;
  for (var i = 0; i < this.nr; i++) {
    var o = sh.R[this.r + i - 1], row = [];
    for (var j = 0; j < this.nc; j++) row.push({ v: sh._val(this.r + i, this.c + j), f: o ? o.f[this.c + j - 1] : '' });
    src.push({ o: o, cells: row });
  }
  src.forEach(function (s, i) {
    s.cells.forEach(function (x, j) {
      var r = dest.r + i, c = dest.c + j;
      if (c > sh.nc) return;
      if (x.f && !valsOnly) { sh._set(r, c, x.v); sh._setF(r, c, bomA1Shift_(x.f, dr, dc)); }
      else sh._set(r, c, x.v);
    });
    if (s.o) sh._row(dest.r + i).src = s.o;          // 어느 줄을 본떴는지(시트 맞추기가 같은 줄을 본뜨게)
  });
};
BomShimRange_.prototype.getDataValidations = function () { return this._grid(function () { return null; }); };
BomShimRange_.prototype.getDataValidation = function () { return null; };
['setDataValidations', 'setDataValidation', 'clearDataValidations', 'setNumberFormat', 'setNumberFormats', 'setFontWeight', 'setFontWeights', 'setBackground', 'setBackgrounds',
  'setFontColor', 'setFontColors', 'setWrapStrategy', 'setWrap', 'setHorizontalAlignment', 'setVerticalAlignment', 'setNote', 'setNotes', 'clearFormat', 'clearNote', 'setBorder',
  'setFontSize', 'setFontStyle', 'setFontLine', 'createFilter', 'removeCheckboxes', 'insertCheckboxes', 'activate'].forEach(function (m) {
  BomShimRange_.prototype[m] = function () { return this; };
});
BomShimRange_.prototype.getNumberFormats = function () { return this._grid(function () { return ''; }); };

/* ============================================================
 * 가상 저장(잠금 한 번 = 불러오기 → 예전 저장 코드 → Supabase · 캐시 · 대기열)
 * ============================================================ */

/** Supabase 에서 흉내 시트를 만든다. 못 쓰면 { off: 사유 } (예전 길로) */
function bomVirtualLoad_(need, lease) {
  var P = PropertiesService.getScriptProperties();
  var dt = P.getProperty(RB_SB_DIRTY);
  if (dt) return { off: '시트가 Supabase 보다 앞섬(' + dt.slice(0, 19) + ')' };
  var hd = bomHeadGet_();
  if (!hd || hd.t !== RB_BOM_TAB) return { off: 'BOM 탭 머리글 모름' };
  var miss = RB_BOM_V3_HEAD.filter(function (h) { return hd.h.map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); }).indexOf(h) < 0; });
  if (miss.length) return { off: 'BOM 탭에 칸 없음: ' + miss.join(', ') };
  if (need && !need(hd.h)) return { off: '이 저장은 칸을 새로 만들어야 함' };
  // f192: 저장마다 2천 줄을 받지 않게 — 판(rb.bomSnapVer, 잠금 안에서 읽음)이 같고 조각이 다 있을 때만 캐시 사본. 아니면 예전처럼 Supabase
  var t0 = Date.now(), ver = null, rows = null, hit = false, pl = null;
  try { ver = P.getProperty(RB_SNAP_VER); } catch (eV) { ver = null; }
  try { pl = bomSnapGet_(ver); if (pl && lease && pl.bv !== lease.ver) pl = null; rows = pl ? pl.rows : null; hit = !!rows; } catch (eG) { rows = null; hit = false; pl = null; }      // f355: 직접 저장(rb_bom_save)이 그사이 Supabase 판(bomVer)을 바꿨으면 사본을 안 믿는다
  if (!rows) rows = bomSbLoadFast_();
  var ids = {}, at = {}, bad = '';
  rows.forEach(function (x) {
    if (bad) return;
    var id = str_(x.id), sr = Number(x.sheet_row);
    if (!id || /^R\d+/.test(id)) bad = '줄ID 없는 줄(' + sr + '행 — 10분 작업이 채운 뒤)';
    else if (ids[id]) bad = '줄ID 겹침 ' + id;
    else if (!(sr >= 3) || at[sr]) bad = '행 번호 겹침 ' + sr;
    else if (x.fml === undefined || x.fml === null) bad = '수식 모름(' + sr + '행 — fml 칸 · 전체 맞추기 전)';
    ids[id] = 1; at[sr] = 1;
  });
  if (bad) return { off: bad };
  if (!rows.length) return { off: 'Supabase 에 BOM 줄 없음' };
  var sh = new BomShim_(hd.t, hd.h, rows), C = bomCols_(sh), raw = {};
  // f192: 비교용 모양(sbRecNorm_)은 끝맺을 때 필요한 줄만 만든다(예전: 2천 줄 전부 미리) — 칸 자리는 지금(읽은 때) 그대로
  rows.forEach(function (x) { raw[str_(x.id)] = x; });
  var C0 = Object.assign({}, C), memo = {};
  var snapOf = function (id) { if (!(id in memo)) memo[id] = raw[id] ? sbRecNorm_(raw[id], C0) : null; return memo[id]; };
  var base = null;
  try { base = hit ? rows : rows.map(bomSnapProj_); } catch (eP) { base = null; }      // 끝맺을 때 새 사본을 만들 바탕(읽은 그대로 · 쓸 칸만)
  // f192: 사본이 '바뀐 것 없음'을 이미 확인해 둔 줄(같은 머리글일 때만) — 끝맺기가 그 줄은 다시 비교하지 않는다
  var stable = null, hk = JSON.stringify(hd.h);
  if (hit && pl.h === hk && Array.isArray(pl.u)) { var un = {}; pl.u.forEach(function (id) { un[id] = 1; }); stable = {}; rows.forEach(function (x) { if (!un[x.id]) stable[x.id] = 1; }); }
  return { sh: sh, raw: raw, snapOf: snapOf, n: rows.length, ms: Date.now() - t0, base: base, hit: hit, ver: ver, stable: stable, hk: hk, lease: lease || null,
    newVer: lease ? 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : '' };
}

/* ---------- f192: Supabase BOM 사본(캐시 · 판) ----------
 * 스크립트 속성 rb.bomSnapVer = 'V<번호>|<조각 수>|<글자 수>|<MD5>' — Supabase bom_rows · 수식(_bomfml)이 바뀔 때마다 새 값.
 *  · 가상 저장 끝맺기: 맞추기 대기열(rb.br.*)과 한 번에 새 판을 적고(Supabase 쓰기 전) → 쓰기가 다 되면 그 판 이름으로 조각을 캐시에.
 *    쓰기가 실패하면 조각을 안 넣는다 — 판만 바뀌어 있으니 다음 저장은 Supabase 에서 읽는다.
 *  · 다른 길의 쓰기(sbFetch0_ · sbFetchMany_ · sbSql_ — 전체 맞추기 · 품목 맞추기 등)는 쓰기 '전에' 판을 'x…'(조각 없음)로 바꾼다.
 *  · 읽기(잠금 안): 판이 V… 이고 조각이 하나도 빠짐없이 있고 길이 · 판 이름이 맞을 때만. 하나라도 어긋나면 Supabase(예전 길).
 *  · 사람이 BOM 탭을 고치면 rb.sbdirty 로 가상 저장 자체를 안 쓰고, 그 뒤 전체 맞추기(sbSyncBom_)가 Supabase 를 쓰며 판이 바뀐다.
 *  · 사본에는 '읽은 값 그대로 비교해 바뀐 것 없음'을 확인한 줄 목록(u = 확인 안 된 줄)과 머리글(h)도 둔다 — 같은 머리글이면 끝맺기가
 *    안 고치고 안 밀린 그 줄들은 다시 비교하지 않는다(bomShimRecs_). Supabase 에서 읽은 판은 모든 줄을 예전처럼 비교한다.
 *  · Supabase 를 SQL 편집기 등 이 앱 밖에서 고치면 판이 안 바뀐다 — 그땐 속성 rb.bomSnapVer 를 지우면(또는 30분 뒤) 다음 저장이 Supabase 에서 읽는다.
 * 조각: CacheService 'bomsnap:<V…>:<i>' — JSON → gzip → base64, 9만 자씩(한 칸 100KB 한도 아래). 30분(마지막 저장부터).
 */
var RB_SNAP_VER = 'rb.bomSnapVer';
var RB_SNAP_KEY = 'bomsnap:';
var RB_SNAP_CHUNK = 90000;
var RB_SNAP_MAXN = 40;
var RB_SNAP_TTL = 1800;
var RB_SNAP_NOBUMP = false;       // 가상 저장 끝맺기가 쓰는 중(판은 끝맺기가 직접 정한다)
var RB_SNAP_BUMPED = false;       // 이 가상 저장 동안 다른 길이 Supabase BOM 을 썼다(읽은 사본 + 바뀐 줄 ≠ Supabase — 새 사본을 만들지 않는다)
/** 사본에 둘 칸만(줄ID · 행 · bom_rows 칸 · 수식). 빈 값(null)은 빼서 작게 — 읽는 쪽은 없는 칸을 null 과 같게 본다 */
function bomSnapProj_(x) {
  var o = { id: x.id, sheet_row: x.sheet_row };
  Object.keys(SB_BOM_MAP).forEach(function (k) { var c = SB_BOM_MAP[k], v = x[c]; if (v !== undefined && v !== null) o[c] = v; });
  if (x.fml !== undefined) o.fml = x.fml;
  return o;
}
/** Supabase BOM 쓰기 전에: 사본을 못 믿게(판 'x…' — 조각 없음). 못 적으면 던진다(쓰지 않게) */
function bomSnapBump_() {
  if (RB_SNAP_NOBUMP) return;
  RB_SNAP_BUMPED = true;
  PropertiesService.getScriptProperties().setProperty(RB_SNAP_VER, 'x' + Date.now() + Math.random().toString(36).slice(2, 8));
}
/** 이 요청이 BOM 사본(bom_rows · _bomfml 수식)을 바꾸는지 */
function bomSnapTouches_(method, path, body) {
  if (String(method || 'get').toLowerCase() === 'get') return false;
  var p = String(path || '');
  if (/^\/rest\/v1\/bom_rows/.test(p)) return true;
  if (!/^\/rest\/v1\/sheet_rows/.test(p)) return false;
  if (/_bomfml/.test(p) || /_bomfml/.test(decodeURIComponentSafe_(p))) return true;
  try { return body !== undefined && /_bomfml/.test(typeof body === 'string' ? body : JSON.stringify(body)); } catch (e) { return true; }
}
function decodeURIComponentSafe_(s) { try { return decodeURIComponent(s); } catch (e) { return String(s); } }
/** 판 → 캐시 사본 줄들. 판이 V… 가 아니거나 조각 · 길이 · 판 이름이 하나라도 안 맞으면 null */
function bomSnapGet_(ver) {
  var m = /^(V[0-9a-z]+)\|(\d+)\|(\d+)\|([0-9a-f]+)$/.exec(String(ver || ''));
  if (!m) return null;
  var id = m[1], n = Number(m[2]), len = Number(m[3]), dg = m[4];
  if (!(n >= 1 && n <= RB_SNAP_MAXN)) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(RB_SNAP_KEY + id + ':' + i);
  var got = CacheService.getScriptCache().getAll(keys) || {}, s = '';
  for (var j = 0; j < n; j++) { var part = got[keys[j]]; if (part == null || part === '') return null; s += part; }
  if (s.length !== len) return null;
  var js = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(s), 'application/x-gzip')).getDataAsString('UTF-8');
  if (bomSnapDigest_(js) !== dg) return null;                // 글자(한글) 하나라도 달라졌으면 안 믿는다
  var o = JSON.parse(js);
  if (!o || o.v !== id || !Array.isArray(o.rows)) return null;
  return o;                                          // { v, rows, h: 머리글, u: 확인 안 된 줄ID }
}
/** 사본 줄들 → { ver: 판 문자열, put: { 캐시 키: 조각 } }. 너무 크면 null */
function bomSnapPack_(rows, meta) {
  var id = 'V' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), pl = { v: id, rows: rows };
  if (meta && meta.h && meta.u) { pl.h = meta.h; pl.u = meta.u; }
  if (meta && meta.bv != null) pl.bv = meta.bv;                 // f355: 이 사본이 맞는 Supabase 판(bomVer)
  var js = JSON.stringify(pl);
  var s = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(js, 'application/json')).getBytes());
  var n = Math.ceil(s.length / RB_SNAP_CHUNK);
  if (!(n >= 1 && n <= RB_SNAP_MAXN)) return null;
  var put = {};
  for (var i = 0; i < n; i++) put[RB_SNAP_KEY + id + ':' + i] = s.substr(i * RB_SNAP_CHUNK, RB_SNAP_CHUNK);
  return { ver: id + '|' + n + '|' + s.length + '|' + bomSnapDigest_(js), put: put };
}
/** 글자 확인값(MD5 · UTF-8) — 넣을 때 · 꺼낼 때 같아야 한다 */
function bomSnapDigest_(js) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, js, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
/** 조각을 캐시에(실패해도 된다 — 판만 있고 조각이 없으면 다음 저장이 Supabase 에서 읽는다) */
function bomSnapPutChunks_(pk) {
  try { if (pk && pk.put) CacheService.getScriptCache().putAll(pk.put, RB_SNAP_TTL); return true; } catch (e) { return false; }
}
/**
 * 끝맺은 뒤의 Supabase 모양(쓸 칸만) — 읽은 줄(base)에서 지운 줄은 빼고, 올린 줄은 merge-duplicates 처럼 덮는다(null 은 지움).
 * fmlSkip[id] 면 수식을 안 올렸다(그대로) — 읽은 수식을 둔다.
 */
function bomSnapNext_(base, ups, dels, fmlSkip) {
  var by = {}, out = [];
  base.forEach(function (x) { by[str_(x.id)] = x; });
  dels.forEach(function (id) { delete by[id]; });
  ups.forEach(function (o) {
    var old = by[o.id], x = old ? Object.assign({}, old) : { id: o.id };
    Object.keys(o).forEach(function (k) {
      if (k.charAt(0) === '_' || k === 'fml' || k === 'synced_at') return;
      if (k !== 'id' && k !== 'sheet_row' && k !== 'product' && !bomSnapCols_()[k]) return;
      if (o[k] === null || o[k] === undefined) delete x[k]; else x[k] = o[k];
    });
    if (o.fml !== undefined && !fmlSkip[o.id]) x.fml = o.fml;
    else if (!old || old.fml === undefined) x.fml = o.fml;
    by[o.id] = bomSnapProj_(x);                      // 칸 순서도 Supabase 에서 읽은 것과 같게
  });
  Object.keys(by).forEach(function (id) { out.push(by[id]); });
  out.sort(function (a, b) { return (Number(a.sheet_row) - Number(b.sheet_row)) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0); });
  return out;
}
var RB_SNAP_COLS = null;
function bomSnapCols_() { if (!RB_SNAP_COLS) { var o = {}; Object.keys(SB_BOM_MAP).forEach(function (k) { o[SB_BOM_MAP[k]] = k; }); RB_SNAP_COLS = o; } return RB_SNAP_COLS; }
/** 수식 묶음이 같은지(칸 순서 무관 · 빈 수식은 없는 것과 같게) */
function bomFmlSame_(a, b) {
  a = a || {}; b = b || {};
  var ka = Object.keys(a).filter(function (k) { return str_(a[k]) !== ''; }).sort(), kb = Object.keys(b).filter(function (k) { return str_(b[k]) !== ''; }).sort();
  if (ka.join('|') !== kb.join('|')) return false;
  return ka.every(function (k) { return String(a[k]) === String(b[k]); });
}

/**
 * 가상 저장으로 fn 을 돌린다. 꺼져 있거나 · 이미 가상 저장 · 바깥이 잠금을 쥐었거나 · 흉내 시트를 못 만들면 예전 그대로 fn().
 * fn 안의 bomLock_() 은 이 잠금을 같이 쓴다(RB_BOM_HELD). 끝나면(오류여도 — 예전에도 쓴 데까지는 남았다) 바뀐 줄을 올린다.
 */
function bomVirtual_(fn, need) {
  if (RB_BV || RB_BOM_HELD || !bomSbFirstOn_()) return fn();
  var lock = pdLock_(), tL = Date.now(), who0 = '';
  try { var cc0 = CacheService.getScriptCache(); who0 = cc0.get('lk:who') || ''; cc0.put('bom:want', '1', 120); } catch (eW) { /* 넘어간다 */ }
  try { waitLock_(lock); } finally { try { CacheService.getScriptCache().remove('bom:want'); } catch (eW2) { /* 넘어간다 */ } }
  stepAdd_('잠금대기', tL);
  if (Date.now() - tL > 1500) RB_STEP['잠금쥔곳'] = who0;
  var tR = Date.now();
  var bv = null;
  RB_SNAP_BUMPED = false;
  // f355: 화면 직접 저장(rb_bom_save)과 겹치지 않게 — 읽기 ~ 올리기 동안 Supabase 표(bomLease)를 잡는다(그동안 직접 저장은 서버 길로 와서 이 잠금 뒤에 줄 선다)
  var lease = null;
  if (typeof bomDbMig_ === 'function' && bomDbMig_()) { try { lease = bomLeaseTake_(); } catch (eLs) { lease = { fail: String(eLs && eLs.message || eLs).slice(0, 150) }; } }
  if (lease && lease.fail) bv = { off: 'Supabase 잠금 표 실패: ' + lease.fail };
  else { try { bv = bomVirtualLoad_(need, lease); } catch (eL) { bv = { off: 'Supabase 읽기 실패: ' + String(eL && eL.message || eL).slice(0, 200) }; } }
  stepAdd_('Supabase읽기', tR);
  if (!bv || !bv.sh) {
    try { console.log('BOM 가상 저장 안 함 — ' + (bv && bv.off)); } catch (eC) { /* 넘어간다 */ }
    if (lease && !lease.fail) { try { bomLeaseEnd_(lease.id, ''); } catch (eLe) { /* 6분 뒤 저절로 풀림 */ } }
    lock.releaseLock();
    var r0 = fn();                                  // 예전 길(시트) — bomSheet_ 가 남은 맞추기부터 한다
    try { if (r0 && typeof r0 === 'object') { r0.timing = r0.timing || {}; r0.timing.sbv = '끔: ' + (bv && bv.off); } } catch (eT) { /* 넘어간다 */ }
    return r0;
  }
  bv.state = 'tx'; bv.t0 = Date.now();
  RB_BV = bv; RB_BOM_HELD = true; RB_LOCK_OBJ = lock;
  var res, err = null, cerr = null, cm = null, tF = Date.now();
  try { res = fn(); } catch (e) { err = e; }
  stepAdd_('가상안', tF);
  RB_BOM_HELD = false;
  var tC = Date.now();
  try { cm = bomVirtualCommit_(bv); } catch (eC) { cerr = eC; }
  finally {
    stepAdd_('올리기', tC);
    bv.state = 'post'; bv.sh.ro = true;
    // f355: 표를 푼다 — Supabase 를 바꿨으면 새 판(사본 · 화면 직접 저장이 이 판을 기준으로). 못 풀면 6분 뒤 저절로(그동안 직접 저장은 서버 길)
    if (bv.lease) { var tE = Date.now(); try { bomLeaseEnd_(bv.lease.id, bv.changed && !cerr ? bv.newVer : ''); } catch (eLe2) { try { PropertiesService.getScriptProperties().setProperty(RB_SNAP_VER, 'x' + Date.now()); } catch (eSv) { /* 넘어간다 */ } } stepAdd_('잠금표', tE); }
    try { lock.releaseLock(); } catch (eR) { /* 넘어간다 */ }
  }
  if (cerr) throw cerr;
  if (err) throw err;
  try { if (res && typeof res === 'object') { res.timing = res.timing || {}; res.timing.sbv = '켬 · 읽기 ' + bv.ms + 'ms · ' + (cm ? cm.msg : ''); } } catch (eT2) { /* 넘어간다 */ }
  return res;
}
/** 가상 저장을 쓰는 화면 함수 껍데기 — 끝나면 흉내 시트를 놓는다 */
var RB_STEP = {};
/** f108: 단계별 시간 더하기(시트 이력 쓰기 등) — 저장 응답 timing.st 에 실린다 */
function stepAdd_(k, t0) { try { RB_STEP[k] = (RB_STEP[k] || 0) + (Date.now() - t0); } catch (e) { /* 넘어간다 */ } }
function bomVirtualApi_(fn) {
  var t0 = Date.now(); RB_STEP = {};
  try {
    var r = fn();
    try { if (r && typeof r === 'object') { r.timing = r.timing || {}; RB_STEP['서버전체'] = Date.now() - t0; r.timing.st = RB_STEP; } } catch (eT) { /* 넘어간다 */ }
    return r;
  } finally { RB_BV = null; }
}

/** 흉내 시트 → bom_rows 줄들(sbSyncBom_ 규칙 그대로 + 수식 · 본뜬 줄) */
function bomShimRecs_(sh, C, stable) {
  var lr = sh.getLastRow(), out = [], seen = {};
  if (lr < 3) return out;
  // f192: stable(사본이 확인해 둔 줄ID)이 있으면 — 안 고치고(d) 안 밀린(r0) 줄은 값 · 수식 변환 없이 { id, _same } 만(2천 줄 sbRecOf_ · 비교가 저장마다 0.3~0.7초)
  var R = sh.R, fastOk = !!stable && C.id >= 0 && C.product >= 0;
  var one = function (i) {
    var row = i + 3, x = R[i + 2];
    if (fastOk && x && !x.d && x.r0 === row) {
      var id0 = str_(x.v[C.id]);
      if (id0 && stable[id0] && !seen[id0] && str_(x.v[C.product])) { seen[id0] = 1; out.push({ id: id0, _same: 1 }); return; }
    }
    var v = sh.getRange(row, 1, 1, C.lc).getValues()[0];
    if (!str_(v[C.product])) return;
    var o = sbRecOf_(v, C, row, sh.getRange(row, 1, 1, C.lc).getFormulasR1C1()[0]);
    if (!o.id || seen[o.id]) o.id = 'R' + row + (o.id ? '-' + o.id : '');
    seen[o.id] = 1;
    var src = x && x.src;
    o._src = src && C.id >= 0 ? str_(src.v[C.id]) : '';
    o._dirty = !x || !!x.d || x.r0 !== row;
    out.push(o);
  };
  if (fastOk) { for (var i = 0; i < lr - 2; i++) one(i); return out; }
  var v = sh.getRange(3, 1, lr - 2, C.lc).getValues(), f = sh.getRange(3, 1, lr - 2, C.lc).getFormulasR1C1();
  v.forEach(function (r, i) {
    if (!str_(r[C.product])) return;
    var o = sbRecOf_(r, C, i + 3, f[i]);
    if (!o.id || seen[o.id]) o.id = 'R' + (i + 3) + (o.id ? '-' + o.id : '');
    seen[o.id] = 1;
    var x = sh.R[i + 2], src = x && x.src;
    o._src = src && C.id >= 0 ? str_(src.v[C.id]) : '';
    o._dirty = !x || !!x.d || x.r0 !== i + 3;
    out.push(o);
  });
  return out;
}

/**
 * 끝맺기(잠금 안): 바뀐 줄 · 새 줄 · 지운 줄을 찾아 ① 대기열에 시트 맞추기 ② Supabase 올리기 · 지우기 ③ 캐시 다시.
 * Supabase 가 실패하면 흉내 시트 그대로 실제 시트에 바로 쓴다(앞서 밀린 맞추기까지 — 흉내 시트에 다 들어 있다).
 */
function bomVirtualCommit_(bv) {
  var t0 = Date.now(), sh = bv.sh, C = bomCols_(sh), now = new Date().toISOString();
  var snapOf = bv.snapOf, st = bv.stable, stNext = {};
  var recs = bomShimRecs_(sh, C, st), by = {}, ups = [], job = { codes: {}, ins: {}, upd: {}, del: {} }, moved = false;
  recs.forEach(function (o) {
    by[o.id] = o;
    if (o._same) { stNext[o.id] = 1; return; }                // f192: 안 고치고 안 밀린 줄 · 사본이 이미 확인 — 비교해도 '바뀐 것 없음'
    var p = snapOf(o.id);
    if (!p) { ups.push(o); job.ins[o.id] = o._src || 1; job.codes[o.product] = 1; return; }
    var ch = sbRecDiff_(p, o);
    if (Object.keys(ch).length) { job.upd[o.id] = ch; job.codes[o.product] = 1; job.codes[p.product] = 1; ups.push(o); }
    else if (p.sheet_row !== o.sheet_row) { ups.push(o); moved = true; }           // 줄 번호만 밀림 — Supabase 만(시트는 끼우기 · 지우기로 저절로)
    else if (!o._dirty || (st && st[o.id])) stNext[o.id] = 1;  // 읽은 값 그대로 비교해 같았다(또는 전에 확인됨 · 사본 값은 그대로) — 다음엔 건너뛴다
  });
  var dels = Object.keys(bv.raw).filter(function (id) { return !by[id]; });
  dels.forEach(function (id) { job.del[id] = 1; job.codes[snapOf(id).product] = 1; });
  if (sh.evalFail) bomSbDirty_('흉내 시트 수식 계산 못함 ' + sh.evalFail);       // 값은 맞추기 · 전체 맞추기가 시트 값으로
  if (!ups.length && !dels.length) {
    // f192: 바뀐 게 없고 Supabase 에서 읽었으면 지금 모양 그대로 사본을 넣어 둔다(다음 저장이 빠르게 — 잠금 안 · 그사이 쓴 것 없음)
    if (!bv.hit && bv.base && !RB_SNAP_BUMPED) {
      try { var pk0 = bomSnapPack_(bv.base, { bv: bv.lease ? bv.lease.ver : null, h: bv.hk, u: bv.base.filter(function (x) { return !stNext[x.id]; }).map(function (x) { return x.id; }) }); if (pk0) { PropertiesService.getScriptProperties().setProperty(RB_SNAP_VER, pk0.ver); bomSnapPutChunks_(pk0); } } catch (eK0) { /* 다음에 */ }
    }
    try { var cq0 = typeof bomChgQ_ === 'function' ? bomChgQ_(bv) : []; if (cq0.length) sbFetchMany_(cq0); } catch (eCq) { bomSbDirty_('되돌리기 기록 올리기 실패'); }      // f363
    return { msg: '바뀐 줄 없음' };
  }
  bv.changed = true;                                  // f355: 판(bomVer)을 새로(lease 끝낼 때)
  var nIns = Object.keys(job.ins).length, nUpd = Object.keys(job.upd).length;
  // f192: 수식(sheet_rows)은 새 줄 · 수식이 바뀐 줄만 올린다 — 값만 바뀐 줄 · 줄 번호만 밀린 줄은 수식이 그대로(R1C1 · 줄ID 기준)
  var fmlSkip = {};
  ups.forEach(function (o) { var p = snapOf(o.id); if (p && o.fml !== undefined && bomFmlSame_(p.fml, o.fml)) fmlSkip[o.id] = 1; });
  // f192: 끝맺은 뒤 Supabase 모양을 먼저 만들어 새 판을 맞추기 대기열과 한 번에 적는다(쓰기 전 — 쓰기가 실패하면 조각이 없어 다음 저장은 Supabase 에서)
  var pk = null;
  if (bv.base && !RB_SNAP_BUMPED) {
    try { var nx = bomSnapNext_(bv.base, ups, dels, fmlSkip); pk = bomSnapPack_(nx, { bv: bv.lease ? bv.newVer : null, h: bv.hk, u: nx.filter(function (x) { return !stNext[x.id]; }).map(function (x) { return x.id; }) }); } catch (eN) { pk = null; }
  }
  var extra = {}; extra[RB_SNAP_VER] = pk ? pk.ver : 'x' + Date.now() + Math.random().toString(36).slice(2, 8);
  var keys = [], sbErr = null;
  try { keys = bomRepPut_(job, extra); } catch (eQ) { sbErr = eQ; }
  var tS = Date.now();
  if (!sbErr) {
    try {
      var body = ups.map(function (o) { var x = {}; Object.keys(o).forEach(function (k) { if (k.charAt(0) !== '_') x[k] = o[k]; }); x.synced_at = now; return x; });      // _src · _dirty 는 안에서만
      // f116: 줄 · 수식 · 지우기를 한 번에 동시에(예전: 차례로 3~4번)
      var fmlPut = [], delF = dels.map(function (id) { return SB_FML_TAB + id; });
      body.forEach(function (o) { if (o.fml !== undefined) { if (o.id && !fmlSkip[o.id]) fmlPut.push({ tab: SB_FML_TAB + o.id, row: 0, cells: o.fml || {}, synced_at: now }); delete o.fml; } });
      var Q = [];
      for (var i = 0; i < body.length; i += 500) Q.push(['post', '/rest/v1/bom_rows', body.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var i2 = 0; i2 < fmlPut.length; i2 += 500) Q.push(['post', '/rest/v1/sheet_rows', fmlPut.slice(i2, i2 + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' }]);
      for (var j = 0; j < dels.length; j += 100) Q.push(['delete', '/rest/v1/bom_rows?id=in.' + sbIn_(dels.slice(j, j + 100)), undefined, { Prefer: 'return=minimal' }]);
      for (var j2 = 0; j2 < delF.length; j2 += 100) Q.push(['delete', '/rest/v1/sheet_rows?tab=in.' + sbIn_(delF.slice(j2, j2 + 100)), undefined, { Prefer: 'return=minimal' }]);
      if (typeof bomChgQ_ === 'function') Q = Q.concat(bomChgQ_(bv));      // f363: 이 저장의 되돌리기 기록 · 상태도 같은 한 번에(실패하면 아래 예전 길 — 시트에 바로 + rb.sbdirty)
      RB_SNAP_NOBUMP = true;                          // 판은 위에서 이미 새로(이 쓰기가 끝나면 그 판의 조각을 넣는다)
      try { sbFetchMany_(Q); } finally { RB_SNAP_NOBUMP = false; }
    } catch (eS) { sbErr = eS; }
  }
  if (!sbErr && pk) bomSnapPutChunks_(pk);
  stepAdd_('Supabase쓰기', tS);
  var msg;
  if (sbErr) {
    // Supabase 를 못 썼다 — 흉내 시트 그대로 실제 시트에(느린 예전 길). 밀려 있던 맞추기도 같이(흉내 시트가 그 결과까지 들고 있다)
    try {
      var P = PropertiesService.getScriptProperties(), old = bomRepKeys_(), all = P.getProperties();
      var M = bomRepMerge_([job].concat(old.map(function (k) { try { return JSON.parse(all[k]); } catch (e) { return null; } }).filter(Boolean)));
      var want = bomShimRecs_(sh, C).filter(function (o) { return M.codes[o.product] || M.ins[o.id] || M.upd[o.id] || M.del[o.id]; });      // 건너뛴 줄 없이 전부
      RB_REP_BUSY = true;
      try { bomRepApply_(bomRealSheet_(), M, want); } finally { RB_REP_BUSY = false; }
      old.concat(keys).forEach(function (k) { try { P.deleteProperty(k); } catch (eD) { /* 넘어간다 */ } });
      bomSbDirty_('Supabase 저장 실패 — 시트에 바로 씀');
      msg = 'Supabase 실패 → 시트에 바로 씀(' + String(sbErr.message || sbErr).slice(0, 120) + ')';
      try { console.log('BOM 가상 저장: ' + msg); } catch (eC) { /* 넘어간다 */ }
    } catch (eF) {
      throw new Error('BOM 저장을 Supabase 에 올리지 못했고(' + String(sbErr.message || sbErr).slice(0, 150) + ') 시트에 바로 쓰기도 실패했습니다 — BOM변경이력과 BOM 시트를 확인해 주세요: ' + String(eF.message || eF).slice(0, 200));
    }
  } else msg = 'Supabase ' + ups.length + '줄 올림 · ' + dels.length + '줄 지움 · 맞추기 대기(새 ' + nIns + ' · 고침 ' + nUpd + ' · 지움 ' + dels.length + ')';
  // 캐시: 흉내 시트(= 방금 올린 값)에서 — 시트를 읽지 않는다
  try {
    CacheService.getScriptCache().put('bom4:gen', String(Date.now()) + Math.random(), 21600);
    // f110: 바뀐 품목만. f192: 줄을 끼우거나 지워 줄 번호가 밀렸어도 밀린 줄(올린 줄)의 품목만 — 밀리지 않은 품목은 캐시 그대로 맞다.
    //   품목이 40개를 넘으면 예전처럼 2천 줄 전체로(4~5초)
    var tK = Date.now(), aff = {};
    Object.keys(job.codes).forEach(function (c) { if (c) aff[c] = 1; });
    if (moved) ups.forEach(function (o) { if (o.product) aff[o.product] = 1; var p = snapOf(o.id); if (p && p.product) aff[p.product] = 1; });
    var affL = Object.keys(aff);
    if (affL.length && affL.length <= 40) bomRefreshOne_(affL, true);
    else bomBuildCache_();
    bv.cacheOk = true;
    stepAdd_('캐시', tK);
  } catch (eK) {
    // 캐시를 못 맞췄다 — 옛 값이 남지 않게 품목 줄 · 목록 캐시를 버린다(다음에 읽을 때 다시 만든다)
    var st0 = bv.state;
    try { bv.state = 'post'; bomDropAllRows_(); CacheService.getScriptCache().remove('bom4:idx:n'); } catch (eK2) { /* 넘어간다 */ } finally { bv.state = st0; }
  }
  var nSame = 0; recs.forEach(function (o) { if (o._same) nSame++; });
  return { msg: msg + ' · ' + (Date.now() - t0) + 'ms' + (bv.hit ? ' · 사본' + (nSame ? '(같은 줄 ' + nSame + ' 건너뜀)' : '') : '') };
}

/* ---------- 시트 맞추기 대기열 ---------- */

/** 맞추기 일을 대기열에 — 속성 한 칸(9KB)을 넘으면 나눠 넣는다. 반환: 넣은 속성 이름들 */
function bomRepPut_(job, extra) {
  var parts = [], at = Date.now();
  var fresh = function () { return { k: 'rep', at: at, codes: Object.keys(job.codes).filter(String), ins: {}, upd: {}, del: {} }; };
  var cur = fresh();
  ['ins', 'upd', 'del'].forEach(function (kind) {
    Object.keys(job[kind]).forEach(function (id) {
      cur[kind][id] = job[kind][id];
      if (JSON.stringify(cur).length > 7500) { delete cur[kind][id]; parts.push(cur); cur = fresh(); cur[kind][id] = job[kind][id]; }
    });
  });
  parts.push(cur);
  var P = PropertiesService.getScriptProperties(), keys = [], put = {};
  parts.forEach(function (j, i) {
    var key = RB_REP + at + '.' + ('00' + i).slice(-3) + '.' + Math.floor(Math.random() * 1e6);
    put[key] = JSON.stringify(j);
    keys.push(key);
  });
  Object.keys(extra || {}).forEach(function (k) { put[k] = extra[k]; });
  P.setProperties(put, false);                     // f192: 대기열 · 새 판(rb.bomSnapVer)을 한 번에(예전: 조각마다 setProperty)
  RB_REP_NONE = false;
  return keys;
}
/** 대기열 여러 건을 하나로(새 줄 · 지운 줄 합침, 바뀐 칸은 'f'(수식)가 'v'(값)보다 먼저) */
function bomRepMerge_(list) {
  var M = { codes: {}, ins: {}, upd: {}, del: {} };
  list.forEach(function (j) {
    if (!j) return;
    var cs = Array.isArray(j.codes) ? j.codes : Object.keys(j.codes || {});
    cs.forEach(function (c) { if (c) M.codes[String(c).toUpperCase()] = 1; });
    Object.keys(j.ins || {}).forEach(function (id) { if (!M.ins[id] || typeof j.ins[id] === 'string') M.ins[id] = j.ins[id]; });
    Object.keys(j.del || {}).forEach(function (id) { M.del[id] = 1; });
    Object.keys(j.upd || {}).forEach(function (id) {
      var u = M.upd[id] = M.upd[id] || {};
      Object.keys(j.upd[id]).forEach(function (k) { if (u[k] !== 'f') u[k] = j.upd[id][k]; });
    });
  });
  return M;
}
/** 1분 작업: 잠금을 잡고 대기열을 비운다(가상 저장이 꺼져 있어도 — 남은 일은 끝낸다) */
function bomRepDrainLocked_() {
  if (!bomRepKeys_().length) return 0;
  var l = pdLock_();
  try { if (CacheService.getScriptCache().get('bom:want')) return 0; } catch (eW) { /* 넘어간다 */ }      // f112: BOM 저장이 잠금을 기다리는 중이면 이번 1분은 비킨다
  if (!bgTryLock_(l, 60000)) return 0;
  lockWhoMark_('BOM 시트 맞추기(1분 작업)');
  var prev = RB_LOCK_OBJ; RB_LOCK_OBJ = l;
  try { return bomRepDrain_(); } finally { l.releaseLock(); RB_LOCK_OBJ = prev; }
}
/** 대기열의 맞추기를 한 번에(잠금은 부르는 쪽이). 실패하면 대기열은 그대로(다음에 다시 · 오류는 rb.brErr) */
function bomRepDrain_() {
  var P = PropertiesService.getScriptProperties(), keys = bomRepKeys_();
  if (!keys.length) return 0;
  var all = P.getProperties(), t0 = Date.now();
  var M = bomRepMerge_(keys.map(function (k) { try { return JSON.parse(all[k]); } catch (e) { return null; } }));
  RB_REP_BUSY = true;
  try {
    var want = bomRepWant_(M);
    bomRepApply_(bomRealSheet_(), M, want);
    keys.forEach(function (k) { P.deleteProperty(k); });
    try { P.deleteProperty('rb.brErr'); } catch (eD) { /* 넘어간다 */ }
  } catch (e) {
    try { P.setProperty('rb.brErr', new Date().toISOString() + ' ' + String(e && e.message || e).slice(0, 400)); } catch (e2) { /* 넘어간다 */ }
    throw new Error('BOM 시트를 Supabase 에 맞추지 못했습니다: ' + String(e && e.message || e));
  } finally { RB_REP_BUSY = false; }
  try { var cB = CacheService.getScriptCache(); Object.keys(M.codes).forEach(function (k) { cB.remove('bom4:p:' + k); }); cB.remove('bom4:idx:n'); cB.put('bom4:gen', String(Date.now()) + Math.random(), 21600); } catch (eBc) { /* 넘어간다 */ }      // f485: 시트가 따라잡은 품목은 옛 캐시(맞추기 전 시트로 만든 것)를 버린다
  try { console.log('BOM 시트 맞추기 ' + keys.length + '건 · 품목 ' + Object.keys(M.codes).join(',') + ' · ' + (Date.now() - t0) + 'ms'); } catch (eC) { /* 넘어간다 */ }
  return keys.length;
}
/** 맞출 줄(Supabase): 그 품목 줄 전부 + 대기열에 적힌 줄ID */
function bomRepWant_(M) {
  var out = [], seen = {};
  var add = function (a) { (a || []).forEach(function (x) { var id = str_(x.id); if (id && !seen[id]) { seen[id] = 1; out.push(x); } }); };
  var codes = Object.keys(M.codes).filter(String);
  for (var i = 0; i < codes.length; i += 40) add(sbGetAll_('/rest/v1/bom_rows?select=*&product=in.' + sbIn_(codes.slice(i, i + 40)) + '&order=sheet_row.asc,id.asc'));
  var ids = Object.keys(M.ins).concat(Object.keys(M.upd), Object.keys(M.del)).filter(function (id) { return !seen[id]; });
  for (var j = 0; j < ids.length; j += 80) add(sbGetAll_('/rest/v1/bom_rows?select=*&id=in.' + sbIn_(ids.slice(j, j + 80)) + '&order=sheet_row.asc,id.asc'));
  return out;
}
/** 한 줄 쓰기: keys = { 칸: 'v' | 'f' }(없으면 전부). 수식이 있는 칸은 수식(R1C1 그대로), 값만 바뀐 수식 칸('v')은 시트가 계산하니 두고 */
function bomRepWrite_(sh, C, row, o, keys) {
  var vals = {}, fms = [], fml = o.fml || {};
  Object.keys(SB_BOM_MAP).forEach(function (k) {
    if (C[k] < 0) return;
    var md = keys ? keys[k] : 'a';
    if (!md) return;
    var f = fml[k];
    if (f) { if (md !== 'v') fms.push([C[k], f]); return; }
    vals[C[k]] = sbCellOf_(k, o[SB_BOM_MAP[k]]);
  });
  var cols = Object.keys(vals).map(Number).sort(function (a, b) { return a - b; });
  for (var i = 0; i < cols.length;) {
    var j = i; while (j + 1 < cols.length && cols[j + 1] === cols[j] + 1) j++;
    sh.getRange(row, cols[i] + 1, 1, j - i + 1).setValues([cols.slice(i, j + 1).map(function (c) { return vals[c]; })]);
    i = j + 1;
  }
  fms.forEach(function (x) { sh.getRange(row, x[0] + 1).setFormulaR1C1(x[1]); });
}
/**
 * 실제 BOM 탭을 맞춘다(잠금 안): ① 대기열에서 지운 줄ID(Supabase 에도 없는 것)를 시트에서 지운다
 * ② 새 줄: Supabase 에서 바로 위 줄(같은 품목 · sheet_row−1)이 시트에 있으면 그 아래에 끼우고, 아니면 맨 아래에 붙인다 —
 *    저장 때 본뜬 줄(없으면 그 품목 마지막 줄)을 복사한 뒤(수식 · 서식 · 확인 규칙) 칸 값 · 수식을 쓴다
 * ③ 고친 줄: 바뀐 칸만. 대기열에 없는 줄 · 칸(사람이 시트에서 고친 것 등)은 건드리지 않는다. 두 번 돌려도 같다.
 */
function bomRepApply_(sh, M, want) {
  var C = bomCols_(sh);
  if (C.id < 0) throw new Error('BOM 탭에 줄ID 칸이 없습니다.');
  var W = {};
  want.forEach(function (o) { W[str_(o.id)] = o; });
  var lastR = sh.getLastRow(), n = Math.max(0, lastR - 2);
  var ids = n ? sh.getRange(3, C.id + 1, n, 1).getValues().map(function (r) { return str_(r[0]); }) : [];
  var prods = n ? sh.getRange(3, C.product + 1, n, 1).getValues().map(function (r) { return str_(r[0]).toUpperCase(); }) : [];
  var at = function (id) { var i = id ? ids.indexOf(id) : -1; return i < 0 ? 0 : i + 3; };
  // ① 지운 줄(아래부터 · 이어진 줄은 한 번에)
  var del = [];
  // 지웠다가 같은 줄ID 로 되살린 줄(되돌리기)은 새 자리에 다시 넣는다 — 지우고 아래 ②에서 새 줄로
  Object.keys(M.del).forEach(function (id) { if (W[id] && !M.ins[id]) return; var i = ids.indexOf(id); if (i >= 0 && (M.codes[prods[i]] || !prods[i])) del.push(i); });
  del.sort(function (a, b) { return b - a; });
  for (var d = 0; d < del.length;) {
    var e = d; while (e + 1 < del.length && del[e + 1] === del[e] - 1) e++;
    var top = del[e], cnt = e - d + 1;
    sh.deleteRows(top + 3, cnt);
    ids.splice(top, cnt); prods.splice(top, cnt); lastR -= cnt;
    d = e + 1;
  }
  // ② 새 줄(Supabase 행 번호 순서대로 — 앞 줄이 먼저 들어가야 뒤 줄이 그 아래를 찾는다). 대기열엔 없지만 시트에 없는 줄도 새 줄로
  var done = {};
  var ins = Object.keys(W).filter(function (id) { return (M.ins[id] || M.upd[id]) && at(id) === 0; }).map(function (id) { return W[id]; });
  ins.sort(function (a, b) { return Number(a.sheet_row) - Number(b.sheet_row); });
  ins.forEach(function (o) {
    var id = str_(o.id), p = str_(o.product).toUpperCase(), sr = Number(o.sheet_row), pv = null;
    want.forEach(function (q) { if (str_(q.product).toUpperCase() === p && Number(q.sheet_row) < sr && at(str_(q.id)) && (!pv || Number(q.sheet_row) > Number(pv.sheet_row))) pv = q; });
    var pr = pv ? at(str_(pv.id)) : 0, src = typeof M.ins[id] === 'string' ? at(M.ins[id]) : 0, target, tmpl;
    if (pv && Number(pv.sheet_row) === sr - 1 && pr < lastR) {
      sh.insertRowAfter(pr); target = pr + 1;
      if (src >= target) src++;
      tmpl = src || pr;
    } else {
      target = lastR + 1; ensureRows_(sh, target);
      var lastP = 0; prods.forEach(function (x, i) { if (x === p) lastP = i + 3; });
      tmpl = src || lastP || pr || (lastR >= 3 ? lastR : 0);
    }
    if (tmpl >= 3) { sh.getRange(tmpl, 1, 1, C.lc).copyTo(sh.getRange(target, 1, 1, C.lc)); relaxRowValidation_(sh, target, C.lc); }
    ids.splice(target - 3, 0, id); prods.splice(target - 3, 0, p); lastR++;
    bomRepWrite_(sh, C, target, o, null);
    done[id] = 1;
  });
  // ③ 고친 줄 · 이미 들어간 새 줄(두 번째로 돌 때)
  Object.keys(W).forEach(function (id) {
    if (done[id] || !(M.ins[id] || M.upd[id])) return;
    var r = at(id);
    if (!r) return;
    bomRepWrite_(sh, C, r, W[id], M.ins[id] ? null : M.upd[id]);
  });
  SpreadsheetApp.flush();
  bomHeadNote_(sh);
}

/* ---------- 가상 저장 중 읽기 ---------- */

/** 가상 저장 중 한 품목 줄(캐시 모양) — 흉내 시트에서 바로 */
function bomShimRows_(code) {
  var sh = RB_BV.sh, C = bomCols_(sh), all = bomReadProduct_(sh, C, code), out = [];
  all.forEach(function (r, i) {
    if (!r) return;
    var o = bomRowObj_(r, C, i + 3);
    if (!o.product) return;
    var x = {}; RB_BOM_SEND.forEach(function (k) { if (o[k] !== undefined && o[k] !== '') x[k] = o[k]; });
    out.push(x);
  });
  return out;
}
/** 상태(설정 화면 · 점검) */
function bomVirtualStatus_() {
  var P = PropertiesService.getScriptProperties();
  var lgp = 0; try { lgp = PropertiesService.getScriptProperties().getKeys().filter(function (k) { return k.indexOf('rb.lgp.') === 0; }).length; } catch (eL) { /* 넘어간다 */ }
  return { on: bomSbFirstOn_(), pending: bomRepKeys_().length, lgp: lgp, dirty: str_(P.getProperty(RB_SB_DIRTY)), err: str_(P.getProperty('rb.brErr')), snap: str_(P.getProperty(RB_SNAP_VER)).split('|').slice(0, 3).join('|') };      // f192: 사본 판(V… = 캐시 사본 있음 · x… = 다음 저장은 Supabase 에서)
}

/* ---------- f114: BOM변경이력 시트 쓰기 미루기 ---------- */
var RB_LGP = 'rb.lgp.';
/** 이력 줄을 대기열에(줄마다 속성 한 칸). 한 칸 한도를 넘는 줄이 있으면 false(바로 쓴다) */
function bomLogPend_(rows) {
  try {
    var js = rows.map(function (r) { var x = r.slice(); x[0] = x[0] instanceof Date ? { d: x[0].toISOString() } : x[0]; return JSON.stringify(x); });
    if (js.some(function (j) { return j.length > 8500; })) return false;
    var at = String(Date.now()), put = {};
    js.forEach(function (j, i) { put[RB_LGP + at + '-' + ('000' + i).slice(-4) + '-' + Utilities.getUuid().slice(0, 4)] = j; });
    PropertiesService.getScriptProperties().setProperties(put, false);
    return true;
  } catch (e) { return false; }
}
/** 대기열의 이력 줄을 시트에(잠금 안). 잠금을 못 잡으면 다음에 */
function bomLogPendFlush_(ss) {
  var P = PropertiesService.getScriptProperties(), keys;
  try { keys = P.getKeys().filter(function (k) { return k.indexOf(RB_LGP) === 0; }).sort(); } catch (e) { return 0; }
  if (!keys.length) return 0;
  var mine = bomHoldsLock_(), l = null;
  if (!mine) { l = pdLock_(); if (!bgTryLock_(l, 15000, 'bomLogPendFlush_')) return 0; }
  try {
    var all = P.getProperties();
    keys = keys.filter(function (k) { return all[k] != null; });
    var rows = keys.map(function (k) { var x = JSON.parse(all[k]); if (x[0] && x[0].d) x[0] = new Date(x[0].d); return x; });
    if (!rows.length) return 0;
    var g0 = '', c = CacheService.getScriptCache();
    try { g0 = c.get('bom4:loggen') || ''; } catch (eG) { /* 넘어간다 */ }
    bomLogWriteNow_(ss || bomSS_(), rows);
    try { if (g0) c.put('bom4:loggen', g0, 21600); } catch (eG2) { /* 넘어간다 */ }     // 이미 캐시에 붙어 있다 — 두 번 붙지 않게 세대만 되돌려 둔다
    keys.forEach(function (k) { try { P.deleteProperty(k); } catch (eD) { /* 넘어간다 */ } });
    return rows.length;
  } finally { if (l) l.releaseLock(); }
}
/** 이력 시트를 읽기 전에 — 미룬 줄부터 쓴다 */
function bomLogTab_(ss) {
  try { if (typeof bomDbDrainIn_ === 'function') bomDbDrainIn_(); } catch (eDj) { /* 1분 작업이 */ }      // f355: 직접 저장의 이력 줄(되돌리기 정보)을 먼저 대기열로
  try { bomLogPendFlush_(ss); } catch (e) { try { console.log('이력 대기열 쓰기 실패: ' + e.message); } catch (e2) { /* 넘어간다 */ } }
  return ss.getSheetByName(RB_BOM_LOG);
}

/** f116: bom_rows(줄) · sheet_rows(수식)를 한 번에 동시에(6쪽) — 예전엔 줄 3쪽 받은 뒤 수식 3쪽을 또 받았다. 쪽이 모자라면 예전 길 */
function bomSbLoadFast_() {
  var k = sbKey_(); if (!k) throw new Error('Supabase 키가 없습니다.');
  var h = { apikey: k, Authorization: 'Bearer ' + k }, base = sbUrl_(), size = 1000, reqs = [];
  for (var i = 0; i < 3; i++) reqs.push({ url: base + '/rest/v1/bom_rows?select=*&order=sheet_row.asc,id.asc&limit=' + size + '&offset=' + (i * size), method: 'get', headers: h, muteHttpExceptions: true });
  for (var j = 0; j < 3; j++) reqs.push({ url: base + '/rest/v1/sheet_rows?select=tab,cells&order=tab.asc&tab=like.' + encodeURIComponent(SB_FML_TAB + '*') + '&limit=' + size + '&offset=' + (j * size), method: 'get', headers: h, muteHttpExceptions: true });
  var res = (typeof sbFetchAllRetry_ === 'function' ? sbFetchAllRetry_(reqs) : rbUfAll_(reqs)), parts = res.map(function (r) {
    var code = r.getResponseCode(), txt = String(r.getContentText() || '');
    if (code < 200 || code >= 300) throw new Error('Supabase get 오류 ' + code + ': ' + txt.slice(0, 300));
    return txt ? JSON.parse(txt) : [];
  });
  if (parts[2].length >= size || parts[5].length >= size) return sbGetAll_('/rest/v1/bom_rows?select=*&order=sheet_row.asc,id.asc');      // 3천 줄 넘음 — 예전 길
  var rows = parts[0].concat(parts[1], parts[2]), map = {};
  parts[3].concat(parts[4], parts[5]).forEach(function (g) { map[String(g.tab).slice(SB_FML_TAB.length)] = g.cells || {}; });
  rows.forEach(function (x) { if (map[x.id] !== undefined) x.fml = map[x.id]; });
  return rows;
}

/** f116: 여러 Supabase 요청을 동시에(fetchAll). 하나라도 실패하면 오류 */
function sbFetchMany_(Q) {
  if (!Q.length) return;
  var k = sbKey_(); if (!k) throw new Error('Supabase 키가 없습니다.');
  if (Q.some(function (q) { return bomSnapTouches_(q[0], q[1], q[2]); })) bomSnapBump_();      // f192: BOM 사본을 바꾸는 쓰기 — 쓰기 전에 판을 바꾼다
  var base = sbUrl_();
  var reqs = Q.map(function (q) {
    var h = { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' };
    Object.keys(q[3] || {}).forEach(function (x) { h[x] = q[3][x]; });
    var o = { url: base + q[1], method: q[0], headers: h, muteHttpExceptions: true };
    if (q[2] !== undefined) o.payload = JSON.stringify(q[2]);
    return o;
  });
  (typeof sbFetchAllRetry_ === 'function' ? sbFetchAllRetry_(reqs) : rbUfAll_(reqs)).forEach(function (r, i) {
    var code = r.getResponseCode();
    if (code < 200 || code >= 300) throw new Error('Supabase ' + Q[i][0] + ' ' + Q[i][1].split('?')[0] + ' 오류 ' + code + ': ' + String(r.getContentText() || '').slice(0, 300));
  });
}
