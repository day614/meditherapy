# mc 작업 메모 (2026-11-30) — 재고 계획 · 세션/토큰 · GWP 화면 읽기를 사람이 안 기다리게

기준: `$S/base613`(@1365 f613). 결과: `$S/mc/work/` · `$S/mc/patch.diff` · SQL `$S/mc/sql/` · 시험 `$S/mc/test/`.
판 이름은 f614(mc) 로 적었다(통합할 때 바꿔도 됨). 배포 · push · 커밋은 하지 않았다.

**사용자용 한 줄**: 재고시트 입고예정 · GWP 칸(연결 · 회신 대기 · 디자인/포장 · 첨부 · 구매팀 확인) · 샘플 사진/견적서 목록 · 저장 세션/읽기 토큰을 Supabase 에서 바로 읽는다. 첫 화면에서 서버를 기다리는 일이 없어지고, GWP 사이트가 꺼져도(지금 402) 화면이 막히지 않으며 1분 작업이 GWP 를 쓸데없이 부르지 않는다.

## 1. 옮긴 것

| 서버 함수 (7일 실측) | 새 길 | 서버로 남는 경우 |
|---|---|---|
| apiStockPlan (185 · 8.0초) | 10분 작업 `stockPlanBuild_` 가 결과를 `rb_mc_pub` 'stock' 에 올림 → 화면 `mcStkTry` 가 바로 읽음 | 읽기 토큰 없음(개인용) · 사본 없음 · 1시간 넘음(서버 캐시와 같은 규칙) · 읽기 실패 |
| apiSbToken (41 · 8.2초) | doGet 이 HTML 에 `window.__MC_SB.tok` 로 넣음(apiSbToken() 그대로 · 12시간) | 넣어 준 토큰이 30분 안에 끝날 때(예전처럼 뒤에서 새로) |
| apiNoteSession (47 · 7.7초) | doGet 이 `__MC_SB.sess` 로 넣음(apiNoteSession() 그대로). 계정마다 50분 스크립트 캐시라 다시 열 때 Supabase 왕복 없음 | 브라우저에 더 새 세션이 있을 때 · 계정 다름 · 1시간 지난 세션의 뒤 새로 받기(예전 그대로 · 안 기다림) |
| apiGwpLinked (15) | 1분 작업 `mcGwpPublish_` → 'gwp:linked' | 사본 없음/20분 넘음 · 읽기 실패 |
| apiGwpWaitState (12) | 'gwp:wait'(전체 M) → 화면이 `M[pk] \|\| {}` | 위와 같음 + [GWP 다시 요청] 직후 한 번(`MC_SRV`) |
| apiGwpInfo (raw run) | 'gwp:in'(전체 M) → 화면이 서버와 같은 변환 | 위와 같음 |
| apiGwpFiles (55 · 5.2초) | 'gwp:att:<프로젝트키>' — apiGwpFiles · 1분 작업(gwpAttEnsure_ · gwpInSync_)이 GWP 상세를 읽을 때 같은 함수(`gwpcFilesOut_`)로 올림 | fresh(주소 만료 · 이미지 오류) · 받은 지 5시간 넘음(서버 캐시와 같은 규칙) · 연결 목록에 없음 |
| apiGwpCheckGet (52 · 5.3초) | 'gwp:chk:<프로젝트키>' — 마지막 상태를 바로 그리고, 2분 넘었으면 뒤에서 apiGwpCheckGet(안 기다림). GWP 꺼짐이면 다시 안 묻고 안내 줄 | 사본 없음(처음 연 프로젝트) |
| apiFileList (60 · 4.1초) | 화면이 저장소 rb-files 를 읽기 JWT 로 바로 list + sign(6시간) · GWP 상태는 'gwp:files' | 저장소 읽기 정책 없음(403) · gwp:files 사본 없음 · 실패 |
| apiGwpAttNow (63 · 7.2초) | 원래 기다리지 않는 뒤 호출 — 그대로 두고 GWP 꺼짐이면 화면 · 서버 둘 다 안 부름 | 기본(링크 첨부를 바로 맞추는 기능 유지) |
| apiGwpCheckSave (9.4초 쓰기) | GWP API 키가 서버에만 있어 서버 길 유지. 결과를 사본에 올림 · 402 면 바로 '꺼짐' 안내 | 늘 서버(쓰기) |
| apiGwpPending (5) · apiGwpStatus | 옮기지 않음 — 가져오기 창 · 관리자 설정(자동 연결 쓰기 · 키 끝자리)이라 드묾. 꺼짐이면 바로 안내(gwpFetch_) | 늘 서버 |

