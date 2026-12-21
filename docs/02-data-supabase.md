# 02. 데이터 · 저장 계층 (Google Sheets 숨김 탭 ↔ Supabase)

> 대상 소스: `gas/company/*.gs`, `gas/company/PageHtml.html` (회사판 기준. 개인판은 6장 참고)
> 표기: `파일:줄`은 이 저장소 기준 줄 번호. 비밀값은 이름만 적고 값은 적지 않는다.
> 코드 주석의 용어: "가상 저장/흉내 시트" = Shim, "시트 맞추기" = Supabase → 시트 반영, "1분 작업" = `journalDrain` 트리거, "10분 작업" = `warmCaches` 트리거, "서버 길" = `google.script.run`(Apps Script), "직접" = 브라우저 → Supabase RPC.

---

## 1. 저장 구조 개요

### 1.1 역사적 3단계

| 단계 | 시기 | 원본 | Supabase 역할 | 대표 파일 |
|---|---|---|---|---|
| ① 사본 | 2026-11-02 (f95) | 구글 시트 | 모든 탭을 `sheet_rows`(tab,row,cells jsonb)로 통째 사본 | `SupabaseAll.gs`, `Supabase.gs` `sbSyncBom_` |
| ② Shim(서버가 Supabase 먼저) | 11-02 ~ 11-03 | Supabase 사본 → 시트는 1분 뒤 | 서버 저장 코드가 "흉내 시트"(메모리)에 쓰고 Supabase로 올림 | `BomShim.gs`, `LinesShim.gs`, `SampleShim.gs`, `CloseShim.gs`, `TabShim.gs` |
| ③ 직접 저장(브라우저 → Supabase RPC) | 11-11 (f318) ~ 12월 | Supabase (`sheet_rows` 사본 또는 전용 `rb_*` 표) | 규칙을 SQL 함수로 옮김, 시트는 `rb_tab_job` 대기열 또는 `sync>0` 줄로 1분 뒤 반영 | `IssueDb.gs`, `PdDirect.gs`, `PgDirect.gs`, `OdDirect.gs`, `PoDirect.gs`, `SmDirect2.gs`, `CfDirect.gs`, `MdDirect.gs`, `BomDb.gs`, `MatInbDb.gs`, `*Db.gs`(f747~f775) |

지금 운영은 세 갈래가 함께 산다. 기능마다 ③ 직접 저장 → 안 되면 ② 서버 Shim → 안 되면 예전 시트 직접 쓰기 순서로 떨어진다(폴백).

### 1.2 핵심 패턴: "Supabase 먼저 + 시트는 1분 작업 사본"

```
화면 클릭
 ├─(③ 직접) fetch  /rest/v1/rpc/rb_once  {p_token, p_rq, p_call, p_body}   ← anon 키 + rb_session 토큰
 │      SQL 함수: 세션 확인 → advisory lock → 규칙 검사 → 사본(sheet_rows / rb_*) 수정
 │                → rb_tab_job(tab=…) 에 "시트 맞추기 일" 적재  또는  해당 행 sync=sync+1
 │      실패: 'RB_FALLBACK' / 'RB_SESSION' / 함수 없음 → 화면이 서버 길(gsr)로 같은 저장
 └─(② 서버 길) google.script.run.apiOnce(rq, apiXxx, args)
        apiXxx → (SB_*_FIRST=1 이면) xxxVirtual_: 잠금 → Supabase 전체 읽기 → 흉내 시트 → 예전 코드 실행
                → 바뀐 행만 Supabase 업로드 → Script Properties 대기열(rb.br.* / rb.lr.* …)에 맞추기 일
        또는 rb_*_srv(p_email,…) — 화면 직접 저장과 같은 SQL 함수를 service_role 로 호출

1분 트리거 journalDrain (Journal.gs:400)
  → sbMigrate_ (SQL 이주) → 각 xxDbSelfTest_/xxTick_ → 각 drain(…DrainIn_, …LaterDrain_)
  → 실제 구글 시트 숨김 탭에 반영 → rb_tab_job.done_at 표시 / rb_xxx_synced 로 sync 내림
```

- 직접 저장 SQL 함수와 서버 길 함수가 **같은 SQL 본체**(`rb_xxx_do`)를 공유한다: 화면용 `rb_xxx_save(p_token,…)`, 서버용 `rb_xxx_srv(p_email,…)` (예: `MstDb.gs:1-4`, `IssueDb.gs:1-9`, `VevTtDb.gs:1-5`). 저장 경로가 하나라 순서가 섞이지 않음(함수 안 `pg_advisory_xact_lock`, 이주 SQL에 28회).
- 시트 반영 두 방식:
  1. **`rb_tab_job` 대기열**: 행 = `{id, tab, job jsonb, done_at}`. tab 값: `is ql lk it od pj pdx pgx ln bom dly cl sm sm2 mi` (grep 결과). drain은 "값을 일에 담지 않고 **지금 사본 값**을 시트에 씀" → 순서가 뒤바뀌어도 시트 = 사본 (`PdDirect.gs:7-9`).
  2. **`sync` 칸 방식**(f747 이후 전용 표): `rb_mst_use/stk/lnk/dsp`, `rb_vev*`, `rb_qc_*`, `rb_cset` 의 `sync int` > 0 인 줄을 `xxTick_`가 시트로 옮기고 `rb_xxx_synced` RPC로 내림 (`MstDb.gs:22-60`). `rb_sync_pend`(m350)로 한 번에 "남은 일" 확인 (`UfMeter.gs:6`).

### 1.3 Shim(흉내 시트) 패턴

`BomShim.gs:1-20`, `LinesShim.gs:1-20`, `SampleShim.gs:1-20`, `CloseShim.gs:1-15`, `TabShim.gs:1-25` 가 같은 틀:

