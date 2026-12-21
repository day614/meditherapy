# 04. 프런트엔드(PageHtml.html) 분석 — 발주 실행판

> 대상: `gas/company/PageHtml.html` (약 2.7MB · **34,963줄**, 한 파일에 HTML + CSS + JS 전부)
> 서버: `gas/company/*.gs` (api* 함수 314개). 기준 판 번호 `RB_BUILD = '2026-12-21f822'` (Code.gs:2037).
> 줄 번호는 이 문서 작성 시점의 export 기준이다. 파일을 고치면 바뀌므로 아래 **grep 키워드**로 다시 찾을 것.

---

## 1. 파일 구조 지도

### 1-1. 큰 블록

| 줄 | 내용 |
|---|---|
| 1–10 | `<head>`: `<base target="_top">`, 제목 "발주 실행판", 폰트 CDN `<link>` (7–10) |
| **11–2924** | `<style>` 하나 — 전체 CSS (테마 변수 12–46) |
| 2925–2927 | `</head><body>` 부근. **Code.gs doGet 이 `</head>` 바로 앞에 `<script>window.__BUILD … </script>` 들을 끼운다**(Code.gs:84–111) |
| 2928–2984 | 상단/왼쪽 메뉴 `.top` (sbnav · 숨긴 legacynav · 머리 단추 · 🔔 · 가이드) |
| 2986–3185 | `<main>` — 화면별 `<section id="view-*">` |
| 3186–3471 | 모달/패널 HTML (미리보기 · 가이드 · 알림 · 발주잔량 · 네고 · 발주 수정 · 샘플 수정 · 일괄처리 · 새 발주 · BOM 보기 · 입고 등록 · 실행 패널) |
| 3472 | `<!--BOOT-->` 자리표시 (HtmlService 가 주석을 지워서 지금은 쓰이지 않음 — Code.gs:90 주석) |
| **3473–34795** | 메인 `<script>` — `(function(){ "use strict"; … })()` 하나의 IIFE. 끝(34793)에서 `GSR_LIVE = true` |
| 34796–34933 | 보조 `<script>` — f773 **모든 표 머리글 클릭 정렬**(오름/내림/원래) |
| 34934–34961 | 보조 `<script>` — f816 부자재 재고 영역 빠른 툴팁(title → 0.15초 말풍선) |

### 1-2. CSS 주요 구역(줄)

66 header · 137 분석 · 274 dashboard · 330 휴대폰 필터 · 543 다중 선택 · 569 지급 줄 표 · 913 입고 지연 · 1045 f321 전체화면 z-index 규칙 · 1176 가이드 · 1307 [수정] 표 · 1645 f726 BOM 보기 막대 · **1833 "GWP 스타일 리뉴얼(2026-10-26)" — 예전 규칙을 덮어쓰는 덩어리**(지우면 옛 모양) · 1969 샘플 진행 관리 · 2122 이력 · 2278 발주(남색)/샘플(청록) 구분 · 2488 f665 업체 휴가 · 2586 f815 열 너비 고정 · 2784 f700 제조사 전달용 BOM · 2902 f821 데이터 버전.

### 1-3. 메인 스크립트 목차 (섹션 주석 `/* ---------- 제목 ---------- */` 기준)

