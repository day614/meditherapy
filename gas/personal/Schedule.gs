/* ------------------------------------------------------------------
   제품별 일정관리(보고용 엑셀 · 2026-11-03 담당자) — 일일보고 [제품별 일정관리] 단추가 부른다. 실행판에는 넣지 않고 엑셀로만.
   · 범위: 진행 중 발주(종결 · 취소 · 숨김 · 잔량 0 뺌)
   · 행: 제품(완제품 · 제품 · 임가공 · 반제품 · 미품 · 일회성) × 차수 1줄. 부자재는 비고의 제품코드(예: H0002AA3 3차) → 같은 번호 같은 차수 → 같은 번호 최근 차수 제품 줄에 붙이고,
     붙일 제품이 없는 부자재만 단독 줄
   · 목표납기 = 입고예정(가장 빠른 날 · 없으면 입고목표) · 납기요청일 = 입고목표 · 요청부서 = 발주요청팀(그 발주 건)
   · 원료 · 제조 = 3단계 체크, 용기 · 단상자 = 그 제품 그 차수 BOM 의 사급 자재 발주(입고일 · 예정), 없으면 1차 · 2차포장 입고완료 체크
   · 긴급도 = 담당자가 발주 상세 [긴급도]에서 고른 값(🔴 긴급 · 🟡 주의 · 🟢 보통) — 실행판이 판정하지 않는다(f170)
   ------------------------------------------------------------------ */
var RB_SCH_PROD = { '완제품': 1, '제품': 1, '임가공': 1, '반제품': 1, '미품': 1, '일회성': 1 };
var RB_SCH_CON = /용기|튜브|펌프|캡|리드|파우치|보틀|디바이스|병/, RB_SCH_BOX = /단상자|싸바리/;

