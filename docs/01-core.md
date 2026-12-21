# 01. 코어 · 플랫폼 레이어 분석 (발주 실행판)

> 대상 소스: `gas/company/` (회사용 내보내기, 빌드 `RB_BUILD = '2026-12-21f823'`)
> 범위: Code.gs(진입점·설정·권한·잠금·캐시) · Journal.gs(트리거·장부) · Diag/Perf/PerfRun/UfMeter/Audit/Verify(진단·측정) ·
> Keys · Updates · Share · Migrate · Fix*/Dbg* · SaveOnce · OrderGuard · Choices · Archive · Portal · Schedule
> 줄 번호는 이 내보내기 기준이다(`파일:줄`). 비밀 값은 소스에 하드코딩되어 있지 않다(아래 7-5 참고).

---

## 1. 전체 아키텍처

### 1-1. 요청 흐름

```
브라우저 ──GET──▶ doGet(e)                                   Code.gs:70
                  ├─ ?time / ?diag 이면: readConfig_ → isAdmin_ → diagRoute_(e)   Diag.gs:72 (관리자만)
                  ├─ journalTriggerEnsure_()  1분·10분 트리거 없으면 생성          Journal.gs:80
                  ├─ PageHtml.html 읽기 (HtmlService.createHtmlOutputFromFile)
                  ├─ buildMark_()  배포판 번호를 캐시/속성에 기록                   Code.gs:2069
                  ├─ </head> 앞에 <script> 주입
                  │    window.__BUILD = RB_BUILD, __EXEC = 웹앱 URL, __UPD = 최신 소식 id
                  │    window.__BOOT  = cachedBoot_('po', true)   (캐시가 다 있을 때만)   Code.gs:3023
                  │    window.__MC_SB = mcSbBoot_()  Supabase 읽기 JWT·저장 세션        McPub.gs:43 (회사만)
                  │    maDocInject_()  화면 직접 읽기용 서버 함수 원본 등              MaBoot.gs:163 (회사만)
                  └─ HtmlOutput (title '발주 실행판', viewport width=1280, favicon)
화면(PageHtml) ──google.script.run──▶ api*() 서버 함수
                  ├─ gsr() 래퍼: 쓰기는 apiOnce(rq, fn, {a,u}) 로 감싸 재시도 중복 방지  SaveOnce.gs:34
                  ├─ 읽기 묶음: apiBatch([{fn,args}]) 화이트리스트 30종                 Code.gs:2111,2148
                  ├─ 새 판 확인: apiVer() (p/l/r/n 변경 번호 + 빌드)                     Code.gs:2044
                  └─ 회사판은 일부 읽기/쓰기를 Supabase 직접(RB_DIRECT) 으로 우회
```

- `doGet` 은 첫 화면 데이터를 **캐시에 다 있을 때만** HTML 에 넣는다(시트를 여는 느린 길은 하지 않음). 없으면 화면이 `apiBootstrap` 을 따로 부른다.
- 문자열 주입은 `String.replace` 가 아니라 `indexOf('</head>')` + slice 로 한다(사용자 메모의 `$'`·`$&` 패턴 문제, Code.gs:105-107).
- 주입 JSON 은 `<`, U+2028/2029 를 이스케이프한다(XSS·파서 오류 방지).
- `apiBootstrap(force, mode)` (Code.gs:3066) → `apiBootstrap0_` (3082): lvl 0=캐시, 1=발주 DB 다시, 2=전부 다시. `RB_READ_SB=true` 로 Supabase 사본에서 먼저 읽고, 실패하면 시트로 한 번 더(`RB_BOOT_CAP`: 잠금 3초 제한).
- `setup_()` (Code.gs:240): 숨김 탭(`_실행판_프로세스/진행/샘플프로세스/샘플진행/설정`) 준비. 캐시 `setupdone:v3` + 속성 `rb.setupdone=v3` 로 한 번만. `RB.BLANK_SETUP` 이면 `blankTabs_()` 로 빈 양식 탭 생성(개인용).

### 1-2. appsscript.json

| 키 | 값 | 의미 |
|---|---|---|
| timeZone | Asia/Seoul | 모든 날짜 포맷 기준 |
| runtimeVersion | V8 | |
| webapp.executeAs | USER_DEPLOYING | **모든 사용자가 배포자 권한으로 실행** → 시트 공유 권한과 무관하게 서버에서 권한을 막아야 함(requireEditor_). UrlFetch·트리거 쿼터도 배포자 한 계정이 전부 부담 |
| webapp.access | DOMAIN | 회사 도메인 사용자만 접근. `Session.getActiveUser()` 가 이메일을 돌려주는 전제 |

### 1-3. 전역 설정 객체 `RB` (Code.gs:20-64)