| 줄 | 섹션 |
|---|---|
| 3475 | 속도 기록 `perfLog` / 화면 오류 `reportErr` → `apiPerfReport` (1분마다) |
| 3530 | f191 **묶음 호출 BQ / apiBatch** |
| 3588 | f503 **gsr() 래퍼 (재시도 · apiOnce · RB_DIRECT · mb)** |
| 3718 | f191 낙관적 저장 큐 `optQ` · `gsrq` (동시 6개 제한) |
| 3760~ | 서버와 공유하는 규칙 함수(SHARED_RULES_JS_: `itemKey_`, `itemResolved_` 등 — 서버 원본 복사) |
| 3880 | 전역 상태(`DATA`, `view`, `mode` …), `$`, `esc`, ESC 레이어 |
| 4020 | 진행 계산 |
| 4513 | **부팅**(스냅샷 · `__BOOT` · onBoot), 4906 자동 동기화, 5001 버전 확인 |
| 5144 | 분석(관리자) — `renderStats` 5592 |
| 5772 | 공지 메모 |
| 5862 | **뷰 전환 `setView`(5864)**, `openRun`(5897), `applyMode`(6177) |
| 6239 | 왼쪽 메뉴(NAV_PAGE · sbnav 클릭 처리) |
| 6348 | 현황(board) — `renderBoard` 7086 / `renderBoardInner` 7087 |
| 7318 / 7354 | 다중 선택 / 단계 항목 일괄 처리(`bitmOpen` 7357) |
| 8355 | 실행(오른쪽 패널) |
| 8622 | GWP 새 요청 가져오기(회사용) `gwpOpen` 8623 |
| 8757 | 새 샘플 프로젝트 `nsOpen` 8772 |
| 9678–10772 | 샘플 상세: 이어진 프로젝트(9698) · 요청 정보(9784) · 견적 비교(10003) · 회차 검토(10282) · 일정(10338) · 이력(10393) · 진행 현황(10425) |
| 10789 | 전체 일정 관리 `schedRender` 10842 |
| 10910 | 샘플 → 발주 연결 |
| 11199 | 업체 일괄 처리 `svOpen` 11221 |
| 11511 | 날짜 입력 파서 |
| 11899 | 이슈(발주/샘플 이슈 · 팀장 피드백) |
| 12142 | 실행 패널 그리기 `renderRun`/`renderRunInner` 12230 |
| 12555 | 샘플 프로젝트 수정 `spOpen` 12613 |
| 13612 | 품목별 발주잔량 `remOpen` 13687 |
| 13697 / 13727 | 품의서 B~W 열 / **품의서 생성(ExcelJS)** |
| 14141 | 네고 실적 `negoOpen` 14143 |
| 14333 | 목록 엑셀(SheetJS) |
| 14552 | 사용 매뉴얼 `guideOpen` 14861 |
| 14871 | **마감 탭** `clOpen` 14977 / `clRender` 15016 |
| 15267 / 15277 | 주간보고 / **일일보고** `wkOpen` 15657 |
| 16353 / 16486 | 상신 대기 / 일괄 승인 `apprOpen` 16496 |
| 16548 | 기한 알림 `alrOpen` 16609 |
| 16698 | 품질 이력 |
| ~16809–17800 | **RB_DIRECT 표**(16839) — Supabase 직접 저장 |
| 18577 / 18584 | 새 발주 등록 / 업체 목록(Vendors) |
| 18802 | 등록 저장 큐(`CREATE_Q`, localStorage `rb_createq_v1`) |
| 18922 / 18974 | 지급 줄 표 / BOM 자재 입고 |
| 20228 | 새 발주(엑셀형 그리드) `ngOpen` 20246 |
| 20636 | 입고 등록(여러 건) `ninOpen` 20652 |
| 20910 | **BOM 보기 · 차수 생성** `bomOpen` 22276 |
| 21474 | 옛 자재코드 |
| 22416–22685 | Supabase 읽기 토큰 `SB_TOK`, **`MA:BEGIN`(22436) ~ `MA:END`(22685)** 화면에서 서버 코드 실행 |
| 22686–22760 | `sbGet`, **mb 읽기 사본**(`MB_SNAP_FN`, `mbWant` 22708, `mbRead` 22713) |
| 22764 | f614 mc: `rb_mc_pub` 미리 만든 결과 읽기 |
| 23718 / 23749 | BOM 검사 / 품목 정보 `iiOpen` 23759 |
| 24346 / 24980 | 차수 변경 / [수정] |
| 25321 / 25534 | 발주 1단계 'BOM 확인' / 사급 자재 발주 적용 |
| 28735 | **발주 수정 패널** `basOpen` 28763 |
| 29739 | 관리자: 단계 편집 · `renderAdmin` 29853 |
| 30058 | AP 생성 · 발주 DB 보호(관리자) |
| 30534 | 내 메모장(노션식 블록) `noteOpen` 30851 · Supabase 세션 `noteSess` 30681 · `noteRpc` 30787 |
| 31495 | f665 업체 휴가 `vacOpen` 31654 (포털 `portalOpen` 31515) |
| 31662 | f742 부자재 재고 `mstOpen` 31675 · f775 폐기(32350) · 재고파일 읽기(32838) |
| ~33246 | 견적서 변환기 `qcOpen` 33246 · `QC_FN`/`qcRunner` 33285 |
| 33474 | f683 협력사 진입평가 `vevOpen` 33643 (읽기 33593 · 그리기 33660 · 설문 ExcelJS 33935 · 저장 34140 · 10초 폴링 34228 · 설정 34410 · 엑셀 34614 · 이벤트 34704) |
| 34793 | `GSR_LIVE = true` (이 줄 이전에 부른 서버 호출은 여기까지 미뤄짐) |

---

## 2. 화면 구성

### 2-1. 왼쪽 메뉴(`#sbnav`, 2936–2958) — "메뉴 하나 = 페이지 하나"(2026-10-26 리뉴얼)

| data-nav | 표시 이름 | 여는 방식 / 함수 |
|---|---|---|
| sample | 구매 소싱 관리 | mode=sample → `setView("board")` (샘플 현황) |
| po | 발주 및 입고 관리 | mode=po → board |
| sched | 전체 일정 관리 | `view-sched` → `schedRender` 10842 |
| bom | BOM 관리 | NAV_PAGE → `#bomView` 클릭 → `bomOpen` 22276 (`#bomv` 3376) |
| nego | 네고 실적 | `#negoBtn` → `negoOpen` 14143 (`#nego` 3251) |
| close | 월 마감 | `view-close` → `clOpen` 14977 |
| qual | 품질 이력 | `view-qual` → `qualPageDraw`/`qualLoad` |
| wk | 일일보고 | `#wkBtn` → `wkOpen` 15657 (`#wkrep`, 동적 생성) |
| stats (관리자만) | 분석 | `view-stats` → `stLoad` → `renderStats` 5592 |
| admin (관리자만) | 설정 | `view-admin` → `renderAdmin` 29853 |
| vac | 업체 휴가 | `vacOpen` 31654 |
| mst | 부자재 재고 | `mstOpen` 31675 |
| portal | 구매 포털 | `portalOpen` 31515 |
| vev | 협력사 평가 | `vevOpen` 33643 |
| qc (숨김) | 견적서 변환 | `qcOpen` 33246 (창) |
| memo | 메모장 | `noteOpen` 30851 (창) |