function apiScheduleRows() {
  var T = rbTimer_();
  var P = wkTab_(RB.STATUS_TAB), pi = P.i, PO = P.rows.filter(function (r) { return str_(r[pi['품목명']]); });
  var Y = wkTab_(RB_LINE.TAB), yi = Y.i, LN = {};
  Y.rows.forEach(function (y) { var id = str_(y[yi['실행판ID']]).toLowerCase(); if (id) (LN[id] = LN[id] || []).push(y); });
  var PR = readProgress_('po').map, steps = stepsFast_('po') || [];
  T.mark('읽기');
  var v = function (r, k) { var c = pi[k]; return c == null ? '' : r[c]; };
  var s = function (r, k) { return str_(v(r, k)); };
  var dt = function (x) { if (x instanceof Date && !isNaN(x.getTime())) return x; var m = String(x == null ? '' : x).match(/(\d{2,4})[-\/.](\d{1,2})[-\/.](\d{1,2})/); if (!m) return null; var y = Number(m[1]); if (y < 100) y += 2000; return new Date(y, Number(m[2]) - 1, Number(m[3])); };
  var ymd = function (d) { return d ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : ''; };
  var md = function (d) { return d ? Utilities.formatDate(d, 'Asia/Seoul', 'yy/MM/dd') : ''; };
  var rn = function (b) { return Number(String(b || '').replace(/\D/g, '')) || 0; };
  var stP = steps.filter(function (x) { return /생산/.test(str_(x.title)); })[0];
  var keyOf = function (re) { if (!stP) return ''; var it = (stP.items || []).map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return re.test(str_(o.x.t)); })[0]; return it ? itemKey_(stP, it.i) : ''; };
  var K_RAW = keyOf(/원료/), K_MAKE = keyOf(/벌크|제조완료/), K_P1 = keyOf(/1차포장\s*입고/), K_P2 = keyOf(/2차포장\s*입고/);
  var rec = function (r) { var id = s(r, '실행판ID'); return PR[id] || PR[id.toLowerCase()] || {}; };
  var ck = function (r, k) { return !!(k && ((rec(r).checks || {})[k])); };
  // f171: 체크한 날(진행 기록 c: · ct:)이 있으면 날짜로 — 11/03 전에 체크한 건 날짜가 안 남아 '✓ 입고완료'로
  var ckTxt = function (r, k, lab) { if (!ck(r, k)) return ''; var D0 = rec(r).dates || {}, d = dt(D0['c:' + k] || D0['ct:' + k]); return d ? '✓ ' + Utilities.formatDate(d, 'Asia/Seoul', 'yy/MM/dd') : '✓ ' + lab; };
  var live = function (r) { var st = s(r, '진행상태'); if (st === '종결' || st === '취소') return false; if ((rec(r).checks || {})._hidden) return false; var rem = num_(v(r, '발주잔량')); return !(rem <= 0 && str_(v(r, '발주잔량')) !== ''); };
  var lines = function (r) { return LN[s(r, '실행판ID').toLowerCase()] || []; };
  var rcvDates = function (r) { var o = {}; lines(r).forEach(function (y) { if (str_(y[yi['종류']]) === '입고') { var d = dt(y[yi['입고일']]); if (d) o[ymd(d)] = d; } }); return Object.keys(o).sort().map(function (k) { return o[k]; }); };
  var planDates = function (r) {
    var o = {};
    lines(r).forEach(function (y) { if (str_(y[yi['종류']]) === '예정') { var d = dt(y[yi['입고일']]); if (d) o[ymd(d)] = d; } });
    if (!Object.keys(o).length) s(r, '입고일정').split(',').forEach(function (t) { var d = dt(t); if (d) o[ymd(d)] = d; });
    return Object.keys(o).sort().map(function (k) { return o[k]; });
  };
  // 사급 자재 발주 찾기용: 자재코드 → 발주 건들(종결 포함)
  var byCode = {}; PO.forEach(function (r) { var c = s(r, '품목코드').toUpperCase(); if (c && s(r, '진행상태') !== '취소') (byCode[c] = byCode[c] || []).push(r); });
  var matState = function (code, prod) {
    var L = byCode[code] || []; if (!L.length) return null;
    var pc = s(prod, '품목코드').toUpperCase(), pb = s(prod, '발주차수'), pd = dt(v(prod, '발주일'));
    var pick = L.filter(function (r) { var m = s(r, '비고').toUpperCase(); return m.indexOf(pc) > -1 && (!pb || m.indexOf(pb) > -1); })[0]
      || L.filter(function (r) { return live(r); })[0]
      || L.slice().sort(function (a, b) { var da = dt(v(a, '발주일')), db = dt(v(b, '발주일')); var x = da && pd ? Math.abs(da - pd) : 9e15, y = db && pd ? Math.abs(db - pd) : 9e15; return x - y; })[0];
    if (!pick) return null;
    var rem = num_(v(pick, '발주잔량')), rc = rcvDates(pick);
    if (rc.length && (rem <= 0 || s(pick, '진행상태') === '종결')) return { done: true, d: rc[rc.length - 1] };
    var pl = planDates(pick), due = pl[0] || dt(v(pick, '입고목표'));
    return { done: false, d: due };
  };
  // f207: BOM 은 제품마다 캐시를 따로 읽었고(제품 × 용기 · 단상자 두 번 + 품목 목록 캐시까지) — 실제 8~12초. 한 번에 읽고(getAll) 기억해 둔다
  var BM = {}, BF = {};
  var bomRows = function (code) { code = str_(code).toUpperCase(); if (!(code in BM)) { try { BM[code] = bomRowsOf_(code) || []; } catch (e) { BM[code] = []; } } return BM[code]; };
  var bomPre = function (codes) {
    codes = codes.filter(function (k, i) { return k && codes.indexOf(k) === i && !(k in BM); }); if (!codes.length) return;
    try { var got = CacheService.getScriptCache().getAll(codes.map(function (k) { return 'bom4:p:' + k; })) || {}; codes.forEach(function (k) { var h = got['bom4:p:' + k]; if (h) BM[k] = JSON.parse(h); }); } catch (eA) { /* 하나씩 */ }
    var miss = codes.filter(function (k) { return !(k in BM); }); if (!miss.length) return;
    try { var idx = cacheGet_('bom4:idx'); if (idx && idx.length) { var has = {}; idx.forEach(function (x) { has[x.code] = 1; }); miss = miss.filter(function (k) { if (has[k]) return true; BM[k] = []; return false; }); } } catch (eI) { /* 아래에서 */ }
    if (miss.length > 3) { try { var B = bomBuildCache_(); miss.forEach(function (k) { BM[k] = B.byP[k] || []; }); } catch (eB) { /* 하나씩 */ } }
  };
  var bomFor = function (code, round) {
    var fk = code + '|' + round; if (BF[fk]) return BF[fk];
    var rows = bomRows(code);
    var on = rows.filter(function (b) { var a = rn(b.start), e = rn(b.end); return (!a || a <= round) && (!e || e >= round); });
    // f177: 반제품 BOM 을 따라가는 반제품 줄(이 차수에 그 반제품 구성 줄이 없음) — 그 반제품 BOM(골라 둔 차수 · 없으면 최신)의 자재도
    on.filter(function (b) { return str_(b.type) === '반제품' && /^[A-Z]X\d{4}/.test(str_(b.code).toUpperCase()); }).forEach(function (h) {
      var sc = str_(h.code).toUpperCase(), sk = sc.replace(/\d+$/, '');
      if (on.some(function (b) { return str_(b.semi).toUpperCase().replace(/\d+$/, '') === sk && str_(b.type) !== '반제품'; })) return;
      var lk = null; try { lk = bomSemiLinkAt_(code, sc, round); } catch (eL) { lk = null; } if (lk === null) return;      // f181: [연결]한 완제품만
      var S = []; try { S = bomRows(sc); if (!S.length) { var al = bomSemiAlias_(sc, h.name); if (al) { S = bomRows(al); sc = al; } } } catch (eS) { S = []; } if (!S.length) return;
      var mx = 0; S.forEach(function (b) { mx = Math.max(mx, rn(b.start) || 1, rn(b.end) || 0); });
      var sr = lk || mx;
      S.forEach(function (b) { var a = rn(b.start), e = rn(b.end); if (str_(b.code).toUpperCase() !== sc && (!a || a <= sr) && (!e || e >= sr)) on.push(b); });
    });
    return (BF[fk] = on);
  };
  var partCell = function (prod, re, kDone) {
    var mats = bomFor(s(prod, '품목코드').toUpperCase(), rn(s(prod, '발주차수'))).filter(function (b) { return /사급/.test(str_(b.buy)) && re.test(str_(b.type)); });
    var st = mats.map(function (b) { return matState(itemCodeKey_(b.code), prod); }).filter(Boolean);
    if (!st.length) return ckTxt(prod, kDone, '입고완료');
    var open = st.filter(function (x) { return !x.done; });
    if (open.length) { var dd = open.map(function (x) { return x.d; }).filter(Boolean).sort(function (a, b) { return a - b; }); return '예정 ' + (dd.length ? md(dd[0]) : '미정'); }
    var last = st.map(function (x) { return x.d; }).filter(Boolean).sort(function (a, b) { return b - a; })[0];
    return last || '✓ 입고완료';
  };
  T.mark('준비');
  var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // f206: 최근 7일 안에 다 받은 건(전량 입고 → 자동 종결 포함)도 넣는다 — 오늘 아침 입고한 리플렛이 일일보고엔 '입고 완료'로 나오는데 일정관리 엑셀엔 빠졌다(2026-11-04 담당자)
  var wk7 = new Date(today.getTime() - 7 * 864e5);
  var recentDone = function (r) {
    var st = s(r, '진행상태'); if (st === '취소' || (rec(r).checks || {})._hidden) return false;
    var rc = rcvDates(r); return rc.length > 0 && rc[rc.length - 1] >= wk7;
  };
  var LIVE = PO.filter(function (r) { return live(r) || recentDone(r); });
  var prods = LIVE.filter(function (r) { return RB_SCH_PROD[s(r, '구분')]; });
  bomPre(prods.map(function (r) { return s(r, '품목코드').toUpperCase(); }));
  T.mark('BOM');
  var subs = LIVE.filter(function (r) { return !RB_SCH_PROD[s(r, '구분')]; });
  var digits = function (c) { var m = String(c || '').toUpperCase().match(/\d{3,4}/); return m ? m[0] : ''; };
  // 부자재 → 붙일 제품 줄
  var attached = {}, alone = [];
  subs.forEach(function (r) {
    var memo = s(r, '비고').toUpperCase(), b = s(r, '발주차수'), dg = digits(s(r, '품목코드'));
    var t = prods.filter(function (p) { return memo.indexOf(s(p, '품목코드').toUpperCase()) > -1; })[0]
      || prods.filter(function (p) { return dg && digits(s(p, '품목코드')) === dg && s(p, '발주차수') === b; })[0]
      || prods.filter(function (p) { return dg && digits(s(p, '품목코드')) === dg; }).sort(function (x, y) { return rn(s(y, '발주차수')) - rn(s(x, '발주차수')); })[0];
    if (t) (attached[s(t, '실행판ID')] = attached[s(t, '실행판ID')] || []).push(r); else alone.push(r);
  });
  var out = prods.concat(alone).map(function (r) {
    var isProd = !!RB_SCH_PROD[s(r, '구분')];
    var pl = planDates(r), due0 = pl[0] || dt(v(r, '입고목표')), rc = rcvDates(r), rem = num_(v(r, '발주잔량'));
    var con = isProd ? partCell(r, RB_SCH_CON, K_P1) : ckTxt(r, K_P1, '입고완료');
    var box = isProd ? partCell(r, RB_SCH_BOX, K_P2) : ckTxt(r, K_P2, '입고완료');
    var made = ck(r, K_MAKE);
    // 긴급도 = 담당자가 발주 상세에서 고른 값(진행 기록 메모 _urg) — f170: 실행판이 따로 판정하지 않는다
    var ug = str_(((rec(r).notes) || {})._urg), sig = ug, UL = { '🔴': '🔴 긴급', '🟡': '🟡 주의', '🟢': '🟢 보통' };
    var subsHere = attached[s(r, '실행판ID')] || [];
    var memo = [s(r, '비고')].concat(subsHere.map(function (x) { return s(x, '품목코드') + ' ' + s(x, '발주차수') + (s(x, '비고') ? ' ' + s(x, '비고') : ''); })).filter(String).join(' / ');
    return {
      id: s(r, '실행판ID'), batch: s(r, '발주차수'), name: s(r, '품목명'), qty: num_(v(r, '발주수량')) || 0, done: !live(r), dept: s(r, '발주요청팀'), req: ymd(dt(v(r, '입고목표'))), ord: ymd(dt(v(r, '발주일'))),
      urg: UL[ug] || '', sig: sig,
      raw: ckTxt(r, K_RAW, '입고완료'), con: con instanceof Date ? ymd(con) : con, box: box instanceof Date ? ymd(box) : box, make: ckTxt(r, K_MAKE, '제조완료'),
      act: rc.length ? (rc.length > 1 || rem > 0 ? rc.map(md).join(' · ') + (rem > 0 ? ' (분할입고)' : '') : ymd(rc[0])) : '',
      due: ymd(due0), memo: memo, code: s(r, '품목코드'), cat: s(r, '구분'), owner: s(r, '구매담당자'),
      eta: pl.map(md).join(', '), rem: num_(v(r, '발주잔량')) || 0
    };
  });
  // f171: 긴급도 높은 것부터(🔴 → 🟡 → 🟢 → 안 고름), 같은 긴급도 안에서는 목표납기 빠른 순
  var UR = { '🔴': 0, '🟡': 1, '🟢': 2 };
  out.sort(function (a, b) { var ua = a.sig in UR ? UR[a.sig] : 3, ub = b.sig in UR ? UR[b.sig] : 3; if (ua !== ub) return ua - ub; return (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0; });
  T.mark('만들기');
  return { asOf: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), n: LIVE.length, rows: out, prodN: prods.length, aloneN: alone.length, timing: T.done() };
}
