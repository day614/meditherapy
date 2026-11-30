# ma — 첫 화면 · 다시 읽기를 서버 없이 (f614 안)

**한 줄 요약(사용자용)**: 실행판을 열 때 · 저장 뒤 다시 읽을 때 · 남이 바꾼 체크/지급 줄을 받을 때 · 새 판 확인 때 Apps Script(3~8초)를 부르지 않고 브라우저가 Supabase 에서 바로(0.3~1초) 같은 화면을 만듭니다. 사본이 늦을 수 있는 때만 예전처럼 서버로 갑니다.

## 방식 — "서버 코드를 그대로 브라우저에서"
손으로 베낀 사본을 만들지 않았다. `doGet` 이 서버 함수 원본(`Function.toString`)을 묶어(`maBundle_` — 뿌리 `maBootCore_ · maProgOnly_ · maLinesOnly_ · maGetLines_` 에서 닿는 함수 208개 · 상수 78개 · 흉내 시트 원형 메서드, 약 147KB, 판마다 캐시) HTML 에 `window.__MAF` 로 넣고, 화면은 그것을 Supabase 사본 위에서 돌린다. 서버 함수를 나중에 고쳐도 화면이 자동으로 같은 코드를 쓴다(이미 있는 `SHARED_RULES_JS_` 와 같은 생각).
- 시트 = Supabase 사본: 서버 첫 화면이 이미 쓰는 `RB_READ_SB` 길(TabShim_/LinesShim_/SampleShim_ 흉내 탭)을 그대로 — 화면은 `sbGetAllRaw_` 를 `rb_ma_boot` 결과로 답한다.
- 속성 · 캐시 = 서버가 올린 목록만(`maConf.props` · `maConf.cache` — 설정 · 단계 사본 metaKey_, 머리글 hdr:status:v4 · keycols). 비밀값(SB_KEY · SB_JWT · SB_PAT · 슬랙 주소)은 목록에 없고 `MA_PROP_DENY` 로도 막음(시험: HTML 에 없음 확인).
- 그 밖의 시트 열기 · 잠금(=정리 쓰기) · 쓰기 · 외부 호출을 하려 하면 '서버 길' 표시 → 예전 google.script.run.
- 사람마다 값(me · isAdmin · canEdit)도 서버 함수(`isAdmin_` · `editorOk_`)가 같은 규칙으로 — me 는 DATA.me, 처음 열 때는 doGet 이 넣은 `__MA_ENV.me`.

## 옮긴 것
| 서버 함수 | 새 길 | 서버로 남는 조건 |
|---|---|---|
| apiBootstrap(0·1, po/sample) — 처음 열기(__BOOT 없을 때) · revalidate(저장 뒤 force · 10분 deep 포함) · 다른 탭 미리 받기 · 탭 바꾸기 · 일정 화면 | gsr `RB_DIRECT.apiBootstrap` → `maBoot` → `rb_ma_boot(mode,'boot')` + `maBootCore_` | 아래 '공통' · apiBootstrap(2)(전부 다시) · 진행 기록 옮기기 필요(`reconcileNeeded_`, 저장 권한 있을 때) · 담당 칸 맞추기 필요 · 실행판ID 겹침/빈칸 · 샘플 ID/빈 줄 정리 · 갈라진 샘플 진행 기록 |
| apiProgressOnly | `RB_DIRECT.apiProgressOnly` → `maProgOnly_`(rb_ma_boot 'prog') | 공통 |
| apiLinesOnly · apiGetLines | `RB_DIRECT.apiLinesOnly/apiGetLines` → `maLinesOnly_/maGetLines_`(rb_ma_boot 'lines') | 공통(발주 쪽 표시) |
| apiVer(5분마다 새 판 확인) | `checkVer` → `maVer` → `rb_ma_ver`(doGet 이 올린 rb_conf 'maBuild') | 묶음 없음 · maBuild 없음/읽기 실패면 10분 동안 예전 apiVer |
| apiSbToken(처음 열 때 4~8초) | doGet 이 같은 토큰을 `__MA_ENV.tok` 로 넣음 → SB_TOK | 없으면 예전 |