- 클릭 처리: 6293 `$("sbnav").addEventListener`. portal/vac/vev/mst 는 첫 화면 데이터(`apiBootstrap`) 없이 바로 연다(f737).
- 예전 상단 `.modes`(발주/샘플)·`.tabs`(현황/분석/마감/설정) 는 `.legacynav hidden`(2961–2972)으로 숨겨 두고 **메뉴가 그 단추를 대신 클릭**한다 — 단축키·기능 호환용이므로 지우지 말 것.
- `setView(v)`(5864): `["board","admin","stats","close","sched","qt","qual","vac","vev","portal","mst"]` 의 `#view-*` 를 토글하고 각 render 호출. 떠나기 전 저장 확인(단계 편집 · 마감 · 협력사 평가).
- 메뉴에 없는 `view-qt`(업체 견적 비교, `qtPageRender`) 는 샘플 화면에서 진입.
- 우측 상단: `#guideBtn`(가이드), `#bellBtn`(기한 알림 🔔), `#who`(로그인 사용자).

### 2-2. 현황(board, `#view-board` 2992~)
발주/샘플 공용. 버튼: 새 발주(`#newOrder`→`ngOpen`), 빠른 입고(`#quickIn`, 단축키 I → `ninOpen`), 발주잔량(`#remBtn`), 상신 대기(`#poPendBtn`), 신규 프로젝트(`#newSample`→`nsOpen`), GWP 가져오기(`#gwpImport`→`gwpOpen`), 업체 일괄(`#sampleBulkV`→`svOpen`). 담당자 카드(`#owners`), 공지 메모(`#memo`), 필터, 표(`#thead` + rows) / 샘플 회차 표(`#svWrap`), 다중선택 바(`#bulkbar`).

### 2-3. 모달 · 패널 목록 (Escape 순서는 `ESC_LAYERS` 3914)

| id | 줄 | 용도 | 여는 함수 |
|---|---|---|---|
| `#preview` | 3187 | 시트 쓰기 미리보기 | `openPreview` 11699 |
| `#guide` | 3205 | 사용 매뉴얼 | `guideOpen` 14861 |
| `#alr` | 3218 | 기한 알림 | `alrOpen` 16609 |
| `#rem` | 3231 | 품목별 발주잔량 | `remOpen` 13687 |
| `#nego` | 3251 | 네고 실적 | `negoOpen` 14143 |
| `#bas` | 3277 | 발주 수정(우측 패널) | `basOpen` 28763 |
| `#sped` | 3317 | 샘플 프로젝트 수정 | `spOpen` 12613 |
| `#bitm` | 3341 | 단계 항목 일괄 처리 | `bitmOpen` 7357 |
| `#ngrid` | 3358 | 새 발주(엑셀형) | `ngOpen` 20246 |
| `#bomv` | 3376 | BOM 보기·차수 생성 (+ `#bomv-rules`, `#bomv-ord`, `#bomv-items`, `#bomv-cmp`) | `bomOpen` 22276 |
| `#nin` | 3442 | 입고 등록(여러 건) | `ninOpen` 20652 |
| `#view-run` | 3464 | 발주건 실행 패널(단계 사다리 `#ladder`, 이슈 `#issbox`, 품질 `#qualbox`) | `openRun` 5897 → `renderRun` 12142 |
| 동적 `.nsov` 계열 | — | `nsov`(새 샘플) · `slov` · `svov`(업체 일괄) · `wkrep`(일일보고) · `popend`(상신 대기) · `qualov` · `approv` · `clrep` · `mstov`/`mstLk`/`mstDsp` | body 끝에 붙여 생성 |

---

## 3. 서버 호출 방식

### 3-1. 계층 구조

```
화면 코드 ── gsr().withSuccessHandler(ok).withFailureHandler(bad).apiXxx(args)   (333곳)
               │  (Proxy 객체, 3620)
               ├─ ① RB_DIRECT[apiXxx] 가 있고 .when(args) 통과 → Supabase RPC 직접 (실패/RB_FALLBACK → ② 서버 길)
               ├─ ② mbWant(name) → rb_mb_read 읽기 사본 (1.5초 안 답 없으면 서버도 동시 출발, 먼저 온 것)
               ├─ ③ 읽기 함수(BQ_OK) → 25ms 모아 apiBatch 한 번 (fg/bg 레인, 최대 20개)
               └─ ④ direct(): google.script.run
                        쓰기 → apiOnce(rq, name, {a,u})  (SaveOnce.gs — 중복 저장 방지)
                        읽기 → apiXxx(...) 그대로
gsrq()  : gsr 를 동시 6개로 줄 세움 (3741, 일괄 처리용)
optQ(key, job) : 같은 건(열쇠)의 저장을 순서대로 — 낙관적 갱신 후 실패 시 optFail 로 되돌림 (3718)
```

직접 `google.script["run"]` 을 쓰는 곳은 12곳뿐(perf 보고 · apiBatch · direct 내부 등), `google.script.run.` 직접 호출은 10506(GWP 정보) 한 곳.