| 키 | 값/예 | 의미 |
|---|---|---|
| `SS_ID` | (실행판 운영 시트) | 메인 스프레드시트("구매팀 업무 한판"). 개인용 빌드에선 개인 시트 ID 로 바뀜 |
| `BOM_SS_ID` | (BOM 배포 시트) | 다른 팀이 보는 기존 BOM 파일. Share.gs 가 값만 씀 |
| `PLAN_TAB`, `PLAN_HEADER_ROW`, `PLAN_SCAN_ROWS`, `PLAN_COLS` | '발주계획', 2, 1200, 32 | 옛 발주계획 탭(현재는 B안: 거의 안 씀, Keys.gs 주석) |
| `STATUS_TAB` | `_실행판_발주` | **발주 DB**(실행판ID 기준). 2026-10-04 발주현황에서 이관 |
| `LEGACY_STATUS_GID` / `_NAME` | 312572094 / '발주현황' | 옛 발주 DB — 이관 확인(?diag=verify)에서만 gid 로 찾음 |
| `STATUS_SCAN_ROWS`, `STATUS_COLS` | 1200, 80 | 읽기 범위 상한 |
| `BLANK_SETUP` | **회사 false / 개인 true** | 빌드 때 바뀜. 빈 양식 탭 생성(Code.gs:241), Share 대상 시트 전환(Share.gs:22), Supabase 끄기(Supabase.gs:11), AP 탭, 휴가 시드(Vacation.gs:19) |
| `T_AUDIT` / `T_AUDIT_SP` | `_실행판_변경이력` / `_실행판_샘플변경이력` | 변경 이력(HIST_HEAD 14열) |
| `T_STEPLOG`,`T_CHGLOG`,`T_ETALOG`,`T_INFOLOG`,`T_QPLOG` | 옛 이력 탭명 | PerfRun 정리용으로만 남음 |
| `AUDIT_HEAD`, `HIST_HEAD` | 열 머리글 배열 | 옛/새 이력 형식 |
| `T_PROCESS`,`T_PROGRESS` | `_실행판_프로세스`,`_실행판_진행` | 발주 단계 정의 / 건별 체크 상태 |
| `SAMPLE_TAB`(_OLD) | `_실행판_샘플`(옛 '샘플진행상황') | 샘플 원본, 옛 이름이면 `sampleTabRename_` 가 자동 개명 (Code.gs:154) |
| `T_SPROCESS`,`T_SPROGRESS` | 샘플 단계/진행 | |
| `SAMPLE_SCAN_ROWS`,`SAMPLE_COLS`,`PARTIAL_MAX` | 800, 22, 20 | 샘플 읽기 범위, 분할 입고 최대 회차 |
| `CHINA_KEYWORD`,`CHINA_MULTIPLIER` | '중국', 200 | 중국 업체 단가 환산 |
| `T_CONFIG`, `CONFIG_HEAD` | `_실행판_설정`, [키,값,설명] | 설정 탭 |
| `PROCESS_HEAD`, `PROGRESS_HEAD` | 머리글 배열 | 단계/진행 탭 형식 |

그 밖의 `RB_*` 전역은 기능별 파일에 흩어져 있다(예: `RB_KEY` Keys.gs:14, `RB_CHOICE` Choices.gs:6, `RB_AP` ApGen.gs:12, `RB_BOM_*` Bom.gs). 이름 규칙: 전역 상수 `RB_대문자`, 내부 함수 `xxx_`(밑줄 끝 = 비공개), 화면 호출 함수 `apiXxx`.

### 1-4. 연결된 스프레드시트 (이름 · 역할만)

| 상수 | 위치 | 역할 |
|---|---|---|
| `RB.SS_ID` | Code.gs:21 | 실행판 운영 시트(모든 `_실행판_*` 숨김 탭, 발주 DB, AP, 원가표, 구매포털 탭 등) |
| `RB.BOM_SS_ID` | Code.gs:22 | 배포용 BOM 파일('원가검색_자동', '실행판 최종 BOM' 탭에 값만 씀) |
| `RB_STOCK_SRC[]` (메디/히디프) | Stock.gs:11-12 | 브랜드별 재고 시트(입고예정 읽기) |
| `RB_STOCKSCAN_SS_ID` | Diag.gs:15 | ?diag=stockscan 기본 대상(메디 재고 시트) |
| `RB_SPEC_SS_ID` | Perf.gs:10 | 데이터사양(디자인) 시트 — ?diag=bomproto |
| `RB_COPY_SS_ID` | PerfRun.gs:9 | 시안(사본) 시트 — 쓰기 성능 측정은 SS_ID 가 이것일 때만 |
| 속성 `rb.archiveId` | Archive.gs:8 | '실행판 기록 보관' 파일(없으면 자동 생성) |
| 속성 `rb.perfDigestId` | Audit.gs:70, PerfRun | 속도/데이터 점검 요약 파일(없으면 점검 생략) |

### 1-5. 빌드 번호 `RB_BUILD` 와 배포

- 정의: `Code.gs:2037` `var RB_BUILD = '2026-12-21f823';` — 형식 `YYYY-MM-DD` + `f` + 일련번호. **화면 코드를 바꿔 배포할 때마다 손으로 올린다.**
- 비교는 `buildCmp_` (Code.gs:2082, 숫자는 숫자로 비교). Supabase 사본 신뢰 기준은 일련번호만 본다: `mirrorBuildOk_` (f 번호 ≥ `RB_MIRROR_MIN_N=150`, Code.gs:2040-2041).
- 흐름:
  1. `doGet` → `buildMark_()` : 캐시 `rb:build`(가장 새 판), 속성 `rb.buildDeployed`(배포판) 기록.
  2. 열린 화면은 `apiVer()` 로 `b`(서버 코드 판)·`bc`(캐시의 최신 판)·`age` 를 받아, `__BUILD` 와 다르고 `age > RB_NEWBUILD_WAIT(10분)` 이면 "새 버전 — 새로고침" 안내.
  3. `buildAge_()` (2055): 판이 처음 보인 시각을 속성 `rb.buildSeen` 에 → 연속 배포 시 안내가 여러 번 뜨지 않게.
  4. 트리거는 **배포판이 아니라 HEAD(마지막 저장 코드)** 로 돈다. 그래서 데이터를 고치는 정리 작업은 `deployedBuildOk_()` (2093: `rb.buildDeployed === RB_BUILD`) 일 때만 실행. 즉 **코드 저장 후 새 배포 + 웹앱을 한 번 열어야** 1분/10분 작업의 정리 묶음이 돈다.