## 2. 원인 밝힘
- **apiStockPlan 148초 · 6천만 ms**: 서버 일은 캐시 읽기뿐(0.1초). ① 화면 기록(perfLog)은 묶음(apiBatch bg 줄)에 든 읽기마다 '부른 때 → 묶음 전체 응답'을 재서, 가운데 8초는 첫 화면 미리 받기 묶음 전체(apiItems 등) 시간이다. ② `setInterval(stkLoad, 30분)` 가 **숨긴 탭에서도** 돌아, 크롬의 숨긴 탭 타이머 늦추기(1분 단위)로 묶음 보내기(25ms 타이머)가 수십 초 밀림 → 148초. ③ PC 가 잠든 동안 부른 것은 깨어날 때 응답 — 6천만 ms ≈ 16.7시간(밤새). 사람이 기다린 시간이 아님. → 이제 화면은 서버를 안 부르고, 숨긴 탭은 건너뛰고 다시 보일 때(30분 넘었으면) 읽는다.
- **gwpOutTick_ 64초 · GWP 사용량**: `gwpCompIds_`(구성품 ID)가 실행마다(5분마다 보내기 · 15분마다 견적) **연결된 프로젝트마다 GWP 상세를 다시** 불렀다(48개 기준 시간당 수백 번). 업체 목록도 매번. → 구성품 ID 6시간 기억(GWP 에서 바뀐 프로젝트는 받기가 같은 상세로 새로 적음 · 실패는 기억 안 함), 업체 목록 10분 기억. 시험: 계획 세 번에 GWP GET 옛 판 4/4/4 → 새 판 3/0/0(계획 본문은 옛 판과 같음).
- **GWP 꺼짐(402)일 때 실제 피해**(고침): 샘플 · 일정 보내기 402 를 '내용 오류'로 보고 해시를 적어 6시간 멈춤 / 파일 보내기는 402 한 번에 시도 5로 **영영 멈춤** / f612 `gwpPushOnce_`(한 번뿐)가 402 로 아무것도 못 만들고 '끝'으로 찍힘. 화면은 칸이 '불러오는 중'에서 오류 글(HTML 본문)로 끝났다.

## 3. 고친 서버 함수 (회사 전용 파일 · 공용 파일은 typeof)
- 새 파일 **`McPub.js`**(회사만): mcPubOn_ · mcPubPut_ · mcPubPut1_ · mcPk_ · mcLinksOf_ · **mcSbBoot_**(doGet) · mcStockPub_ · **gwpDown_ / gwpDownNote_ / gwpDownSeen_ / gwpDownCode_ / gwpDownMsg_**(차단기: 402 · DEPLOYMENT_* 10분, 5xx · 연결 3분) · mcGwpX_ · mcGwpAttPub_ · mcGwpFilesMap_ · **mcGwpPublish_**(바뀐 것만 · 10분마다 시각 새로) · 변수 RB_MC_RAW.
- `Code.js` doGet: `__BOOT` 다음에 `window.__MC_SB`(typeof mcSbBoot_) — 개인용에선 함수가 없어 안 넣음.
- `Stock.js` stockPlanBuild_: 끝에 mcStockPub_.
- `Journal.js`: gwpqDirtyRun_ 뒤에 mcGwpPublish_ + jdm.
- `Supabase.js` SB_MIGRATIONS: m220_mc_pub · m221_mc_files.
- `Gwp.js`: gwpFetch_ · gwpDetail_ · gwpAttList_(+RB_MC_RAW) · gwpqGet_ 꺼짐 적기 / **gwpCompIds_ 캐시 + 새 gwpCompPut_** / gwpPrefetch_ · gwpAttEnsure_(첨부 사본 · 4.5시간) · gwpqDirtyRun_ · apiGwpAttNow 꺼짐 건너뜀 / **gwpVendors_ 10분 캐시(본문은 gwpVendors0_)** / apiGwpWaitState → **gwprStateAll_** 로 나눔.
- `GwpSync.js`: apiGwpInfo → **gwpInAll_** 로 나눔 · gwpsSync_ hard 에서 402 뺌 · gwpInSync_ 상세 → 구성품 ID · 첨부 사본 · gwpOutTick_ 꺼짐 건너뜀.
- `GwpCheck.js`: gwpProjRaw_ 꺼짐 · apiGwpFiles → **gwpcFilesOut_** 로 나눔 + 사본 · apiGwpCheckGet 꺼짐 + 사본 · apiGwpCheckSave 꺼짐 안내 + (다시 읽기 실패 때) 사본.
- `GwpFiles.js` gwpfSync_: 402 는 시도 5 로 안 셈 · 바뀌면 mc:gwpf 캐시 버림.
- `GwpPush.js` gwpPushOnce_(다른 세션 f612/f613 파일): 꺼짐이면 시작 안 함 · 목록이 402 면 표시(rb.gwpPush1130b) 지우고 멈춤 · **예전 기록이 '만듦 0 · 연결만 0' 이면 한 번 더**(rb.gwpPush1130mc).