### 3-2. gsr() 재시도 · 실패 처리 (3588–3716, 작업번호 f503/f461/f486)
- **읽기/쓰기 판정** `gsrIsRead`(3604): `BQ_OK` 목록 또는 정규식 `GSR_READ`(3600, `apiGet*`, `apiBom(Get|List|…)` 등). 나머지는 모두 **쓰기**로 본다.
- **일시 오류** `GSR_TRANSIENT`(3597): NetworkError, HTTP 0, 시간 초과, "서버 오류", 동시 실행 한도, 502~504/429 …
  - 읽기 대기 `GSR_WAIT_R=[1.5,4,8]초`, 쓰기 `GSR_WAIT_W` 최대 12회(약 4분). 오프라인이면 `online` 이벤트까지(최대 10분) `gsrWhenOnline`.
  - 2번째 재시도에 토스트 "연결이 불안해 저장을 다시 보내는 중…".
- **새 판 배포 직후** `GSR_RELOAD`(Script function not found / 승인 필요): 3회 후 "새로고침(F5)" 안내.
- **잠금 대기**("저장이 몰려…기다렸습니다", "그사이 다른 사람이 같은 줄에 저장") → 같은 값으로 최대 10회 자동 재전송.
- **apiOnce**: 쓰기에 요청번호 `rq`(`gsrRq`)를 붙여 서버 `apiOnce`(SaveOnce.gs)로 보냄 → 응답 유실 후 재전송해도 1회만 반영. 서버에 apiOnce 가 없으면 `GSR_ONCE_OFF=1` 로 원래 함수 직접 호출. 응답 `__once:"running"` 이면 잠시 후 재조회.
- `*Kick` 함수(`GSR_KICK` 3601: apiProgKick, apiPoKick, apiBomKick, apiMdKick …)는 멱등이라 요청번호 없이 쓰기만큼 재시도.
- `SAMPLE_WRITES`(3522) 는 저장 끝날 때까지 `busy` 로 잡아 재로딩이 화면을 덮지 않게 함.
- `GSR_LIVE`(3619): 스크립트 끝(34793)까지 읽기 전 호출은 setTimeout 0 으로 미룸(RB_DIRECT/mb 표가 아직 없어서).
- 속도 기록: 모든 호출 `perfLog` → 1분마다 `apiPerfReport`(관리자 `?diag=perflog`). 오래 걸린 저장 배지는 `localStorage rb.speedBadge="1"` 일 때만 표시.

### 3-3. Supabase 직접 경로
| 경로 | 줄 | 설명 |
|---|---|---|
| `SB_TOK` 읽기 토큰 | 22416–22434 | `window.__MC_SB.tok` / `window.__MA_ENV.tok`(doGet 주입) → 없으면 `apiSbToken`. localStorage `rb.sbTok`(판 번호 `b` 같을 때만 재사용). 30분마다 갱신 |
| `sbGet(path)` | 22688 | `fetch(t.url + "/rest/v1/…")` — rb_ver, rb_boot, bom_rows, bom_log, sheet_rows, rb_mst_stk, rb_mst_dsp, rb_qc_hist, rb_vev, rb_vev_tt, rb_vev_vend, rb_mc_pub 등 |
| `noteSess`/`noteRpc` | 30681 / 30787 | 쓰기 세션(`apiNoteSession`, localStorage `rb.noteSess2`) → `/rest/v1/rpc/<fn>` 또는 멱등 `rb_once`. 45초 타임아웃 |
| **RB_DIRECT** | 16839–17800 | api 이름 → 직접 저장 함수. 약 90개(apiBomSave, apiEditOrder, apiSaveLines, apiAddInbound, apiSetCheck(s), apiSampleEditRow, apiCreateOrder, apiPoSubmit, apiCloseRemain, apiSaveNotice …). 오류에 `RB_FALLBACK`·`RB_SESSION`·`Could not find the function` 이면 `gas()`(서버 길) |
| **MA**(f614) | 22436–22685 | doGet 이 넣은 `window.__MAF`(서버 함수 `toString` 묶음)를 브라우저에서 실행 + Supabase `rb_ma_boot`/`rb_ma_boot2` 사본. `maInstall` 이 `RB_DIRECT.apiBootstrap/apiProgressOnly/apiLinesOnly/apiGetLines` 를 덮음. 4초 안 끝나면 서버도 동시. IndexedDB `rbma`(22549). 조건 `maOk`: 서울 시간대 · me · 토큰. 점검: 콘솔 `__MA.why` |
| **mb** 읽기 사본 | 22699–22760 | `MB_SNAP_FN`(apiDailyReport, apiBomGet, apiItems, apiVendors, apiIssueList … 28개) → `rpc/rb_mb_read`. 서버 1분 작업(MbSnap.gs)이 미리 계산 |
| 버전 확인 | 5052–5080, 22667 | Supabase `rb_ver`(변경번호) · `rb_ma_ver`(판 번호) 우선, 실패 시 `apiVer` |

### 3-4. 로딩 · 캐시
- 첫 화면: `window.__BOOT`(doGet 주입, mode 일치 시, 4668) → 없으면 localStorage 스냅샷 `rb_snap_v1_<mode>`(`snapLoad`, 4519 — 최신 값 올 때까지 수정 금지 `snapStale`) → `apiBootstrap`. 이후 `bootLate("b")` 2.5초/ `("c")` 8초에 미리 받기 묶음.
- 자동 동기화: `SYNC_EVERY=120s`, 포커스 시 60s, 변경번호 확인 `SYNC_TICK=30s`(4906).
- sessionStorage 는 **사용하지 않음**. localStorage 키(접두사 `rb.` / `rb_`):