- `PageHtml.html` 은 소스(Page.js, 이 내보내기에 없음)에서 빌드 때 생성된다. `SHARED_RULES_JS_` (Code.gs:4884)가 서버 규칙 함수(`itemKey_`, `stepDoneSrv_`, `dateSlots_` 등 11개)를 화면에 복사하는 용도 → **이 함수들을 고치면 PageHtml 도 다시 빌드해야** 서버·화면 판단이 일치한다.
- 업데이트 소식: `Updates.gs` 의 `RB_UPDATES_()` 배열 맨 앞에 추가, `UPD_LATEST_ID_()` 가 `__UPD` 로 주입.

---

## 2. 권한 · 잠금 · 캐시

### 2-1. 권한 모델 (Code.gs:519-603)

| 함수 | 줄 | 판정 |
|---|---|---|
| `me_()` | 525 | `Session.getActiveUser().getEmail()` (트리거가 대리 저장 시 `RB_ME_AS`) |
| `owner_()` | 532 | `Session.getEffectiveUser()` = 배포자 |
| `isAdminFast_(adminEmails, owner)` | 537 | me == 캐시된 배포자 **또는 현재 배포자** **또는** `admin.emails` 목록(쉼표·세미콜론·공백 구분, 소문자) |
| `isAdmin_(cfg)` | 546 | 위를 설정값으로 |
| `requireAdmin_()` | 550 | 설정 읽고 아니면 throw '관리자만 변경할 수 있습니다.' |
| `requireAdminFast_(mode)` | 4832 | 캐시 meta 로 판정(시트 안 엶) |
| `requireEditor_()` / `canEdit_()` / `editorOk_()` | 562/573/583 | `edit.emails` 가 **비어 있으면 누구나 저장 가능**, 있으면 목록 + 관리자만. 실행 내 1회 통과 후 `RB_EDITOR_OK=true` |
| `requireTriggerOrAdmin_(e, handler)` | 594 | 트리거 핸들러(밑줄 없는 공개 함수)를 `e.triggerUid` 로 진짜 트리거인지 확인, 아니면 관리자만 |

- 공개 함수(밑줄로 끝나지 않는 함수)는 **모두 `google.script.run` 으로 호출 가능**하다. 쓰기 api 는 반드시 첫 줄에서 `requireEditor_()`/`requireAdmin_()` 를 불러야 한다(Keys.gs 의 `apiXxx` → `apiXxx0_` 패턴 참고).
- 화면에 넘기는 권한 값: `cfgView_` (Code.gs:3204) + `bootResult_` 의 `isAdmin`, `canEdit`, `editOpen`(edit.emails 비어 있음 경고).

### 2-2. 설정 탭 `_실행판_설정` 키 목록

`readConfig_()` (Code.gs:392)는 A열=키, B열=값을 맵으로 읽고(같은 키가 여러 줄이면 **마지막 줄** 우선), 회사판은 `csetOverlay_` 로 Supabase(rb_cset) 원본을 덮어쓴다. 쓰기는 `writeConfig_`(잠금) / `writeConfigNoLock_` (404/411), 쓴 뒤 `meta:` 캐시를 버린다.

| 키 | 쓰는 곳 | 의미 |
|---|---|---|
| `admin.emails` | apiSaveConfig, isAdmin_ | 관리자 이메일 목록 |
| `edit.emails` | apiSaveConfig, editList_ | 저장 가능자(비면 전원) |
| `dates.stepTitle` / `dates.stepId` | cfgView_ | 날짜 입력 기준 단계(기본 '상신') |
| `edit.stepTitle` / `edit.stepId` | cfgView_ | 정보 수정 기준 단계(기본 '입고') |
| `order.stepId` | cfgView_ | 발주 단계 지정 |
| `fx.CNY`, `fx.USD` | apiSaveConfig(검증 >0) | 환율(기본 200 / 1400). 바뀌면 `bomFxSync_` |
| `links.json` | apiSaveLinks (Code.gs:494) | 링크 목록 [{key,label,url,portal}] |
| `link.<bom/itemcode/form/amaranth/status/design/podir/hanpan/stock>` | readLinkDefs_ | 옛 형식 링크(links.json 없을 때만) |
| `list.cat`, `list.brand`, `list.channel`, `list.team` | Choices.gs:6-11 | 드롭다운 고정값 |
| `list.channelByBrand` | Choices.gs:13 | '메디: B2B, B2C, D2C / 히디프: run, new' |
| `list.sample.make/spec/kind/dept` | Choices.gs:51-56 | 샘플 드롭다운 |
| `list.vendor` | (업체 목록) | |
| `lines.on` | ApRun/Verify | 지급 줄 전환 여부(Y 이후 시트 AP 로 되돌릴 수 없음) |
| `ap.source`, `ap.lastRun`, `ap.lastAuto` | ApRun.gs | AP 생성 주체('sheet'/'runboard'), 마지막 실행 |
| `db.migratedAt` | ApRun.gs | 발주 DB 이관 시각 |
| `gwp.replySince` | Gwp 계열 | GWP 회신 기준 시각 |