**공통 서버 길 조건**(SQL `rb_ma_boot` 가 `{off}` · 화면 `maOk`): 표시(maConf) 없음 · 그 모드 꺼짐(서버가 본: 발주 DB/지급/진행/샘플 Supabase 먼저 꺼짐 · 시트 앞섬 dirty · 상신 대기 원본이 Supabase 아님 · 부가정보 탭 읽기 실패 · `rb.maBoot=0` 끄개) · 표시가 10분 넘게 안 올라옴 · 설정/단계 캐시를 버린 뒤 새 표시 전(`maMetaGen` ≠ `maConf.mg`) · 진행 장부(pgJ)에 그 모드 건 · 읽기 열쇠 없음/만료 · 브라우저 시간대가 서울 아님 · 6초 안에 못 받음 · 401/404(10분 쉼). 흉내 탭이 꺼지는 조건(사본 없음 · 다른 판 · 머리글 다름)은 서버 코드 `tvVirtualLoad_` 등이 그대로 판단 → 실제 시트를 열려 함 → 서버 길.

**정리 쓰기**(진행 기록 옮기기 · 입고일정 변경 초기화 · 품의번호 자동 상신 · 담당 칸 맞추기)는 예전엔 화면의 10분 deep 다시 읽기가 했다 → 10분 작업 `maDeepTick_` 이 서버에서 `apiBootstrap(1)`(서버 전체 10분에 한 번 — 예전 rows:deepAt 규칙 그대로).

## 고친 곳 (3-way 합칠 때)
- **새 파일 `MaBoot.js`(회사만)**: `maBundle_ · maCodeOnly_ · maSer_ · maDocInject_ · maConfBuild_ · maConfPublish_ · maMetaOf_ · maMetaBump_ · maBuildMark_ · maTick_ · maDeepTick_ · maBootCore_ · maProgOnly_ · maLinesOnly_ · maGetLines_` + 목록 `MA_ROOTS · MA_STUBS(입출력 · 쓰기 길 막이) · MA_SVC · MA_PROPS · MA_RESET · MA_JS_BUILTIN`.
- `Code.js` `doGet`: `__BOOT` 넣기 뒤 한 줄 `if (typeof maDocInject_ === 'function') { inj += maDocInject_(); maBuildMark_(); }`.
- `Code.js` `cacheGenBump_`: 끝에 `if (kind === 'meta' && typeof maMetaBump_ === 'function') maMetaBump_();`.
- `Journal.js` `journalDrainRun_`(1분): `sm2Tick_` 줄 다음 `maTick_()`. `warmCaches`(10분): `warmBom_` 앞 `if (depOk ...) maDeepTick_()`.
- `Supabase.js`: 끝에 `SB_MIGRATIONS.push({ id: 'm200_ma_boot', … })`.
- `PageHtml.html`:
  - `sbTokLoad` 다음(`bootLate("b", sbTokLoad)` 앞): `__MA_ENV.tok` → SB_TOK 몇 줄.
  - 그 바로 뒤 새 블록 `/* MA:BEGIN … MA:END */`(함수 `maFbErr · maKst · maMe · maOk · maSdf · maEnv · maFetch · maRun · maBoot · maDirect · maInstall · maVer`, 변수 `MA` + `window.__MA` 점검용) 와 `maInstall();` 한 줄 — RB_DIRECT 에 apiBootstrap · apiProgressOnly · apiLinesOnly · apiGetLines 를 더함(when = maOk · apiBootstrap(2) 제외).
  - 처음 열기(저장본 없을 때) `nowRun(... apiBootstrap ...)` 을 `setTimeout(…, 0)` 으로 감쌈(RB_DIRECT · 열쇠가 준비된 뒤).
  - `checkVer`: `if (verBusy …)` 앞에 `if (sbOk && maVer()) return;`.
  - sbBoot(rb_boot 사본) · revalidate · refreshProgress · refreshLines 본문은 그대로(부르는 gsr 이 RB_DIRECT 로 감).
- 개인용: 화면 블록은 `__MAF` 가 없으면 안 돈다(예전 길). 서버 훅은 모두 `typeof`. MaBoot.js · m200 은 개인용에 넣지 않는다.

## 새 SQL — `m200_ma_boot`(Supabase.js 에 넣음)
- `rb_ma_boot(p_mode text, p_what text)` stable security definer · authenticated 실행 — 한 문장(한 스냅숏)에서 maConf(이유 뺌) · 그 모드 탭 줄(sheet_rows) · rb_ver · poPend. 꺼짐이면 `{off}`.
- `rb_ma_ver()` — rb_ver + rb_conf 'maBuild'.
- RLS 정책은 바꾸거나 더하지 않음(security definer 함수로 읽음). rb_conf 새 열쇠: `maConf` · `maMetaGen` · `maBuild`.
- **공유 목록(rb_once ok[] · RB_ONCE_FN · rb_pj_do)은 건드릴 것 없음**(읽기만).