| 키 | 용도 |
|---|---|
| `rb_snap_v1_*` (`…po`, `…sample`, `…bomall`, `…bomlist`, `…bomget`) | 화면 스냅샷(용량 차면 `snapPrune`) |
| `rb_createq_v1` | 새 발주 저장 대기열(18803) |
| `rb.sbTok`, `rb.noteSess2` | Supabase 읽기 토큰 / 쓰기 세션 |
| `rb.nbday` | 새 버전 안내 하루 1회 |
| `rb.note.v1`, `rb.ntpos`, `rb.ntside` | 메모장 |
| `rb.dlylist`, `rb.dly.*` | 일일보고 |
| `rb.close` | 마감 |
| `rb.sview`, `rb.sptab`, `rb.schkind`, `rb.nsdraft` | 샘플 보기 · 탭 · 새 샘플 임시저장 |
| `rb.bomCt`, `rb.bvLinks`, `rb:bvflat`, `rb.setx`, `rb.semipin` | BOM 보기 |
| `rb.mst`, `rb.mst2`, `rb.mstLnk`, `rb.mstDsp`, `rb.mstUseSig` | 부자재 재고 |
| `rb.vevTpl`, `rb.vevList`, `rb.vevPub` | 협력사 평가 |
| `rb.vac`, `rb.vacList`, `rb.portal`, `rb.portalLk` | 휴가 · 포털 |
| `rb.qcui`, `rb.qcDraft` | 견적 변환 |
| `rb_alr_day`, `rb.miOpen`, `rb.speedBadge`, `rb.__t` | 알림 · BOM 자재입고 · 진단 |

### 3-5. 화면 → 서버 api 매핑

추출 방법: `grep -oE '\bapi[A-Z][A-Za-z0-9_]*' PageHtml.html`(언급 255개, 주석 포함) / `grep -oE '\.(api…)\('`(직접 호출 236개) ↔ `.gs` 의 `function api…`(314개).
RB_DIRECT 키 · `BQ_OK` · `MB_SNAP_FN` · `QC_FN`(문자열 이름) 으로도 불리므로 **"언급"을 기준**으로 했다.