설정 탭 외 **스크립트 속성**이 사실상 두 번째 설정 저장소다: `rb.*` 키 232종(상태·마커·장부), `SB_*` 기능 플래그(`SB_PODB_FIRST`, `SB_LINES_FIRST`, `SB_SAMPLE_FIRST`, `SB_BOM_FIRST`, `SB_PG_FIRST`, `SB_SP_FIRST` …), 비밀(`SB_KEY/SB_PAT/SB_JWT/SB_ANON`, `GWP_API_KEY`, `QC_*_API_KEY`, 슬랙 토큰). 공지는 `rb.notice`.

### 2-3. 잠금(LockService) 패턴

- **단일 스크립트 잠금**을 쓴다(`getDocumentLock` 없음). 진입점 `pdLock_()` (TabShim.gs:673) = 가상 저장 트랜잭션 중이면 `tvLock_()`, 아니면 `LockService.getScriptLock()`.
- `waitLock_(lock, maxMs)` (Code.gs:2244) — 사람 저장용:
  - 가상 저장(`RB_BV/RB_SV/RB_CV/RB_TVX.state==='tx'`) 안이면 다시 잡지 않음(중첩 잠금 해제 방지).
  - 기본 최대 180초(`RB_LOCK_MAX` 0이면), 첫 화면 읽기 중이면 3초.
  - 기다리는 동안 캐시 `lk:userWait` 를 3초마다 갱신 → 트리거가 비켜 줌.
  - 20초 이상 기다리면 `_실행판_속도` 탭에 '잠금 오래 기다림' 기록, 시간초과 메시지에 `lk:who`(잠금 쥔 함수) 표시.
- `bgTryLock_(lock, ms, label)` (2223) / `bgYield_(t0, budget)` (2239) — 트리거(`RB_IS_BG=true`)용: 사람이 기다리면 잡지 않거나 즉시 놓고, 20초 예산 넘으면 남은 일은 다음 1분으로.
- `repTryLock_` (2208): 사본 맞추기는 1.5초(읽기 모드)/8초만 시도, 실패 시 `rb:repSkip` 기록 후 건너뜀.
- `lockWhoMark_` (2273): 잠금을 잡은 함수 스택을 `lk:who` 에 10분 기록(원인 추적).
- `SaveOnce.gs:43` 만 `getUserLock()` 사용(같은 사용자 같은 요청 동시 시작 방지, 5초).
- **주의:** 같은 실행 안에서 이미 잠금을 쥔 상태로 다른 함수가 `getScriptLock().tryLock()`→`releaseLock()` 하면 바깥 잠금까지 풀린다. 그래서 `triggerEnsure_(…, useLock=false)`, `journalAdd_(…, noLock)`, `sampleTabRename_` 등이 잠금을 일부러 안 잡는다. 새 코드도 이 규칙을 따라야 한다.
- 일부 파일(ItemBc, QcConv, MatInb, Mst*Db 등)은 `waitLock_` 대신 `lock.waitLock(20000)`/`tryLock` 을 직접 쓴다 — 통일 후보.

### 2-4. 캐시(CacheService) 키 규칙

모두 `getScriptCache()`(사용자·문서 캐시 미사용). 큰 값은 `cachePut_` (Code.gs:2977)가 25,000자 조각(`RB_CACHE_CHUNK`, 2907)으로 나눠 `key:0..n-1` + `key:n`(조각 수)로 저장, 최대 120조각(`RB_CACHE_MAX_PARTS`, 2909). `cacheGet_` (2911)은 한 조각이라도 없으면 null. 기본 TTL `RB_TTL=21600`(6시간, 최대치).

| 키 | 의미 |
|---|---|
| `meta:v10:{po\|sample}` | 설정+단계 묶음(`metaKey_`, 2973). 형식이 바뀌면 v 번호를 올린다 |
| `rows:v36:{mode}` | 발주/샘플 목록(`rowsCacheKey_`, 3189) — 형식 변경 시 v 올림 |
| `prog:v2:{mode}` | 진행 기록(체크·메모·날짜) — `progCachePatch_` 로 제자리 수정 |
| `meta:gen`, `rows:gen` | 세대 번호 — `cacheDrop_` 시 올려 느린 읽기가 옛 값을 다시 담지 않게(`cacheGenSame_`) |
| `rows:at:{mode}`, `prog:at:{mode}`, `rows:deepAt:{mode}` | 캐시 생성 시각, 10분 내 전체 재읽기 공유 |
| `rb:ver:{p\|l\|r\|n}` | 변경 번호(`bumpVer_`, 2008): p=진행, l=지급 줄, r=발주 DB, n=공지. 화면이 15초마다 비교 |
| `rb:build`, `rb:buildDep`, `rb:bseen`, `rb:stepsv` | 빌드/새 판 안내 |
| `lk:who`, `lk:userWait` | 잠금 추적/양보 신호 |
| `j:trig2`, `jd:busy` | 트리거 존재 확인(6시간), 1분 작업 겹침 방지(240초) |
| `setupdone:v3`, `tabhd:*`, `keycols:v4:*`, `doccols:v2:*` | 탭 준비/머리글 위치 기억 |
| `once:<rq>` | apiOnce 결과(30분) |
| `dtok:<uuid>` | 진단 적용 1회용 토큰(300초) |
| `daily:dirty`, `daily:datadirty` | 일일보고 재계산 표시 |
| `aud:*`, `perf:*`, `uf:yyMMddHH`, `uf:flushAt` | 점검·속도·UrlFetch 셈 |
| 그 밖 접두사 | `sb:`(46회) `bom4:` `bom:` `gwp*:` `ap:` `cl:` `ln:` `sm:` `od:` `mb:` `ma:` `mc:` `cset:` `stock:` `costtab:` `slack:` 등 기능별 |