## 4. 고친 화면 (PageHtml.html — 3-way 용 위치)
- 새 함수 묶음(전부 `mc` 접두어): `sbBomOk` 줄 바로 뒤(≈20558~20700) — mcSbOk · mcStr · mcPk · mcJ · mcAge · mcPubGet · mcStkTry · mcStkTick · mcGwpBase · mcGwpDown · mcGwpLinkedHas · mcGwpRead · mcGwpFiles · mcGwpChk · mcGwpNote · mcRbfPk · mcB64Dec · mcFileList · mcSessGet, 변수 MC_STK · MC_GB · MC_SRV · MC_SB0 (원본: `$S/mc/mc_block.js` 와 글자 그대로 같음).
- 한두 줄 바꾼 곳: `stkLoad`(첫 줄 뒤 `if (mcStkTry()) return;`) · stkLoad 의 30분 `setInterval` → `mcStkTick` · `spGwpCard`(apiGwpInfo 줄 → mcGwpRead("in") · apiGwpAttNow 조건에 `!mcGwpDown()`) · `gwpxLoad`(apiGwpFiles · apiGwpCheckGet 두 줄) · `gwpxInner`(머리 줄 뒤 `h += mcGwpNote(X);`) · `rbfLoad`(apiFileList 줄) · `gwpLinkedLoad`(apiGwpLinked 줄) · `gwprState`(apiGwpWaitState 줄) · [GWP 다시 요청] 성공 처리(`MC_SRV["wait:"…]=1`) · `SB_TOK` 초기화(localStorage 읽기 뒤 한 줄 — __MC_SB.tok) · `noteSess`(localStorage 읽기 줄 → `mcSessGet(NOTE_SS)`).
- 이름 중복 검사 비어 있음 · s0.js node --check 통과 · 모든 .js node --check 통과.

## 5. 새 SQL (live 에 안 보냄)
- **m220_mc_pub**: 표 `rb_mc_pub(k text pk, v jsonb, at timestamptz)` · RLS · 정책 **`rb_mc_pub_read`**(authenticated select) · anon 권한 없음 · authenticated 쓰기 없음(서비스 키만 씀).
- **m221_mc_files**: storage.objects 새 정책 **`rb_mc_files_read`**(authenticated select · bucket_id='rb-files'). 기존 정책은 안 건드림. 보안: apiFileList 도 권한 검사 없이 같은 사람들(회사 도메인 · 읽기 JWT 받는 사람)에게 같은 목록 · 서명 주소를 줬으므로 노출 범위 같음. 올리기 · 지우기는 서버 길 그대로.
- 공유 목록(rb_once ok[] · RB_ONCE_FN · rb_pj_do) 변경 없음(쓰기 함수 안 만듦).