| 정의 파일 | 개수 | 화면이 부르는 api |
|---|---|---|
| ApRun.gs | 4 | apiApStatus apiApRunNow apiApSetSource apiApProtect |
| ApSum.gs | 1 | apiApSummary |
| Bom.gs | 34 | apiBomSetXAll apiBomSetCompOff apiBomAllRows apiBomList apiItemRegister apiBomWhereUsed apiBomCommonSet apiBomSearch apiBomSaveNewVersion apiBomCostSetMany apiBomCodes apiBomGet apiBomRenameAfter apiBomSave apiBomSaveCore_ apiBomFixOnly apiBomFixMany apiBomPriceSpread apiBomNextProductCode apiBomUndo apiBomTypes apiBomAddType apiBomReviewList apiBomReviewFix apiBomCodeSet apiBomReviewRegAll apiBomReviewCloseAll apiBomCompare apiSemiBomLink apiSemiPin apiSemiBomFromProduct apiBomSemiPins apiBomReviewPlan apiBomUndoPrep |
| BomDb.gs | 1 | apiBomKick |
| BomExtra.gs | 5 | apiBomReorder apiHfAll apiHfSet apiOldAcks apiOldAck |
| BomLinks.gs | 4 | apiItemLinksMany apiBomLinkAdd apiBomLinkDel apiItemLinks |
| BulkItems.gs | 2 | apiBulkItems apiBulkItemsUndo |
| CfDirect.gs | 1 | apiCfKick |
| Choices.gs | 2 | apiSetSampleChoices apiSetChoices |
| Closing.gs | 4 | apiCloseExpSet apiCloseList apiCloseSave apiCloseDelete |
| Code.gs | 33 | apiSaveLinks apiSampleDone apiSampleLog apiSampleWaitDone apiSampleStatus apiSampleAdd apiVer apiBatch apiNotice apiSaveNotice apiProgressOnly apiLinesOnly apiRestoreEtaReset apiDismissEtaReset apiDocWatch apiBootstrap apiBulkOrderDate apiSetCur apiSetFlag apiSetCheck apiSetChecks apiSetChange apiSetDate apiSetNote apiBulkStep apiBulkHide apiWriteStatus apiBulkDate apiBulkOwner apiPreviewSheet apiWriteSheet apiSaveSteps apiSaveConfig |
| CsetDb.gs | 1 | apiCsetKick |
| Daily.gs | 8 | apiDailyHide apiDailyFbSync apiDailySaveRep apiDailyReport apiDailyUnlock apiDailyIssues apiDailyList apiDailyWeek |
| Files.gs | 3 | apiFileList apiFileAdd apiFileDel |
| Gwp.gs | 9 | apiGwpPending apiGwpImport apiGwpLink apiGwpStatus apiGwpKeySet apiGwpTest apiGwpAttNow apiGwpWaitState apiGwpRemind |
| GwpCheck.gs | 4 | apiGwpFiles apiGwpCheckGet apiGwpCheckSave apiGwpCheckDoneMany |
| GwpSync.gs | 2 | apiGwpInfo apiGwpLinked |
| IssueDb.gs | 2 | apiOrderKick apiProgKick |
| Issues.gs | 8 | apiIssueList apiIssueAdd apiIssueFeedback apiIssueReopen apiIssueEdit apiIssueDelete apiIssueAll apiIssueOpen |
| ItemBc.gs | 1 | apiItemBarcodeLater |
| ItemDelete.gs | 1 | apiItemDelete |
| ItemInfo.gs | 6 | apiItemDbList apiItemDbRefs apiPoLastPrices apiItemDbSave apiBomMatQuote apiBomPickInfo |
| Keys.gs | 15 | apiCreateOrder apiCreateOrder0_ apiSetState apiSetCode apiItems apiBulkDoc apiBulkDoc0_ apiEditOrder apiBulkApprovalNo apiPoPendList apiPoPendAdd apiPoPendDrop apiPoSubmit apiPoCancel apiPoRedraft |
| LinesShim.gs | 2 | apiLinesKick apiSbLinesFirst |
| LinesWrite.gs | 5 | apiCloseRemain apiGetLines apiSaveLines apiAddInboundMany apiAddInbound |
| MatInb.gs | 3 | apiMatInbGet apiMatInbAll apiMatInbSave |
| MatStock.gs | 9 | apiGetMst apiMstUpload apiMstMapSave apiMstMap apiMstDel apiMstRowDel apiMstUseSave apiMstLinkSave apiMstDisp |
| MdDirect.gs | 1 | apiMdKick |
| MgdDb.gs | 1 | apiMgdKick |
| Nego.gs | 3 | apiNegoQtySet apiNegoData apiNegoPick |
| Notes.gs | 3 | apiNoteGet apiNoteSave apiNoteSession |
| Notify.gs | 5 | apiSlackHookSet apiSlackHookTest apiSlackSampleDueTest apiSlackDueSet apiSlackDueGet |
| PdDirect.gs / PgDirect.gs / PoDirect.gs | 1·1·1 | apiPdKick / apiPgKick / apiPoKick |
| PerfRun.gs | 2 | apiPerfReport apiPerfView |
| PoTemplate.gs | 1 | apiPoTemplate |
| Portal.gs | 3 | apiGetPortal apiGetPortalLinks apiPortalSave |
| QcConv.gs | 7 | apiQcUi apiQcReadPI apiQcSaveDrive apiQcStatus apiQcSetKey apiQcTplList apiQcTplSave |
| QcSave.gs | 4 | apiQcSave apiQcHistPut apiQcHist apiQcHistGet |
| Quality.gs | 4 | apiQualityAll apiQualityAdd apiQualityEdit apiQualityDelete |
| SampleShim.gs | 1 | apiSbSampleFirst |
| Samples.gs | 12 | apiSampleNew apiSampleProjEdit apiSampleEditRow apiSampleProject apiSampleBulkSet apiSampleRemap apiSampleDeleteRow apiSampleProjMemo apiSampleProjInfo apiSampleViewsRebuild apiWaitReply apiSampleMoveVendor |
| SaveOnce.gs | 1 | apiOnce |
| Schedule.gs | 1 | apiScheduleRows |
| Share.gs | 1 | apiShareBomUrl |
| SmDirect2.gs | 1 | apiSm2Kick |
| Stats.gs | 2 | apiSupplyStats apiInHistory |
| Stock.gs | 1 | apiStockPlan |
| Supabase.gs | 8 | apiSbStatus apiSbKeySet apiSbSyncBom apiSbJwtSet apiSbToken apiSbAnonSet apiSbPatSet apiOnceCheck |
| SupabaseAll.gs | 3 | apiSbSyncAll apiSbCountAll apiSbBomFirst |
| Updates.gs | 1 | apiUpdates |
| Vacation.gs | 2 | apiGetVac apiVacSave |
| VendorEval.gs | 8 | apiVevList apiVevVendorSave apiVevTpl apiVevGet apiVevSave apiVevDel apiVevTplOld apiVevTplSave |
| Vendors.gs | 2 | apiVendors apiVendorAdd |
| Weekly.gs | 1 | apiWeeklyReport |

(같은 api 이름이 두 .gs 에 중복 정의된 경우는 없음.)

**화면이 부르는데 .gs 에 없는 것**: 실제 호출(`.apiX(`) 기준 **0개**. 언급 기준 `apiBom`·`apiIssue`·`apiSample` 3개는 정규식/주석의 접두어일 뿐 호출 아님.

**.gs 에 정의됐는데 화면에서 언급되지 않는 것 (62개)**
- `…0_` / `…Sync_` / `…Core_` **55개**: Shim·Fix·Keys 파일이 공개 함수(`apiX`)로 감싼 **원본 구현**(예: Code.gs:1278 `apiSampleAdd` → `sampleVirtual_(… apiSampleAdd0_ …)`). 죽은 코드 아님.
- **사용처 확인 필요(후보 dead code) 7개**: `apiBomSemiShare`(Bom.gs), `apiMstUseLog`(MatStock.gs, MstDb.gs 에서만 참조), `apiPodbLater`(PodbLater.gs), `apiProgPoFirst`(ProgLater.gs), `apiSampleRename`(Code.gs — 화면은 `SAMPLE_WRITES` 정규식에만 이름이 있음, GwpSync/Samples 내부에서 호출), `apiSbCloseFirst`(CloseShim.gs), `apiSbTabFirst`(TabShim.gs). 트리거·진단(`?diag=`)·편집기 수동 실행용일 수 있으므로 지우기 전 Apps Script 트리거 목록과 Diag.gs 확인.