캐시 제거는 반드시 `cacheDrop_(key)` (2934)를 쓸 것 — `:n` 만 지우고 세대 번호·Supabase 읽기 사본(`mbCdBump_`)·품목 dirty 표시까지 같이 처리한다.

---

## 3. 트리거 목록

`ScriptApp.newTrigger` 생성 지점은 6곳뿐이다(전수 grep). 모두 배포자 계정 소유.

| 핸들러 | 종류·주기 | 생성 위치 | 생성 시점 | 역할 |
|---|---|---|---|---|
| `journalDrain` | 시간, **매 1분** | Journal.gs:83 | `journalTriggerEnsure_` — doGet 마다, 장부 기록 시, warmCaches | 진행 기록 장부(`j1:` 속성) → 시트 반영 + 약 50개 하위 작업(Supabase 할 일 반영·자체 시험·사본 맞추기·GWP 연동·발주일 지킴·첫 화면 캐시 데우기(6~24시)·데이터 점검(1시간 1회)·AP 미룬 작업·**일회성 Fix 함수들**). `jd:busy` 로 겹침 방지, 단계별 시간 `rb.jdLast`/`rb.jdSlow` |
| `warmCaches` | 시간, **매 10분** | Journal.gs:84 | 위와 같음 | 첫 화면 캐시 채우기(`warmBoot_`), BOM·재고·일일보고 데우기, Supabase 전체 맞추기, 속도 요약, (배포판일 때) 단계 V2 이관·ID 채우기·발주일 지킴·BOM 이름 동기화·월간 기록 보관(`archiveMonthly_`, 새벽 1~5시) |
| `apDailyRun` | 시간, 매일 20시(KST) | ApRun.gs:118 | 관리자가 `apApSetSource('runboard')` | `ap.source==='runboard'` 일 때 AP 갱신 + 매입금액 스냅샷 |
| `apRebuildDeferred` | 시간, **1회** 60초 후 | LinesWrite.gs:800 | 저장 후 `apRebuildSoon_` (캐시 `ap:soon` 5분) | AP 다시 쓰기를 저장 응답 밖으로 미룸. 실행 시 자기 트리거 삭제 |
| `onPlanEditRB` | 스프레드시트 onEdit | Code.gs:2882 | 관리자 `installDocWatch()` / `apiDocWatch(true)` | 사람이 발주 DB/발주계획의 품의번호를 입력하면 상신 자동 체크 대기열(`rb.docq`), 샘플·발주 DB 직접 수정 시 캐시/사본 무효화 |
| `onBomEditRB` | 스프레드시트 onEdit | Bom.gs:3102 | `bomEditTriggerEnsure_` (warmBom_ 경로, `bomtrig:ok`) | BOM·지급·샘플·마감·이슈/품질/품목링크 탭을 사람이 직접 고치면 Supabase 사본을 '시트 앞섬'으로 표시 |

- 중복 방지: `triggerEnsure_(handler, create, useLock)` (Journal.gs:95) — 확인 후 생성, 여러 개면 고유 ID 가장 작은 것 하나만 남김.
- 단순 트리거(`onOpen`, `onEdit`, `doPost`)는 없다.
- `?diag=trigs` 로 현재 트리거 목록 확인. 단, `getProjectTriggers()` 는 **호출한 사용자 소유 트리거만** 보인다(ApRun.gs:63 주석) — 관리자가 여러 명이면 편집기 '트리거(모든 사용자)' 화면에서 확인할 것.

---

## 4. 진단 라우트 (`?time`, `?diag=`)

모두 `doGet` 에서 관리자 확인 후 `diagRoute_` (Diag.gs:72)로 간다. 모르는 이름이면 일반 화면. 응답은 JSON 텍스트.
**데이터를 바꾸는 진단**은 `diagApplyRoute_` (Diag.gs:53)로 감싸 "미리보기 → 1회용 적용 주소(`&apply=1&tok=`, 5분, 연 사람·같은 파라미터만)" 2단계다(CSRF 방지).

| 라우트 | 성격 | 용도 |
|---|---|---|
| `?time=1[&force=&mode=]` | 읽기 | apiBootstrap 단계별 시간 |
| `verify` | 읽기 | 설정·트리거·탭, 발주 DB ID 중복, 지급 줄, AP 재계산 대조, 옛 발주현황 대조(Verify.gs) |
| `perf`, `perfreads`, `perflog`, `perfboot`, `perfj` | 읽기 | 탭 읽기 시간·수식 수, 읽기 api 시간, 화면 보고 속도, 첫 화면, 장부 |
| `perfwrites`, `perfw`, `perfsave` | 쓰기 측정 | **시안 시트(RB_COPY_SS_ID)에서만** |
| `savebench` | 적용형 | 지급 줄 저장 속도 비교(운영 시트에 동일 값 재저장) |
| `trigs` | 읽기 | 트리거 목록 |
| `owner&name=&since=` | 읽기 | 담당자 건이 화면에서 빠진 이유 + 변경이력 |
| `sample&q=`, `prog&id=`, `hist&q=` | 읽기 | 샘플 탭 구조/누락, 진행 기록, 이력 검색 |
| `etanolines` | 읽기 | 입고예정 있는데 지급 줄 없는 건(AP 누락) |
| `stockrows`, `stockplan`, `stockscan` | 읽기 | 재고 시트 읽기 점검 |
| `bomrows`, `bomtabs`, `bomget`, `bomdiff`, `bomfx`, `bomaudit`, `bomscan`, `bomproto`, `bomcmp` | 읽기 | BOM 점검/설계용 |
| `bomdroprow`, `bomdrop` | 적용형 | BOM 줄 삭제(Migrate.gs 도구) |
| `bomckfill`, `bomfxsync`, `compfollow` | 적용형 | BOM 체크/환율/구성 완제품 값 동기화 |
| `itemspec`, `regmigrate`, `itemunmerge`, `itemrename` | 적용형 | 품목 DB 정리(ItemFill/ItemMaster) |
| `dbbackupdel` | 적용형 | 백업 탭 영구 삭제 |
| `archive` | 적용형 | 12개월 지난 기록 → 보관 파일 |
| `aptime`, `apstatus` | 읽기 | AP 생성 단계 시간/상태 |
| `tabprofile&tab=`, `refscan&name=`, `dvscan` | 읽기 | 탭 양식, 탭 참조 수식 찾기, 데이터 확인 규칙 점검 |
| `gwpq`, `gwpout`, `gwpsync` | 적용형 | GWP(그룹웨어) 보내기 |
| `gwpstat`, `gwpfile`, `gwpdocs`, `gwpprobe(2,3)` | 읽기 | GWP 연동 상태/설계 |