1. 스크립트 잠금 → Supabase(`bom_rows` 또는 `sheet_rows?tab=…`)를 통째로 읽어 메모리 시트 객체(`BomShim_`/`LinesShim_`/`SampleShim_`)를 만든다. `getRange/getValues/setValues/insertRows…` 를 흉내.
2. **예전 저장 코드를 그대로** 돌린다 — `bomSheet_()`, `sheet_(탭)`, `closeSheet_()` 등이 흉내 시트를 돌려줌. 안쪽 잠금은 no-op(`closeLock_`, `tvLock_`).
3. 끝나면 바뀐 행만 Supabase upsert/delete, Script Properties 대기열에 "시트 맞추기" 일 적재.
4. 1분 작업이 잠금 안에서 실제 탭에 적용 (`bomRepDrain_` `BomShim.gs:946`, `linesLaterDrain_` `LinesShim.gs:675`, `sampleLaterDrain_` `SampleShim.gs:764`, `closeLaterDrain_` `CloseShim.gs:400`, `tvLaterDrain_` `TabShim.gs:629`).
5. **시트가 앞서는 경우**(사람이 탭 직접 수정 → 편집 트리거 `onBomEditRB` `Bom.gs:3081`, 예전 길로 씀, Supabase 업로드 실패) → `rb.<k>dirty` 표시 → 1분 작업이 시트 → Supabase 전체 맞추기(`*SbFullSync_`)를 끝낼 때까지 Shim 사용 중지.
6. Shim 중 Supabase 쓰기 실패 → 흉내 시트 내용을 그 자리에서 실제 시트에 씀(느리지만 저장은 성공).
7. 시트를 직접 읽는 다른 경로는 `sheet_()`/`bomSheet_()` 진입 시 대기열부터 비운다(옛 값 읽기 방지).

BOM 은 추가로 **임대(lease)** 를 쓴다: 서버 Shim은 `rb_bom_lease`로 표를 잡고 끝나면 판(`bomVer`)을 바꿈 → 그동안 직접 저장(`rb_bom_save`)은 RB_FALLBACK (`BomDb.gs:6-7`, `:47-52`). 수식은 `bom_rows` 대신 `sheet_rows(tab='_bomfml:<줄ID>')`에 둔다 (`Supabase.gs:14-51`).

### 1.4 장부(Journal) 패턴 — Supabase 대신 Script Properties

- `Journal.gs`: 진행 기록(체크·메모·날짜·통화)을 `j1:` 접두 Script Property에 한 줄씩 적고 1분 작업이 모아서 시트에 씀. 읽을 땐 `journalOverlay_`로 겹쳐 봄. 400건(`RB_J_MAX`) 이상 쌓이면 트리거가 멈춘 것으로 보고 바로 시트 쓰기(`Journal.gs:18,236`). 총량 한도 `RB_J_BYTES=300000`(Script Properties 전체 500KB 한도 때문).
- `ProgLater.gs` (`SB_PROG_FIRST`): `editProgress_` 를 장부 `kind:'set'` 줄로.
- `PodbLater.gs` (`SB_PODB_LATER`, 접두 `jd:`): 발주 DB 칸 쓰기를 장부에 적고 1분 뒤 반영, 읽을 땐 `podbWrap_` 겹쳐 보기.

### 1.5 스위치 3중 구조

기능 하나가 켜지려면 보통 세 겹을 모두 통과해야 한다.

| 겹 | 어디 | 예 | 의미 |
|---|---|---|---|
| (a) SQL 이주 완료 | Script Property `rb.sbMig`(쉼표 목록) | `sbMigDone_('m271_mst_once')` `Supabase.gs:607` | 해당 SQL 함수/표가 Supabase에 있음 |
| (b) 자체 시험/켜짐 표시 | Script Property `rb.<기능>` = `ok…` / `0`(끄개) / 에러는 `rb.<기능>Err` | `rb.mstDb`, `rb.qcDb`, `rb.bomDb`, `rb.pdDirectTest` … | 1분 작업이 가짜 토큰으로 RB_SESSION 거부 확인 · 시트→Supabase 시드 · 줄 수 대조 후 ok |
| (c) Supabase 쪽 켜짐 | `rb_conf` 표의 `xxxConf`/`bomGate` | `mstConf {on:'1'}` | **SQL 함수가 스스로** 확인. 꺼져 있으면 `RB_FALLBACK` 예외 → 화면은 서버 길 |

`rb_conf` 키 목록(grep): `bomConf bomGate csetConf dlyConf maConf mbConf mdCrConf mdNoticeConf mgdConf miConf mstConf mstDspConf mstLnkConf mstStkConf odConf pdConf pgConf poConf qcConf sm2Conf vevConf vttConf` + `notice`, `mstUseSig`, `mstStkVer`, `poPend` 등 값 저장용.

끄는 법: 대부분 `rb.<기능>=0` 을 넣으면 다음 1분에 `rb_conf` 도 꺼지고(SQL이 RB_FALLBACK) 예전 시트 길로 돌아간다. 다시 켜려면 해당 속성을 **지운다**(시드부터 다시).

### 1.6 *_FIRST / *_LATER 스위치 (Script Properties, 값 `'1'` = 켬)

| 키 | 대상 | 구현 | 자동 켜기 |
|---|---|---|---|
| `SB_BOM_FIRST` | BOM 탭(`_실행판_BOM3`) ↔ `bom_rows` | `BomShim.gs:32` `bomSbFirstOn_` | 수동(`apiSbBomFirst`) |
| `SB_LINES_FIRST` | 지급 탭 `_실행판_지급` ↔ `sheet_rows` | `LinesShim.gs:32` | `rb.lnAutoOn` |
| `SB_SAMPLE_FIRST` | 샘플 탭 `_실행판_샘플` | `SampleShim.gs:39` | `rb.smAutoArm/On` |
| `SB_CLOSE_FIRST` | 마감 탭 `_실행판_마감` | `CloseShim.gs:34`, 자동 `:402` | `rb.clAutoArm/On` |
| `SB_ISSUE_FIRST` `SB_QUAL_FIRST` `SB_BLINK_FIRST` | `_실행판_이슈` `_실행판_품질` `_실행판_품목링크` | `TabShim.gs:30-46` `tvDefs_` | `rb.<k>AutoArm/On` |
| `SB_PG_FIRST` `SB_SP_FIRST` | `_실행판_진행` `_실행판_샘플진행` | `TabShim.gs:38-39` | `Journal.gs:514` (`rb.pgOn1114`) |
| `SB_PODB_FIRST` | 발주 DB `_실행판_발주` (머리글 `rb.pdHead` 필요) | `TabShim.gs:41-44` | `Journal.gs:515` (`rb.pdOn1113`) |
| `SB_PO_FIRST` | 발주 저장의 지급 줄을 Lines Shim으로 (SB_LINES_FIRST 필요) | `ProgLater.gs:38-41` | `progPoAutoArm_` |
| `SB_PROG_FIRST` | 진행 기록을 장부(`j1:`)로 | `ProgLater.gs:31-34` | `progPoAutoArm_` |
| `SB_PODB_LATER` | 발주 DB 칸 쓰기를 장부(`jd:`)로 | `PodbLater.gs:30-32` | `PodbLater.gs:399` (`rb.pdAutoArm`) |

모든 `*_FIRST`는 `&& !!sbKey_()` 를 같이 보므로 Supabase 키가 없으면 자동으로 꺼진다. 끄기 = 속성 삭제(남은 맞추기는 1분 작업이 마저 함). 이미 자동으로 켠 적이 있으면 `rb.<k>AutoOn` 이 남아 다시 켜지지 않는다.