---

## 4. 전역 상태 · 빌드/버전 · 테마

### 4-1. 주요 전역 변수 (모두 IIFE 안 — 콘솔에서 직접 안 보임)
| 변수 | 줄 | 설명 |
|---|---|---|
| `DATA` | 3880 | 현재 모드 데이터 `{steps, rows, links, linkDefs, isAdmin, me, adminEmails, ownerEmail …}` |
| `MODEDATA` | 6144 | 모드별(po/sample) DATA 보관 |
| `mode` | 3889 | `"po"` / `"sample"` |
| `view` | 3881 | 현재 화면(board/admin/stats/close/sched/qt/qual/vac/vev/portal/mst) |
| `currentId`, `openStep` | 3882–3883 | 실행 패널에 열린 건 · 단계 |
| `ownerFilter`, `collapsed`, `selected` | 3884, 3887, 7320 | 필터 · 접힘 · 다중선택 |
| `editSteps`, `stepsDirty` | 3885/3888 | 관리자 단계 편집 |
| `saveQueue` | 3886 | 진행 중 저장 수(저장 표시 pill) |
| `SVIEW`, `SVST` | — | 샘플 보기(proj/round) |
| `lastVer`, `LASTVER_BY` | 5001/5083 | 서버 변경번호 `{p,l,r}` |
| `SB_TOK`, `MA`, `RD`, `MB_SNAP_FN` | 22416~ | Supabase 경로 상태 |
| `BQ`, `OPT_Q`, `GSQ`, `CREATE_Q` | 3530~/18803 | 호출 대기열 |

외부 노출(디버그): `window.__perf()`, `window.__MA`, `window.qcRunner`.

### 4-2. doGet 주입 전역(Code.gs:84–111)
`window.__BUILD`(RB_BUILD), `window.__EXEC`(웹앱 URL — 새로고침 링크), `window.__UPD`(최신 업데이트 소식 id — **PageHtml 에서는 현재 참조 없음**), `window.__BOOT`(캐시된 첫 화면 데이터, `cachedBoot_('po')`), `window.__MC_SB`(읽기 토큰·쓰기 세션), `maDocInject_()` 출력(`__MAF`, `__MA_ENV`).

### 4-3. 새 버전 안내 (5001–5080, 22667–22684)
1. `checkVer` → Supabase `rb_ver`(변경번호, 0.2초) / `rb_ma_ver`(판 번호). 실패 시 `apiVer`(약 4초, 5분마다).
2. 응답 `b`(판) ≠ `window.__BUILD` 이거나 `bc` 가 `buildCmp`(숫자 인식 비교: f9 < f16) 상 더 크면 `noteNewBuild(age)`.
3. 마지막 배포 후 **10분 조용**(`NB_WAIT`)해야, **브라우저당 하루 1회**(`rb.nbday`) `#newbuild` 띠 "실행판 새 버전이 나왔습니다" 표시.
4. 배포 시 **Code.gs 의 `RB_BUILD` 를 올려야** 이 안내가 동작한다. 판 번호 형식 `YYYY-MM-DDf<작업번호>`.

### 4-4. 테마
- `:root` CSS 변수(12–34): `--ground --surface --surface-2 --surface-sunk --ink --ink-2 --ink-3 --line --line-strong --primary --primary-2 --primary-ink --accent --accent-soft --ok --ok-soft --skip --skip-soft --late --lock --shadow`.
- **다크모드 = OS 설정 자동**(`@media (prefers-color-scheme: dark)` 36–46, 이후 154·169·1244·1845·1873·1883·1945·1990 등 개별 보정). 수동 토글 · `data-theme` 없음.
- 본문 폰트 "IBM Plex Sans KR", 숫자 `.num` = IBM Plex Mono. 발주 = 남색, 샘플 = 청록(2278).

---

## 5. 외부 라이브러리 / CDN

| 라이브러리 | 위치 | 로딩 |
|---|---|---|
| Pretendard Variable v1.3.9 (jsdelivr) | 9 | `<link>` 고정 |
| Google Fonts: IBM Plex Sans KR / IBM Plex Mono | 7–10 | `<link>` 고정 |
| **ExcelJS 4.4.0** (jsdelivr) | 13851 `poLoadLibs` | 필요 시 동적 `<script>` — 품의서 생성, 협력사 설문 읽기(33935), 일정 엑셀 등 |
| **SheetJS xlsx 0.18.5** (jsdelivr) | 14135 | 목록 엑셀 받을 때 동적, 실패 시 CSV 대체(`csvFallback`) |
| Supabase REST/RPC | `SB_TOK.url` | 라이브러리 없이 `fetch` 직접 |

jQuery/React 등 프레임워크 없음 — 순수 DOM + 문자열 innerHTML 렌더(`esc()` 로 이스케이프).

---

## 6. 프런트 유지보수 팁