---

## 5. 파일별 설명 (범위 내)

| 파일 | 줄 | 설명 |
|---|---|---|
| Code.gs | 4890 | 핵심. `RB` 설정, `doGet`, 시트 헬퍼(`ss_`,`sheet_`,`tab_`,`statusSheet_`), 단계/설정/권한, 발주계획·발주 DB·샘플 읽기, 진행 상태 저장, 변경 번호, `apiBatch`, 잠금, 품의번호 감지 트리거, 캐시, `apiBootstrap`, 단계 완료/날짜 연동, 발주 정보 수정, `apiSaveConfig/Steps` |
| Journal.gs | 679 | 진행 기록 장부(스크립트 속성 `j1:`) + `journalDrain`(1분) · `warmCaches`(10분) 트리거 본체, `triggerEnsure_`. 사실상 **백그라운드 작업 스케줄러** |
| Keys.gs | 1492 | 실행판ID·진행상태(계획→상신→승인→발주→종결/취소)·새 발주 등록·코드/바코드·품목 DB·상신 대기·발주 취소/재기안. `apiX → pdVirtual_ → apiX0_` 래핑(Supabase 먼저) |
| Diag.gs | 575 | 진단 라우터 + 1회용 적용 토큰 + 일부 진단 본체(owner/sample/etanolines) |
| Perf.gs | 376 | ?diag=perf: 탭 크기·수식(휘발성 함수·실행판 탭 참조) 분석, bomproto |
| PerfRun.gs | 416 | 속도 측정·기록(`_실행판_속도` 탭, `perfLog_`), 화면 보고(`apiPerfReport`), 요약 파일 탭 쓰기(`perfDigest_`, `sheetAudit_`) |
| UfMeter.gs | 81 | (회사만) UrlFetch 호출 수를 호출 스택 태그별로 세어 `_실행판_호출수` 탭에 10분마다 기록, 1분 작업 헛호출 줄이기(`RB_PEND`) |
| Audit.gs | 603 | 데이터 점검(읽기만): Supabase 사본 ↔ 시트 칸 비교, ID 중복, 기록된 실패 수집 → 요약 파일 '데이터 점검' 탭. 1시간 1회, 25초 예산으로 이어 돌기 |
| Verify.gs | 179 | ?diag=verify 교차 확인(설정·발주 DB·지급 줄·AP·옛 발주현황) |
| Updates.gs | 783 | 사용자용 업데이트 소식 데이터(`RB_UPDATES_`) + `apiUpdates`, `UPD_LATEST_ID_` |
| Share.gs | 289 | 배포용 BOM 파일에 '원가검색_자동'·'실행판 최종 BOM' 값만 쓰기(원가표 갱신 시). 버전 마커 `rb.shareBom8` |
| Migrate.gs | 353 | 이관 잔존물: `dbMigratePlan_`(verify 가 사용), `RB_BOM_MOVE_TABS`(bomcmp), BOM/백업 수리 도구 |
| SaveOnce.gs | 108 | `apiOnce(rq, fn, pack)` — 화면 재시도 시 같은 쓰기 중복 실행 방지(결과 30분 캐시, 실행 중이면 20초 대기) |
| OrderGuard.gs | 115 | 발주일이 저장 후 빈칸이 되는 현상 감시: 3일간 `rb.ordguard` 로 지켜보고 지워지면 복구 + `rb.ordwipe` 기록 |
| Choices.gs | 161 | 드롭다운 고정값(`list.*`) 읽기/저장, 목록 밖 값 저장 차단, 브랜드별 채널 |
| Archive.gs | 140 | 변경이력·BOM변경이력·매입금액 스냅샷 로그 중 12개월 지난 줄을 보관 파일로 이동(월 1회, 새벽, 탭당 5,000줄) |
| Portal.gs | 155 | '구매포털' 탭(링크·로그인·업체 담당) 보기/편집. 비밀번호는 편집자에게만 전송 |
| Schedule.gs | 138 | 일일보고 [제품별 일정관리] 엑셀용 행 생성(`apiScheduleRows`) |
| Fix1207/1210/1211/1215/1216/1217.gs | 각 50~1000 | 특정 날짜 담당자 요청 데이터 1회 수정(아래 6절) |
| Dbg1217.gs | 30 | 일일보고 입고 누락 1회 진단 → `_실행판_진단` 탭 |

---