## 시험 (`t/`, `TZ=Asia/Seoul node t/test.js` · 로컬 Postgres DB `ma1`)
실제 서버 JS 전부(node vm · 시트/속성/캐시는 흉내, Supabase 는 같은 가짜 자료)의 apiBootstrap(평소 길: 목록 캐시 있음 · 진행 다시 읽기) · apiProgressOnly · apiLinesOnly · apiGetLines ↔ 화면 새 길(PageHtml 에 실제로 들어간 MA 블록 + 서버가 만든 묶음 + 로컬 Postgres 의 실제 `rb_ma_boot`).
- 자료: seed 14가지(새 양식 · 옛 양식(종결 · 선금/잔금 · 회차 칸) · 저장 권한 있음/없음/관리자/배포자 · 주인 잃은 기록(보기 전용)) — 발주 37~114건 · 종결/취소/빈 상태/이상한 상태 · 날짜 칸(진짜 날짜 · '9/23' · '26. 10. 06' · 일련번호 · 글자 · 미래 날짜 ⚠) · 깨진 진행 JSON · 겹친 진행 줄 · 지급 줄 6종(빈 줄 포함) · 샘플 24~68줄(업체 · 회차 · 드롭/탈락/채택) · 상신 대기.
- **경우 263 · 같음 252 · 다른 칸 0 · 서버 길이어야 하는 11가지 모두 서버 길**(시트 앞섬 · 진행 장부 · 설정 바뀜 · 표시 10분 · 실행판ID 겹침 · 진행 기록 옮기기 · 담당 칸 맞추기 · 샘플 빈 줄 · 토큰 없음 · 시간대).
- `t/doget.js`: doGet 이 넣는 글자 — 묶음이 그대로 돌아 같은 결과 · 비밀값(서비스 키 · JWT 비밀 · 슬랙 주소) 없음 · `</script` 없음 · 2번째 doGet 은 캐시 묶음.
- `t/ui.js`(Playwright · 실제 PageHtml + doGet 주입 · google.script.run 가짜 · Supabase=로컬 Postgres): 처음 열기(저장본 없음) · 다른 탭 미리 받기 · 저장 뒤 다시 읽기(force) · 진행만 · 지급 줄만 · 새 판 확인 — **apiBootstrap · apiProgressOnly · apiLinesOnly · apiVer · apiSbToken 서버 호출 0**(rb_ma_boot 4 · rb_ma_ver 1) · 화면 오류 0.

## 남은 위험 · 할 것
- 묶음은 toString 으로 모은다 — 뿌리에서 닿는 서버 함수가 새 전역(최상위 `const/let`, 파일 맨 위 문장으로 만든 값)을 쓰기 시작하면 화면에서 ReferenceError → 조용히 서버 길(틀린 값은 안 나옴). `window.__MA.why` 로 이유 확인. 배포 뒤 `rb.maErr` 속성 확인.
- doGet 이 HTML 에 약 150KB 더(판마다 첫 doGet 이 만들고 캐시). Supabase 응답은 발주 DB 전체(수 MB 가능) — 6초 넘으면 서버 길.
- 새 판 알림: maBuild 는 새 판 화면을 누군가 처음 열 때 올라간다 → 배포 직후 아무도 안 열었으면 옛 화면의 새 판 안내가 그만큼 늦음(5분 뒤 다시 확인).
- 서버 길 저장 중 '할 일 대기열'(rb_pj_add)로 간 저장은 1분 작업 전까지 사본에 없다 — 서버 첫 화면도 같은 사본을 읽으므로 예전과 같음(진행 장부 pgJ 건은 서버 길).
- apiBootstrap 의 첫 화면 캐시(cachedBoot_)는 updatedAt 이 빠지는 등 느린 길과 모양이 조금 다르다 — 새 길은 느린 길(시트 새로 읽기)과 같다.
- 배포 순서: m200 적용(1분 작업) → 표시(maConf) 올라감 → 그때부터 켜짐. 끄개: 스크립트 속성 `rb.maBoot=0`.