### 1.7 폴백 경로 요약

1. 화면 직접 저장 실패 판정 (`PageHtml.html:16865`): 메시지에 `RB_FALLBACK|RB_SESSION|Could not find the function|schema cache` 또는 Postgres 내부 오류(`null value|column|relation|permission denied…`) → 서버 길 `gas()`. 규칙 오류(서버와 같은 문구)는 그대로 사용자에게.
2. 연결 끊김으로 결과를 모름 → 같은 `rq`로 한 번 더 → 그래도 모르면 `apiOnceCheck(rq)` (`Supabase.gs:510`)로 서버에 확인, 안 들어갔으면 `tomb` 표시 후 서버 길 (`PageHtml.html:30773` `rbOnceResolve`, 최대 6분 남짓).
3. 서버 Shim 중 Supabase 실패 → 실제 시트에 즉시 쓰기 + `rb.<k>dirty`.
4. 첫 화면 읽기: `rb_ma_boot`(브라우저) → 서버 `RB_READ_SB`(Supabase 사본) → 시트 (`Code.gs:3043-3060`).

---

## 2. Script Properties 키 목록

`getProperty/setProperty/deleteProperty` grep + 상수(`var RB_… = 'rb.…'`) 기준. **★ = 비밀값**(화면·시트·로그 노출 금지. `MaBoot.gs:37` `MA_PROP_DENY` 가 화면 전달을 차단).

### 2.1 Supabase 연결 · 비밀

| 키 | 비밀 | 의미 | 설정 경로 |
|---|---|---|---|
| `SB_URL` | | Supabase 프로젝트 주소. 비면 코드 기본값(회사 프로젝트, `Supabase.gs:7`) | 수동 |
| `SB_KEY` | ★ | service_role(secret) 키. 서버 모든 REST/RPC/Storage 호출 (`Supabase.gs:8-13,124`) | [설정]→[Supabase] `apiSbKeySet` `:144` (관리자) |
| `SB_JWT` | ★ | Legacy JWT secret. 브라우저 읽기 JWT(HS256) 서명 (`:271-295`) | `apiSbJwtSet` `:274` |
| `SB_ANON` | (공개 가능) | anon/publishable 키. 화면에 내려감, RLS로 보호 | `apiSbAnonSet` `:296` 또는 비우면 `sbAnon_` `:452` 가 관리 API로 자동 취득 |
| `SB_PAT` | ★ | Supabase 관리 토큰(Personal Access Token). SQL 이주(`api.supabase.com/v1/projects/<ref>/database/query`)·anon 키 조회 | `apiSbPatSet` `:483` |

### 2.2 기타 비밀 (이 계층 밖이지만 같은 저장소)

`GWP_API_KEY`★, `GWP_API_HEADER`, `GWP_API_URL`, `GWP_BASE`, `GWP_ORDER_URL`, `GWP_REPLY_URL`, `GWP_WEB` (GWP 연동) · `QC_ANTHROPIC_API_KEY`★, `QC_GEMINI_API_KEY`★, `QC_GEMINI_*`(모델/상태) · `slack.botToken`★, `slack.newCodeHook`★(웹훅 주소), `slack.dueMap`, `slack.newCodeGroups`.

### 2.3 스위치 (1.6 표) 
`SB_BOM_FIRST SB_LINES_FIRST SB_SAMPLE_FIRST SB_CLOSE_FIRST SB_ISSUE_FIRST SB_QUAL_FIRST SB_BLINK_FIRST SB_PG_FIRST SB_SP_FIRST SB_PODB_FIRST SB_PO_FIRST SB_PROG_FIRST SB_PODB_LATER`

### 2.4 SQL 이주 · 상태

| 키 | 의미 |
|---|---|
| `rb.sbMig` | 적용된 SQL 이주 id 쉼표 목록(이게 지워지면 전부 재실행 시도 — 대부분 `if not exists`/`create or replace`라 안전하지만 시드형 이주 주의) |
| `rb.sbMigErr` | 마지막 실패 이주 id + 메시지(1분마다 재시도) |
| `rb.sbLast`, `rb.sbAllNext`, `rb.sbAllLast` | 전체 사본 진행 위치/마지막 시각 (`SupabaseAll.gs:35-46`) |
| `rb.sbAnonErr`, `rb.sbReadErr`, `rb.tabRead` | anon 키 취득 오류, 읽기 오류, 탭 직접 읽기 자체 시험 결과(`ok2 …`) |
| `rb.perfDigestId` | 별도 스프레드시트 "실행판 속도 요약" 파일 ID(상태·오류 탭이 여기 생김) |

### 2.5 기능별 켜짐/끄개/오류 (값 `ok…` 켜짐 · `0` 끔 · `*Err` 마지막 오류 · `*At` 시각)

- 직접 저장: `rb.noteDb rb.issDb rb.qualDb rb.linkDb rb.itemDb rb.closeDb rb.smEdit rb.lnSave rb.lnInb rb.odEdit rb.pjDb rb.bomDb rb.matDb rb.qcDb rb.csetDb rb.vevDb rb.vevTt rb.mstDb rb.mstStk rb.mstLnk rb.mstDsp rb.mgdDb(+ rb.mgdDb.itd/.wr/.bi) rb.mdCr rb.mdNotice rb.cfDaily rb.mbSnap rb.maBoot`
- 자체 시험 결과: `rb.pdDirectTest rb.pgDirectTest rb.odDirectTest rb.poDirectTest rb.smDirect2Test rb.cfDirectTest rb.mdCrTest rb.mdNoticeTest rb.pdSelf`
- BOM 경로별: `rb.bomFx rb.bomUn rb.bomNv rb.bomFm rb.bomOrd rb.bomCk rb.bomCs rb.bomCm rb.bomHf` (`BomDb.gs:211-`)
- 오류: `rb.bomJobErr rb.issJobErr rb.itemJobErr rb.matJobErr rb.pjErr rb.lnPostErr rb.pdxErr rb.pgxErr rb.sm2Err rb.srErr rb.lrErr rb.brErr rb.crErr rb.mcPubErr rb.mbSnapErr rb.bootSnapErr rb.maErr` 등.

### 2.6 Shim 대기열 · 표시 (동적 키)