## 6. 일회성 패치 파일(Fix*, Dbg*, Migrate) 의 성격과 의견

### 6-1. 동작 방식
- 모두 `journalDrainRun_` 에서 **매 1분** 호출된다(Journal.gs:474-488). 각 함수는 첫 줄에서 속성 `rb.fixNNNNx` 를 보고 있으면 즉시 return, 없으면 `'start …'` 를 먼저 적고 실행 → 결과를 같은 속성에 남긴다. 대부분 `deployedBuildOk_()` 일 때만 실행.
- 대상이 하드코딩된 ID(실행판ID, 샘플ID, 품목코드)이고, "그사이 사람이 바꿨으면 건드리지 않음" 검사가 있다.

| 함수 | 파일 | 내용 | 결과 속성 |
|---|---|---|---|
| fix1207Doc_, fix1207b_~e_ | Fix1207.gs | 지워진 품의번호 복구, BOM 파일 옛 줄 삭제 등 | rb.fix1207Doc, rb.fix1207b~e |
| fix1210a_~c_ | Fix1210.gs | 샘플안 이동, 이력 시각 빈칸 채우기(대형 데이터 배열 `RB_FIX1210B` 때문에 69KB) | rb.fix1210a~c |
| fix1211a_ | Fix1211.gs | 미사용 채번 자재코드 26개 품목 DB 삭제 | rb.fix1211a |
| fix1215a_~c_ | Fix1215.gs | 재고 매칭 코드 교정, 초도 차수 교정 | rb.fix1215a~c |
| fix1216a_ | Fix1216.gs | 종결 건 품목코드 교정 | rb.fix1216a |
| fix1217a_ | Fix1217.gs | 웰코스 오버캡 단가 중복 제거 | rb.fix1217a |
| dbg1217a_ | Dbg1217.gs | 진단 덤프(**deployedBuildOk_ 검사 없음**) | rb.dbg1217a |
| vevImport1209_/b_, vevFix1209c_ | VevImport1209.gs(범위 외) | 협력사 평가 이관 | — |

### 6-2. 의견
- **이미 실행 완료된 것으로 보이는 함수는 제거 후보.** 운영 속성 `rb.fix*` 값이 `done…`/`skip…`/`already…` 인지 확인 후, ①Journal.gs 호출 줄 삭제 → ②파일 삭제 순으로 정리. Journal.gs:421 주석에도 "새 1회성 정리를 넣을 때는 기한(Date.parse)을 같이 걸고, 끝나면 뺀다"는 규칙이 있으나 현재 호출들은 기한 없이 남아 있다.
- 비용: 남아 있는 15개 호출은 매 분 각각 `getProperty` 1회 → 하루 약 2만 회의 속성 읽기가 낭비된다(속성 서비스 일일 쿼터 소모). 정리 효과가 크다.
- 결과 속성(`rb.fix*`, 18종)은 기록으로 남겨도 무방하나, 스크립트 속성 총량 500KB 한도를 장부(`j1:`/`h1:`/`jd:`)와 공유하므로 오래된 것은 지우는 편이 좋다.
- 개인용 빌드에서는 하드코딩된 ID 가 없으므로 `no row`/`skip` 으로 끝나지만, 역시 매 분 호출 비용이 있다.
- **Migrate.gs 는 유지**: `dbMigratePlan_` 이 ?diag=verify 의 옛 발주현황 대조에, BOM 수리 도구가 진단 라우트에 쓰인다. 이관 대조가 더는 필요 없다고 합의되면 verify 6번 항목과 함께 제거 가능.
- **Dbg1217.gs** 는 진단이 끝났으면 즉시 제거(가드 없이 HEAD 로 돈다).
- 참조 0건 함수(정적 분석, 동적 호출 가능성 있음): `ufQuotaErr_`(UfMeter), `diagBomProd_`, `diagBomProds_`, `gwpRefill_`, `gwpReqLink_`, `gwpProbe3Dump_`, `gwpAttProbe_`, `gwpDownErr_`, `requeueIds_`, `maCacheKeys_`, `slackSampleDueSend_`, `podbForget_`, `sampleRepApplyBySid_`, `apiProgPoFirst` — 편집기 수동 실행용인지 확인 후 정리 후보.

---

## 7. 유지보수 시 주의점

### 7-1. 전역 네임스페이스 충돌 검사 (실측)
Apps Script 는 모든 .gs 파일이 하나의 전역 스코프를 공유한다. 같은 이름의 함수가 두 파일에 있으면 **파일 로드 순서상 나중 것이 조용히 이긴다.**

```
grep -ohE "^function [A-Za-z0-9_$]+" *.gs | sort | uniq -d   → 결과 없음 (최상위 함수 1,831개, 중복 0)
grep -ohE "^var [A-Za-z0-9_$]+" *.gs | sort | uniq -d        → 결과 없음
함수명 ∪ 전역 var 명 교차 중복                              → 없음
들여쓴 function 선언 중복                                   → 없음
```
현재는 깨끗하다. 새 파일을 추가할 때는 위 명령을 배포 전 체크리스트에 넣을 것. 공개 `api*` 함수는 314개다.
- 선택적 모듈은 `typeof fn === 'function'` 으로 존재를 확인한 뒤 부른다(예: Code.gs:111 `mcSbBoot_`, 117 `maDocInject_`). 개인용 빌드에서 빠지는 파일(CsetDb, MgdDb, MstDb, MstDspDb, MstLnkDb, MstStkDb, QcDb, VevTtDb 등 "회사만 · 개인용은 이 파일 없음")의 함수를 공통 코드에서 부를 때는 **반드시 이 가드를 붙여야** 개인용이 깨지지 않는다.
- 전역 `var` 초기화 순서도 파일 순서에 의존한다. 다른 파일의 상수를 최상위에서 참조하면(예: `typeof SNAPSHOT_LOG_SHEET_NAME !== 'undefined'`, Archive.gs:13) undefined 가 될 수 있어 함수 안에서 늦게 읽는 패턴을 유지할 것.

