  /* ---------- f683 협력사 진입평가 (2026-12-09 담당자) ----------
     서버 VendorEval.js(apiVevList · apiVevTpl · apiVevGet · apiVevSave · apiVevDel) · 숨김 탭 '_실행판_협력사평가'.
     업체에 보낸 설문지(엑셀)를 올리면 같은 No 의 '평가' 칸 답을 채우고, 설문에 없는 담당자 평가 항목(29 비딩 단가 · 36 납기 확답 · 42 회신 속도 등)은 화면에서 고른다.
     점수 = 선택형 ①2 ②1.5 ③1 ④0.5 ⑤0 · 예 2 / 아니오 0 · 50문항 100점 · 50개 다 답해야 등급(아니면 미완료) · 필수 0점이면 부적격 · 영역 득점률 50% 미만 = 개선요청. */
  var VEV = { list: null, tpl: null, cur: null, dirty: false, filter: "", err: "", busy: 0 };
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
      vevLoad.on = 0; VEV.list = r && r.list || []; VEV.err = "";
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
    if (VEV.list === null) { try { VEV.list = JSON.parse(localStorage.getItem("rb.vevList") || "null"); } catch (e) { VEV.list = null; } }
    vevDraw();
    if (!vevOpen.at || Date.now() - vevOpen.at > 20000) { vevOpen.at = Date.now(); vevLoad(); }
  }
  function vevRo() { return DATA && DATA.canEdit === false; }

  /* ----- 그리기 ----- */
  function vevDraw() {
    var box = $("view-vev"); if (!box || box.hidden) return;
    if (VEV.cur) { vevDrawEdit(box); return; }
    var ro = vevRo(), L = VEV.list;
    var rows = (L || []).map(function (o) {
      var gc = /^[SAB]$/.test(o.grade) ? "vevg-ok" : o.grade === "C" ? "vevg-c" : o.grade ? "vevg-no" : "";
      return '<tr data-vevid="' + esc(o.id) + '"><td><b>' + esc(o.v) + "</b></td><td>" + esc(o.bom) + '</td><td class="num">' + esc(o.score) + '</td><td><span class="vevg ' + gc + '">' + esc(o.grade || "-") + '</span></td><td class="vevverd">' + esc(o.verdict) + "</td><td>" + esc(o.ans) + "</td><td>" + esc(o.date) + "</td><td>" + esc(o.who) + '</td><td class="vevat">' + esc(o.by) + " " + esc(String(o.at || "").slice(0, 16)) + "</td>" +
        '<td class="vevbtns"><button type="button" class="btn btn-sm" data-vevopen="' + esc(o.id) + '">열기</button><button type="button" class="btn btn-sm" data-vevxl="' + esc(o.id) + '">엑셀</button>' + (ro ? "" : '<button type="button" class="btn btn-sm btn-quiet" data-vevdel="' + esc(o.id) + '" title="이 평가 지우기">✕</button>') + "</td></tr>";
    }).join("");
    box.innerHTML = '<div class="phead"><div class="phtx"><h1>협력사 진입평가</h1><p>업체에서 받은 설문지(엑셀)를 올리면 답이 채워지고, 담당자 평가 항목(설문에 없는 비딩 단가 · 납기 확답 · 회신 속도 등)은 직접 고릅니다 — BOM별 평가표 12종 · 50문항 100점 · 등급 S/A/B/C/D · 실행판 시트 숨김 탭에 저장 · 엑셀로 받기</p></div></div>' +
      '<div class="svbar vevbar">' + (ro ? "" : '<button type="button" class="btn btn-sm btn-solid" id="vev-new">+ 새 평가</button><label class="btn btn-sm vevup">설문지 올리기<input type="file" id="vev-file" accept=".xlsx,.xlsm" hidden></label>') +
      '<span style="flex:1"></span><button type="button" class="btn btn-sm" id="vev-listxl"' + (L && L.length ? "" : " disabled") + '>목록 엑셀</button><button type="button" class="btn btn-sm" id="vev-reload">새로고침</button></div>' +
      (VEV.err ? '<p class="vacerr">' + esc(VEV.err) + "</p>" : "") +
      (L === null ? '<p class="nghelp">불러오는 중…</p>' : !L.length ? '<p class="nghelp">저장된 평가가 없습니다 — [설문지 올리기] 로 업체가 보낸 설문지를 올리거나 [+ 새 평가] 로 시작하세요.</p>' :
        '<div class="vevwrap"><table class="vevlist"><thead><tr><th>업체</th><th>평가표(BOM)</th><th>총점</th><th>등급</th><th>판정</th><th>응답</th><th>평가일</th><th>평가자</th><th>마지막 고침</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>");
  }
  function vevAnsCtl(it, o, ro) {
    var a = o && o.a || "";
    if (ro) return esc(a ? (it.t === "yn" ? a : String(a) === "0" ? "0 (0점)" : VEV_NUM[a - 1] + " " + (it.o[a - 1] || "")) : "");
    var opts = '<option value="">— 고르기 —</option>';
    if (it.t === "yn") opts += '<option value="예"' + (a === "예" ? " selected" : "") + ">예 (2점)</option>" + '<option value="아니오"' + (a === "아니오" ? " selected" : "") + ">아니오 (0점)</option>";
    else { if (String(a) === "0") opts += '<option value="0" selected>0 (원본 값 · 0점)</option>'; } if (it.t !== "yn") it.o.forEach(function (t, i) { var v = String(i + 1); opts += '<option value="' + v + '"' + (String(a) === v ? " selected" : "") + ">" + VEV_NUM[i] + " " + esc(t) + " (" + VEV_PTS[i] + "점)</option>"; });
    return '<select data-vva="' + it.no + '"' + (a === "" ? ' class="vevempty"' : "") + ">" + opts + "</select>";
  }
  function vevSumHtml() {
    var c = vevCalc(VEV.cur), gc = /^[SAB]$/.test(c.grade) ? "vevg-ok" : c.grade === "C" ? "vevg-c" : c.grade ? "vevg-no" : "";
    var staffLeft = 0, b = vevB(VEV.cur);
    if (b) b.items.forEach(function (it) { var o = VEV.cur.a[it.no]; if (it.staff && vevPts(it, o && o.a) === null) staffLeft++; });
    return '<div class="vevcards"><div><span>총점</span><b>' + vevFmt(c.score) + "</b><i>/ 100</i></div><div><span>응답</span><b>" + c.ans + "</b><i>/ " + (c.total || 50) + "</i></div>" +
      '<div class="' + (c.reqMiss ? "vevbad" : "") + '"><span>필수 미충족</span><b>' + c.reqMiss + "</b></div>" +
      '<div><span>등급</span><b class="vevg ' + gc + '">' + esc(c.grade || "-") + "</b></div>" +
      '<div class="vevverdc"><span>판정</span><b>' + esc(c.verdict || "-") + "</b>" + (staffLeft ? '<i class="vevstaffleft">담당자 평가 ' + staffLeft + "개 남음</i>" : "") + "</div></div>" +
      '<table class="vevareas"><tr>' + c.areas.map(function (x) { return '<th title="' + esc(x.label) + '">' + esc(x.label) + "</th>"; }).join("") + "</tr><tr>" +
      c.areas.map(function (x) { return '<td class="' + (x.low ? "vevlow" : "") + '">' + vevFmt(x.got) + " / " + x.max + (x.max ? " · " + Math.round(x.rate * 100) + "%" : "") + (x.low ? "<br><small>개선요청</small>" : "") + "</td>"; }).join("") + "</tr></table>";
  }
  function vevDrawEdit(box) {
    var ro = vevRo(), R = VEV.cur, b = vevB(R), bs = VEV.tpl && VEV.tpl.boms || [];
    var sc = window.scrollY;
    var bomSel = '<select id="vev-bom"' + (ro ? " disabled" : "") + '><option value="">— 평가표(BOM) 고르기 —</option>' + bs.map(function (x) { return '<option value="' + esc(x.k) + '"' + (x.k === R.bom ? " selected" : "") + ">" + esc(x.k) + "</option>"; }).join("") + "</select>";
    var rows = "";
    if (b) b.items.forEach(function (it) {
      var o = R.a[it.no] || {}, p = vevPts(it, o.a), f = VEV.filter;
      if (f === "staff" && !it.staff) return;
      if (f === "empty" && p !== null) return;
      var oldT = R.old && R.old.indexOf(it.no) > -1 ? '<span class="vevtag vevtag-o" title="이 평가를 가져온 엑셀(옛 양식)의 문항 — 지금 평가표와 질문 · 보기 · 필수가 다름">옛 양식</span>' : "";
      var tag = oldT + (it.staff ? '<span class="vevtag vevtag-s" title="설문지에 없는 문항 — 담당자가 판단해 입력">담당자 평가</span>' : o.s === "f" ? '<span class="vevtag vevtag-f" title="올린 설문지에서 가져온 답">설문</span>' : o.s === "x" ? '<span class="vevtag vevtag-f" title="가져온 평가표 엑셀의 답">평가표</span>' : "");
      rows += '<tr class="' + (it.staff ? "vevstaff" : "") + '" data-vvno="' + it.no + '"><td class="num">' + it.no + '</td><td class="vevar" title="' + esc(it.area) + '">' + esc(String(it.area).charAt(0)) + "</td>" +
        '<td class="vevq"><div>' + esc(it.q) + " " + tag + "</div>" + (it.ev ? '<div class="vevev">증빙: ' + esc(it.ev) + "</div>" : "") + (o.ref ? '<div class="vevref">' + esc(o.ref) + "</div>" : "") + "</td>" +
        "<td>" + (it.req ? '<span class="vevreq">필수</span>' : "") + "</td><td class=\"vevans\">" + vevAnsCtl(it, o, ro) + '</td><td class="num vevpt' + (it.req && p === 0 ? " vevbad" : "") + '" data-vvpt="' + it.no + '">' + (p === null ? "" : vevFmt(p)) + "</td>" +
        '<td class="vevmemo">' + (ro ? esc(o.m || "") : '<textarea rows="1" data-vvm="' + it.no + '" placeholder="근거 · 메모">' + esc(o.m || "") + "</textarea>") + "</td></tr>";
    });
    var c = vevCalc(R);
    box.innerHTML = '<div class="phead"><div class="phtx"><h1>협력사 진입평가 — ' + esc(R.v || "새 평가") + "</h1><p>" + (R.id ? esc(R.id) + " · 마지막 저장 " + esc(R.by || "") + " " + esc(String(R.at || "").slice(0, 16)) : "아직 저장 안 함") + (R.file ? " · 올린 파일 " + esc(R.file) : "") + (R.old && R.old.length ? ' · <b class="vevoldn">옛 양식 평가표 — 문항 ' + R.old.length + "개(No " + R.old.join(", ") + ")는 그 파일의 질문 · 보기 · 필수로 채점</b>" : "") + "</p></div></div>" +
      '<div class="svbar vevbar"><button type="button" class="btn btn-sm" id="vev-back">← 목록</button>' +
      (ro ? "" : '<label class="btn btn-sm vevup">설문지 올리기<input type="file" id="vev-file" accept=".xlsx,.xlsm" hidden></label><button type="button" class="btn btn-sm btn-solid" id="vev-save">' + (VEV.dirty ? "저장 *" : "저장") + "</button>" + (R.id ? '<button type="button" class="btn btn-sm" id="vev-saveas" title="이 내용을 새 평가로 저장(재평가 등)">다른 평가로 저장</button>' : "")) +
      '<button type="button" class="btn btn-sm" id="vev-xl"' + (b ? "" : " disabled") + '>엑셀 받기</button>' +
      '<span style="flex:1"></span><span class="vacmode vevflt">' + [["", "전체"], ["staff", "담당자 평가만"], ["empty", "미응답만"]].map(function (x) { return '<button type="button" data-vevf="' + x[0] + '" aria-pressed="' + (VEV.filter === x[0]) + '">' + x[1] + "</button>"; }).join("") + "</span></div>" +
      '<div class="vevinfo"><label>업체명 <input type="text" id="vev-v" value="' + esc(R.v) + '" maxlength="60"' + (ro ? " disabled" : "") + '></label><label>평가표 ' + bomSel + '</label><label>평가일 <input type="date" id="vev-date" value="' + esc(R.date) + '"' + (ro ? " disabled" : "") + '></label><label>평가자 <input type="text" id="vev-who" value="' + esc(R.who) + '" maxlength="30"' + (ro ? " disabled" : "") + "></label></div>" +
      (b ? '<div id="vev-sum">' + vevSumHtml() + "</div>" +
        '<div class="vevwrap"><table class="vevt"><thead><tr><th>No</th><th>영역</th><th>평가 항목</th><th>필수</th><th>답변</th><th>점수</th><th>근거 · 메모</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7" class="nghelp">해당 문항이 없습니다.</td></tr>') + "</tbody></table></div>" +
        '<div class="vevop"><b>구매팀 평가의견</b>' + (ro ? '<div class="vevpre">' + esc(R.opinion || "") + "</div>" : '<textarea id="vev-op" rows="' + Math.min(14, Math.max(3, String(R.opinion || "").split("\n").length + 1)) + '" placeholder="종합 의견 · 개선 요청 사항">' + esc(R.opinion || "") + "</textarea>") + "</div>" +
        (R.note ? '<div class="vevop"><b>엑셀 표 옆 메모 <small>(가져온 파일의 표 바깥 칸 — 비딩 비교 · 링크 등)</small></b>' + (ro ? '<div class="vevpre">' + esc(R.note) + "</div>" : '<textarea id="vev-note" rows="' + Math.min(10, String(R.note).split("\n").length + 1) + '">' + esc(R.note) + "</textarea>") + "</div>" : "")
        : '<p class="nghelp">평가표(BOM)를 고르면 문항이 나옵니다. 설문지를 올리면 시트 이름으로 자동으로 고릅니다.</p>');
    box.querySelectorAll(".vevmemo textarea").forEach(vevGrow);
    window.scrollTo(0, sc);
    if (c && VEV.cur) VEV.cur._calc = c;
  }
  function vevGrow(t) { t.style.height = "auto"; t.style.height = Math.min(160, t.scrollHeight + 2) + "px"; }
  function vevTouch() {
    VEV.dirty = true; var sb = $("vev-save"); if (sb) sb.textContent = "저장 *";
    var s = $("vev-sum"); if (s) s.innerHTML = vevSumHtml();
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
    VEV.cur = R; VEV.dirty = true; VEV.filter = ""; vevDraw();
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
      vevDraw(); toast("저장했습니다 — " + R.v + " · " + (c.grade || "등급 없음"));
    }).withFailureHandler(function (e) { VEV.busy = 0; vevDraw(); alert("저장하지 못했습니다: " + (e && e.message || e)); }).apiVevSave(pk);
  }
  function vevOpenRec(id, then) {
    var go = function () {
      busy(true);
      gsr().withSuccessHandler(function (r) {
        busy(false); r.a = r.a || {}; r.date0 = 1; VEV.dirty = false; VEV.filter = "";
        if (then) { then(r); return; }
        VEV.cur = r; vevDraw(); window.scrollTo(0, 0);
      }).withFailureHandler(function (e) { busy(false); alert("평가를 열지 못했습니다: " + (e && e.message || e)); }).apiVevGet(id);
    };
    if (!VEV.tpl) vevTplLoad(go); else go();
  }
  function vevLeaveOk() { return !VEV.cur || !VEV.dirty || confirm("저장하지 않은 평가가 있습니다. 버리고 나갈까요?"); }

  /* ----- 엑셀 ----- */
  function vevXlsx(R) {
    vevLib(function () {
      var b = vevB(R); if (!b) { toast("평가표를 찾지 못했습니다"); return; }
      var c = vevCalc(R), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(String(b.k).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31));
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
      vevDl(wb, nm);
    });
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
      var t = e.target, id;
      if (t.id === "vev-new") { VEV.cur = vevNewRec(); VEV.dirty = false; VEV.filter = ""; if (!VEV.tpl) vevTplLoad(); else vevDraw(); return; }
      if (t.id === "vev-reload") { vevOpen.at = 0; vevOpen(); return; }
      if (t.id === "vev-listxl") { vevListXlsx(); return; }
      if (t.id === "vev-back") { if (!vevLeaveOk()) return; VEV.cur = null; VEV.dirty = false; vevDraw(); return; }
      if (t.id === "vev-save") { vevSave(false); return; }
      if (t.id === "vev-saveas") { if (confirm("지금 내용을 새 평가로 하나 더 저장할까요? (원래 평가는 그대로)")) vevSave(true); return; }
      if (t.id === "vev-xl") { vevXlsx(VEV.cur); return; }
      if (t.dataset.vevf !== undefined) { VEV.filter = t.dataset.vevf; vevDraw(); return; }
      if ((id = t.dataset.vevopen)) { vevOpenRec(id); return; }
      if ((id = t.dataset.vevxl)) { vevOpenRec(id, function (r) { vevXlsx(r); }); return; }
      if ((id = t.dataset.vevdel)) {
        var o = (VEV.list || []).filter(function (x) { return x.id === id; })[0];
        if (!confirm("'" + (o ? o.v + " · " + o.bom : id) + "' 평가를 지울까요? 되돌릴 수 없습니다.")) return;
        gsr().withSuccessHandler(function () { VEV.list = (VEV.list || []).filter(function (x) { return x.id !== id; }); vevDraw(); toast("지웠습니다"); })
          .withFailureHandler(function (er) { alert("지우지 못했습니다: " + (er && er.message || er)); }).apiVevDel(id);
        return;
      }
      var tr = t.closest && t.closest("tr[data-vevid]");
      if (tr && !t.closest("button") && !VEV.cur) vevOpenRec(tr.dataset.vevid);
    });
    box.addEventListener("change", function (e) {
      var t = e.target, R = VEV.cur;
      if (t.id === "vev-file") { var f = t.files && t.files[0]; t.value = ""; if (f) vevFile(f); return; }
      if (!R) return;
      if (t.dataset.vva) {
        var no = t.dataset.vva, o = R.a[no] || (R.a[no] = {}); o.a = t.value; o.s = t.value ? "m" : ""; t.classList.toggle("vevempty", !t.value);
        var b = vevB(R), it = b && b.items.filter(function (x) { return String(x.no) === no; })[0], p = it ? vevPts(it, o.a) : null, pc = box.querySelector('[data-vvpt="' + no + '"]');
        if (pc) { pc.textContent = p === null ? "" : vevFmt(p); pc.classList.toggle("vevbad", !!(it && it.req && p === 0)); }
        var tg = t.closest("tr").querySelector(".vevtag-f"); if (tg) tg.remove();      // 고친 답은 '직접'

        vevTouch(); return;
      }
      if (t.id === "vev-bom") {
        if (R.bom && Object.keys(R.a).length && !confirm("평가표를 바꾸면 입력한 답이 지워집니다. 바꿀까요?")) { t.value = R.bom; return; }
        R.bom = t.value; R.a = {}; R.items = null; R.old = []; VEV.dirty = true; vevDraw(); return;
      }
      if (t.id === "vev-date") { R.date = t.value; vevTouch(); }
    });
    box.addEventListener("input", function (e) {
      var t = e.target, R = VEV.cur; if (!R) return;
      if (t.dataset.vvm) { var o = R.a[t.dataset.vvm] || (R.a[t.dataset.vvm] = {}); o.m = t.value; vevGrow(t); vevTouch(); return; }
      if (t.id === "vev-v") { R.v = t.value; vevTouch(); return; }
      if (t.id === "vev-who") { R.who = t.value; vevTouch(); return; }
      if (t.id === "vev-op") { R.opinion = t.value; vevTouch(); return; }
      if (t.id === "vev-note") { R.note = t.value; vevTouch(); }
    });
    window.addEventListener("beforeunload", function (e) { if (VEV.cur && VEV.dirty) { e.preventDefault(); e.returnValue = ""; } });
  })();