## 6. 시험
- SQL(로컬 PG16 · DB `mc614` = sf2_both 사본 + 흉내 storage.objects): 두 번 적용 OK · authenticated 읽기 2줄/쓰기 거부 · anon 읽기 거부 · 파일 정책은 rb-files 만 보임 (`sql/run_rls.txt`).
- `test/harness.js`(TZ=Asia/Seoul node harness.js base613 work): 실제 서버 JS(node vm · 가짜 시트 · 가짜 GWP · 가짜 저장소) ↔ PageHtml 에 넣은 mc 함수 그대로(읽기는 Postgres 에 **authenticated 역할**로). **96가지 통과 · 실패 0** (`test/run.txt`, `test/results.json`):
  - 재고: 서버 apiStockPlan = 화면 사본 · 화면 서버 호출 0 · 옛 판 계산 = 새 판 · 1시간 넘음/토큰 없음/사본 없음 → 서버 길.
  - GWP: apiGwpLinked · apiGwpWaitState · apiGwpInfo 를 8가지 키(따옴표 · 공백 · 없는 키 · 빈 값)로 서버 = 사본, 옛 판 = 새 판(나눈 함수) · apiGwpFiles 3건 = 1분 작업 사본(at · ts 빼고) · 옛 판 = 새 판 · fresh/5시간/연결 없음 → 서버 · apiGwpCheckGet 2건 = 사본, 2분 안이면 GWP 안 부름, 오래되면 먼저 그리고 뒤에서 새로 · apiFileList 5가지 키 = 화면 직접(ts 빼고 · 서명 주소 · GWP 상태 · 이상한 이름/폴더/서명 실패 줄 포함), 정책 없으면 서버.
  - 호출 수 · 계획 같음(2번 참고). GWP 402: 바로 안내 · 꺼진 동안 1분 작업 GWP 호출 0 · 캐시 첨부는 그대로 · 보내기 해시 안 적음 · 파일 시도 안 셈 · gwpPushOnce_ 다시 · 화면 꺼짐 안내.
  - mcSbBoot_: 50분 안 같은 세션 · 다른 계정은 다른 세션 · 화면이 넣어 준 세션 사용(더 새것만 · 계정 다르면 안 씀) · `</script>` 깨기 막음.
- `test/ui.js`(Playwright 목업 · 18초): 옛 판 첫 화면 = apiNoteSession 1 · apiSbToken 2 · apiStockPlan 2(묶음 + 따로 다시) → **새 판 0**, Supabase rb_mc_pub 읽기 1번 · 화면 오류 0 (`test/run_ui.txt`).

## 7. 남은 위험 · 할 일
- 배포 순서: SQL m220/m221 이 1분 작업으로 적용돼야 사본이 생김. 그 전엔 화면이 전부 서버 길(안전).
- doGet: 50분에 한 번 계정마다 세션 만들기(Supabase POST 약 0.3~0.8초)가 첫 화면 HTML 에 더해짐. 나머지는 캐시 · 속성 읽기.
- 사본 신선도: gwp:wait · gwp:in · gwp:linked 는 서버 캐시(5~10분)와 같은 값을 1분마다 올림 → 서버보다 최대 ~1분 늦을 수 있음. [GWP 다시 요청] 직후는 서버 길.
- 구매팀 확인은 마지막 사본을 먼저 보여 주므로 2분~ 사이 GWP 에서 바뀐 상태가 1~5초 뒤 바뀌어 그려짐(초안 칸은 그대로 남음).
- 구성품 ID 6시간 기억: GWP 에서 구성품을 더하고 updated_at 이 안 바뀌면 component_id 가 최대 6시간 늦게 붙음(붙으면 해시가 바뀌어 다시 보냄). 업체 목록 10분.
- 첨부 사본 갱신(gwpAttEnsure_) 6시간 → 4.5시간: 그 작업의 GWP 상세 호출이 시간당 약 8 → 11번(구성품 ID 로 줄인 수백 번에 비하면 작음).
- 실 GWP 응답 모양 · 실 Supabase Storage 서명(signedURL 앞부분)은 흉내로만 확인 — 배포 뒤 화면에서 사진이 열리는지 한 번 보기. 안 열리면 403/모양 차이라 서버 길로 돌아감.
- 속도 기록 자체 문제(묶음 · 숨긴 탭 · 잠든 PC 시간이 섞임)는 고치지 않음 — 공용 perfLog 라 통합 담당 판단(예: `document.hidden` 인 동안 부른 읽기는 기록 빼기).
- 로컬 Postgres(/tmp/rbpg_once1)가 꺼져 있어 다시 켰다(같은 옵션).