### 7-2. 실행 시간 6분 제한
- 웹앱 요청·트리거 모두 실행당 6분. 강제 종료 시 `finally`/`catch` 가 돌지 않는다 → SaveOnce 의 `s:run` 표시가 남는 문제를 `RB_ONCE_RUN_MAX=20분`으로 처리(SaveOnce.gs:13).
- 1분 트리거는 약 50개 하위 작업을 순서대로 돌린다. 각 작업은 `bgYield_` 20초 예산, `warmMisc_` 20초, Audit 25초 예산으로 나눠 이어 돈다. 전체가 60초를 넘으면 `rb.jdSlow` 에 기록되고, 다음 분 실행은 `jd:busy`(240초)로 건너뛴다. **새 백그라운드 작업은 반드시 예산·재개 방식으로 작성**하고 맨 뒤가 아닌 적절한 위치에 `jdm('이름')` 측정을 붙일 것.
- 사람 저장은 잠금을 최대 3분 기다린다 → 그 뒤 작업 시간과 합쳐 6분을 넘지 않게 무거운 일(AP 다시 쓰기 등)은 `apRebuildSoon_` 처럼 트리거로 미룬다.

### 7-3. 쿼터
- **UrlFetch**: `USER_DEPLOYING` 이라 모든 사용자 호출 + 트리거가 배포자 한 계정의 일일 한도를 공유한다. 2026-12-16 실제로 한도 초과가 발생했고(UfMeter.gs:2), 이후 `_실행판_호출수` 탭으로 묶음별 호출 수를 추적한다. Supabase 호출을 늘리는 변경은 이 탭으로 영향을 확인할 것.
- **트리거 총 실행 시간**: 1분 트리거 하루 1,440회 × 평균 실행 시간이 계정 일일 트리거 시간 한도를 소모한다. `rb.jdLast` 로 평균을 점검.
- **스크립트 속성**: 총 500KB, 값 1개 9KB. 장부는 `RB_J_BYTES=300000` 넘으면 장부 대신 바로 시트 쓰기로 전환(Journal.gs:23). 속성 키 232종 + 장부 + fix 결과가 같은 공간을 쓴다.
- **캐시**: 값 100KB, 키 250자, 최대 6시간 — 조각 저장(`cachePut_`)과 120조각 상한으로 대응. 6시간이 지나거나 메모리 압박 시 언제든 사라질 수 있으므로 **캐시를 진실의 원천으로 쓰지 말 것**.
- **트리거 개수**: 사용자당 프로젝트 20개 한도 — 현재 최대 6종이므로 여유. 새 트리거는 반드시 `triggerEnsure_` 로 만들어 중복을 막을 것.

### 7-4. 배포 절차 체크리스트
1. 함수명 중복 검사(7-1 명령).
2. 화면을 고쳤으면 PageHtml 재빌드 + `RB_BUILD` 일련번호 올리기(Code.gs:2037). 캐시 형식을 바꿨으면 `metaKey_` / `rowsCacheKey_` 의 v 번호 올리기.
3. 공유 규칙 함수(`RB_SHARED_FNS`, Code.gs:4881)를 고쳤으면 PageHtml 재빌드 필수.
4. 새 배포 버전 생성 → 웹앱을 한 번 열어 `rb.buildDeployed` 갱신(그래야 트리거의 정리 작업이 돈다).
5. `?diag=trigs`, `?diag=verify` 로 확인.
6. 개인용 빌드는 `RB.BLANK_SETUP=true`, `SS_ID` 교체, 회사만 파일 제외 — 공통 코드의 `typeof` 가드 누락 여부 확인.

### 7-5. 보안 메모
- 소스에 하드코딩된 API 키·토큰은 없다. 비밀은 스크립트 속성(`SB_KEY`, `SB_PAT`, `SB_JWT`, `SB_ANON`, `GWP_API_KEY`, `QC_ANTHROPIC_API_KEY`, `QC_GEMINI_API_KEY`, 슬랙 봇 토큰)에만 있다. 스프레드시트 ID 는 Code.gs:21-22, Diag.gs:15, Perf.gs:10, PerfRun.gs:9, Stock.gs:11-12 에 하드코딩(비밀은 아니지만 개인용 빌드 시 교체 대상).
- `doGet` 이 `window.__MC_SB` 로 Supabase 읽기 JWT·저장 세션을 HTML 에 넣는다 — 그 계정 화면에만, 만료 규칙 그대로(Code.gs:108-114). 도메인 접근 제한이 사실상 보안 경계.
- '구매포털' 탭(Portal.gs)은 외부 사이트 로그인 ID/PW 를 **시트에 평문 저장**한다. 뷰어에게는 `***` 로 가리지만 편집자 전원과 시트 접근자는 볼 수 있다 — 시트 공유 범위를 최소로 유지할 것.
- `edit.emails` 가 비어 있으면 도메인 전원이 저장 가능하다(화면에 `editOpen` 경고).
- 진단 라우트는 관리자만, 쓰기 진단은 1회용 토큰 — 새 진단을 추가할 때 이 규칙(`diagApplyRoute_`)을 따를 것.