| 접두/키 | 파일 | 의미 |
|---|---|---|
| `rb.br.*` / `rb.sbdirty` / `rb.bomHead` / `rb.bomSnapVer` / `rb.lgp.*` | `BomShim.gs:27-29,596,1076` | BOM 시트 맞추기 대기열 / 시트가 앞섬 / 머리글 / 사본 판 / 이력 대기 |
| `rb.lr.*` / `rb.lndirty` / `rb.lnmirror` | `LinesShim.gs:26-28` | 지급 탭 |
| `rb.sr.*` / `rb.smdirty` / `rb.smmirror` | `SampleShim.gs:32-34` | 샘플 탭 |
| `rb.cr.*` / `rb.cldirty` / `rb.clmirror` | `CloseShim.gs:29-31` | 마감 탭 |
| `rb.tv.<k>.*` / `rb.<k>dirty` / `rb.<k>mirror` / `rb.<k>Err` / `rb.<k>AutoArm` / `rb.<k>AutoOn` (k = is ql lk pg sp pd) | `TabShim.gs:54` `tvP_` | 작은 탭들 |
| `rb.pdHead`, `rb.pdHead2` | `TabShim.gs:41` | 발주 DB 머리글·ID 열 위치(없으면 pd Shim 안 씀) |
| `j1:*` | `Journal.gs:16` | 진행 기록 장부 |
| `jd:*` | `PodbLater.gs:22` | 발주 DB 칸 장부 |
| `rb.dlyhide.*`, `rb.dlykeep.*` | `Daily.gs:151`, `CfDirect.gs` | 일일보고 사본 |

나머지 `rb.fix1207*`~`rb.fix1217a`, `rb.vevImp1209*`, `rb.gwpPush1130*`, `rb.requeue*`, `rb.unadopt*` 등은 1회성 데이터 수정 실행 표시다. **지우면 다시 돌 수 있으므로 지우지 말 것**(`Journal.gs:420-423` 주석 참조).

---

## 3. Supabase 표 · 함수(RPC) 목록

### 3.1 표 (REST `/rest/v1/<표>` 직접 접근)