### 6-1. 편집 위치 찾기 (grep 키워드)
```bash
F=gas/company/PageHtml.html
grep -n '/\* ---------- ' $F            # 섹션 목차
grep -n 'function setView\|NAV_PAGE\|data-nav=' $F   # 메뉴·화면 추가
grep -n 'id="view-' $F                 # 화면 section
grep -n 'ESC_LAYERS' $F                # 새 모달 추가 시 등록
grep -n '\.apiXxx(' $F                 # 특정 서버 함수 호출처
grep -n 'RB_DIRECT\.apiXxx\|^    apiXxx:' $F   # 직접 저장 경로 존재 여부
grep -n 'BQ_OK\|GSR_READ\|MB_SNAP_FN' $F       # 새 읽기 함수 등록
grep -n '\bf614\b' $F                  # 작업 번호로 관련 변경 일괄 추적
```

### 6-2. 주석 관례
- **작업 번호 `fNNN`**(f16 ~ f822, 약 450종): 변경 하나에 번호 하나. 같은 번호가 서버 .gs · SQL(m200 등) · RB_BUILD(`…f822`)에도 쓰인다 → `grep -rn 'f614' gas/` 로 프런트·백엔드 변경을 한 번에 찾는다. 새 수정은 **다음 번호**(현재 최대 f822)를 붙이고 RB_BUILD 도 그 번호로.
- **날짜 · 요청자 표기**: `(2026-11-16 담당자 "저장 실패하는 모든 경우의 수")` 처럼 날짜 + 요청자 + 원문 인용. export 에서 실명은 `담당자`로 치환돼 있음(약 150곳). 왜 이런 규칙인지가 주석에 있으므로 **지우지 말고 덧붙일 것**.
- `/* ---------- 제목 ---------- */` = 섹션, `/* ---- 소제목 ---- */` = 하위, `/* ===== */` = 큰 덩어리(MA:BEGIN/END 처럼 짝 표시도 있음).
- "서버 xxx_ 와 같은 규칙" 주석이 달린 함수(`rbPayYm`, `rbSplitList`, `buildCmp`, 3760~ SHARED_RULES)는 **서버와 쌍으로** 고쳐야 한다.

### 6-3. 안전한 수정 절차
1. 쓰기 함수를 새로 만들면: 서버 .gs 에 `apiXxx` 추가 → 화면은 반드시 `gsr()` 로 호출(직접 `google.script.run` 금지 — 재시도·apiOnce·속도기록이 빠짐). 읽기라면 `BQ_OK`/`GSR_READ` 에 추가해야 짧은 재시도·묶음 대상이 된다(아니면 쓰기로 취급되어 apiOnce 경유).
2. Supabase 직접 경로(RB_DIRECT/MA/mb)가 있는 함수는 **서버 규칙과 SQL 함수(rb_*)를 같이** 바꾸지 않으면 두 경로 결과가 달라진다. 의심되면 `RB_DIRECT[name].when` 을 false 로 두면 서버 길로만 간다.
3. 새 모달은 `ESC_LAYERS`(3914)에 id 등록, 새 화면은 `setView` 목록(5875) + `#sbnav` 버튼 + `navSync`.
4. 개인용/회사용 분기: GWP(8622, 10494), MA/mb(회사만), "개인용이면 예전 서버 길" 주석(22697) — 두 판의 PageHtml 을 비교(diff)하며 수정할 것.
5. 배포 후 `RB_BUILD` 증가 → 열린 화면에 새 버전 안내. 화면 오류는 `apiPerfReport` 로 `_실행판_속도` 탭에 쌓이니 `?diag=perflog` 로 확인.
6. 파일이 크므로 편집기는 줄 단위(sed/패치)로, IIFE 의 괄호 균형을 깨지 않도록 `node --check` 로 스크립트 부분만 추출 검사 권장:
   `awk 'NR>3473 && NR<34795' PageHtml.html > /tmp/main.js && node --check /tmp/main.js`

### 6-4. "Page.js 에서 빌드된다"의 함의
Code.gs:84 주석: *"화면 HTML 은 PageHtml.html(배포할 때 Page.js 에서 만든다)"*. 그러나 저장소/export 에는 **Page.js 가 없다**(`find -name 'Page.js*'` 결과 없음).
- 원래는 로컬(clasp 등)에서 `Page.js`(템플릿/분할 소스) → `PageHtml.html` 생성 후 업로드하던 흐름으로 보인다. 원본 소스가 없으니 **지금은 PageHtml.html 이 사실상 유일한 원본**이다.
- 원작자가 Page.js 를 다시 빌드해 배포하면 PageHtml.html 을 직접 고친 내용이 **덮어써질 수 있다** → 담당자에게 Page.js 원본/빌드 스크립트 보관 여부를 확인하고, 없으면 PageHtml.html 을 기준으로 버전 관리(git)할 것을 합의.
- "서버 원본 함수를 그대로 넣는다(SHARED_RULES_JS_)"(3760) 영역과 `__MAF`(서버 함수 toString) 는 빌드/런타임에 서버 코드에서 복사되는 부분 — 서버 쪽 함수를 바꾸면 PageHtml 의 복사본도 같이 맞춰야 한다(SHARED_RULES 는 정적 복사, `__MAF` 는 doGet 시 자동).
- 반대로 HtmlService 는 `createHtmlOutputFromFile('PageHtml')` 로 **템플릿 평가 없이** 읽으므로(`<?= ?>` 미사용) 파일을 그대로 고쳐도 동작한다.
