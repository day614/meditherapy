  /* ---------- f683 협력사 진입평가 (2026-12-09 담당자) ----------
     서버 VendorEval.js(apiVevList · apiVevTpl · apiVevGet · apiVevSave · apiVevDel) · 숨김 탭 '_실행판_협력사평가'.
     업체에 보낸 설문지(엑셀)를 올리면 같은 No 의 '평가' 칸 답을 채우고, 설문에 없는 담당자 평가 항목(29 비딩 단가 · 36 납기 확답 · 42 회신 속도 등)은 화면에서 고른다.
     점수 = 선택형 ①2 ②1.5 ③1 ④0.5 ⑤0 · 예 2 / 아니오 0 · 50문항 100점 · 50개 다 답해야 등급(아니면 미완료) · 필수 0점이면 부적격 · 영역 득점률 50% 미만 = 개선요청. */
  var VEV = { list: null, tpl: null, cur: null, dirty: false, filter: "", err: "", busy: 0, recs: {}, vend: {}, vk: null, vdirty: false };
  var VEV_AREAS = [["A", "A. 기업 일반·재무"], ["B", "B. 품질 시스템"], ["C", "C. 생산 설비·Capa"], ["D", "D. 기술·개발력"], ["E", "E. 원가 경쟁력"], ["F", "F. 납기·공급 안정성"], ["G", "G. 대응력·커뮤니케이션"], ["H", "H. 리스크·컴플라이언스·ESG"]];
  var VEV_PTS = [2, 1.5, 1, 0.5, 0], VEV_NUM = ["①", "②", "③", "④", "⑤"];
  function vevMe() { return String(DATA && DATA.me || "").split("@")[0]; }
  function vevToday() { var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function vevBom(k) { var bs = VEV.tpl && VEV.tpl.boms || []; for (var i = 0; i < bs.length; i++) if (bs[i].k === k) return bs[i]; return null; }
  /** 평가에 쓰는 문항 — 옛 양식 평가표에서 가져온 평가는 그 파일의 문항(rec.items · 보기 · 필수가 지금과 다름)으로 채점 */
  function vevB(rec) { var b = vevBom(rec && rec.bom); if (!b || !rec.items || !rec.items.length) return b; return { k: b.k, title: b.title, desc: b.desc, items: rec.items }; }
  function vevPts(it, a) {
    if (a === undefined || a === null || a === "") return null;
    if (it.t === "yn") return a === "예" ? 2 : a === "아니오" ? 0 : null;
    if (String(a) === "0") return 0;      // 원본 엑셀에 0 이라 적힌 답 — 엑셀 수식처럼 0점(응답으로 셈)
    var n = parseInt(a, 10); return n >= 1 && n <= 5 ? VEV_PTS[n - 1] : null;
  }
  function vevCalc(rec) {
    var b = vevB(rec), out = { score: 0, ans: 0, total: 0, reqMiss: 0, grade: "", verdict: "", areas: [] };
    if (!b) return out;
    var A = {}; VEV_AREAS.forEach(function (x) { A[x[0]] = { k: x[0], label: x[1], n: 0, max: 0, got: 0 }; });
    b.items.forEach(function (it) {
      var o = rec.a && rec.a[it.no], p = vevPts(it, o && o.a), ak = String(it.area).charAt(0);
      out.total++;
      if (A[ak]) { A[ak].n++; A[ak].max += 2; }
      if (p === null) return;
      out.ans++; out.score += p; if (A[ak]) A[ak].got += p;
      if (it.req && p === 0) out.reqMiss++;
    });
    out.areas = VEV_AREAS.map(function (x) { var o = A[x[0]]; o.rate = o.max ? o.got / o.max : 0; o.low = out.ans > 0 && o.max > 0 && o.rate < 0.5; return o; });
    var G = VEV.tpl.grades || [];
    if (!out.ans) { out.grade = ""; out.verdict = ""; }
    else if (out.ans < out.total) { out.grade = "미완료"; out.verdict = "미응답 문항 있음"; }
    else if (out.reqMiss > 0) { out.grade = "부적격"; out.verdict = "필수항목 미충족 – 점수 무관 선정 불가"; }
    else { for (var i = 0; i < G.length; i++) if (out.score >= G[i].min) { out.grade = G[i].g; out.verdict = G[i].txt; break; } }
    return out;
  }
  function vevFmt(n) { return String(Math.round(n * 10) / 10); }

  /* ----- 읽기 ----- */
  function vevTplMem() { try { var m = JSON.parse(localStorage.getItem("rb.vevTpl") || "null"); return m && m.boms ? m : null; } catch (e) { return null; } }
  function vevLoad() {
    if (vevLoad.on) return; vevLoad.on = 1;
    gsr().withSuccessHandler(function (r) {
      vevLoad.on = 0; VEV.list = r && r.list || []; VEV.err = ""; if (r && r.vend) VEV.vend = r.vend;
      try { localStorage.setItem("rb.vevList", JSON.stringify(VEV.list)); } catch (e) { /* 넘어감 */ }
      if (!VEV.tpl || VEV.tpl.v !== r.tplV) vevTplLoad(); else vevDraw();
    }).withFailureHandler(function (e) { vevLoad.on = 0; VEV.err = String(e && e.message || e); vevDraw(); }).apiVevList();
  }
  function vevTplLoad(then) {
    gsr().withSuccessHandler(function (t) {
      VEV.tpl = t; try { localStorage.setItem("rb.vevTpl", JSON.stringify(t)); } catch (e) { /* 넘어감 */ }
      vevDraw(); if (then) then();
    }).withFailureHandler(function (e) { VEV.err = "평가표를 불러오지 못했습니다: " + (e && e.message || e); vevDraw(); }).apiVevTpl();
  }
  function vevOpen() {
    if (!VEV.tpl) VEV.tpl = vevTplMem();
    if (VEV.list === null && !vevPubMem()) { try { VEV.list = JSON.parse(localStorage.getItem("rb.vevList") || "null"); } catch (e) { VEV.list = null; } }
    vevDraw();
    // f686: Supabase 사본을 먼저(서버 왕복 몇 초 없이) · 사본이 없거나 못 읽으면 서버 · 서버 목록은 10분마다 뒤에서(사본도 그때 새로 올라감)
    if (!vevOpen.at || Date.now() - vevOpen.at > 20000) {
      vevOpen.at = Date.now();
      vevSbLoad(function (ok) {
        if (!VEV.tpl) vevTplLoad();
        if (!ok || !vevOpen.srv || Date.now() - vevOpen.srv > 600000) { vevOpen.srv = Date.now(); vevLoad(); }
      });
    }
  }
  function vevRo() { return DATA && DATA.canEdit === false; }

  /* ----- 그리기 ----- */
  /** 업체 묶음 열쇠 — (주) · 주식회사 · 띄어쓰기 · 대소문자 차이는 같은 업체 */
  function vevVk(v) { return String(v || "").replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|[\s()]/g, "").toLowerCase(); }
  function vevGroups(L) {
    var G = [], M = {};
    (L || []).forEach(function (o) { var k = vevVk(o.v) || "(업체명 없음)"; if (!M[k]) { M[k] = { k: k, v: o.v, list: [] }; G.push(M[k]); } M[k].list.push(o); });
    return G;   // 서버 목록이 고친 때 최근 순 — 업체도 가장 최근에 고친 순
  }
  function vevGc(g) { return /^[SAB]$/.test(g) ? "vevg-ok" : g === "C" ? "vevg-c" : g ? "vevg-no" : ""; }
  function vevBomShort(k) { return String(k || "").replace(/^\d+\./, ""); }
  function vevDraw() {
    var box = $("view-vev"); if (!box || box.hidden) return;
    if (VEV.cur) { vevDrawEdit(box); return; }
    if (VEV.vk) { vevDrawVendor(box); return; }
    var ro = vevRo(), L = VEV.list, G = vevGroups(L);
    var body = G.map(function (g) {
      var ord = ["S", "A", "B", "C", "", "미완료", "D", "부적격"], w = g.list[0];
      g.list.forEach(function (o) { if (ord.indexOf(o.grade || "") > ord.indexOf(w.grade || "")) w = o; });
      var head = '<tr class="vevvh"><td colspan="7"><b class="vevvn" data-vevvop="' + esc(g.k) + '" title="업체 종합(평가표 묶어 보기 · 종합의견)">' + esc(g.v || "(업체명 없음)") + '</b><span class="vevvc">평가표 ' + g.list.length + "건</span>" +
        (g.list.length > 1 ? '<span class="vevvc">가장 낮은 결과 ' + esc(vevBomShort(w.bom)) + ' <b class="vevg ' + vevGc(w.grade) + '">' + esc(w.grade || "-") + "</b></span>" : "") +
        (VEV.vend && VEV.vend[g.k] && VEV.vend[g.k].op ? '<span class="vevvc vevvhas" title="' + esc(String(VEV.vend[g.k].op).slice(0, 300)) + '">종합의견 있음</span>' : "") +
        '</td><td class="vevbtns vevvbt" colspan="2"><button type="button" class="btn btn-sm btn-solid" data-vevvop="' + esc(g.k) + '" title="평가표 묶어 보기 · 영역별 비교 · 업체 종합의견">업체 종합</button><button type="button" class="btn btn-sm" data-vevvxl="' + esc(g.k) + '" title="이 업체 평가 ' + g.list.length + '건을 엑셀 한 파일로(업체 종합 시트 + 평가표마다 시트)">업체 엑셀</button>' + (ro ? "" : '<button type="button" class="btn btn-sm" data-vevvadd="' + esc(g.k) + '" title="이 업체의 다른 평가표(BOM) 평가 추가">+ 평가표</button>') + "</td></tr>";
      var rows = g.list.map(function (o) {
        return '<tr data-vevid="' + esc(o.id) + '"><td class="vevind">└ ' + esc(o.bom) + '</td><td class="num">' + esc(o.score) + '</td><td><span class="vevg ' + vevGc(o.grade) + '">' + esc(o.grade || "-") + '</span></td><td class="vevverd">' + esc(o.verdict) + "</td><td>" + esc(o.ans) + "</td><td>" + esc(o.date) + "</td><td>" + esc(o.who) + '</td><td class="vevat">' + esc(o.by) + " " + esc(String(o.at || "").slice(0, 16)) + "</td>" +
          '<td class="vevbtns"><button type="button" class="btn btn-sm" data-vevopen="' + esc(o.id) + '">열기</button><button type="button" class="btn btn-sm" data-vevxl="' + esc(o.id) + '">엑셀</button>' + (ro ? "" : '<button type="button" class="btn btn-sm btn-quiet" data-vevdel="' + esc(o.id) + '" title="이 평가 지우기">✕</button>') + "</td></tr>";
      }).join("");
      return '<tbody data-vevgq="' + esc((g.v + " " + g.list.map(function (o) { return o.bom + " " + o.who + " " + o.grade; }).join(" ")).toLowerCase()) + '">' + head + rows + "</tbody>";
    }).join("");
    box.innerHTML = '<div class="phead"><div class="phtx"><h1>협력사 진입평가</h1><p>업체에서 받은 설문지(엑셀)를 올리면 답이 채워지고, 담당자 평가 항목(설문에 없는 비딩 단가 · 납기 확답 · 회신 속도 등)은 직접 고릅니다 — BOM별 평가표 12종 · 50문항 100점 · 등급 S/A/B/C/D · 한 업체의 여러 평가표는 업체로 묶어 보여 줍니다</p></div></div>' +
      '<div class="svbar vevbar">' + (ro ? "" : '<button type="button" class="btn btn-sm btn-solid" id="vev-new">+ 새 평가</button><label class="btn btn-sm vevup">설문지 올리기<input type="file" id="vev-file" accept=".xlsx,.xlsm" hidden></label>') +
      '<input type="search" id="vev-lq" class="vevq-in" placeholder="업체 · 평가표 · 등급 찾기" value="' + esc(VEV.lq || "") + '">' +
      '<span style="flex:1"></span><span class="vevcnt">업체 ' + G.length + "곳 · 평가 " + (L ? L.length : 0) + '건</span><button type="button" class="btn btn-sm" id="vev-listxl"' + (L && L.length ? "" : " disabled") + '>목록 엑셀</button><button type="button" class="btn btn-sm" id="vev-reload">새로고침</button></div>' +
      (VEV.err ? '<p class="vacerr">' + esc(VEV.err) + "</p>" : "") +
      (L === null ? '<p class="nghelp">불러오는 중…</p>' : !L.length ? '<p class="nghelp">저장된 평가가 없습니다 — [설문지 올리기] 로 업체가 보낸 설문지를 올리거나 [+ 새 평가] 로 시작하세요.</p>' :
        '<div class="vevwrap"><table class="vevlist"><thead><tr><th>업체 / 평가표(BOM)</th><th>총점</th><th>등급</th><th>판정</th><th>응답</th><th>평가일</th><th>평가자</th><th>마지막 고침</th><th></th></tr></thead>' + body + "</table></div>");
    vevListFilt();
  }
  function vevListFilt() {
    var q = String(VEV.lq || "").trim().toLowerCase(), box = $("view-vev"); if (!box) return;
    box.querySelectorAll("tbody[data-vevgq]").forEach(function (tb) { tb.hidden = !!q && tb.dataset.vevgq.indexOf(q) < 0 && tb.textContent.toLowerCase().indexOf(q) < 0; });
  }
  /** 답 → 보기 글자 */
  function vevOptTxt(it, a) {
    if (a === undefined || a === null || a === "") return "";
    if (it.t === "yn") return String(a);
    if (String(a) === "0") return "0 (원본 값)";
    var n = parseInt(a, 10); return n >= 1 && n <= 5 ? VEV_NUM[n - 1] + " " + (it.o[n - 1] || "") : String(a);
  }
  /** 평가표 엑셀처럼 보기 ① ~ ⑤ 칸 — 누르면 고름 · 다시 누르면 지움 */
  function vevOptCells(it, o, ro) {
    var a = o && o.a !== undefined && o.a !== null ? String(o.a) : "";
    var cell = function (v, txt, pts, span) {
      var on = a === v || (v === "5" && a === "0");
      return '<td class="vevo' + (on ? " on" : "") + (ro ? "" : " vevoc") + (pts === 0 ? " vevo0" : "") + '"' + (span ? ' colspan="' + span + '"' : "") + (ro ? "" : ' data-vvo="' + it.no + "|" + v + '"') +
        (a === "0" && v === "5" ? ' title="원본 엑셀 값 0 — 0점"' : "") + "><span>" + esc(txt) + "</span><small>" + pts + "점</small></td>";
    };
    if (it.t === "yn") return cell("예", "예", 2, 2) + '<td class="vevo vevox"></td>' + cell("아니오", "아니오", 0, 2);
    var h = ""; for (var i = 0; i < 5; i++) h += cell(String(i + 1), VEV_NUM[i] + " " + (it.o[i] || ""), VEV_PTS[i]); return h;
  }
  function vevStaffLeft(R) {
    var n = [], b = vevB(R); if (b) b.items.forEach(function (it) { var o = R.a[it.no]; if (it.staff && vevPts(it, o && o.a) === null) n.push(it.no); }); return n;
  }
  function vevSumHtml() {
    var c = vevCalc(VEV.cur), gc = vevGc(c.grade), staffLeft = vevStaffLeft(VEV.cur).length;
    return '<div class="vevcards"><div><span>총점</span><b>' + vevFmt(c.score) + "</b><i>/ 100</i></div><div><span>응답</span><b>" + c.ans + "</b><i>/ " + (c.total || 50) + "</i></div>" +
      '<div class="' + (c.reqMiss ? "vevbad" : "") + '"><span>필수 미충족</span><b>' + c.reqMiss + "</b></div>" +
      '<div><span>등급</span><b class="vevg ' + gc + '">' + esc(c.grade || "-") + "</b></div>" +
      '<div class="vevverdc"><span>판정</span><b>' + esc(c.verdict || "-") + "</b>" + (staffLeft ? '<i class="vevstaffleft">담당자 평가 ' + staffLeft + "개 남음</i>" : "") + "</div></div>" +
      '<table class="vevareas"><tr>' + c.areas.map(function (x) { return '<th title="' + esc(x.label) + ' — 누르면 이 영역 문항만">' + esc(x.label) + "</th>"; }).join("") + "</tr><tr>" +
      c.areas.map(function (x) { return '<td data-vevar="' + x.k + '" class="' + (x.low ? "vevlow" : "") + (VEV.area === x.k ? " on" : "") + '" title="누르면 이 영역 문항만 보기">' + vevFmt(x.got) + " / " + x.max + (x.max ? " · " + Math.round(x.rate * 100) + "%" : "") + (x.low ? "<br><small>개선요청</small>" : "") + "</td>"; }).join("") + "</tr></table>";
  }
  var VEV_FK = [["", "전체"], ["empty", "미응답"], ["staff", "담당자 평가"], ["req", "필수"], ["low", "1점 이하"], ["zero", "0점"], ["src", "설문 · 평가표 답"], ["man", "직접 입력"], ["memo", "메모 있음"], ["old", "옛 양식"]];
  function vevDrawEdit(box) {
    var ro = vevRo(), R = VEV.cur, b = vevB(R), bs = VEV.tpl && VEV.tpl.boms || [];
    var sc = window.scrollY;
    var bomSel = '<select id="vev-bom"' + (ro ? " disabled" : "") + '><option value="">— 평가표(BOM) 고르기 —</option>' + bs.map(function (x) { return '<option value="' + esc(x.k) + '"' + (x.k === R.bom ? " selected" : "") + ">" + esc(x.k) + "</option>"; }).join("") + "</select>";
    var rows = "", lastA = "";
    if (b) b.items.forEach(function (it) {
      var o = R.a[it.no] || {}, p = vevPts(it, o.a), ak = String(it.area).charAt(0);
      if (ak !== lastA) { lastA = ak; rows += '<tr class="vevgh" data-vevgh="' + ak + '"><td colspan="11"><b>' + esc(it.area) + '</b><span class="vevghs" data-vevghs="' + ak + '"></span></td></tr>'; }
      var oldT = R.old && R.old.indexOf(it.no) > -1 ? '<span class="vevtag vevtag-o" title="이 평가를 가져온 엑셀(옛 양식)의 문항 — 지금 평가표와 질문 · 보기 · 필수가 다름">옛 양식</span>' : "";
      var tag = oldT + (it.staff ? '<span class="vevtag vevtag-s" title="설문지에 없는 문항 — 담당자가 판단해 입력">담당자 평가</span>' : o.s === "f" ? '<span class="vevtag vevtag-f" title="올린 설문지에서 가져온 답">설문</span>' : o.s === "x" ? '<span class="vevtag vevtag-f" title="가져온 평가표 엑셀의 답">평가표</span>' : "");
      rows += '<tr class="vevrow' + (it.staff ? " vevstaff" : "") + (p === null ? " vevna" : "") + '" data-vvno="' + it.no + '" data-ar="' + ak + '"><td class="num vevno">' + it.no + "</td>" +
        '<td class="vevq"><div>' + esc(it.q) + " " + tag + "</div>" + (o.ref ? '<div class="vevref">' + esc(o.ref) + "</div>" : "") + "</td>" +
        '<td class="vevrq">' + (it.req ? '<span class="vevreq">필수</span>' : "") + "</td>" + vevOptCells(it, o, ro) +
        '<td class="vevevc">' + esc(it.ev || "") + '</td><td class="num vevpt' + (it.req && p === 0 ? " vevbad" : "") + '" data-vvpt="' + it.no + '">' + (p === null ? "" : vevFmt(p)) + "</td>" +
        '<td class="vevmemo">' + (ro ? esc(o.m || "") : '<textarea rows="1" data-vvm="' + it.no + '" placeholder="근거 · 메모">' + esc(o.m || "") + "</textarea>") + "</td></tr>";
    });
    var c = vevCalc(R), vk = vevVk(R.v), sib = vk ? (VEV.list || []).filter(function (o) { return vevVk(o.v) === vk; }) : [];
    var sibHtml = vk && (sib.length > (R.id ? 1 : 0) || R.id) ? '<div class="vevsib"><b>이 업체 평가</b>' +
      sib.map(function (o) { return '<span class="vevchip' + (o.id === R.id ? " on" : "") + '"' + (o.id === R.id ? "" : ' data-vevsib="' + esc(o.id) + '"') + ' title="' + esc(o.bom + " · " + (o.verdict || "")) + '">' + esc(vevBomShort(o.bom)) + ' <b class="vevg ' + vevGc(o.grade) + '">' + esc(o.grade || "-") + "</b>" + (o.score !== "" ? " " + esc(o.score) : "") + "</span>"; }).join("") +
      (R.id ? "" : '<span class="vevchip on">' + esc(vevBomShort(R.bom) || "새 평가") + " (저장 전)</span>") +
      (ro ? "" : '<button type="button" class="btn btn-sm" data-vevvadd="' + esc(vk) + '">+ 다른 평가표</button>') + '<button type="button" class="btn btn-sm" data-vevvop="' + esc(vk) + '">업체 종합 · 종합의견</button><button type="button" class="btn btn-sm" data-vevvxl="' + esc(vk) + '">업체 엑셀(전체)</button></div>' : "";
    var fbar = '<div class="vevfbar"><span class="vevfl">영역</span><span class="vacmode">' + [["", "전체"]].concat(VEV_AREAS).map(function (x) { return '<button type="button" data-vevar="' + x[0] + '" aria-pressed="' + ((VEV.area || "") === x[0]) + '" title="' + esc(x[1]) + '">' + esc(x[0] ? x[0] : x[1]) + "</button>"; }).join("") + "</span>" +
      '<span class="vevfl">보기</span><span class="vacmode vevflt">' + VEV_FK.filter(function (x) { return x[0] !== "old" || (R.old && R.old.length); }).map(function (x) { return '<button type="button" data-vevf="' + x[0] + '" aria-pressed="' + (VEV.filter === x[0]) + '">' + x[1] + "</button>"; }).join("") + "</span>" +
      '<input type="search" id="vev-q" class="vevq-in" placeholder="문항 · 보기 · 메모 찾기" value="' + esc(VEV.q || "") + '"><span class="vevcnt" id="vev-fcnt"></span></div>';
    box.innerHTML = '<div class="phead"><div class="phtx"><h1>협력사 진입평가 — ' + esc(R.v || "새 평가") + (R.bom ? ' <small class="vevbomh">' + esc(R.bom) + "</small>" : "") + "</h1><p>" + (R.id ? esc(R.id) + " · 마지막 저장 " + esc(R.by || "") + " " + esc(String(R.at || "").slice(0, 16)) : "아직 저장 안 함") + (R.file ? " · 올린 파일 " + esc(R.file) : "") + (R.old && R.old.length ? ' · <b class="vevoldn">옛 양식 평가표 — 문항 ' + R.old.length + "개(No " + R.old.join(", ") + ")는 그 파일의 질문 · 보기 · 필수로 채점</b>" : "") + "</p></div></div>" +
      '<div class="svbar vevbar"><button type="button" class="btn btn-sm" id="vev-back">← 목록</button>' +
      (ro ? "" : '<label class="btn btn-sm vevup">설문지 올리기<input type="file" id="vev-file" accept=".xlsx,.xlsm" hidden></label><button type="button" class="btn btn-sm btn-solid" id="vev-save">' + (VEV.dirty ? "저장 *" : "저장") + "</button>" + (R.id ? '<button type="button" class="btn btn-sm" id="vev-saveas" title="이 내용을 새 평가로 저장(재평가 등)">다른 평가로 저장</button>' : "")) +
      '<button type="button" class="btn btn-sm" id="vev-xl"' + (b ? "" : " disabled") + '>엑셀 받기</button><span style="flex:1"></span></div>' +
      sibHtml +
      '<div class="vevinfo"><label>업체명 <input type="text" id="vev-v" value="' + esc(R.v) + '" maxlength="60"' + (ro ? " disabled" : "") + '></label><label>평가표 ' + bomSel + '</label><label>평가일 <input type="date" id="vev-date" value="' + esc(R.date) + '"' + (ro ? " disabled" : "") + '></label><label>평가자 <input type="text" id="vev-who" value="' + esc(R.who) + '" maxlength="30"' + (ro ? " disabled" : "") + "></label></div>" +
      (b ? '<div id="vev-sum">' + vevSumHtml() + "</div>" + fbar +
        '<div class="vevwrap vevtw"><table class="vevt"><colgroup><col class="c-no"><col class="c-q"><col class="c-rq"><col class="c-o"><col class="c-o"><col class="c-o"><col class="c-o"><col class="c-o"><col class="c-ev"><col class="c-pt"><col class="c-m"></colgroup>' +
        '<thead><tr><th>No</th><th>평가 항목</th><th>필수</th><th>① 2점</th><th>② 1.5점</th><th>③ 1점</th><th>④ 0.5점</th><th>⑤ 0점</th><th>확인 증빙</th><th>점수</th><th>근거 · 메모</th></tr></thead><tbody>' + rows + '<tr class="vevnone" hidden><td colspan="11" class="nghelp">고른 조건에 맞는 문항이 없습니다.</td></tr></tbody></table></div>' +
        '<div class="vevop"><div class="vevoph"><b>구매팀 평가의견</b>' + (ro ? "" : '<button type="button" class="btn btn-sm" id="vev-draft" title="이 평가 결과(점수 · 등급 · 필수 · 영역 · 감점 항목 · 메모)만으로 의견 초안을 씁니다">평가의견 초안 만들기</button>') + "</div>" +
        (ro ? '<div class="vevpre">' + esc(R.opinion || "") + "</div>" : '<textarea id="vev-op" rows="' + Math.min(22, Math.max(3, String(R.opinion || "").split("\n").length + 1)) + '" placeholder="종합 의견 · 개선 요청 사항 — [평가의견 초안 만들기] 로 결과 요약을 먼저 받아 고쳐 써도 됩니다">' + esc(R.opinion || "") + "</textarea>") + "</div>" +
        (R.note ? '<div class="vevop"><b>엑셀 표 옆 메모 <small>(가져온 파일의 표 바깥 칸 — 비딩 비교 · 링크 등)</small></b>' + (ro ? '<div class="vevpre">' + esc(R.note) + "</div>" : '<textarea id="vev-note" rows="' + Math.min(10, String(R.note).split("\n").length + 1) + '">' + esc(R.note) + "</textarea>") + "</div>" : "")
        : '<p class="nghelp">평가표(BOM)를 고르면 문항이 나옵니다. 설문지를 올리면 시트 이름으로 자동으로 고릅니다.</p>');
    box.querySelectorAll(".vevmemo textarea").forEach(vevGrow);
    vevGhUpd(c); vevFilt();
    window.scrollTo(0, sc);
    if (c && VEV.cur) VEV.cur._calc = c;
  }
  /** 영역 머리 줄 점수 */
  function vevGhUpd(c) {
    var box = $("view-vev"); if (!box || !c) return;
    c.areas.forEach(function (x) { var el = box.querySelector('[data-vevghs="' + x.k + '"]'); if (el) el.innerHTML = " " + vevFmt(x.got) + " / " + x.max + "점" + (x.max ? " · " + Math.round(x.rate * 100) + "%" : "") + (x.low ? ' <b class="vevlowt">개선요청</b>' : ""); });
  }
  /** 항목 걸러 보기 — 다시 그리지 않고 줄만 숨김(찾기 칸 글자 · 스크롤 그대로) */
  function vevFilt() {
    var R = VEV.cur, b = vevB(R), box = $("view-vev"); if (!R || !b || !box) return;
    var M = {}; b.items.forEach(function (it) { M[it.no] = it; });
    var f = VEV.filter, ar = VEV.area || "", q = String(VEV.q || "").trim().toLowerCase(), n = 0, vis = {};
    box.querySelectorAll("tr.vevrow").forEach(function (tr) {
      var it = M[tr.dataset.vvno]; if (!it) return;
      var o = R.a[it.no] || {}, p = vevPts(it, o.a), ok = !ar || tr.dataset.ar === ar;
      if (ok && f) ok = f === "empty" ? p === null : f === "staff" ? !!it.staff : f === "req" ? !!it.req : f === "low" ? p !== null && p <= 1 : f === "zero" ? p === 0 :
        f === "src" ? o.s === "f" || o.s === "x" : f === "man" ? o.s === "m" : f === "memo" ? !!(o.m || o.ref) : f === "old" ? !!(R.old && R.old.indexOf(it.no) > -1) : true;
      if (ok && q) ok = (it.no + " " + it.q + " " + (it.ev || "") + " " + (o.m || "") + " " + (o.ref || "") + " " + (it.o || []).join(" ")).toLowerCase().indexOf(q) > -1;
      tr.hidden = !ok; if (ok) { n++; vis[tr.dataset.ar] = 1; }
    });
    box.querySelectorAll("tr.vevgh").forEach(function (tr) { tr.hidden = !vis[tr.dataset.vevgh]; });
    var none = box.querySelector("tr.vevnone"); if (none) none.hidden = n > 0;
    var cn = $("vev-fcnt"); if (cn) cn.textContent = (f || ar || q ? n + " / " : "") + b.items.length + "문항";
    box.querySelectorAll(".vevfbar [data-vevar]").forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.vevar === ar)); });
    box.querySelectorAll(".vevfbar [data-vevf]").forEach(function (x) { x.setAttribute("aria-pressed", String(x.dataset.vevf === f)); });
    box.querySelectorAll(".vevareas td[data-vevar]").forEach(function (x) { x.classList.toggle("on", x.dataset.vevar === ar); });
  }
  /** 보기 칸을 눌러 답 고르기 — 같은 칸을 다시 누르면 지움 */
  function vevSetAns(no, v) {
    var R = VEV.cur, b = vevB(R), it = b && b.items.filter(function (x) { return String(x.no) === String(no); })[0]; if (!it) return;
    var o = R.a[no] || (R.a[no] = {}), cur = o.a === undefined || o.a === null ? "" : String(o.a);
    if (cur === v || (v === "5" && cur === "0")) v = "";
    o.a = v; o.s = v ? "m" : "";
    var box = $("view-vev"), tr = box.querySelector('tr.vevrow[data-vvno="' + no + '"]'); if (!tr) { vevTouch(); return; }
    tr.querySelectorAll("td[data-vvo]").forEach(function (td) { td.classList.toggle("on", td.dataset.vvo === no + "|" + v); });
    var p = vevPts(it, o.a), pc = tr.querySelector("[data-vvpt]");
    if (pc) { pc.textContent = p === null ? "" : vevFmt(p); pc.classList.toggle("vevbad", !!(it.req && p === 0)); }
    tr.classList.toggle("vevna", p === null);
    var tg = tr.querySelector(".vevtag-f"); if (tg) tg.remove();      // 고친 답은 '직접'
    vevTouch();
  }
  /** 평가의견 초안 — 이 평가 결과만으로(점수 · 등급 · 필수 · 영역 득점률 · 감점 항목 · 메모 · 담당자 미입력) */
  function vevDraft(R) {
    var b = vevB(R), c = vevCalc(R); if (!b || !c.ans) return "";
    var G = VEV.tpl && VEV.tpl.grades || [], L = [], M = {};
    b.items.forEach(function (it) { M[it.no] = it; });
    var cut = function (s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
    var memo = function (it) { var m = String((R.a[it.no] || {}).m || "").trim(); return m.replace(/[\s\-–—.·/]/g, "") ? " — " + cut(m, 50) : ""; };
    var ansOf = function (it) { var o = R.a[it.no] || {}; return vevOptTxt(it, o.a); };
    var nm = (R.v || "업체") + " — " + (b.title || b.k);
    var gradeBy = ""; for (var i = 0; i < G.length; i++) if (c.score >= G[i].min) { gradeBy = G[i].g; break; }
    var miss = [], reqMiss = [], reqNa = [], low = [], top = [];
    b.items.forEach(function (it) {
      var o = R.a[it.no] || {}, p = vevPts(it, o.a);
      if (p === null) { miss.push(it); if (it.req) reqNa.push(it); return; }
      if (it.req && p === 0) reqMiss.push(it);
      else if (p <= 1) low.push({ it: it, p: p });
      if (p === 2) top.push(it);
    });
    var staffLeft = vevStaffLeft(R).map(function (no) { return M[no]; });
    L.push("1. 종합 평가");
    L.push("- " + nm + " 진입평가 총점 " + vevFmt(c.score) + "점 / 100점(응답 " + c.ans + "/" + c.total + "문항), 등급 " + (c.grade || "-") + (c.verdict ? " — " + c.verdict : "") + ".");
    if (miss.length) {
      var got = 0, mx = 0; b.items.forEach(function (it) { var p = vevPts(it, (R.a[it.no] || {}).a); if (p !== null) { got += p; mx += 2; } });
      L.push("- 미응답 " + miss.length + "문항(No " + miss.map(function (it) { return it.no; }).join(", ") + ") — 회신 · 확인 뒤 등급 확정 필요. 응답 문항 기준 득점률 " + (mx ? Math.round(got / mx * 100) : 0) + "%" + (gradeBy && !c.reqMiss ? "(지금 점수만으로는 " + gradeBy + " 등급 구간)" : "") + ".");
    }
    if (staffLeft.length) L.push("- 담당자 평가 미입력: " + staffLeft.map(function (it) { return "No " + it.no + " " + cut(it.q, 24); }).join(" / ") + ".");
    L.push("");
    L.push("2. 필수 항목");
    var reqN = b.items.filter(function (it) { return it.req; }).length;
    if (!reqN) L.push("- 이 평가표에는 필수 항목이 없습니다.");
    else if (!reqMiss.length && !reqNa.length) L.push("- 필수 항목 " + reqN + "개 모두 충족.");
    else {
      reqMiss.forEach(function (it) { L.push("- [미충족] No " + it.no + " " + cut(it.q, 40) + " → '" + ansOf(it) + "' (0점)" + memo(it)); });
      if (reqMiss.length) L.push("  → 필수 항목 미충족으로 점수와 관계없이 선정 불가(개선 · 증빙 확인 전까지 보류).");
      if (reqNa.length) L.push("- 필수 항목 미응답: " + reqNa.map(function (it) { return "No " + it.no + " " + cut(it.q, 24); }).join(" / ") + " — 반드시 확인 필요.");
    }
    L.push("");
    L.push("3. 영역별 분석");
    var strong = c.areas.filter(function (x) { return x.max && x.rate >= 0.8; }), mid = c.areas.filter(function (x) { return x.max && x.rate >= 0.5 && x.rate < 0.8; }), weak = c.areas.filter(function (x) { return x.max && x.rate < 0.5; });
    var aTxt = function (x) { return x.label.replace(/^[A-H]\.\s*/, "") + " " + Math.round(x.rate * 100) + "%"; };
    if (strong.length) L.push("- 강점(득점률 80% 이상): " + strong.map(aTxt).join(", ") + ".");
    if (mid.length) L.push("- 보통(50~80%): " + mid.map(aTxt).join(", ") + ".");
    if (weak.length) L.push("- 개선 필요(50% 미만 · 개선요청): " + weak.map(aTxt).join(", ") + ".");
    if (top.length) {
      var topS = top.filter(function (it) { return strong.some(function (x) { return x.k === String(it.area).charAt(0); }); }).slice(0, 4);
      if (topS.length) L.push("- 주요 강점 항목: " + topS.map(function (it) { return cut(it.q, 22) + "(" + cut(ansOf(it).replace(/^[①②③④⑤]\s*/, ""), 16) + ")"; }).join(", ") + ".");
    }
    L.push("");
    if (low.length) {
      low.sort(function (x, y) { return x.p - y.p || x.it.no - y.it.no; });
      L.push("4. 주요 감점 항목(1점 이하)");
      low.slice(0, 12).forEach(function (x) { L.push("- [" + String(x.it.area).charAt(0) + "] No " + x.it.no + " " + cut(x.it.q, 34) + " → '" + cut(ansOf(x.it), 30) + "' (" + vevFmt(x.p) + "점)" + memo(x.it)); });
      if (low.length > 12) L.push("- 외 " + (low.length - 12) + "건.");
      L.push("");
    }
    L.push((low.length ? "5" : "4") + ". 의견 및 후속 조치");
    var g = c.grade, gt = (G.filter(function (x) { return x.g === g; })[0] || {}).txt;
    if (g === "부적격") L.push("- 필수 항목 미충족 — 해당 항목 개선 및 증빙 확인 전까지 선정 보류" + (gradeBy ? "(점수 기준 " + gradeBy + " 등급 수준)" : "") + ".");
    else if (g === "미완료") L.push("- 미응답 문항 회신 · 담당자 평가 입력 뒤 등급 재산정" + (gradeBy && !c.reqMiss ? "(현재 점수 기준 " + gradeBy + " 등급 수준)" : "") + ".");
    if (g === "미완료" && reqMiss.length) L.push("- 다만 필수 항목 " + reqMiss.length + "개가 이미 0점이라 나머지 답과 관계없이 부적격 — 해당 항목 개선 · 증빙 확인 전까지 선정 보류.");
    else if (gt) L.push("- " + g + " 등급: " + gt + ".");
    if (g === "C") L.push("- 개선계획서 제출 요청 · 6개월 안 재평가 · 단독 소싱 금지.");
    if (weak.length) L.push("- 개선요청 영역(" + weak.map(function (x) { return x.label.replace(/^[A-H]\.\s*/, ""); }).join(", ") + ")은 개선계획서와 증빙 제출을 요청.");
    var ev = []; b.items.forEach(function (it) { if (it.req && it.ev && ev.indexOf(it.ev) < 0) ev.push(it.ev); });
    if (ev.length) L.push("- 필수 항목 증빙 확인: " + ev.slice(0, 6).join(" · ") + (ev.length > 6 ? " 외" : "") + ".");
    L.push("");
    L.push("※ 실행판이 평가 결과만으로 만든 초안입니다 — 현장 실사 · 샘플 · 견적 비교 등을 더해 고쳐 주세요.");
    return L.join("\n");
  }
  /** 업체 묶음 엑셀 — 업체 종합 시트 + 평가표마다 시트 하나(평가표와 같은 모양) */
  function vevVendorXlsx(vk) {
    vevVendRecs(vk, function (recs0) { done(recs0.slice()); });
    function done(recs) {
      if (VEV.cur && !VEV.cur.id && vevVk(VEV.cur.v) === vk && VEV.cur.bom) recs.push(VEV.cur);    // 저장 전 평가도
      if (!recs.length) { toast("평가가 없습니다"); return; }
      vevLib(function () {
        var wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("업체 종합"), v = recs[0].v || "업체";
        ws.columns = [{ width: 24 }, { width: 8 }, { width: 8 }, { width: 44 }, { width: 10 }, { width: 12 }, { width: 10 }, { width: 70 }];
        ws.mergeCells("A1:H1"); ws.getCell("A1").value = "협력사 진입평가 — " + v + " (평가 " + recs.length + "건)"; ws.getCell("A1").font = { bold: true, size: 15 }; ws.getRow(1).height = 26;
        var cs = recs.map(function (r) { return vevCalc(r); }), order = ["S", "A", "B", "C", "", "미완료", "D", "부적격"];
        var worst = 0; cs.forEach(function (c, k) { if (order.indexOf(c.grade) > order.indexOf(cs[worst].grade)) worst = k; });
        ws.mergeCells("A2:H2"); ws.getCell("A2").value = "가장 낮은 결과: " + (vevBomShort(recs[worst].bom) || "-") + " " + (cs[worst].grade || "-") + (cs[worst].verdict ? " — " + cs[worst].verdict : "");
        ws.getCell("A2").font = { bold: true, color: { argb: /^[SAB]$/.test(cs[worst].grade) ? "FF1E6B34" : "FFC00000" } };
        var hr = ws.getRow(4); ["평가표(BOM)", "총점", "등급", "판정", "응답", "평가일", "평가자", "구매팀 평가의견"].forEach(function (h, k) { var cl = hr.getCell(k + 1); cl.value = h; cl.font = { bold: true }; cl.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE9EEF5" } }; });
        recs.forEach(function (r, k) {
          var c = cs[k], row = ws.getRow(5 + k);
          [r.bom, Math.round(c.score * 10) / 10, c.grade || "-", c.verdict, c.ans + "/" + c.total, r.date, r.who, r.opinion || ""].forEach(function (x, j) { var cl = row.getCell(j + 1); cl.value = x; cl.alignment = { vertical: "top", wrapText: true }; });
        });
        var VO = VEV.vk === vk && VEV.vop ? VEV.vop : (VEV.vend && VEV.vend[vk] || {}).op;
        if (VO) { var rr = 6 + recs.length; ws.getCell("A" + rr).value = "업체 종합의견"; ws.getCell("A" + rr).font = { bold: true }; ws.mergeCells("B" + rr + ":H" + rr); var oc = ws.getCell("B" + rr); oc.value = VO; oc.alignment = { vertical: "top", wrapText: true }; ws.getRow(rr).height = Math.min(400, 15 * (String(VO).split("\n").length + 1)); }
        ws.views = [{ state: "frozen", ySplit: 4 }];
        var used = {};
        recs.forEach(function (r) { var nm0 = String(r.bom || "평가").replace(/[\[\]:*?\/\\]/g, " ").slice(0, 28), nm = nm0, n = 2; while (used[nm]) nm = nm0 + " " + n++; used[nm] = 1; vevSheetAdd(wb, r, nm); });
        vevDl(wb, "협력사평가_" + String(v).replace(/[\\\/:*?"<>|\s]+/g, "") + "_업체종합_" + vevToday().replace(/-/g, "") + ".xlsx");
      });
    };
  }
  function vevGrow(t) { t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight + 2) + "px"; }
  function vevTouch() {
    VEV.dirty = true; var sb = $("vev-save"); if (sb) sb.textContent = "저장 *";
    var s = $("vev-sum"); if (s) s.innerHTML = vevSumHtml();
    vevGhUpd(vevCalc(VEV.cur));      // 줄 숨기기(vevFilt)는 거르기를 바꿀 때만 — 미응답만 보다 답하면 그 줄이 바로 사라지지 않게
  }

  /* ----- 설문지 읽기 (ExcelJS) ----- */
  function vevLib(done) {
    if (window.ExcelJS) { done(); return; }
    var sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    sc.onload = done; sc.onerror = function () { toast("엑셀 모듈을 불러오지 못했습니다. 잠시 뒤 다시 해 주세요"); }; document.head.appendChild(sc);
  }
  function vevYmd(v) { var p = function (n) { return (n < 10 ? "0" : "") + n; }; return v.getUTCFullYear() + "-" + p(v.getUTCMonth() + 1) + "-" + p(v.getUTCDate()); }
  function vevCell(ws, r, c) {
    var v = ws.getRow(r).getCell(c).value;
    if (v && typeof v === "object" && !(v instanceof Date)) {
      if (v.richText) v = v.richText.map(function (x) { return x.text; }).join("");
      else if ("result" in v) v = v.result;
      else if (v.text) v = v.text;
      else v = "";
    }
    if (v instanceof Date) return v.getUTCFullYear() < 1901 ? "" : vevYmd(v);      // 1899-12-30 = 엑셀 빈 시각 값
    return v === null || v === undefined ? "" : String(v).trim();
  }
  function vevNormAns(t, raw) {
    var s = String(raw || "").trim(); if (!s) return "";
    if (t === "yn") { if (/^(예|yes|y|o|○|네)$/i.test(s)) return "예"; if (/^(아니오|아니요|no|n|x|×)$/i.test(s)) return "아니오"; return null; }
    var i = VEV_NUM.indexOf(s.charAt(0)); if (i > -1) return String(i + 1);
    if (/^0(\.0+)?$/.test(s)) return "0";
    var m = s.match(/^([1-5])(\.0+)?(번)?$/); return m ? m[1] : null;
  }
  /** 시트 하나 → {name, bom, v, date, who, ans:{no:{raw,memo,q,type}}, n} 또는 null */
  function vevParseSheet(ws) {
    var hr = 0;
    for (var r = 1; r <= 25 && !hr; r++) if (vevCell(ws, r, 1) === "No") hr = r;
    if (!hr) return null;
    var ac = 0, mc = 0, tc = 0, qc = 0, rc = 0, ec = 0, oc = [];
    for (var c = 1; c <= 24; c++) {
      var h = vevCell(ws, hr, c).replace(/\s+/g, " "), h2 = vevCell(ws, hr + 1, c);
      if (!ac && h2 === "답변") ac = c;
      if (!mc && /상세|메모|근거/.test(h)) mc = c;
      if (!tc && h === "유형") tc = c;
      if (!qc && /^평가 항목/.test(h)) qc = c;
      if (!rc && h === "필수") rc = c;
      if (!ec && /확인 ?증빙/.test(h)) ec = c;
      var oi = VEV_NUM.indexOf(h.charAt(0)); if (oi > -1 && !oc[oi]) oc[oi] = c;
    }
    if (!ac) for (c = 1; c <= 24 && !ac; c++) { var hh = vevCell(ws, hr, c); if (hh === "평가" || /^평가 ?답변/.test(hh)) ac = c; }
    if (!ac) return null;
    var lastH = 0; for (c = 1; c <= 30; c++) if (vevCell(ws, hr, c) || vevCell(ws, hr + 1, c)) lastH = c;
    var out = { name: ws.name, ans: {}, n: 0, v: "", date: "", who: "", title: vevCell(ws, 1, 1), defs: {}, evalForm: hr >= 10 };
    for (r = hr + 1; r <= hr + 90; r++) {
      var no = vevCell(ws, r, 1); if (!/^\d+$/.test(no)) continue;
      var raw = vevCell(ws, r, ac), memo = mc ? vevCell(ws, r, mc) : "";
      if (out.evalForm && qc && tc && oc.length === 5) out.defs[+no] = { q: vevCell(ws, r, qc), type: vevCell(ws, r, tc), req: rc ? vevCell(ws, r, rc) : "", o: oc.map(function (cc) { return vevCell(ws, r, cc); }), ev: ec ? vevCell(ws, r, ec) : "" };
      if (raw === "" && memo === "") continue;
      out.ans[+no] = { raw: raw, memo: memo, q: qc ? vevCell(ws, r, qc) : "", type: tc ? vevCell(ws, r, tc) : "" };
      if (raw !== "") out.n++;
    }
    // 구매팀 평가의견(표 아래) · 표 옆 칸에 적어 둔 메모(비딩 비교 · 링크 등 — 머리글 줄 마지막 칸 오른쪽)
    out.opinion = ""; out.note = "";
    var maxR = Math.min(ws.rowCount || 0, hr + 140), notes = [];
    for (r = hr + 1; r <= maxR; r++) {
      if (!out.opinion && /^구매팀/.test(vevCell(ws, r, 1))) { for (c = 2; c <= 14 && !out.opinion; c++) { var oc2 = vevCell(ws, r, c); if (oc2 && !/^구매팀/.test(oc2)) out.opinion = oc2; } }
    }
    for (r = 1; r <= maxR; r++) {
      var cs = []; for (c = lastH + 1; c <= lastH + 12; c++) { var nv = vevCell(ws, r, c); if (/^-?\d+\.\d{5,}$/.test(nv)) nv = String(Math.round(+nv * 10000) / 10000); if (nv) cs.push(nv); }
      if (cs.length) { var rn = vevCell(ws, r, 1); notes.push((/^\d+$/.test(rn) && r > hr ? "No " + rn : r + "행") + ": " + cs.join(" | ")); }
    }
    out.note = notes.join("\n");
    var after = function (lab, rr) {        // 이름표 오른쪽 첫 값(다음 이름표 전까지)
      for (var c2 = 1; c2 <= 14; c2++) if (vevCell(ws, rr, c2).replace(/\s/g, "") === lab) {
        for (var c3 = c2 + 1; c3 <= c2 + 4; c3++) { var x = vevCell(ws, rr, c3), xs = x.replace(/\s/g, ""); if (xs === lab) continue; if (/^(업체명|평가일|평가자|검토\/승인)$/.test(xs)) return ""; if (x) return x; }
      }
      return "";
    };
    for (r = 1; r <= Math.min(hr, 6); r++) { if (!out.v) out.v = after("업체명", r); if (!out.date) out.date = after("평가일", r); if (!out.who) out.who = after("평가자", r); }
    var bs = VEV.tpl.boms, nm = ws.name.match(/^(\d+)\./);
    if (nm) bs.forEach(function (b) { if (!out.bom && b.k.indexOf(nm[1] + ".") === 0) out.bom = b.k; });
    if (!out.bom) { var tt = out.title.replace(/\s/g, ""); bs.forEach(function (b) { if (!out.bom && b.title && tt.indexOf(b.title.replace(/\s/g, "")) > -1) out.bom = b.k; }); }
    // 시트 이름 뒤 괄호(평가표 파일의 업체별 사본 '3.용기(사출·캡) (모래)') — 칸의 업체명이 비었거나 다른 업체(사본을 만들며 안 고친 값)면 괄호 이름
    var rest = out.bom && ws.name.indexOf(out.bom) === 0 ? ws.name.slice(out.bom.length) : out.bom ? "" : ws.name, pm = rest.match(/\(([^()]+)\)\s*$/);
    if (pm) { var pn = pm[1].trim(), nz = function (x) { return String(x).toLowerCase().replace(/\s/g, ""); }; if (!out.v || (nz(out.v).indexOf(nz(pn)) < 0 && nz(pn).indexOf(nz(out.v)) < 0)) out.v = pn; }
    if (/^\d{4}[-.\/]\d{1,2}[-.\/]\d{1,2}/.test(out.date)) { var dd = out.date.match(/^(\d{4})[-.\/](\d{1,2})[-.\/](\d{1,2})/); out.date = dd[1] + "-" + ("0" + dd[2]).slice(-2) + "-" + ("0" + dd[3]).slice(-2); } else out.date = "";
    return out.bom ? out : null;
  }
  /** 읽은 시트를 평가(rec)에 넣음 — 담당자 평가 항목 중 설문 질문이 다른 것(예: 제조사 40)은 답을 참고로만 */
  function vevApply(rec, P, fileName) {
    var b = vevBom(P.bom), n = 0, bad = [];
    rec.bom = P.bom; if (!rec.v && P.v) rec.v = P.v; if (P.date && !rec.date0) rec.date = P.date; if (P.who && !rec.who) rec.who = P.who;
    rec.file = fileName + (P.name ? " · " + P.name : ""); rec.src = P.name || "";
    if (P.opinion && !String(rec.opinion || "").trim()) rec.opinion = P.opinion;
    if (P.note) rec.note = P.note;
    // 평가표 형식 파일(업체별 사본)은 그 시트의 문항으로 채점 — 옛 판 사본은 보기 · 필수 · 질문이 지금 평가표와 다르다
    rec.items = null; rec.old = [];
    if (P.evalForm && Object.keys(P.defs).length) {
      var nz = function (x) { return String(x || "").replace(/\s+/g, ""); }, its = [];
      b.items.forEach(function (it) {
        var d = P.defs[it.no]; if (!d) { its.push(it); return; }
        var t = nz(d.type) === "예/아니오" ? "yn" : "sel", req = nz(d.req) === "필수" ? 1 : 0;
        var same = nz(d.q) === nz(it.q) && t === it.t && req === it.req && (t === "yn" || d.o.every(function (x, i) { return nz(x) === nz(it.o[i]); }));
        if (same) { its.push(it); return; }
        rec.old.push(it.no);
        its.push({ no: it.no, area: it.area, q: d.q, t: t, req: req, o: t === "yn" ? ["예", "", "", "", "아니오"] : d.o, ev: d.ev || it.ev, staff: it.staff ? 1 : 0 });
      });
      if (rec.old.length) { rec.items = its; b = vevB(rec); }
    }
    b.items.forEach(function (it) {
      var x = P.ans[it.no]; if (!x) return;
      var o = rec.a[it.no] || (rec.a[it.no] = {}), na = vevNormAns(it.t, x.raw);
      delete o.ref;
      var fT = x.type ? (x.type.replace(/\s/g, "") === "예/아니오" ? "yn" : "sel") : "";
      if (x.raw !== "" && fT && fT !== it.t && !rec.items) { o.ref = "파일 답: " + x.raw + " — 파일의 질문 「" + (x.q || "?") + "」 이 지금 평가표와 달라 넣지 않음(담당자 확인)"; bad.push(it.no); }
      else if (x.raw !== "" && it.staff && it.sq && !P.evalForm) o.ref = "설문 답: " + x.raw + " — 설문 질문은 「" + it.sq + "」(평가표와 달라 담당자가 판단)";
      else if (na) { o.a = na; o.s = P.evalForm ? "x" : "f"; n++; if (na === "0") o.ref = "원본 값 0 — 보기 번호(1~5)가 아니지만 엑셀 수식처럼 0점으로 셈(확인 필요)"; }
      else if (x.raw !== "") { o.ref = "파일 답 '" + x.raw + "' — " + (it.t === "yn" ? "예/아니오" : "보기 번호 1~5") + " 가 아니라 넣지 않음"; bad.push(it.no); }
      if (x.memo && !o.m) o.m = x.memo;
    });
    return { n: n, bad: bad };
  }
  function vevFile(f) {
    if (!f) return;
    if (!VEV.tpl) { vevTplLoad(function () { vevFile(f); }); return; }
    vevLib(function () {
      f.arrayBuffer().then(function (buf) {
        var wb = new ExcelJS.Workbook();
        return wb.xlsx.load(buf).then(function () {
          var got = [];
          wb.worksheets.forEach(function (ws) { try { var P = vevParseSheet(ws); if (P && P.n) got.push(P); } catch (e) { /* 다음 시트 */ } });
          if (!got.length) { alert("답이 적힌 평가 시트를 찾지 못했습니다.\n설문지(또는 평가표) 양식 그대로인지 확인해 주세요 — 'No' 머리글 줄과 '평가 · 답변' 칸이 있어야 합니다."); return; }
          if (got.length === 1) { vevTake(got[0], f.name); return; }
          vevPick(got, f.name);
        });
      }).catch(function (e) { alert("엑셀을 읽지 못했습니다: " + (e && e.message || e)); });
    });
  }
  function vevNewRec() { return { id: "", v: "", bom: "", date: vevToday(), who: vevMe(), opinion: "", a: {}, file: "" }; }
  function vevTake(P, fname) {
    var R = VEV.cur;
    if (R && R.bom && R.bom !== P.bom && !confirm("지금 평가표는 '" + R.bom + "' 인데 올린 설문지는 '" + P.bom + "' 입니다.\n설문지 평가표로 바꿀까요? (다른 평가표의 답은 지워집니다)")) return;
    if (R && R.bom && R.bom !== P.bom) { R.a = {}; R.items = null; R.old = []; }
    if (!R) { R = vevNewRec(); }
    else {
      var clash = 0; Object.keys(P.ans).forEach(function (no) { var o = R.a[no]; if (o && o.a && o.s !== "f" && o.s !== "x" && P.ans[no].raw !== "") clash++; });
      if (clash && !confirm("이미 직접 고른 답 " + clash + "개를 설문지 값으로 바꿉니다. 계속할까요?")) return;
    }
    var res = vevApply(R, P, fname);
    VEV.cur = R; VEV.dirty = true; VEV.filter = ""; VEV.area = ""; VEV.q = ""; vevDraw();
    var b = vevB(R), left = 0; b.items.forEach(function (it) { var o = R.a[it.no]; if (vevPts(it, o && o.a) === null) left++; });
    toast("설문지 답 " + res.n + "개를 넣었습니다" + (left ? " — 남은 " + left + "개(담당자 평가 포함)를 고르고 [저장]" : " — [저장] 을 누르세요") + (res.bad.length ? " · 형식 안 맞음 No " + res.bad.join(", ") : ""));
  }
  /** 여러 시트에 답이 있을 때(예: 평가표 파일에 업체별 사본) — 하나 열기 또는 여러 개 한꺼번에 저장 */
  function vevPick(got, fname) {
    var old = $("vevpick"); if (old) old.remove();
    var d = document.createElement("div"); d.id = "vevpick"; d.className = "nsov";
    d.innerHTML = '<div class="nsbox vevpickbox"><h3>답이 적힌 시트가 ' + got.length + "개 있습니다</h3><p class=\"nghelp\">하나만 고르면 화면에 열고(확인 뒤 저장), 여러 개를 고르면 각각 새 평가로 바로 저장합니다.</p>" +
      '<table class="vevlist"><thead><tr><th><input type="checkbox" id="vevpick-all"></th><th>시트</th><th>업체</th><th>평가표</th><th>답</th></tr></thead><tbody>' +
      got.map(function (P, i) { return '<tr><td><input type="checkbox" data-vpi="' + i + '"></td><td>' + esc(P.name) + '</td><td><input type="text" data-vpv="' + i + '" value="' + esc(P.v) + '" maxlength="60" placeholder="업체명"></td><td>' + esc(P.bom) + "</td><td>" + P.n + "</td></tr>"; }).join("") +
      '</tbody></table><div class="vevpickbtns"><button type="button" class="btn btn-sm" id="vevpick-x">닫기</button><button type="button" class="btn btn-sm btn-solid" id="vevpick-go">고른 시트 가져오기</button></div></div>';
    document.body.appendChild(d);
    var sel = function () { return [].slice.call(d.querySelectorAll("[data-vpi]:checked")).map(function (x) { var i = +x.dataset.vpi; got[i].v = d.querySelector('[data-vpv="' + i + '"]').value.trim(); return got[i]; }); };
    d.addEventListener("click", function (e) {
      if (e.target.id === "vevpick-x" || e.target === d) { d.remove(); return; }
      if (e.target.id === "vevpick-all") { d.querySelectorAll("[data-vpi]").forEach(function (x) { x.checked = e.target.checked; }); return; }
      if (e.target.id !== "vevpick-go") return;
      var S = sel(); if (!S.length) { toast("시트를 골라 주세요"); return; }
      if (S.length === 1) { d.remove(); VEV.cur = null; vevTake(S[0], fname); return; }
      var noV = S.filter(function (P) { return !P.v; });
      if (noV.length) { if (noV.length === S.length) { toast("업체명이 빈 시트입니다 — 칸에 적어 주세요"); return; } if (!confirm("업체명이 빈 시트 " + noV.length + "개(" + noV.map(function (P) { return P.name; }).join(", ") + ")는 빼고 저장할까요?")) return; S = S.filter(function (P) { return P.v; }); }
      if (!confirm(S.length + "개 시트를 각각 새 평가로 저장합니다. 계속할까요?")) return;
      d.remove(); vevSaveMany(S, fname);
    });
  }
  function vevSaveMany(S, fname) {
    var i = 0, ok = 0, fails = [];
    busy(true);
    var next = function () {
      if (i >= S.length) { busy(false); toast(ok + "개 저장" + (fails.length ? " · 실패 " + fails.join(", ") : "")); vevOpen.at = 0; vevLoad(); return; }
      var P = S[i++], R = vevNewRec(); R.v = P.v; R.date = ""; R.who = ""; vevApply(R, P, fname); R.v = P.v;      // 여러 장 한꺼번에(이전 평가) — 평가일 · 평가자는 시트에 적힌 것만
      gsr().withSuccessHandler(function () { ok++; next(); }).withFailureHandler(function (e) { fails.push(P.name + "(" + (e && e.message || e) + ")"); next(); }).apiVevSave(vevPack(R));
    };
    next();
  }

  /* ----- 저장 ----- */
  function vevPack(R) {
    var c = vevCalc(R), a = {};
    Object.keys(R.a || {}).forEach(function (no) { var o = R.a[no]; if (o && (o.a || o.m || o.ref)) a[no] = { a: o.a || "", m: o.m || "", s: o.s || "", ref: o.ref || "" }; });
    return { id: R.id || "", v: R.v, bom: R.bom, date: R.date, who: R.who, opinion: R.opinion || "", a: a, file: R.file || "", note: R.note || "", base: R.at || "", items: R.items || null, old: R.old || [], src: R.src || "",
      score: c.ans ? vevFmt(c.score) : "", grade: c.grade, verdict: c.verdict, ans: c.ans + " / " + (c.total || 50) };
  }
  function vevSave(asNew) {
    var R = VEV.cur; if (!R || VEV.busy) return;
    if (!String(R.v || "").trim()) { toast("업체명을 적어 주세요"); var iv = $("vev-v"); if (iv) iv.focus(); return; }
    if (!R.bom) { toast("평가표(BOM)를 골라 주세요"); return; }
    var pk = vevPack(R); if (asNew) { pk.id = ""; pk.base = ""; }
    VEV.busy = 1; var sb = $("vev-save"); if (sb) { sb.disabled = true; sb.textContent = "저장 중…"; }
    gsr().withSuccessHandler(function (r) {
      VEV.busy = 0; R.id = r.id; R.by = r.by; R.at = r.at; VEV.dirty = false;
      var c = vevCalc(R), L = VEV.list || (VEV.list = []), row = { id: r.id, v: R.v, bom: R.bom, score: pk.score, grade: c.grade, verdict: c.verdict, ans: pk.ans, date: R.date, who: R.who, by: r.by, at: r.at };
      VEV.list = [row].concat(L.filter(function (x) { return x.id !== r.id; }));
      var rb = JSON.parse(JSON.stringify(pk)); rb.id = r.id; rb.by = r.by; rb.at = r.at; delete rb.base; (VEV.recs || (VEV.recs = {}))[r.id] = rb;
      if (r.at > (VEV.pubTop || "")) VEV.pubTop = r.at;      // 그 뒤 받은 옛 사본이 덮지 않게
      vevDraw(); toast("저장했습니다 — " + R.v + " · " + (c.grade || "등급 없음"));
    }).withFailureHandler(function (e) { VEV.busy = 0; vevDraw(); alert("저장하지 못했습니다: " + (e && e.message || e)); }).apiVevSave(pk);
  }
  function vevOpenRec(id, then) {
    var go = function () {
      var r0 = VEV.recs && VEV.recs[id]; if (!r0) busy(true);
      vevRecGet(id, function (r) {
        busy(false); r.a = r.a || {}; r.date0 = 1;
        if (then) { then(r); return; }
        VEV.dirty = false; VEV.filter = ""; VEV.area = ""; VEV.q = ""; VEV.cur = r; vevDraw(); window.scrollTo(0, 0);
      }, function (e) { busy(false); alert("평가를 열지 못했습니다: " + (e && e.message || e)); });
    };
    if (!VEV.tpl) vevTplLoad(go); else go();
  }
  function vevVLeaveOk() { return !VEV.vk || !VEV.vdirty || confirm("저장하지 않은 업체 종합의견이 있습니다. 버리고 나갈까요?"); }
  function vevLeaveOk() { return !VEV.cur || !VEV.dirty || confirm("저장하지 않은 평가가 있습니다. 버리고 나갈까요?"); }

  /* ----- f686: Supabase 사본 · 업체 종합 ----- */
  /** 서버가 올린 사본(rb_mc_pub 'vev' — 목록 · 평가 내용 · 업체 종합의견) / 브라우저 기억 rb.vevPub */
  function vevPubApply(v, from) {
    if (!v || !Array.isArray(v.list)) return false;
    var old = JSON.stringify([VEV.list, VEV.vend]);
    VEV.list = v.list; VEV.recs = v.recs || {}; VEV.vend = v.vend || {}; VEV.pubTop = v.top || "";
    if (from !== "mem") { try { localStorage.setItem("rb.vevPub", JSON.stringify(v)); } catch (e) { /* 기억 못 해도 됨 */ } }
    return old !== JSON.stringify([VEV.list, VEV.vend]);
  }
  function vevPubMem() { try { var m = JSON.parse(localStorage.getItem("rb.vevPub") || "null"); if (m) vevPubApply(m, "mem"); return !!m; } catch (e) { return false; } }
  function vevSbLoad(done) {
    if (typeof mcSbOk !== "function" || !mcSbOk() || typeof mcPubGet !== "function") { done(false); return; }
    mcPubGet(["vev"]).then(function (M) {
      var x = M.vev; if (!x || !x.v || !Array.isArray(x.v.list)) { done(false); return; }
      if (VEV.pubTop && x.v.top && x.v.top < VEV.pubTop) { done(true); return; }      // 내가 방금 저장한 것보다 옛 사본
      var ch = vevPubApply(x.v); VEV.err = ""; VEV.sbAt = Date.now();
      if (ch && !VEV.cur && !VEV.vdirty) vevDraw();
      done(true);
    }, function () { done(false); });
  }
  /** 평가 내용 — 사본에 같은 판(고친 때)이 있으면 바로, 없으면 서버 */
  function vevRecGet(id, ok, no) {
    var r = VEV.recs && VEV.recs[id], l = (VEV.list || []).filter(function (x) { return x.id === id; })[0];
    if (r && (!l || l.at === r.at)) { var c = JSON.parse(JSON.stringify(r)); c.a = c.a || {}; ok(c); return; }
    gsr().withSuccessHandler(function (x) { x.a = x.a || {}; (VEV.recs || (VEV.recs = {}))[id] = JSON.parse(JSON.stringify(x)); ok(x); })
      .withFailureHandler(function (e) { no(e); }).apiVevGet(id);
  }
  /** 업체의 평가 내용 모두 */
  function vevVendRecs(vk, cb) {
    var L = (VEV.list || []).filter(function (o) { return vevVk(o.v) === vk; }), out = [], i = 0;
    var next = function () {
      if (i >= L.length) { busy(false); cb(out); return; }
      var o = L[i++];
      if (VEV.cur && VEV.cur.id === o.id) { out.push(VEV.cur); next(); return; }
      vevRecGet(o.id, function (r) { out.push(r); next(); }, function (e) { busy(false); alert("'" + o.bom + "' 평가를 읽지 못했습니다: " + (e && e.message || e)); });
    };
    var slow = L.some(function (o) { var r = VEV.recs && VEV.recs[o.id]; return !r || r.at !== o.at; }); if (slow) busy(true);
    if (!VEV.tpl) vevTplLoad(next); else next();
  }
  var VEV_ORD = ["S", "A", "B", "C", "", "미완료", "D", "부적격"];
  function vevAreasNm(x) { return x.label.replace(/^[A-H]\.\s*/, ""); }
  /** 업체 종합의견 초안 — 이 업체 평가표 결과들만으로 */
  function vevVendorDraft(v, recs) {
    if (!recs.length) return "";
    var G = VEV.tpl && VEV.tpl.grades || [], L = [], cs = recs.map(function (r) { return vevCalc(r); });
    var cut = function (s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
    var bn = function (r) { var b = vevBom(r.bom); return b && b.title || vevBomShort(r.bom); };
    var worst = 0; cs.forEach(function (c, k) { if (VEV_ORD.indexOf(c.grade || "") > VEV_ORD.indexOf(cs[worst].grade || "")) worst = k; });
    var ok = [], cond = [], no = [], pend = [];
    recs.forEach(function (r, k) { var g = cs[k].grade; (/^[SAB]$/.test(g) ? ok : g === "C" ? cond : g === "D" || g === "부적격" ? no : pend).push(k); });
    L.push("1. 평가 현황");
    L.push("- " + v + " — 평가표 " + recs.length + "건: " + recs.map(function (r, k) { return bn(r) + " " + (cs[k].grade || "-") + "(" + vevFmt(cs[k].score) + "점)"; }).join(", ") + ".");
    if (recs.length > 1) L.push("- 가장 낮은 결과: " + bn(recs[worst]) + " " + (cs[worst].grade || "-") + (cs[worst].verdict ? " — " + cs[worst].verdict : "") + ".");
    L.push("");
    L.push("2. 평가표별 요약");
    recs.forEach(function (r, k) {
      var c = cs[k], b = vevB(r), rq = [], miss = 0;
      if (b) b.items.forEach(function (it) { var p = vevPts(it, (r.a[it.no] || {}).a); if (p === null) miss++; else if (it.req && p === 0) rq.push("No " + it.no + " " + cut(it.q, 18)); });
      var weak = c.areas.filter(function (x) { return x.low; }).map(vevAreasNm);
      L.push("- " + bn(r) + ": 총점 " + vevFmt(c.score) + "점 · " + (c.grade || "-") + (c.verdict ? "(" + c.verdict + ")" : "") + (miss ? " · 미응답 " + miss + "문항" : "") + ".");
      if (rq.length) L.push("  · 필수 미충족: " + rq.join(" / "));
      if (weak.length) L.push("  · 개선요청 영역: " + weak.join(", "));
      var op = String(r.opinion || "").split("\n").map(function (s) { return s.replace(/^\s*(\d+[.)]|[-·•※])\s*/, "").trim(); }).filter(function (s) { return s && !/^(종합 평가|필수 항목|영역별 분석|주요 감점|의견 및 후속|실행판이 평가 결과만으로)/.test(s); })[0];
      if (op) L.push("  · 구매팀 의견: " + cut(op, 70));
    });
    L.push("");
    // 영역 — 평가표를 합친 득점률(같은 영역이면 더함)
    var A = {}; VEV_AREAS.forEach(function (x) { A[x[0]] = { label: x[1], got: 0, max: 0, lowN: 0 }; });
    cs.forEach(function (c) { c.areas.forEach(function (x) { if (!x.max) return; A[x.k].got += x.got; A[x.k].max += x.max; if (x.low) A[x.k].lowN++; }); });
    var AL = VEV_AREAS.map(function (x) { var o = A[x[0]]; o.rate = o.max ? o.got / o.max : 0; return o; }).filter(function (o) { return o.max; });
    L.push("3. 공통 강점 · 약점(평가표 합산 득점률)");
    var st = AL.filter(function (o) { return o.rate >= 0.8; }), wk = AL.filter(function (o) { return o.rate < 0.5 || o.lowN >= 2; });
    var nm = function (o) { return o.label.replace(/^[A-H]\.\s*/, "") + " " + Math.round(o.rate * 100) + "%"; };
    L.push(st.length ? "- 강점: " + st.map(nm).join(", ") + "." : "- 80% 이상인 영역 없음.");
    if (wk.length) L.push("- 약점: " + wk.map(function (o) { return nm(o) + (o.lowN >= 2 ? "(평가표 " + o.lowN + "건에서 개선요청)" : ""); }).join(", ") + ".");
    // 여러 평가표에서 같은 질문이 낮은 점수
    if (recs.length > 1) {
      var Q = {};
      recs.forEach(function (r) { var b = vevB(r); if (b) b.items.forEach(function (it) { var p = vevPts(it, (r.a[it.no] || {}).a); if (p !== null && p <= 1) { var q = String(it.q).replace(/\s+/g, ""); (Q[q] = Q[q] || { q: it.q, n: 0 }).n++; } }); });
      var rep = Object.keys(Q).map(function (k) { return Q[k]; }).filter(function (x) { return x.n >= 2; });
      if (rep.length) L.push("- 평가표마다 반복된 감점: " + rep.slice(0, 6).map(function (x) { return cut(x.q, 24); }).join(", ") + (rep.length > 6 ? " 외 " + (rep.length - 6) + "건" : "") + ".");
    }
    L.push("");
    L.push("4. 거래 범위 권고");
    var list = function (ks) { return ks.map(function (k) { return bn(recs[k]); }).join(", "); };
    if (ok.length) L.push("- 거래 가능: " + list(ok) + ".");
    if (cond.length) L.push("- 조건부(개선계획서 · 6개월 안 재평가 · 단독 소싱 금지): " + list(cond) + ".");
    if (no.length) L.push("- 선정 불가 · 보류: " + list(no) + ".");
    if (pend.length) L.push("- 평가 미완료(확정 필요): " + list(pend) + ".");
    var gt = (G.filter(function (x) { return x.g === cs[worst].grade; })[0] || {}).txt;
    if (recs.length === 1 && gt) L.push("- " + cs[worst].grade + " 등급: " + gt + ".");
    L.push("");
    L.push("5. 후속 조치");
    if (no.some(function (k) { return cs[k].reqMiss; }) || pend.some(function (k) { return cs[k].reqMiss; })) L.push("- 필수 항목 미충족 사항 개선 · 증빙 확인 전까지 해당 품목 거래 보류.");
    if (pend.length) L.push("- 미응답 문항 회신 · 담당자 평가 입력 뒤 등급 확정.");
    if (cond.length || wk.length) L.push("- 약점 영역(" + (wk.length ? wk.map(function (o) { return o.label.replace(/^[A-H]\.\s*/, ""); }).join(", ") : "조건부 품목") + ") 개선계획서 제출 요청.");
    if (ok.length && (no.length || cond.length)) L.push("- 거래 가능한 품목부터 시작하고, 나머지 품목은 개선 확인 뒤 재평가.");
    L.push("");
    L.push("※ 실행판이 이 업체 평가 결과만으로 만든 초안입니다 — 현장 실사 · 샘플 · 견적 비교 등을 더해 고쳐 주세요.");
    return L.join("\n");
  }
  /** 업체 종합 화면 */
  function vevVendOpen(vk) {
    vevVendRecs(vk, function (recs) {
      VEV.vk = vk; VEV.vrecs = recs; VEV.vdirty = false; VEV.cur = null;
      var V = VEV.vend && VEV.vend[vk]; VEV.vop = V ? V.op : ""; VEV.vbase = V ? V.at : "";
      vevDraw(); window.scrollTo(0, 0);
    });
  }
  function vevDrawVendor(box) {
    var ro = vevRo(), vk = VEV.vk, recs = VEV.vrecs || [], v = recs[0] ? recs[0].v : (VEV.vend && VEV.vend[vk] || {}).v || vk, V = VEV.vend && VEV.vend[vk];
    var cs = recs.map(function (r) { return vevCalc(r); });
    var rows = recs.map(function (r, k) {
      var c = cs[k], b = vevB(r), miss = 0; if (b) b.items.forEach(function (it) { if (vevPts(it, (r.a[it.no] || {}).a) === null) miss++; });
      return "<tr><td><b>" + esc(r.bom) + '</b></td><td class="num">' + vevFmt(c.score) + '</td><td><span class="vevg ' + vevGc(c.grade) + '">' + esc(c.grade || "-") + '</span></td><td class="vevverd">' + esc(c.verdict) + "</td><td>" + c.ans + "/" + c.total + (miss ? "" : "") + '</td><td class="' + (c.reqMiss ? "vevbad" : "") + '">' + c.reqMiss + "</td><td>" + esc(c.areas.filter(function (x) { return x.low; }).map(function (x) { return x.k; }).join(" · ")) + "</td><td>" + esc(r.date || "") + "</td><td>" + esc(r.who || "") + '</td><td class="vevbtns"><button type="button" class="btn btn-sm" data-vevsib="' + esc(r.id) + '">열기</button></td></tr>';
    }).join("");
    var mx = '<table class="vevareas vevmx"><tr><th>영역</th>' + recs.map(function (r) { return "<th>" + esc(vevBomShort(r.bom)) + "</th>"; }).join("") + (recs.length > 1 ? "<th>합산</th>" : "") + "</tr>" +
      VEV_AREAS.map(function (a, i) {
        var got = 0, max = 0;
        var tds = cs.map(function (c) { var x = c.areas[i]; if (!x.max) return "<td>-</td>"; got += x.got; max += x.max; return '<td class="' + (x.low ? "vevlow" : x.rate >= 0.8 ? "vevhi" : "") + '">' + Math.round(x.rate * 100) + "%</td>"; }).join("");
        var rt = max ? got / max : 0;
        return '<tr><th class="vevmxa">' + esc(a[1]) + "</th>" + tds + (recs.length > 1 ? '<td class="' + (max && rt < 0.5 ? "vevlow" : rt >= 0.8 ? "vevhi" : "") + '"><b>' + (max ? Math.round(rt * 100) + "%" : "-") + "</b></td>" : "") + "</tr>";
      }).join("") + "</table>";
    box.innerHTML = '<div class="phead"><div class="phtx"><h1>협력사 종합 — ' + esc(v) + '</h1><p>이 업체의 평가표 ' + recs.length + "건을 묶어 봅니다 · 종합의견은 업체마다 하나(숨김 탭 '_실행판_협력사종합')" + (V ? " · 마지막 저장 " + esc(V.by || "") + " " + esc(String(V.at || "").slice(0, 16)) : "") + "</p></div></div>" +
      '<div class="svbar vevbar"><button type="button" class="btn btn-sm" id="vev-back">← 목록</button>' + (ro ? "" : '<button type="button" class="btn btn-sm btn-solid" id="vev-vsave">' + (VEV.vdirty ? "종합의견 저장 *" : "종합의견 저장") + '</button><button type="button" class="btn btn-sm" data-vevvadd="' + esc(vk) + '">+ 평가표</button>') +
      '<button type="button" class="btn btn-sm" data-vevvxl="' + esc(vk) + '">업체 엑셀</button><span style="flex:1"></span></div>' +
      '<div class="vevwrap"><table class="vevlist"><thead><tr><th>평가표(BOM)</th><th>총점</th><th>등급</th><th>판정</th><th>응답</th><th>필수 미충족</th><th>개선요청 영역</th><th>평가일</th><th>평가자</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<div class="vevop"><b>영역별 득점률</b>' + mx + "</div>" +
      '<div class="vevop"><div class="vevoph"><b>업체 종합의견</b>' + (ro ? "" : '<button type="button" class="btn btn-sm" id="vev-vdraft" title="이 업체 평가표들의 결과(등급 · 필수 · 영역 · 반복 감점 · 평가표별 의견)만으로 초안">종합의견 초안 만들기</button>') + "</div>" +
      (ro ? '<div class="vevpre">' + esc(VEV.vop || "") + "</div>" : '<textarea id="vev-vop" rows="' + Math.min(26, Math.max(5, String(VEV.vop || "").split("\n").length + 1)) + '" placeholder="여러 평가표를 묶은 업체 종합 의견 — [종합의견 초안 만들기] 로 먼저 받아 고쳐 써도 됩니다">' + esc(VEV.vop || "") + "</textarea>") + "</div>";
  }
  function vevVendSave() {
    if (VEV.busy) return; var vk = VEV.vk, recs = VEV.vrecs || [], v = recs[0] ? recs[0].v : (VEV.vend[vk] || {}).v;
    VEV.busy = 1; var sb = $("vev-vsave"); if (sb) { sb.disabled = true; sb.textContent = "저장 중…"; }
    gsr().withSuccessHandler(function (r) {
      VEV.busy = 0; VEV.vdirty = false; VEV.vbase = r.at; (VEV.vend || (VEV.vend = {}))[vk] = { v: v, op: VEV.vop, by: r.by, at: r.at };
      if (r.at > (VEV.pubTop || "")) VEV.pubTop = r.at;
      vevDraw(); toast("업체 종합의견을 저장했습니다");
    }).withFailureHandler(function (e) { VEV.busy = 0; vevDraw(); alert("저장하지 못했습니다: " + (e && e.message || e)); }).apiVevVendorSave({ vk: vk, v: v, op: VEV.vop, base: VEV.vbase });
  }

  /* ----- 엑셀 ----- */
  function vevXlsx(R) {
    vevLib(function () {
      var wb = new ExcelJS.Workbook(), nm = vevSheetAdd(wb, R); if (nm) vevDl(wb, nm);
    });
  }
  /** 평가 하나를 엑셀 시트 하나로(평가표와 같은 모양) — 파일 이름을 돌려줌 · 업체 묶음 엑셀에서도 씀 */
  function vevSheetAdd(wb, R, sheetName) {
      var b = vevB(R); if (!b) { toast("평가표를 찾지 못했습니다"); return ""; }
      var c = vevCalc(R), ws = wb.addWorksheet(String(sheetName || b.k).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31));
      var W = { A: 5, B: 16, C: 44, D: 9, E: 6, F: 17, G: 17.7, H: 17, I: 13, J: 13, K: 16, L: 9, M: 8, N: 34, O: 9 };
      Object.keys(W).forEach(function (k) { ws.getColumn(k).width = W[k]; });
      var thin = { style: "thin", color: { argb: "FFBFBFBF" } }, box = { top: thin, left: thin, bottom: thin, right: thin };
      var fill = function (argb) { return { type: "pattern", pattern: "solid", fgColor: { argb: argb } }; };
      var put = function (ref, v, st) { var cl = ws.getCell(ref); cl.value = v; if (st) Object.keys(st).forEach(function (k) { cl[k] = st[k]; }); return cl; };
      var wrap = { vertical: "middle", wrapText: true };
      ws.mergeCells("A1:N1"); put("A1", b.title ? "협력사 평가표 │ " + b.title : b.k, { font: { bold: true, size: 15 } }); ws.getRow(1).height = 26;
      ws.mergeCells("A2:N2"); put("A2", b.desc || "", { font: { size: 9, color: { argb: "FF666666" } }, alignment: wrap }); ws.getRow(2).height = 30;
      ws.mergeCells("A3:B3"); put("A3", "업체명", { font: { bold: true } }); put("C3", R.v || "", { font: { bold: true, size: 12 } });
      ws.mergeCells("D3:E3"); put("D3", "평가일", { font: { bold: true } }); put("F3", R.date || "");
      put("G3", "평가자", { font: { bold: true } }); put("H3", R.who || ""); put("I3", "검토/승인", { font: { bold: true } });
      ws.mergeCells("A4:C4"); put("A4", "영역별 배점 / 문항 수", { font: { bold: true }, fill: fill("FFD9E1F2") }); put("D4", "문항", { font: { bold: true }, fill: fill("FFD9E1F2") }); put("E4", "배점", { font: { bold: true }, fill: fill("FFD9E1F2") });
      ws.mergeCells("F4:G4"); put("F4", "영역  ·  문항 / 배점", { font: { bold: true }, fill: fill("FFD9E1F2") });
      ws.mergeCells("H4:K4"); put("H4", "평가 결과 요약", { font: { bold: true }, fill: fill("FFD9E1F2") }); ws.mergeCells("L4:N4"); put("L4", "평가 결과", { font: { bold: true }, fill: fill("FFD9E1F2") });
      c.areas.forEach(function (x, i) {
        if (i < 4) { var r = 5 + i; ws.mergeCells("A" + r + ":C" + r); put("A" + r, x.label); put("D" + r, x.n); put("E" + r, x.max); }
        else { var r2 = 5 + i - 4; put("F" + r2, x.label, { alignment: wrap }); put("G" + r2, x.n + "문항 / " + x.max + "점"); }
      });
      var last = 13 + b.items.length, L = "L14:L" + last, M = "M14:M" + last;
      var sumR = [["업체명", R.v || ""], ["총점 (100점)", { formula: 'IF(COUNTA(' + L + ')=0,"",SUM(' + M + '))', result: c.ans ? c.score : "" }], ["응답 문항 수", { formula: 'COUNTA(' + L + ')&" / ' + b.items.length + '"', result: c.ans + " / " + b.items.length }],
        ["필수항목 미충족", { formula: 'SUMPRODUCT(($E$14:$E$' + last + '="필수")*(' + L + '<>"")*(' + M + '=0))', result: c.reqMiss }], ["등급", c.grade], ["판정", c.verdict]];
      sumR.forEach(function (x, i) { var r = 5 + i; ws.mergeCells("H" + r + ":K" + r); put("H" + r, x[0], { font: { bold: true } }); ws.mergeCells("L" + r + ":N" + r); put("L" + r, x[1], { font: { bold: true, color: { argb: i === 4 && /부적격|D/.test(c.grade) ? "FFC00000" : "FF000000" } }, alignment: wrap }); });
      ws.getRow(10).height = 30;
      ws.mergeCells("A9:G9"); put("A9", "※ 영역별 업체 득점은 문항표 하단 '영역별 득점' 표 참조 · 노란 칸 = 담당자 평가 항목(설문지에 없음)", { font: { size: 9, color: { argb: "FF666666" } } });
      var H = ["No", "영역", "평가 항목 (질문)", "유형", "필수", "① 2점", "② 1.5점", "③ 1점", "④ 0.5점", "⑤ 0점", "확인 증빙", "평가", "", "평가 근거 · 메모 (받은 자료, 확인 내용)", "입력"];
      H.forEach(function (h, i) { var cl = ws.getRow(12).getCell(i + 1); cl.value = h; cl.font = { bold: true, color: { argb: "FFFFFFFF" } }; cl.fill = fill("FF305496"); cl.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; cl.border = box; });
      ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "N", "O"].forEach(function (k) { ws.mergeCells(k + "12:" + k + "13"); });
      ws.mergeCells("L12:M12");
      [["L13", "답변"], ["M13", "점수"]].forEach(function (x) { var cl = ws.getCell(x[0]); cl.value = x[1]; cl.font = { bold: true, color: { argb: "FFFFFFFF" } }; cl.fill = fill("FF305496"); cl.alignment = { horizontal: "center" }; cl.border = box; });
      b.items.forEach(function (it, i) {
        var r = 14 + i, o = R.a[it.no] || {}, p = vevPts(it, o.a), row = ws.getRow(r);
        var ans = o.a ? (it.t === "yn" ? o.a : +o.a) : null;
        var vals = [it.no, it.area, it.q, it.t === "yn" ? "예/아니오" : "선택형", it.req ? "필수" : null].concat(it.t === "yn" ? ["예 → 2점", null, null, null, "아니오 → 0점"] : it.o).concat([it.ev || null, ans]);
        vals.forEach(function (v, j) { var cl = row.getCell(j + 1); cl.value = v; cl.alignment = { vertical: "middle", wrapText: j === 2 || (j >= 5 && j <= 10), horizontal: j === 0 || j === 3 || j === 4 || j === 11 ? "center" : undefined }; cl.border = box; cl.font = { size: 9.5 }; });
        var pc = row.getCell(13); pc.value = { formula: 'IF(L' + r + '="","",IF($D' + r + '="예/아니오",IF(L' + r + '="예",2,0),IFERROR(CHOOSE(VALUE(L' + r + '),2,1.5,1,0.5,0),0)))', result: p === null ? "" : p }; pc.border = box; pc.alignment = { horizontal: "center", vertical: "middle" };
        if (it.req && p === 0) pc.font = { bold: true, color: { argb: "FFC00000" } };
        var mm = row.getCell(14); mm.value = [o.m || "", o.ref ? "[참고] " + o.ref : ""].filter(Boolean).join("\n") || null; mm.alignment = wrap; mm.border = box; mm.font = { size: 9 };
        var src = row.getCell(15); src.value = it.staff ? "담당자" : o.s === "f" ? "설문지" : o.s === "x" ? "평가표" : o.a ? "직접" : null; src.border = box; src.alignment = { horizontal: "center", vertical: "middle" }; src.font = { size: 9 };
        row.getCell(12).fill = fill(it.staff ? "FFFFE699" : "FFFFF2CC");
        if (it.staff) row.getCell(3).fill = fill("FFFFF2CC");
        if (p !== null) { var hit = it.t === "yn" ? (o.a === "예" ? 6 : 10) : 5 + (+o.a); row.getCell(hit).fill = fill("FFE2EFDA"); row.getCell(hit).font = { size: 9.5, bold: true }; }
      });
      var r0 = last + 2;
      ws.mergeCells("A" + r0 + ":B" + r0); put("A" + r0, "구매팀 평가의견", { font: { bold: true }, alignment: wrap });
      ws.mergeCells("C" + r0 + ":N" + r0); put("C" + r0, R.opinion || "", { alignment: wrap, border: box }); ws.getRow(r0).height = Math.max(36, 15 * (String(R.opinion || "").split("\n").length + 1));
      if (R.note) { r0 += 1; ws.mergeCells("A" + r0 + ":B" + r0); put("A" + r0, "표 옆 메모", { font: { bold: true }, alignment: wrap }); ws.mergeCells("C" + r0 + ":N" + r0); put("C" + r0, R.note, { alignment: wrap, border: box, font: { size: 9 } }); ws.getRow(r0).height = Math.max(30, 13 * (String(R.note).split("\n").length + 1)); }
      var r1 = r0 + 2;
      ws.mergeCells("A" + r1 + ":E" + r1); put("A" + r1, "영역별 득점", { font: { bold: true }, fill: fill("FFD9E1F2"), border: box }); put("F" + r1, "배점", { font: { bold: true }, fill: fill("FFD9E1F2"), border: box }); put("G" + r1, "득점률", { font: { bold: true }, fill: fill("FFD9E1F2"), border: box });
      ws.mergeCells("H" + r1 + ":I" + r1); put("H" + r1, "득점", { font: { bold: true }, fill: fill("FFD9E1F2"), border: box });
      c.areas.forEach(function (x, i) {
        var r = r1 + 1 + i; ws.mergeCells("A" + r + ":E" + r); put("A" + r, x.label, { border: box }); put("F" + r, x.max, { border: box });
        put("G" + r, c.ans ? Math.round(x.rate * 100) + "%" + (x.low ? " · 개선요청" : "") : "50% 미만 시 개선요청", { border: box, font: x.low ? { bold: true, color: { argb: "FFC00000" } } : {} });
        ws.mergeCells("H" + r + ":I" + r); put("H" + r, { formula: 'IF(COUNTA(' + L + ')=0,"",SUMIF($B$14:$B$' + last + ',"' + x.k + '.*",' + M + '))', result: c.ans ? x.got : "" }, { border: box });
      });
      var rt = r1 + 1 + c.areas.length; ws.mergeCells("A" + rt + ":E" + rt); put("A" + rt, "합계", { font: { bold: true }, border: box }); put("F" + rt, b.items.length * 2, { border: box, font: { bold: true } });
      ws.mergeCells("H" + rt + ":I" + rt); put("H" + rt, { formula: 'IF(COUNTA(' + L + ')=0,"",SUM(H' + (r1 + 1) + ':H' + (rt - 1) + '))', result: c.ans ? c.score : "" }, { border: box, font: { bold: true } });
      ws.views = [{ state: "frozen", ySplit: 13 }];
      ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
      var nm = "협력사평가_" + String(R.v || "업체").replace(/[\\\/:*?"<>|\s]+/g, "") + "_" + String(b.k).replace(/^\d+\./, "").replace(/[\\\/:*?"<>|\s,()·]+/g, "") + "_" + String(R.date || vevToday()).replace(/-/g, "") + ".xlsx";
      return nm;
  }
  function vevDl(wb, name) {
    wb.xlsx.writeBuffer().then(function (buf) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 800);
    }, function (e) { toast("엑셀 만들기 실패: " + e.message); });
  }
  function vevListXlsx() {
    vevLib(function () {
      var wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("협력사 평가 목록");
      ws.columns = [{ header: "평가ID", key: "id", width: 18 }, { header: "업체", key: "v", width: 20 }, { header: "평가표(BOM)", key: "bom", width: 20 }, { header: "총점", key: "score", width: 8 }, { header: "등급", key: "grade", width: 8 }, { header: "판정", key: "verdict", width: 46 }, { header: "응답", key: "ans", width: 10 }, { header: "평가일", key: "date", width: 12 }, { header: "평가자", key: "who", width: 10 }, { header: "고친 사람", key: "by", width: 10 }, { header: "고친 때", key: "at", width: 18 }];
      (VEV.list || []).forEach(function (o) { var x = {}; Object.keys(o).forEach(function (k) { x[k] = o[k]; }); if (x.score !== "" && !isNaN(+x.score)) x.score = +x.score; ws.addRow(x); });
      ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }]; ws.autoFilter = { from: "A1", to: "K1" };
      vevDl(wb, "협력사평가_목록_" + vevToday().replace(/-/g, "") + ".xlsx");
    });
  }

  /* ----- 이벤트 ----- */
  (function () {
    var box = $("view-vev"); if (!box) return;
    box.addEventListener("click", function (e) {
      var t0 = e.target, id, t = (t0.closest && t0.closest("[data-vvo],[data-vevopen],[data-vevxl],[data-vevdel],[data-vevvxl],[data-vevvadd],[data-vevsib],[data-vevar],[data-vevf],button")) || t0;
      if ((id = t.dataset.vvo) && VEV.cur && !vevRo()) { var ix = id.indexOf("|"); vevSetAns(id.slice(0, ix), id.slice(ix + 1)); return; }
      if (t.dataset.vevar !== undefined && VEV.cur) { VEV.area = VEV.area === t.dataset.vevar && t.tagName === "TD" ? "" : t.dataset.vevar; vevFilt(); return; }
      if (t.id === "vev-draft") {
        var R0 = VEV.cur, dr = vevDraft(R0); if (!dr) { toast("답한 문항이 없어 초안을 만들 수 없습니다"); return; }
        var cur0 = String(R0.opinion || "").trim();
        if (cur0 && !confirm("이미 적힌 평가의견이 있습니다.\n[확인] 초안으로 바꾸기\n[취소] 그대로 두고 아래에 덧붙이기")) R0.opinion = cur0 + "\n\n" + dr; else R0.opinion = dr;
        var ta = $("vev-op"); if (ta) { ta.value = R0.opinion; ta.rows = Math.min(22, R0.opinion.split("\n").length + 1); ta.focus(); ta.scrollIntoView({ block: "center" }); }
        vevTouch(); toast("평가의견 초안을 넣었습니다 — 고친 뒤 저장해 주세요"); return;
      }
      if ((id = t.dataset.vevvxl)) { vevVendorXlsx(id); return; }
      if ((id = t.dataset.vevvop)) { if (!vevLeaveOk() || !vevVLeaveOk()) return; VEV.dirty = false; VEV.cur = null; vevVendOpen(id); return; }
      if (t.id === "vev-vsave") { vevVendSave(); return; }
      if (t.id === "vev-vdraft") {
        var dv = vevVendorDraft((VEV.vrecs[0] || {}).v || "", VEV.vrecs || []); if (!dv) { toast("평가가 없습니다"); return; }
        var c1 = String(VEV.vop || "").trim();
        if (c1 && !confirm("이미 적힌 종합의견이 있습니다.\n[확인] 초안으로 바꾸기\n[취소] 그대로 두고 아래에 덧붙이기")) VEV.vop = c1 + "\n\n" + dv; else VEV.vop = dv;
        VEV.vdirty = true; vevDraw(); var tv = $("vev-vop"); if (tv) { tv.focus(); tv.scrollIntoView({ block: "center" }); }
        toast("종합의견 초안을 넣었습니다 — 고친 뒤 [종합의견 저장]"); return;
      }
      if ((id = t.dataset.vevvadd)) {
        if (!vevLeaveOk() || !vevVLeaveOk()) return; VEV.vdirty = false;
        var src = VEV.cur && vevVk(VEV.cur.v) === id ? VEV.cur : (VEV.list || []).filter(function (o) { return vevVk(o.v) === id; })[0];
        var nr = vevNewRec(); nr.v = src ? src.v : ""; VEV.cur = nr; VEV.dirty = false; VEV.filter = ""; VEV.area = ""; VEV.q = "";
        if (!VEV.tpl) vevTplLoad(); else vevDraw(); window.scrollTo(0, 0); toast("같은 업체의 다른 평가표를 고르세요 (또는 그 평가표 설문지 올리기)"); return;
      }
      if ((id = t.dataset.vevsib)) { if (!vevLeaveOk() || !vevVLeaveOk()) return; VEV.vdirty = false; vevOpenRec(id); return; }
      if (t.id === "vev-new") { VEV.vk = null; VEV.cur = vevNewRec(); VEV.dirty = false; VEV.filter = ""; VEV.area = ""; VEV.q = ""; if (!VEV.tpl) vevTplLoad(); else vevDraw(); return; }
      if (t.id === "vev-reload") { vevOpen.at = 0; vevOpen(); return; }
      if (t.id === "vev-listxl") { vevListXlsx(); return; }
      if (t.id === "vev-back") {
        if (VEV.cur) { if (!vevLeaveOk()) return; VEV.cur = null; VEV.dirty = false; if (VEV.vk) { vevVendOpen(VEV.vk); return; } vevDraw(); return; }      // 업체 종합에서 연 평가면 업체 종합으로
        if (!vevVLeaveOk()) return; VEV.vk = null; VEV.vdirty = false; vevDraw(); return;
      }
      if (t.id === "vev-save") { vevSave(false); return; }
      if (t.id === "vev-saveas") { if (confirm("지금 내용을 새 평가로 하나 더 저장할까요? (원래 평가는 그대로)")) vevSave(true); return; }
      if (t.id === "vev-xl") { vevXlsx(VEV.cur); return; }
      if (t.dataset.vevf !== undefined) { VEV.filter = t.dataset.vevf; vevFilt(); return; }
      if ((id = t.dataset.vevopen)) { VEV.vk = null; vevOpenRec(id); return; }
      if ((id = t.dataset.vevxl)) { vevOpenRec(id, function (r) { vevXlsx(r); }); return; }
      if ((id = t.dataset.vevdel)) {
        var o = (VEV.list || []).filter(function (x) { return x.id === id; })[0];
        if (!confirm("'" + (o ? o.v + " · " + o.bom : id) + "' 평가를 지울까요? 되돌릴 수 없습니다.")) return;
        gsr().withSuccessHandler(function () { VEV.list = (VEV.list || []).filter(function (x) { return x.id !== id; }); if (VEV.recs) delete VEV.recs[id]; vevOpen.srv = 0; vevDraw(); toast("지웠습니다"); })
          .withFailureHandler(function (er) { alert("지우지 못했습니다: " + (er && er.message || er)); }).apiVevDel(id);
        return;
      }
      var tr = t0.closest && t0.closest("tr[data-vevid]");
      if (tr && !t.closest("button") && !VEV.cur && !VEV.vk) vevOpenRec(tr.dataset.vevid);
    });
    box.addEventListener("change", function (e) {
      var t = e.target, R = VEV.cur;
      if (t.id === "vev-file") { var f = t.files && t.files[0]; t.value = ""; if (f) vevFile(f); return; }
      if (!R) return;
      if (t.id === "vev-bom") {
        if (R.bom && Object.keys(R.a).length && !confirm("평가표를 바꾸면 입력한 답이 지워집니다. 바꿀까요?")) { t.value = R.bom; return; }
        R.bom = t.value; R.a = {}; R.items = null; R.old = []; VEV.dirty = true; vevDraw(); return;
      }
      if (t.id === "vev-date") { R.date = t.value; vevTouch(); }
    });
    box.addEventListener("input", function (e) {
      var t = e.target, R = VEV.cur;
      if (t.id === "vev-lq") { VEV.lq = t.value; vevListFilt(); return; }
      if (t.id === "vev-vop") { VEV.vop = t.value; if (!VEV.vdirty) { VEV.vdirty = true; var vs = $("vev-vsave"); if (vs) vs.textContent = "종합의견 저장 *"; } return; }
      if (!R) return;
      if (t.id === "vev-q") { VEV.q = t.value; vevFilt(); return; }
      if (t.dataset.vvm) { var o = R.a[t.dataset.vvm] || (R.a[t.dataset.vvm] = {}); o.m = t.value; vevGrow(t); vevTouch(); return; }
      if (t.id === "vev-v") { R.v = t.value; vevTouch(); return; }
      if (t.id === "vev-who") { R.who = t.value; vevTouch(); return; }
      if (t.id === "vev-op") { R.opinion = t.value; vevTouch(); return; }
      if (t.id === "vev-note") { R.note = t.value; vevTouch(); }
    });
    window.addEventListener("beforeunload", function (e) { if ((VEV.cur && VEV.dirty) || (VEV.vk && VEV.vdirty)) { e.preventDefault(); e.returnValue = ""; } });
  })();