| 표 | 용도 | 서버 호출 파일 | 화면 직접 읽기 |
|---|---|---|---|
| `sheet_rows` (tab,row,cells jsonb,synced_at; PK tab+row) | 모든 탭 사본 + Shim 원본(지급·샘플·마감·이슈·품질·링크·진행·발주 DB) + `_bomfml:*` 수식 | Supabase, SupabaseAll, *Shim, PdDirect, PgDirect, SmDirect2, IssueDb, Daily, Weekly, Audit | 이슈·품목링크·품목 탭만(RLS, `RB_SB_READ_TABS` `Supabase.gs:400`) |
| `bom_rows` | BOM 줄(칸 매핑 `SB_BOM_MAP` `Supabase.gs:153`) | Bom, BomShim, LinesWrite, Supabase | O |
| `bom_log` | BOM변경이력 | Bom, Supabase | O |
| `rb_bom_chg` | BOM 되돌리기 기록 | Bom, BomDb | |
| `rb_session` | 직접 저장 세션 토큰(token,email,exp,editor) | Supabase `sbSessionNew_`, Notes, 각 Db 자체시험 | **X**(RLS로 차단 — 자체 시험이 확인 `Notes.gs:120`) |
| `rb_conf` (k,v jsonb,at) | 켜짐 표시·설정 값(1.5 참고) | 거의 모든 *Db/*Direct | (함수 경유) |
| `rb_tab_job` (id,tab,job jsonb,done_at) | Supabase → 시트 반영 대기열 | 19개 파일 | |
| `rb_recent` (rk,rby,rv) | `rb_once` 결과/`tomb` 저장(`op:once:<rq>`), 최근 저장 기억 | Supabase, LinesWrite, Samples | |
| `rb_ver` (k,v,at) | 변경 번호(r·p·l) — 화면 새로고침 판단 | Code, Supabase `sbVerPut_` `:599` | O |
| `rb_boot` | 첫 화면 결과 사본(사람별 값 제외) | Supabase `sbBootPut_` `:537` | O |
| `rb_note` | 내 메모장(계정별, 비공개) | Notes, PerfRun | X |
| `rb_hist_po` / `rb_hist_sp` | 변경이력 사본(m167) | Supabase `sbHistPut_` `:593` | |
| `rb_daily`, `rb_dly_hide` | 일일보고 원본 / 보고 제외 | CfDirect, Daily | |
| `rb_mat_inb`, `rb_mat_link`, `rb_mat_log` | BOM 자재 입고 원본 | MatInbDb, MatInb, LinesWrite | |
| `rb_mc_pub` (k,v,at) | 서버가 미리 만든 읽기 결과(재고 입고예정·GWP·휴가·협력사) | McPub, Vacation, VendorEval | O |
| `rb_mb_snap`, `rb_mb_ev`, `rb_mb_want` | 읽기 사본(서버 함수 28개 결과) + 바뀜 기록 트리거 | MbSnap, PerfRun | `rb_mb_read` 경유 |
| `rb_vev`, `rb_vev_vend`, `rb_vev_tt` | 협력사 평가 / 종합의견 / 평가표 | VendorEval, VevTtDb | O |
| `rb_qc_row`, `rb_qc_hist` | 견적서 변환 시트·이력 | QcDb | O |
| `rb_cset`, `rb_cset_hist` | 설정 목록·링크 | CsetDb | O(정책 `rb_cset_read`) |
| `rb_mst_use`, `rb_mst_stk`, `rb_mst_lnk`, `rb_mst_dsp` | 부자재 사용·재고·발주연결·폐기 | MstDb, MstStkDb, MstLnkDb, MstDspDb | O |
| Storage 버킷 `rb-files` (비공개) | 샘플 사진·견적서 파일, `__archive/` SQL 보관 | Files.gs(service_role), GwpFiles | 목록·서명 URL(정책 `rb_mc_files_read`, m221) |

### 3.2 RPC (주요 — `sbRpc_` / `/rest/v1/rpc/` grep)

명명 규칙: `rb_X_save(p_token,…)` = 화면(anon+세션) / `rb_X_srv(p_email,…)` = 서버(service_role) / `rb_X_do` = 공통 본체 / `rb_X_synced` = sync 내림 / `rb_X_conf_put` = rb_conf 게시.

| 함수 | 용도 | 서버 파일 |
|---|---|---|
| `rb_once(p_token,p_rq,p_call,p_body)` | 직접 저장 공통 입구: 허용 목록(`RB_ONCE_FN` `PageHtml.html:30767`과 SQL 쪽 목록 일치 필요)의 함수만, 같은 rq 두 번 실행 방지, `tomb` 이면 되돌림 | CfDirect, MdDirect, OdDirect, PdDirect, PgDirect(자체시험) |
| `rb_bom_save[_srv/_do]`, `rb_bom_lease`, `rb_bom_conf_put`, `rb_bom_fixonly/…`(경로별) | BOM 차수 변경 | BomDb |
| `rb_iss_save[_srv]`, `rb_qual_save[_srv]`, `rb_link_save[_srv]`, `rb_item_save[_srv]`, `rb_close_save[_srv]` | 이슈·품질·링크·품목·마감 | IssueDb |
| `rb_od_edit/rb_od_do`, `rb_od_state`, `rb_po_cancel`, `rb_od_save`, `rb_pg_more`, `rb_od_bulk`, `rb_odx_conf_put`, `rb_pd_conf_put` | 발주 수정·진행상태·품의 취소·일괄 | IssueDb, PdDirect, OdDirect |
| `rb_pg_save`, `rb_pg_j`, `rb_pg_selftest`, `rb_pg_conf_put` | 진행 기록 | PgDirect |
| `rb_co_create`, `rb_item_reg`, `rb_vendor_add`, `rb_po_redraft`, `rb_po_pend_add/drop/get/put/import`, `rb_po_submit`, `rb_po_conf_put` | 발주 등록·상신 | PoDirect, Keys |
| `rb_ln_save`, `rb_ln_inb[_do]`, `rb_ln_do`, `rb_tab_commit` | 지급 줄·입고 | LinesShim, TabShim |
| `rb_sm_edit[_do]`, `rb_sm_commit`, `rb_sm_add/bulk/new`, `rb_sm2_save/do/conf_put` | 샘플 | SampleShim, SmDirect2 |
| `rb_pj_add`, `rb_pj_do` | "할 일" 대기열(서버 api 재실행용) | IssueDb |
| `rb_dly_save/srv/write_srv`, `rb_bom_cfset` | 일일보고·BOM 설정 | CfDirect |
| `rb_md_cr_save/do/conf_put`, `rb_md_notice_save/get/srv/conf_put` | 잔량 마감·공지 | MdDirect |
| `rb_kv_set`, `rb_kv_srv`, `rb_kv_seed` | 설정 값 원본(rb_conf) | OdDirect |
| `rb_mat_save[_srv]`, `rb_mat_get[_srv]`, `rb_mat_import` | 자재 입고 | MatInbDb |
| `rb_note_get`, `rb_note_save` | 메모장 | Notes |
| `rb_vev_save/del/vend_save/srv/synced`, `rb_vev_sess`, `rb_vtt_save/srv/synced/tpl` | 협력사 평가 | VendorEval, VevTtDb |
| `rb_qc_save`, `rb_qc_hist_save`, `rb_qc_srv`, `rb_qc_synced` | 견적 변환 | QcDb |
| `rb_cset_save/srv/do/synced/hist_done` | 설정 목록 | CsetDb |
| `rb_itd_save/srv`, `rb_wr_save/srv`, `rb_bi_save/srv` | 품목 삭제·회신 받음·항목 일괄 | MgdDb |
| `rb_mst_{use,lnk,dsp}_{save,srv,synced}`, `rb_mst_stk_{up,map,del,rowdel}_srv`, `rb_mst_stk_del_save`, `rb_mst_stk_synced` | 부자재 | Mst*Db |
| `rb_ma_boot`, `rb_ma_boot2`, `rb_ma_ver` | 첫 화면 사본(읽기 JWT) | MaBoot(화면) |
| `rb_mb_read`(authenticated), `rb_mb_put/vm/stale/wants/gc/ev_add`(service_role) | 읽기 사본 | MbSnap |
| `rb_sync_pend` | sync>0 있는 표 한 번에 | UfMeter |

### 3.3 토큰 · 권한 모델

| 주체 | 키/토큰 | 권한 | 근거 |
|---|---|---|---|
| Apps Script 서버 | `SB_KEY`(service_role) — `apikey`+`Authorization: Bearer` | RLS 우회, 모든 표·Storage·`*_srv` | `Supabase.gs:120-130`, `Files.gs:8` |
| 화면 **읽기** | `SB_ANON`(apikey) + 서버가 서명한 JWT `{role:'authenticated', sub/email:로그인 계정, exp:12h}` | `to authenticated` select 정책 표, `rb_ma_boot`/`rb_mb_read` | `Supabase.gs:284-295`, 정책 12개(`using(true)`, `rb_vev`만 `not del`) |
| 화면 **저장** | `SB_ANON` 을 apikey·Bearer 둘 다로 + 본문 `p_token`(=`rb_session.token`, 48자 무작위, 12h) | `grant execute … to anon, authenticated` 된 `security definer` 함수만. 함수 안 `rb_me(token)` / `rb_vev_sess(token)` 이 세션·`editor` 확인, 아니면 `RB_SESSION` 예외 | `Supabase.gs:475-481`, `PageHtml.html:30797`, 이주 SQL `rb_vev_sess` |
| 관리 | `SB_PAT` | 관리 API(SQL 실행, API 키 조회) | `Supabase.gs:452-461,495-503` |

- **editor vs 보기 전용**: `sbSessionNew_` 는 `m005_iss_db` 이주가 끝났고 `canEdit_()` 이면 `editor=true` 로 세션을 만든다(`Supabase.gs:477`). 보기 전용 사용자 세션은 저장 함수에서 `RB_SESSION 저장 권한 확인` 으로 거부, 읽기(`rb_md_notice_get` 등)는 가능.
- `apiSbToken`·`apiNoteSession` 은 관리자 확인이 없다 → 웹앱 접근권(`appsscript.json` `access: DOMAIN`, 회사 도메인 전원)이 곧 읽기 JWT/세션 발급 권한.
- RLS 가정: 모든 표 RLS on, anon 직접 select 불가(자체 시험이 `rb_note`·`rb_session` 이 anon으로 안 읽히는지 확인 `Notes.gs:118-121`, `sheet_rows` 의 발주·메모장·설정 탭이 JWT로 안 읽히는지 확인 `Supabase.gs:443-444`). 쓰기는 오직 `security definer` 함수 경유.
- 웹앱이 `executeAs: USER_DEPLOYING` → 모든 사용자 호출이 배포자 1계정의 UrlFetch 일일 한도(약 10만 회)를 공유. `UfMeter.gs` 가 호출 수를 `_실행판_호출수` 탭에 기록.

---

## 4. 시트 탭 ↔ Supabase 매핑

방향 표기: **S→B** 시트가 원본, Supabase는 사본 / **B→S** Supabase가 원본, 시트는 1분 사본 / **양방** 서버 Shim은 Supabase 먼저지만 dirty 시 시트→Supabase 전체 맞추기.

| 시트 탭 | Supabase | 방향 | 반영 수단 |
|---|---|---|---|
| `_실행판_BOM3` | `bom_rows` (+`sheet_rows _bomfml:*`) | 양방 (`SB_BOM_FIRST`, 직접 `rb_bom_save`) | `rb.br.*` → `bomRepDrain_`; `rb_tab_job bom`; dirty/10분마다 `sbSyncBom_` |
| `_실행판_BOM변경이력` | `bom_log`, `rb_bom_chg` | B→S(직접) / S→B(서버) | `bomLogPendFlush_`, `rb.lgp.*` |
| `_실행판_지급` | `sheet_rows` | 양방 (`SB_LINES_FIRST`, 직접 `rb_ln_save/inb`) | `rb.lr.*` → `linesLaterDrain_`; `rb_tab_job ln` → `lnDbDrainIn_` |
| `_실행판_샘플` | `sheet_rows` | 양방 (`SB_SAMPLE_FIRST`, `rb_sm_*`, `rb_sm2_save`) | `rb.sr.*`; `rb_tab_job sm/sm2` |
| `_실행판_마감` | `sheet_rows` | 양방 (`SB_CLOSE_FIRST`, `rb_close_save`) | `rb.cr.*`; `rb_tab_job cl` |
| `_실행판_이슈` `_실행판_품질` `_실행판_품목링크` | `sheet_rows` | 양방(TabShim) / B→S(직접) | `rb.tv.is/ql/lk.*`; `rb_tab_job is/ql/lk` → `issJobDrain_` |
| `_실행판_진행` `_실행판_샘플진행` | `sheet_rows` | B→S (`rb_pg_save`, `SB_PG/SP_FIRST`) + 장부 `j1:` | `rb_tab_job pgx` → `pgxDrainIn_` |
| `_실행판_발주` (발주 DB) | `sheet_rows` | B→S (직접 pdx) + 장부 `jd:` | `rb_tab_job pdx` → `pdxDrainIn_`; `rb.tv.pd.*` |
| `_실행판_품목` (품목 DB) | `sheet_rows` | S→B (`itemSbSync_` 1분/10분) + 직접 신규는 `rb_tab_job it` | `itemJobDrainIn_` |
| `_실행판_일일보고` | `rb_daily`, `rb_dly_hide` | B→S | `rb_tab_job dly` → `cfDailyDrainIn_` |
| `_실행판_자재입고` `_실행판_자재연결` | `rb_mat_inb`, `rb_mat_link`, `rb_mat_log` | B→S (켜진 뒤) | `rb_tab_job mi` |
| `_실행판_협력사평가` `_실행판_협력사종합` `_실행판_협력사평가표` | `rb_vev`, `rb_vev_vend`, `rb_vev_tt` | B→S | sync 칸 → `vevDbTick_`/`vevTtTick_` |
| `견적변환`(보이는 탭) `_실행판_견적변환이력` | `rb_qc_row`, `rb_qc_hist` | B→S (49,000자 넘는 이력 JSON은 시트 칸 비움) | `qcDbTick_` |
| `_실행판_설정` (일부 키: list.*, links.json) | `rb_cset`, `rb_cset_hist` | B→S, 읽기는 시트 값 위에 덮어씀(`csetOverlay_`) | `csetDbTick_` |
| `_실행판_부자재사용/재고/연결/폐기` | `rb_mst_use/stk/lnk/dsp` | B→S. **단 `_실행판_자재코드매칭`·제조사코드·제조사 품목명은 시트에만**(`MstStkDb.gs:2-4`) | `mstDbTick_` 등 |
| `_실행판_변경이력` `_실행판_샘플변경이력` | `rb_hist_po`, `rb_hist_sp` | S→B 덧붙임(시각 빈칸 보충용) | `sbHistPut_` |
| `_실행판_메모장`(옛) | `rb_note` | B 원본(시트는 옛 자료, 전체 사본에서 제외 `SupabaseAll.gs:11`) | — |
| 그 밖의 모든 탭 | `sheet_rows` | S→B 전체 사본 | `sbSyncAll_` — 10분 작업 중 **새벽 2~5시에만**(`Journal.gs:617`), 관리자 [전체 올리기] `apiSbSyncAll` |

---

## 5. 클라이언트(브라우저) 직접 호출 경로

### 5.1 토큰 발급 흐름

1. `doGet` 이 HTML에 `window.__MC_SB = { tok, sess }` 를 넣는다 (`Code.gs:105`, `McPub.gs:43-58 mcSbBoot_`). `tok` = `apiSbToken()` 결과(url, anon key, JWT, exp, tabs, bom), `sess` = `apiNoteSession()` 결과. 세션은 스크립트 캐시 `mc:sess:<sha256(email)>` 에 50분 재사용.
2. 화면은 `SB_TOK`(`PageHtml.html:22416-22430`)을 쓰고 `localStorage['rb.sbTok']` 에 보관, 만료 30분 전부터 `apiSbToken` 으로 뒤에서 갱신.
3. 저장 세션은 `noteSess()` (`PageHtml.html:30680-30730`), `localStorage['rb.noteSess2']`. 세션 객체에 기능별 플래그(`iss ql lk it cl sm ln od pj li bom pds cf pgs ods sm2 pos mi qc md.cr md.nt mgd.* bom*`)가 들어 있어(`Notes.gs:133-160`) 플래그가 0이면 화면은 처음부터 서버 길로 간다. `RB_SESSION` 오류가 나면 localStorage 세션을 지우고 한 번 다시 받는다(`:30811`).

### 5.2 호출 지점

| 화면 함수 | 대상 | 토큰 |
|---|---|---|
| `gsr()` (`PageHtml.html:3620`) | 모든 서버 호출 래퍼. ① `RB_DIRECT[name]` 있으면 직접 저장 ② `mbWant` 면 `rb_mb_read` 사본(1.5초 안에 답 없으면 서버도 같이 부름) ③ 묶음(`apiBatch`) ④ `google.script.run` (쓰기는 `apiOnce(rq,…)`) | — |
| `RB_DIRECT` (`:16839~`) | `apiBomSave`, 이슈·품질·마감·지급·발주·샘플·공지 등 api 이름 → 직접 저장 함수 | 세션 |
| `noteRpc()` (`:30787`) | `/rest/v1/rpc/rb_once` (허용 목록 `RB_ONCE_FN`) 또는 직접 함수, 45초 타임아웃, `RB_RPC_WAIT` 재시도 | anon + `p_token` |
| `maDirect()` (`:22644`) | `rb_ma_boot`/`rb_ma_boot2`/`rb_ma_ver` — 첫 화면, **서버 함수 소스(`maBundle_` toString)를 브라우저에서 실행**(`MaBoot.gs:1-20`) | 읽기 JWT |
| `mbRead()` (`:22713`) | `rb_mb_read(fn,args)` | 읽기 JWT |
| 직접 GET | `bom_rows`, `bom_log`, `rb_ver`, `rb_boot`, `rb_mc_pub`, `rb_vev*`, `rb_qc_hist`, `rb_mst_stk/dsp`, `sheet_rows`(허용 탭) | 읽기 JWT |

### 5.3 중복 방지 (두 겹)

- **서버 길**: `apiOnce(rq, fn, {a,u})` (`SaveOnce.gs`). 결과를 스크립트 캐시 `once:<rq>`에 30분(`RB_ONCE_TTL=1800`), 실행 중이면 20초 대기 후 `{__once:'running'}`. 오류로 끝나면 표시 삭제 → 재시도가 새 실행. 호출 가능 함수는 `api*` 만(`apiOnce`·`apiBatch` 제외). 개인/회사 공통.
- **직접 길**: SQL `rb_once` 가 `rb_recent('op:once:<rq>')` 에 결과 저장. 연결 끊김 시 `apiOnceCheck` 가 같은 키를 보고 없으면 `tomb` 를 심어 늦게 도착한 원 요청을 되돌림 (`Supabase.gs:506-527`).

---

## 6. 개인용(BLANK_SETUP) 판에서의 동작

- 빌드 시 `RB.BLANK_SETUP: true` (`Code.gs:32`). 첫 실행에 빈 양식 탭 생성(`Code.gs:241,271`).
- 머리 주석에 "회사만/회사용만"이 있는 파일은 개인판에 넣지 않는다: **BomDb, CfDirect, CsetDb, IssueDb, MaBoot, MatInbDb, MbSnap, McPub, MdDirect, MgdDb, MstDb, MstDspDb, MstLnkDb, MstStkDb, QcDb, SmDirect2, UfMeter, VevTtDb, PoDirect("회사 전용")**, 그리고 Gwp/GwpPush/GwpSync/Notify/QcConv/VevImport1209.
- `Supabase.gs` 머리 주석도 "회사용만"이고 `VendorEval.gs:147` 은 "개인용은 sbMigDone_ 없음"이라고 적었다. 그런데 `sbKey_()` 안에 `if (RB.BLANK_SETUP && !SB_URL) return ''` 방어(`Supabase.gs:10-11`, 2026-11-23)가 있어 **개인판에 Supabase.gs 가 들어갔을 가능성도 있다**. 이 저장소에는 회사판 소스만 있으므로 개인 스크립트 프로젝트 파일 목록으로 확인할 것. 어느 경우든 결과는 같다:
  - Supabase.gs 없음 → `sbKey_`·`sbFetch_`·`sbMigDone_` 미정의. 공통 파일은 `typeof sbFetch_ === 'function'`, `typeof sbMigDone_ === 'function'` 검사(36곳) 또는 `try{…sbKey_()}catch→false` 로 끈다(`BomShim.gs:32-36` 등).
  - Supabase.gs 있음 + `SB_URL` 미설정 → `sbKey_()=''` → 모든 `*_FIRST` 가 false, `mcPubOn_`/`mbOn_` false, `apiNoteSession` 은 `noteDbOn_` 가 false라 `{direct:0}`.
- 화면: 세션 `direct:0`, `__MC_SB` 없음 → `RB_DIRECT` 는 `noteSess` 가 null 이라 `gas()` 서버 길, `mbWant`/`maDirect` 꺼짐. 결과적으로 **모든 저장이 예전 "시트 직접" 경로**(Journal 장부 포함 — 장부는 Script Properties라 Supabase 불필요).
- 공통 파일의 개인 길: `MatInb.gs:10`(숨김 탭에 바로), `MatStock.gs`(부자재), `QcSave.gs:27`, `VendorEval.gs`(시트 길), `Share.gs:21-22`(회사 BOM 파일을 열지 않음), `ApGen.gs:207`.
- `SaveOnce.gs`(apiOnce)·`Journal.gs`·`ProgLater/PodbLater` 는 공통이며 Supabase를 쓰지 않는다.
- **주의**: 개인판에 `SB_URL`·`SB_KEY` 를 넣으면 그 Supabase 에 Shim·전체 사본이 동작한다. 회사 프로젝트 주소를 넣으면 회사 `sheet_rows` 를 개인 시트로 덮어쓸 위험(전체 사본은 탭별 `synced_at < now` 줄을 지운다 `SupabaseAll.gs:31`). 개인판에는 별도 Supabase 프로젝트만 쓸 것.

---

## 7. 위험 · 주의점

### 7.1 동기화 실패 처리 · 모니터링 위치

- 오류 집계 파일은 **실행판 시트가 아니라** 별도 스프레드시트 "실행판 속도 요약"(`rb.perfDigestId`, `PerfRun.gs:228-230`)이다. 탭:
  - `Supabase 상태` — 5분마다 `sbStatusDump_`(`PerfRun.gs:313`): Shim별 켜짐/맞출 일/시트 앞섬/오류, 장부 대기 수, `rb.sbMig`/`rb.sbMigErr`.
  - `Supabase 반영 실패` — 최근 3일 `rb_tab_job` 중 `job.err` 있는 것 + 아직 안 옮긴 일 (`PerfRun.gs:329-345`).
  - `저장 오류` — `_실행판_속도` 탭의 실패(X) 최근 40건 (`PerfRun.gs:401-408`).
- `rb_tab_job` drain 실패 시 `job.tries` 증가·`job.err` 기록 후 다음 1분 재시도(`IssueDb.gs:430-447`). 수동 재투입 함수가 `IssueDb.gs:395-418` 근처에 있다. 끝난 일은 7일 뒤 삭제(`IssueDb.gs:62`).
- drain은 `userWaiting_()` 이면 건너뛴다 — 사용자가 몰리면 시트 반영이 늦어진다. 시트를 직접 보는 사람(엑셀식 사용)은 최대 수 분 옛 값을 본다.
- `journalDrain` 은 `jd:busy` 캐시로 겹침 실행 방지(`Journal.gs:401`). 트리거가 사라지면 장부·대기열이 쌓인다 → `journalTriggerEnsure_`(10분 작업)가 다시 만든다.

### 7.2 데이터 정합성

- 사람이 숨김 탭을 직접 고치면 편집 트리거가 dirty 를 세워 Shim을 멈추지만, **직접 저장(③)은 dirty 를 보지 않는 경우가 있다**(SQL이 `rb_conf` 게이트만 봄; BOM은 `bomGate.dirty` 로 반영). 원칙: 숨김 탭은 손으로 고치지 말고, 고쳤다면 해당 `rb.<k>dirty` 처리/전체 맞추기가 끝났는지 `Supabase 상태` 탭으로 확인.
- 행 번호 기반 표(`sheet_rows` PK=tab,row)라 정렬·행 삽입은 사본을 깨뜨린다 → TabShim 은 열쇠 칸으로 대조 후 dirty (`TabShim.gs:15-16`).
- 1회성 수정 표시(`rb.fix*` 등)와 `rb.sbMig` 는 지우지 말 것. `rb.sbMig` 를 지우면 m200~m390 이 모두 다시 돌며, 시드형 이주(`*_once`)는 데이터를 다시 올릴 수 있다.
- Script Properties 총량 500KB: 장부(`j1:`/`jd:`)·Shim 대기열(`rb.br.*` 등)이 모두 여기에 산다. 트리거 정지가 길어지면 한도 초과 → `RB_J_MAX`/`RB_J_BYTES` 폴백으로 시트 직접 쓰기(느려짐).
- UrlFetch 일일 한도(배포자 계정 공유). 초과 시 서버 측 Supabase 호출이 전부 실패 → 서버 길 저장 실패. `_실행판_호출수` 탭으로 감시.

### 7.3 키 회전 체크리스트

| 바꿀 것 | 해야 할 일 |
|---|---|
| service_role 키 | [설정]→[Supabase]에 새 키(`apiSbKeySet`). 길이 40자 이상, 공백 없음 검사. 즉시 서버 전체 반영 |
| Legacy JWT secret | Supabase에서 회전하면 **legacy anon/service_role 키도 함께 바뀐다** → `SB_JWT`·`SB_KEY`·`SB_ANON` 을 같이 갱신(`SB_ANON` 은 지우면 `SB_PAT` 로 자동 재취득). 이미 발급된 읽기 JWT(최대 12h)와 브라우저 `localStorage rb.sbTok`·`rb.noteSess2`, 캐시 `mc:sess:*`(50분)는 무효가 되지만 화면이 RB_SESSION/401 시 서버 길로 폴백·재발급한다 |
| anon(publishable) 키 | `SB_ANON` 삭제 또는 `apiSbAnonSet`. 캐시된 세션 객체 안의 `anon` 값이 50분/12시간 남아 있을 수 있음 |
| 관리 토큰(PAT) | `apiSbPatSet`. 없으면 SQL 이주·anon 자동 취득만 멈춤(`sbMigrate_` '토큰 없음') |
| 새 형식 키(`sb_secret_…`/`sb_publishable_…`)·비대칭 JWT 서명으로 이전 | `apiSbToken` 은 HS256 legacy secret 전제(`Supabase.gs:284-295`). 비대칭 서명으로 바꾸면 읽기 JWT 발급 방식 재작성 필요 |
| 프로젝트 이전 | `SB_URL` 설정, 모든 표·함수·정책 재생성 필요(7.4) + `rb.sbMig` 및 각 `rb.<기능>` 켜짐 표시 초기화 후 시드 재실행 |

키를 바꾼 뒤 `apiSbStatus`(관리자 [설정]→[Supabase])로 `hasKey/hasJwt/hasAnon/hasPat`, 끝 4자리만 확인한다(값은 노출하지 않음 `Supabase.gs:132-142`).

### 7.4 SQL 스키마 원본의 위치 (중요)

- 이 저장소에 있는 SQL은 `Supabase.gs` 의 `SB_MIGRATIONS` 중 **m200~m390 (39개)** 뿐이다 (`Supabase.gs:308-349, 650-657`). 문자열 안에 들어 있어 읽기 어렵다.
- **m001~m163(108개)은 코드에서 제거**되어 Supabase Storage `rb-files/__archive/sb_migrations_2026-11-20f557.json` 에만 있다(`Supabase.gs:309-311`). 기반 표 `rb_session`, `rb_conf`, `rb_tab_job`, `rb_recent`, `rb_ver`, `rb_note`, `bom_rows`, `bom_log`, `rb_bom_chg`, `rb_hist_*`, `rb_daily`, `rb_mat_*`, `rb_once`·`rb_me` 함수, `sheet_rows` 정책 등이 여기 속한다(`sbMigDone_('m002_rb_core'|'m004_item_read'|'m005_iss_db'|'m080_ver'|'m150_boot_snap'|'m167_hist')` 참조). m164~m199 구간 id도 코드에 없다.
- `sheet_rows` 정의만 `SupabaseAll.gs:4-5` 주석에 있다.
- 권장: 위 보관 JSON을 받아 저장소에 `sql/` 로 커밋하고, `SB_PAT` 로 `pg_dump --schema-only` 상당(또는 Supabase CLI `db dump`)을 떠서 현재 live 정의와 맞춰 둘 것. 특히 `rb_once` 허용 목록은 여러 이주가 **live 정의를 읽어 이름만 덧붙이는 방식**(m232 등)이라 소스만 보고는 최종 정의를 알 수 없다.
- 새 SQL을 추가할 때: `SB_MIGRATIONS.push({id:'m4xx_…', sql:"…"})` → 1분 작업이 실행 → `rb.sbMig` 에 기록. 실패하면 거기서 멈추고 `rb.sbMigErr`. 화면용 저장 함수는 (1) `security definer`, (2) `grant execute … to anon, authenticated`, (3) `RB_ONCE_FN`(화면)과 SQL `rb_once` 허용 목록 양쪽에 추가해야 한다.

### 7.5 새 기능을 "Supabase 먼저"로 옮길 때의 기존 틀 (MstDb.gs 가 가장 짧은 예)

1. 이주 2개: `mNNN_<x>`(표 + `sync int` 칸 + RLS + `rb_x_do/save/srv/synced`) · `mNNN_<x>_once`(rb_once 목록 추가).
2. `xxDbOn_()` = `sbMigDone_(once) && rb.xx==='ok'`; 서버 api 는 켜져 있으면 `rb_x_srv` 호출, 아니면 예전 시트 길.
3. 1분 작업 `xxTick_`: 꺼져 있으면 시드(시트 → 표, 줄 수 대조, `rb_conf xxConf on`, 가짜 토큰으로 RB_SESSION 확인) → `rb.xx=ok`; 켜져 있으면 `sync>0` 줄을 시트로 옮기고 `rb_x_synced`.
4. `Journal.gs` drain 목록에 `typeof xxTick_ === 'function'` 로 추가(개인판 호환).
5. 화면 `RB_DIRECT`/`noteRpc` + `apiNoteSession` 플래그 추가, 폴백은 `RB_FALLBACK|RB_SESSION` 시 `gas()`.
6. 개인판: 새 파일 머리에 "회사만 · 개인용은 이 파일 없음"을 적고, 공통 코드에서는 반드시 `typeof` 로만 부른다.
