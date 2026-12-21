# 03. 업무 도메인 — 서버 모듈 분석 (발주 실행판)

> 대상: `gas/company/*.gs` 중 업무 도메인 모듈. 줄 번호는 2026-12-21 빌드(`RB_BUILD = '2026-12-21f822'`, Code.gs:2037) 기준.
> 비밀 값(API 키 · 토큰 · 웹훅 주소)은 적지 않는다. **속성 이름만** 적는다.
> 공통 틀(Supabase 가상 저장, 잠금, 캐시, 1분/10분 작업)은 다른 문서에서 다루고, 여기서는 업무 규칙과 확장할 때 손댈 곳만 짚는다.

---

## 0. 한눈에 보기

| 영역 | 원본 탭 | 서버 파일 | 화면 진입 함수(대표) |
|---|---|---|---|
| 발주 건(발주 DB) | `_실행판_발주` | Keys.gs, Code.gs | `apiBootstrap`, `apiCreateOrder`, `apiEditOrder`, `apiSetState` |
| 단계 진행 | `_실행판_프로세스`, `_실행판_진행` | Code.gs, StepsV2.gs, BulkItems.gs | `apiSetCheck(s)`, `apiSetChange`, `apiSetDate`, `apiBulkStep` |
| 지급 줄 · 입고 | `_실행판_지급` | Lines.gs, LinesWrite.gs | `apiGetLines`, `apiSaveLines`, `apiAddInbound`, `apiCloseRemain` |
| AP(매입) | `AP`(gid 1929529999), `매입금액_스냅샷_로그` | ApGen.gs, ApRun.gs, ApSum.gs | `apiApRunNow`, `apiApSummary` |
| 월 마감 | `_실행판_마감`, `_실행판_마감상신` | Closing.gs | `apiCloseList`, `apiCloseSave` |
| BOM · 원가 | `_실행판_BOM3`, `_실행판_BOM변경이력`, BOM 시트(배포용) | Bom.gs, BomExtra.gs, BomLinks.gs, Share.gs | `apiBomGet`, `apiBomSave`, `apiBomFixMany` |
| 샘플(소싱) | `_실행판_샘플`, `_실행판_샘플진행`, `_실행판_샘플요청서`, `_실행판_샘플견적` | Samples.gs, Code.gs | `apiSampleNew`, `apiSampleEditRow`, `apiSampleStatus` |
| 품목 DB | `_실행판_품목`, `_실행판_신규코드채번` | Keys.gs, ItemInfo/ItemDelete/ItemFill/ItemBc/ItemMaster.gs | `apiItemDbList`, `apiItemDbSave`, `apiItemDelete` |
| 부자재 재고 · 자재 입고 | `_실행판_부자재*`, `_실행판_자재입고/연결` | MatStock.gs, MatInb.gs, Stock.gs | `apiGetMst`, `apiMatInbSave`, `apiStockPlan` |
| 협력사 · 품질 · 이슈 | `_실행판_협력사평가*`, `_실행판_품질`, `_실행판_이슈` | VendorEval.gs, Quality.gs, Issues.gs, Vendors.gs | `apiVevSave`, `apiQualityAdd`, `apiIssueAdd` |
| 견적서 변환(AI) | `견적변환`, `_실행판_견적변환이력` | QcConv.gs, QcSave.gs, QcUi.gs | `apiQcReadPI`, `apiQcSave` |
| GWP 연동 | `_실행판_GWP*` | Gwp*.gs | `apiGwpPending`, `apiGwpImport`, `apiGwpInfo` |
| 보고 | `_실행판_일일보고` | Daily.gs, Weekly.gs, Stats.gs, Nego.gs | `apiDailyReport`, `apiWeeklyReport`, `apiSupplyStats` |
| 기타 | `업체휴가`, `_실행판_메모장` | Vacation.gs, Notes.gs, PoTemplate.gs, Notify.gs | `apiGetVac`, `apiNoteSave`, `apiPoTemplate` |

화면(PageHtml.html)은 `gsr().apiXxx(...)` 로 서버를 부른다(PageHtml.html:3620 — `google.script.run` 을 감싼 Proxy, 일시 오류 재시도 · 요청번호 `rq` 로 중복 방지). 즉 **`api` 로 시작하는 전역 함수 = 화면이 부르는 진입점**이고, `…0_` / `…Core_` 꼬리는 가상 저장(Supabase 먼저) 래퍼 안에서 실제로 도는 본체다.

---

## 1. 업무 흐름 개요

### 1.1 발주 라이프사이클

```
요청(발주요청팀·요청팀담당자·소진완료목표일)
  → [실행판 등록] apiCreateOrder  : 발주 DB 한 줄, 진행상태 '계획', 실행판ID 발급, 선금/잔금 → 지급 줄
  → 1단계 s2 '발주 준비·품의 상신' : 신규 거래처 · 디자인 데이터 · BOM 확인 → 품의서(엑셀) 생성 → 상신 대기 → 아마란스 상신(결재문서번호) → 승인
  → 2단계 st79000037 '발주서 발송' : 발주서 발송(발주일) · 포장물사양서 · 데이터 파일 이관
  → 3단계 s6 '생산'                : 생산 진행, 입고일정(예정) 관리
  → 입고(분할 입고)  apiAddInbound : 지급 줄 '입고' 줄 추가, 예정 줄에서 차감 → 발주 DB 입고수량/잔량/입고기록 갱신
  → 잔량 0 → 진행상태 자동 '종결' (또는 [입고 완료 처리] apiCloseRemain)
  → AP 탭 재생성(지급 줄 + 건 정보, 매일 20시 apDailyRun + 저장 뒤 지연 재생성)
  → 월 마감(_실행판_마감: 국내/수입) → 지급여부
```

- **진행상태 값**: `계획 · 상신 · 승인 · 발주 · 종결 · 취소` (Keys.gs:15-24 `RB_KEY.STATES`). 취소는 행을 지우지 않고 상태만 바꾼다.
  AP 계산 제외 상태: `계획 · 상신 · 취소` (ApGen.gs:21-24 `RB_LINK.EXCLUDE_STATES`).
- **건 식별자**: 발주 DB B열 `실행판ID`(`RB…` 형식). 품의번호가 없어도 된다. ID 가 비거나 겹치면 `statusIdsEnsure_`(Code.gs:1606)가 새로 발급, 진행 기록은 `adoptOrphans_`(Code.gs:2450)가 옮긴다.
- **품의 흐름**(Keys.gs:1253~): `[품의서 만들기]`(PoTemplate.gs `apiPoTemplate` 이 엑셀 양식 base64 제공, 화면이 값 채움) → `apiPoPendAdd`(상신 대기) → 아마란스에 올린 뒤 `apiPoSubmit(no, approvalNo, day)` → 품의번호 · 상신 · 상신일 · 체크 · 결재문서번호를 한 번에 기록. 취소/재기안은 `apiPoCancel` · `apiPoRedraft`.
  결재문서번호는 품의번호가 아니다 — `docLooksWrong_` 로 막음(Keys.gs:636, 1207). 품의번호 없는 건에는 결재문서번호를 못 넣음(Keys.gs:1084).
- **품목코드 변경 시 기안 원복**: BOM에서 코드가 바뀌면 그 발주의 품의번호 · 결재문서번호 · 상신 · 승인을 되돌린다(Bom.gs:1491).

#### 분할 입고 · 지급 줄 규칙 (LinesWrite.gs)
- 지급 줄 종류: `선금 · 예정 · 입고 · 취소 · 지급월 없음 · 비용` (LinesWrite.gs:13). `비용`=발주 금액 밖 비용, `취소`=안 받기로 한 수량(AP 제외).
- 등록 시 `linesForNewOrder_`(LinesWrite.gs:907): 선금>0 → `선금` 줄, 잔금>0 → `예정` 줄(수량=발주수량). 지급월(yy-MM) 없는 줄은 버린다.
- `syncOrderFromLines_`(LinesWrite.gs:185-240) — 지급 줄 → 발주 DB 표시 칸:
  - 입고수량 = Σ(`입고` 줄 수량), 발주잔량 = max(0, 발주수량 − 입고수량) (종결이면 0)
  - 제품입고일 = 입고 줄 날짜 목록, 입고일정 = `예정` 줄 날짜 목록
  - 입고기록 칸 = `날짜: 수량 · 날짜: 수량` 형식(`dbRecText_`/`dbRecParse_`, Code.gs:1782-1798)
  - 잔량 0 이고 상태가 `''·계획·상신·승인·발주·입고` 이면 **자동 '종결'** + 변경이력 기록
- 예전 양식 호환: 입고기록 칸이 없으면 `제품입고일`(쉼표) + 입고수량 오른쪽 1~20열(`RB.PARTIAL_MAX=20`)을 회차로 읽는다(Code.gs:1577-1594).
- 발주잔량 칸이 비어 있으면 `발주수량 − 입고수량`으로 대체(Code.gs:1572-1574).
- 단가/수량 변경 시 `linesFollowPrice_`(LinesWrite.gs:~583): `예정·입고` 줄만 재계산. 지급 단가 = 단가×환율 − 선금합÷발주수량. 지난 지급월 줄 · 선금 줄은 유지.
- 통화: 진행 기록 `checks._cur` → 없으면 업체명에 `중국` 포함 시 CNY, 아니면 KRW. 환율 = 설정 `fx.CNY`(없으면 `RB.CHINA_MULTIPLIER`=200) · `fx.USD`(없으면 1400) (LinesWrite.gs:588-590).
- **중국 업체 배수**: `RB.CHINA_KEYWORD='중국'`, `RB.CHINA_MULTIPLIER=200` (Code.gs:52-53). 건 객체의 `payMul`(Code.gs:1555), 등록 시 잔금 자동계산 환산(Keys.gs:299, 326), 기본 통화 CNY(Keys.gs:317).

### 1.2 샘플(소싱) 라이프사이클
- 원본: `_실행판_샘플`(한 줄 = 프로젝트 × 업체 × 회차). 열: 담당자·요청일·브랜드·품목코드·품목명·구성·사양·구분·업체명·수량·전달예정일·전달일·견적수신일·비고/피드백·상태·링크·샘플ID·프로젝트ID·샘플안·차수 (Code.gs:292).
- 상태: `진행중 · 수신 · 채택 · 탈락 · 드롭` (Code.gs:905).
- 흐름: GWP 새 요청 가져오기(`apiGwpImport`) 또는 `apiSampleNew` → 요청서(`_실행판_샘플요청서`, `RB_SREQ_F` Samples.gs:685 — 목표 수량·출시 예정일·역산 발주/입고 마감 등) → 업체별 회차 줄 추가(`apiSampleAdd`) → 전달예정/전달/견적수신 기록(`apiSampleEditRow`, `apiSampleLog` 업체 타임라인) → 견적(`_실행판_샘플견적`, `RB_SQT_F` Samples.gs:689 — MOQ·단가·환율·샘플비·금형비·리드타임…) → 채택/탈락/드롭(`apiSampleStatus`, `apiSampleBulkSet`) → 채택 업체 → BOM/발주.
- 단계 진행은 발주와 같은 엔진을 `mode='sample'`로 쓴다: `_실행판_샘플프로세스`(6단계, 시트에서 정의) · `_실행판_샘플진행` (Code.gs:235-236 `procTabName_`/`progTabName_`).
- 변경이력은 따로 `_실행판_샘플변경이력` (Code.gs:31 `T_AUDIT_SP`).

### 1.3 BOM 차수 · 원가
- 원본 `_실행판_BOM3`(머리글 2줄, 데이터 3행부터). 열 이름 매핑 `RB_BOM_HEAD`(Bom.gs:26-31), 양식 정의 `RB_BOM_V3_HEAD/GROUPS`(Migrate.gs:180-184).
- **차수(버전) 모델**: 한 자재 줄 = `초도`(N차) ~ `종료`(M차, 빈칸 = 계속). N차 BOM = 초도 ≤ N 이고 (종료 빈칸 또는 종료 ≥ N)인 줄.
  N차에서 기존 줄을 고치면(`apiBomSave` → `apiBomSaveCore_` Bom.gs:1552): 원래 줄 `종료=(N-1)차` + `변동사항`에 "N차부터 … 로 바뀜", 줄을 복사해 `초도=N차` 새 줄(새 줄ID) (Bom.gs:1845-1863). 그 차수에 시작한 줄이면 제자리 수정, 그 차수에 시작한 줄을 빼면 행 삭제.
  업체 · 사양 · 소요량이 바뀌면 자재코드 끝 번호를 올려 새 코드(renumber, Bom.gs:1743).
  종료가 빈 줄의 실효 종료는 같은 계열(구분+코드 앞부분) 다음 버전 초도−1 (`bomVerEnds_` Bom.gs:267).
- **원가 공식**: `소요원가 = (단가 × 환율 + 임가공 + 배송비/기타) × 소요량` (Bom.gs:3124-3137 `bomFixCost_`, 검사 Bom.gs:3267). 시트 수식은 `=((T5*Z5)+U5+V5)*S5` 꼴. 소요량 빈칸이면 1.
  손입력 소요원가는 계산값 변화분만 가감(인쇄비 등 손입력 잔여 보존).
- **제품 원가** = 최신 차수 구성 중 `원가반영`(F칸, 값=제품코드) 줄 소요원가 합 (Bom.gs:158-180, 279). 원가 VAT+ = ×1.1.
- 환율: BOM 행 환율은 설정 `fx.CNY`·`fx.USD`를 따라 `bomFxSync_`(Bom.gs:1275)가 맞춤. 통화 추정 `bomCurOf_`(환율≥1000 달러, >1 위안).
- 제조사 핸들링피: 스크립트 속성 `rb.hfee`, 방식 `turnkey|all|maker`, 배송비/기타 칸에 `=단가×환율×%` (BomExtra.gs:149-247).
- 반제품: `반제품 구성` 칸으로 반제품 BOM 과 연결(`apiSemiBomLink`, `apiSemiPin`, `apiBomSemiShare`).
- 배포: 다른 팀용 BOM 스프레드시트(`RB.BOM_SS_ID`)의 `원가검색_자동`(원가 VAT-/+)과 `실행판 최종 BOM` 탭에 값만 씀(Share.gs:1-16, `shareBomRefresh_` Share.gs:96). `차수별BOM`·`차수별원가합계`·`원가표`는 더 쓰지 않고 지운다(Share.gs:151, Bom.gs:177).
- 네고 실적(Nego.gs): 차수 간 원가 감소분 × 연간 발주량(기본 지난 12개월, 수동값 `rb.negoqty`) = 절감액(계산은 화면).

---

## 2. 모듈별 정리

### 2.1 Code.gs — 발주 DB 읽기 · 단계 진행 엔진
- **역할**: 웹앱 진입(`doGet` :70), 상수 `RB`(:20-65), 탭 헬퍼, 발주 DB/진행 기록 읽기, 체크 · 날짜 · 메모 저장, 변경이력, 캐시.
- **주요 api**: `apiBootstrap`(:3066, 첫 화면 데이터), `apiBatch`(:2148, 여러 호출 묶음), `apiProgressOnly`(:2186), `apiLinesOnly`(:2194), `apiVer`(:2044), `apiNotice/apiSaveNotice`, `apiSetCheck`(:3763) · `apiSetChecks`(:3773) · `apiSetChange`(:3820, 변경 여부 Y/N) · `apiSetFlag`(:3651) · `apiSetDate`(:3917, 상신/승인/발주/요청일) · `apiSetNote`(:3967) · `apiBulkStep`(:3983) · `apiBulkHide`(:4023) · `apiBulkDate`(:4417) · `apiBulkOwner`(:4448) · `apiBulkOrderDate`(:3250) · `apiSetCur`(:3354) · `apiWriteStatus`(:4037, 발주 DB 칸 직접 수정) · `apiPreviewSheet/apiWriteSheet`(:4638/:4688) · `apiRestoreEtaReset/apiDismissEtaReset`(:2634/:2645) · `apiSaveSteps`(:4779, 관리자) · `apiSaveConfig`(:4839) · `apiSaveLinks`(:492) · `apiDocWatch`(:2887) · 샘플용 `apiSampleDone/Log/WaitDone/Status/Add/Rename`(:1162-1390).
- **건 객체**: `statusRowToItem_`(:1518) — id, doc, code, name, batch, brand, channel, vendor, owner, orderedAt, due(입고목표), eta(입고일정), arrivedAt, qty, inQty, remain, price, payMul, parts[{d,q}], closed, approvalNo 등. 열은 이름으로 찾는다(`colIdx_` 별칭 목록, :1700-1716).
- **진행 JSON**(`_실행판_진행`, `progRec_` :1886):
  - `진행JSON(checks)`: `{스텝ID_k: 1}` 체크, `_skip_<stepId>` 단계 생략, `sk:<key>` 항목 생략, `cy:<key>`='Y'|'N' 변경 여부, `fl:<key>:<flag>` 표시, `_cg:<완제품|부자재|임가공>` 품목 구분, `_cur` 통화.
  - `날짜JSON(dates)`: `s:<stepId>` 단계 완료 시각, `submitted/approved/ordered/req` 등(`RB_DATE_FIELDS` :3504), `__eta` 입고일정 기준값, `__docAuto`.
  - `메모JSON(notes)`: 단계 메모, 업체 타임라인 `tl:`(45,000자 넘으면 오래된 것부터 덜어냄 :1945).
- **단계 통과 규칙** `stepDoneSrv_`(:3424): 생략했거나 모든 해당 항목이 정리(체크 · 생략 가능 항목 [생략] · 변경 여부 항목 [변경 없음]). 항목 속성: `k` 열쇠, `t` 제목, `o` 생략 가능, `chg` 변경 여부형, `cats` 적용 구분, `d` 날짜 필드, `bom` BOM 확인. 이 규칙 함수들은 `SHARED_RULES_JS_`(:4881)로 **화면에 그대로 내려 보내** 서버/화면이 같은 판정을 쓴다.
- **입고일정 변경 초기화**: `입고일정변경시초기화`가 켜진 단계의 '지급일'·'재고시트' 항목 체크를 입고일정이 바뀌면 해제(`etaResets_` :2547).
- **품의번호 자동 상신**: 발주 DB 품의번호 칸을 시트에서 직접 넣으면 편집 트리거 `onPlanEditRB`(:2779)가 큐에 담고 `autoSubmit_`(:2831)이 상신 체크.
- **이력**: `_실행판_변경이력` 14열 `HIST_HEAD`(:37) — 저장 시 스크립트 속성 장부(`h1:`)에 적고 1분 작업이 탭으로(`appendHist_` :4265, `drainHist_` :4302).

### 2.2 StepsV2.gs — 단계 재편 1회 마이그레이션
- 2026-10-29 3단계 체계로 재편(StepsV2.gs:1-18). 옛 열쇠 → 새 열쇠 `RB_STEP_ALIAS`(:21): `s3_0→s2_q0`(품의 상신), `s3_1→s2_q1`(품의 승인), `s3_3→s2_d3`(디자인 확인); 버림 `s3_2, s2_1`.
- `stepsV2Build_`(:47) 새 1단계 정의(항목 k: `2` 신규 거래처, `d3` 디자인팀, `0` BOM 확인(chg+bom), `q0` 상신(d=submitted), `q1` 승인(d=approved)).
- `stepKeyAlias_`(:31) — 새로고침 안 한 화면이 옛 열쇠를 보내도 변환. 완료 플래그 `rb.steps.v2`.
- **새 단계 재편 시 이 파일을 본보기로** 쓰면 된다.

### 2.3 Keys.gs (참고 — 발주 등록/수정)
`apiCreateOrder`(:229), `apiEditOrder`(:968), `apiSetState`(:369), `apiSetCode`(:411), `apiItems`(:531), `apiBulkDoc`(:631), `apiBulkApprovalNo`(:1237), `apiPoPend*`/`apiPoSubmit`/`apiPoCancel`/`apiPoRedraft`(:1306-1455). 품목 DB `RB_ITEM`(:466, 14열). 부가정보 탭 `_실행판_발주부가정보`(:22, 열이 발주 DB에 없을 때만).

### 2.4 Lines.gs / LinesWrite.gs — 지급 줄 · 입고
- 탭 `_실행판_지급`: `실행판ID, 줄ID, 종류, 입고일, 수량, 금액, 지급월, 메모, 만든곳, 수정시각, 채널` (Lines.gs:13-17).
- api: `apiGetLines`(LinesWrite.gs:366), `apiSaveLines`(:375, 줄 통째 저장, `expect`로 행 확인), `apiAddInbound`(:689, 입고일 · 수량 · 지급월 · 단가 필수, op 번호로 중복 방지), `apiAddInboundMany`(:682), `apiCloseRemain`(:252, 잔량 마감/취소).
- AP 변환 `apFromLines_`(Lines.gs:63): AP A~R(예전 양식) + S~U(`실행판ID, 종류, 줄ID`). `취소` 줄 제외. BOM 자재 입고는 `자재입고` 종류(금액 없음)로 들어감. 발주 DB에 없는 ID 는 K열 `발주 DB 에 없음`(Lines.gs:20).
- `apRebuildFromLines_`(LinesWrite.gs:887), 지연 재생성 플래그 `apRebuildDeferred`(:785), 입고예정 재동기화 `etaResync_`(:~918, 30분).

### 2.5 ApGen.gs / ApRun.gs / ApSum.gs — AP(매입)
- ApGen: 옛 시트 스크립트를 `RB_AP` 클로저(ApGen.gs:12)로 옮긴 것. AP 탭은 GID로 찾음 `MAPPING_CONFIG.DEST_GID=1929529999`, A~R 18열(:44-48). 매입금액 스냅샷 로그 탭 `매입금액_스냅샷_로그`(:275).
- ApRun: `apUpdate_`(ApRun.gs:~25) — 잠금 안에서 지급 줄 · 발주 DB 읽고, 잠금 밖에서 AP 쓰기 + 스냅샷. 트리거 `apDailyRun`(:55, 매일 20시), 설정 `ap.source=runboard|sheet`, 결과 `ap.lastRun`. 발주 DB 탭 보호 `apProtect`(경고/잠금). api: `apiApStatus/apiApRunNow/apiApSetSource/apiApProtect`(:76-79).
- ApSum: `apiApSummary(force)`(ApSum.gs:6) — 지급월 × 채널 매입금액(C 브랜드 · D 채널 · N 지급월 · L 매입금액), 캐시 `rb:apSum`.

### 2.6 Closing.gs — 월 마감
- 탭 `_실행판_마감` 30열 `RB_CLOSE_HEAD`/`RB_CLOSE_KEYS`(Closing.gs:12-18). `양식` = 국내/수입.
- 규칙(Closing.gs:5-8): 국내 — 부가세 = 공급가액×10%, 합계 = 공급가액+부가세, 실지급액 = 합계−선금. 수입 — 제품금액 = 선금+잔금, 총액 = 제품+해운+관세+부가가치세+통관(포함)+내륙(포함), 정산(부가세 제외) = 잔금+해운+관세+통관(제외)+내륙(제외). 모두 화면에서 수정 가능.
- api: `apiCloseList`(:148), `apiCloseSave(kind, rows)`(:196), `apiCloseDelete`(:274), `apiCloseExpSet(id,on)`(:131, `_실행판_마감상신` 탭: 마감 줄 ID · 상신 · 누가 · 언제). 옛 `_실행판_마감국내/수입`은 첫 읽기에 합침(:23-25).

### 2.7 Bom.gs / BomExtra.gs / BomLinks.gs
- **Bom.gs api**: 조회 `apiBomList`(:537), `apiBomAllRows`(:443), `apiBomGet`(:1158), `apiBomCodes`(:1151), `apiBomSearch`(:671), `apiBomWhereUsed`(:577), `apiBomCompare`(:3813). 저장 `apiBomSave`(:1441, 차수 분할 저장), `apiBomSaveNewVersion`(:718, 신제품/새 차수), `apiBomFixOnly`(:1978), `apiBomFixMany`(:2101, 정정·dry-run), `apiBomCostSetMany`(:1039), `apiBomPriceSpread`(:2154, 단가를 여러 제품에 전파), `apiBomCommonSet`(:618 공용), `apiBomCodeSet`(:3551), `apiBomRenameAfter`(:1366), `apiBomUndo`(:2728, 변경ID 되돌리기), `apiBomSetCompOff`(:366), `apiBomSetXAll`(:359). 검사 `apiBomReviewList/Fix/RegAll/CloseAll`(:3447-3773). 코드 `apiBomNextProductCode`(:2555), `apiItemRegister`(:558), `apiBomTypes/apiBomAddType`(:3039/:3047). 반제품 `apiBomSemiShare`(:928), `apiSemiBomLink`(:4060), `apiSemiPin`(:4192), `apiSemiBomFromProduct`(:4373).
- 화면 ↔ 서버 줄 필드 `RB_BOM_SEND`(:32), 편집 가능 필드 `RB_BOM_EDIT`(:1254), 정정 필드 `RB_BOM_FIX`(:2045). 줄 재식별: 줄ID 우선, 없으면 제품·자재코드·초도(`bomReRow_`, `bomIdDiff_` :34).
- 제품코드 형식 `^[A-Z]{1,2}\d{4}[A-Z]{2}\d+$`(:1556), 자재코드 예 `MP0159BL3`(:2274).
- BOM 변경이력 `_실행판_BOM변경이력`(`RB_BOM_LOG_HEAD` :2580). 채번 대장 `_실행판_신규코드채번`, 도움 `_실행판_신규채번_도움`(:24-25).
- 검사 규칙(:3230-3310): 제품 줄 중복, 반제품 구성 끊김, 매입정보(턴키/사급) 빈 줄, 코드 형식, 초도/종료 이상, 원가반영 누락·불일치, 손입력 원가 ≠ 계산.
- **BomExtra.gs**: `apiBomReorder`(:112, `순서` 칸), 핸들링피 `apiHfAll/apiHfSet`(:155/:213), 1분 작업 큐 `bomLater_`(:250, `rb.bl.`), 옛 버전 확인 `apiOldAcks/apiOldAck`(:338-340). 품목 DB 단가 = 현행 BOM 줄 단가×환율.
- **BomLinks.gs**: `_실행판_품목링크`(품목코드, 이름, 링크, 등록일, 등록자 :9). `apiItemLinks`, `apiItemLinksMany`, `apiBomLinkAdd/Del`(Supabase `SB_BLINK_FIRST` 시 RPC).

### 2.8 Samples.gs — 샘플
- api: `apiSampleNew`(:74), `apiSampleProjEdit`(:178), `apiSampleEditRow`(:204), `apiSampleProject`(:311), `apiSampleBulkSet`(:409), `apiSampleRemap`(:468), `apiSampleDeleteRow`(:515), `apiSampleProjMemo`(:595), `apiSampleProjInfo`(:638, 요청서/견적 저장), `apiSampleViewsRebuild`(:765), `apiWaitReply`(:784), `apiSampleMoveVendor`(:843).
- 필드 맵 `RB_SAMPLE_F`(:10), 날짜 필드 `RB_SAMPLE_DATEF`(:12) — 날짜로 읽히면 날짜, 아니면 글자('확인 중').
- 저장은 `sampleVirtual_`(SampleShim.gs:264, `SB_SAMPLE_FIRST`)로 감쌈.

### 2.9 품목 — ItemInfo / ItemDelete / ItemFill / ItemBc / ItemMaster / BulkItems / Vendors
- ItemInfo: `apiItemDbList`(:23), `apiItemDbRefs`(:44), `apiPoLastPrices`(:52), `apiItemDbSave`(:129 — 코드 제외 이름·브랜드·채널·업체·단가·바코드·사양·구분, `RB_ITEM_EDIT` :10), `apiBomMatQuote`(:206), `apiBomPickInfo`(:232).
- ItemDelete: `apiItemDelete(code, apply, why)`(:102) — 발주 이력 있는 품목 · 공용 자재 삭제 금지, 제품 삭제 시 전용 자재 동반 삭제, `_실행판_삭제보관`(:12-13) 기록.
- ItemFill: `?diag=itemspec` 사양 빈칸을 BOM 사양으로(관리자). ItemBc: `apiItemBarcodeLater`(:11, `rb.bcPend` 3일 대기). ItemMaster: 채번 탭 정리 진단만(품목 DB가 마스터).
- BulkItems: `apiBulkItems(items, ops, mode)`(:7) 여러 건 항목 완료/생략/해제 + `apiBulkItemsUndo`(:96).
- Vendors: `apiVendors`(:29, BOM+발주 DB+품목 DB+설정 `list.vendor`, 유사명 경고), `apiVendorAdd`(:35).

### 2.10 MatStock.gs / MatInb.gs / Stock.gs — 부자재
- MatStock(부자재 재고현황, MatStock.gs:1-12): 제조사 재고파일 업로드 → 제조사코드를 실행판 품목코드로 매칭. 탭 `_실행판_부자재재고`, `_실행판_자재코드매칭`, `_실행판_부자재사용`(:228, 발주 차감 기록), `_실행판_부자재연결`(:298, 재고↔발주건), `_실행판_부자재폐기`(:344). api: `apiGetMst`, `apiMstUpload`, `apiMstMap/MapSave`, `apiMstDel`, `apiMstRowDel`, `apiMstUseSave`, `apiMstUseLog`, `apiMstLinkSave`, `apiMstDisp`(:68-379). 차감 계산은 화면(mstUse).
- MatInb(BOM 자재 입고, MatInb.gs:1-16): 발주 차수의 BOM 자재별 부분 입고(금액 없음). 사급 자재는 사급 발주에 연결하면 그 지급 줄을 봄. 탭 `_실행판_자재입고`(11열) · `_실행판_자재연결`. api `apiMatInbGet/All/Save`(:21-40). 회사판 원본은 Supabase(`rb_mat_save`).
- Stock(재고시트 입고예정 대조, 읽기만): 메디/히디프 재고시트(`RB_STOCK_SRC` Stock.gs:10-13 — 스프레드시트ID·gid·행/열 위치)를 읽어 날짜별 입고 예정 수량 대조. `apiStockPlan`(:57), 캐시 30분.

### 2.11 VendorEval.gs / VevImport1209.gs — 협력사 평가
- BOM별 평가표 12종 × 50문항(2점), 등급 S≥85 · A≥70 · B≥55 …(`RB_VEV_TPL` VendorEval.gs:8). 계산 · 엑셀은 화면.
- 탭 `_실행판_협력사평가`(평가ID, 업체명, BOM, 총점, 등급, 판정, 응답, 평가일, 평가자, 고친 사람, 고친 때, 내용JSON :6), `_실행판_협력사종합`(:7), `_실행판_협력사평가표`(템플릿 판 관리 :245).
- api: `apiVevList/Get/Save/Del`, `apiVevVendorSave`, `apiVevTpl/TplSave/TplOld`(:27-333). VevImport1209.gs = 2026-12-09 설문 1회 이관 데이터.

### 2.12 Quality.gs / Issues.gs
- 품질 `_실행판_품질`(자재코드 단위 기록, 종류 `한도 견본·양산 이슈·입고 불량·클레임·개선 요청`, 상태 `열림·조치 완료·기준 확정` Quality.gs:11-18). api `apiQualityAll/Add/Edit/Delete`.
- 이슈 `_실행판_이슈`(12열 Issues.gs:10). 대상키 `po:<실행판ID 소문자>` · `s:<프로젝트키>|<업체키>`. 팀장 피드백으로 '확인' 종료, 자동 이슈(`auto:`)도 피드백 시 기록. api `apiIssueList/Add/Feedback/Reopen/Edit/Delete/All/Open`.

### 2.13 QcConv.gs / QcSave.gs / QcUi.gs — 견적서 변환(AI)
- 화면 묶음 `RB_QC_UI`(QcUi.gs:2)를 Supabase `rb_mc_pub 'qcui'`에 올려 iframe srcdoc으로 띄움. 회사 도메인(`meditherapy.co.kr`) 로그인만(`qcCheck_` QcConv.gs:9).
- api: `apiQcUi`(:15), `apiQcReadPI`(:27 AI 읽기), `apiQcSaveDrive`(:176), `apiQcStatus`(:203), `apiQcSetKey`(:210), `apiQcTplList/Save`(:231/:237), `apiQcSave`(QcSave.gs:25 → `견적변환` 탭), `apiQcHistPut/Hist/HistGet`(QcSave.gs:79-97 → `_실행판_견적변환이력`).

### 2.14 Gwp*.gs — GWP 연동 (4장 참고)
- Gwp.gs: 새 요청 가져오기 `apiGwpPending`(:208), `apiGwpImport`(:360), `apiGwpLink`(:443), 회신 요청 `gwprSync_`(:532), 발주 알림 `gwpoSync_`(:623), `apiGwpStatus/KeySet/Test`(:646-663), 첨부 `apiGwpAttNow`(:1068), 대기 `apiGwpWaitState/Remind`(:1095/:1114).
- GwpCheck.gs: 소싱 전 확인 체크리스트(`GWPC_ITEMS` 개발 목적·요청 사양·목표 단가·샘플 요청·일정, 상태 4종 :8-9). api `apiGwpFiles`, `apiGwpCheckGet/Save/DoneMany`.
- GwpSync.gs: 기능별 보내기/받기, `gwpOutTick_`(:347, 5분마다). `apiGwpInfo`(:314), `apiGwpLinked`(:389).
- GwpPush.gs: 실행판 전용 프로젝트를 GWP 프로젝트로 1회 생성(`rb.gwpPush1130b`).
- GwpFiles.gs: 실행판 파일 → GWP 첨부(2.5MB 이하 base64, 초과 시 업로드 URL 3단계, `GWPF_B64_MAX` :13).

### 2.15 Daily.gs / Weekly.gs / Stats.gs / Nego.gs — 보고 · 분석
- Weekly: `apiWeeklyReport(from,to,kind,opt)`(:107) — 기본 지난 금~이번 목. 팀 구성 `RB_WK_TEAM`(:9), 이름 별칭 `RB_WK_NAME/ALIAS`. 엑셀은 화면(ExcelJS).
- Daily: `apiDailyReport`(:230), `apiDailySaveRep`(:211, [저장] 시점 확정), `apiDailyList/Week/Issues/Hide/FbSync/Unlock`. 탭 `_실행판_일일보고`(내용 45,000자씩 분할 :11-13), 측정 `_실행판_보고측정`.
- Stats: `apiSupplyStats`(:10, 관리자 — 적시 공급률 원자료: due/due0/ins/dueChg/etaChg), `apiInHistory`(:144).
- Nego: `apiNegoData`(:62), `apiNegoQtySet`(:16), `apiNegoPick`(:102).

### 2.16 기타
- Vacation.gs: `업체휴가`(구분, 업체, 휴무일(쉼표), 비고, 고친 사람, 고친 때 :5), `apiGetVac`(10분 캐시), `apiVacSave`(날짜 더하기/빼기).
- Notes.gs: `_실행판_메모장`(계정별 1줄, 판 ver 충돌 감지) `apiNoteGet/Save/Session`.
- PoTemplate.gs: `apiPoTemplate()` — 발주품의서 양식 v3.5 엑셀 base64(`PO_TPL_B64`). 양식 교체 = base64 교체(:1-4).
- Notify.gs: 4장 참고.

---

## 3. 시트 탭 사전

(회사 시트 "구매팀 업무 한판" `RB.SS_ID`. 숨김 탭은 `tab_()`이 없으면 머리글과 함께 만든다.)

| 탭 | 용도 | 주요 열 | 쓰는 모듈 |
|---|---|---|---|
| `_실행판_발주` | 발주 DB(건 원본, 머리글 1행) | 품의번호, 실행판ID, 구분, 구매담당자, 발주일, 브랜드, 채널, 품목코드, 발주차수, 품목명, 발주수량, 업체명, 단가, 통화, 발주금액, 진행상태, 입고목표, 입고일정, 입고수량, 발주잔량, 입고기록, 비고, 작성일, 발주요청팀, 요청팀담당자, 소진완료목표일, 발주요청링크, 결재문서번호 (최대 `STATUS_COLS=80`) | Keys, Code, LinesWrite, ApRun, Stats |
| `_실행판_발주부가정보` | 발주 DB에 열이 없을 때 부가정보 | 실행판ID, 작성일, 발주요청팀 … 발주요청링크 (Keys.gs:22) | Keys, ApGen |
| `_실행판_프로세스` / `_실행판_샘플프로세스` | 단계 정의 | 순서, 단계ID, 단계명, 담당, 목표, 통과조건, 건너뛰기허용, 링크키, 체크항목(JSON), 입고일정변경시초기화 | Code(`readSteps_`/`writeSteps_`), StepsV2 |
| `_실행판_진행` / `_실행판_샘플진행` | 건별 진행 | 건ID, 품의번호, 품목명, 발주차수, 브랜드, 담당자, 진행JSON, 메모JSON, 최종수정, 최종수정자, 날짜JSON | Code, BulkItems, Daily/Weekly |
| `_실행판_설정` | 키/값 설정 | 키, 값, 설명 (`admin.emails`, `fx.CNY`, `fx.USD`, `ap.source`, `lines.on`, `list.vendor`, `link.*` …) | Code(`readConfig_`/`writeConfig_`) |
| `_실행판_지급` | 지급 줄(AP 원본) | 실행판ID, 줄ID, 종류, 입고일, 수량, 금액, 지급월, 메모, 만든곳, 수정시각, 채널 | Lines, LinesWrite, Keys |
| `AP` | 매입 장부(재생성) | A~R: 발주일 … 소진완료목표일, S~U: 실행판ID, 종류, 줄ID | ApGen/ApRun/ApSum |
| `매입금액_스냅샷_로그` | AP 지급월 합계 스냅샷 | — | ApGen(snapshot) |
| `_실행판_마감` / `_실행판_마감상신` | 월 마감 | 30열(ID, 양식, 마감월 … 지급예정일, 지급여부, 링크, 등록, 수정, 비고) | Closing |
| `_실행판_BOM3` | BOM(머리글 2행) | 제품코드 … 줄ID, 순서 (27열) | Bom, BomExtra, Share |
| `_실행판_BOM변경이력` | BOM 변경 로그(되돌리기 근거) | `RB_BOM_LOG_HEAD` | Bom |
| `_실행판_신규코드채번` / `_신규채번_도움` | 코드 발급 대장 | — | Bom, ItemMaster |
| `_실행판_품목` | 품목 DB(마스터) | 품목코드, 품목명, 브랜드, 채널, 업체, 단가, 바코드, 구코드1, 구코드2, 등록일, 등록자, 출처, 사양, 구분 | Keys, ItemInfo/Delete/Fill/Bc, BomExtra |
| `_실행판_품목링크` | 품목별 링크 | 품목코드, 이름, 링크, 등록일, 등록자 | BomLinks |
| `_실행판_변경이력` / `_실행판_샘플변경이력` | 통합 변경이력 | 시각, 바꾼사람, 구분, 종류, 실행판ID, 품의번호, 품목코드, 품목명, 항목, 이전값, 새값, 사유, 위치, 비고 | Code(`appendHist_`), 전 모듈 |
| `_실행판_삭제보관` | 품목 삭제 기록 | 일시, 삭제자, 삭제한 품목, 탭, 원래 행, 코드, 값(JSON) | ItemDelete |
| `_실행판_샘플` | 샘플 회차 줄 | 담당자 … 샘플ID, 프로젝트ID, 샘플안, 차수 | Samples, Code, Notify, GwpSync |
| `_실행판_샘플요청서` / `_실행판_샘플견적` | 요청서 · 견적 표 | `RB_SREQ_F` / `RB_SQT_F` | Samples(`apiSampleViewsRebuild`) |
| `_실행판_자재입고` / `_실행판_자재연결` | BOM 자재 부분 입고 | 줄ID, 발주ID, 자재코드, 입고일, 수량, 메모… / 발주ID, 자재코드, 사급 발주ID | MatInb |
| `_실행판_부자재재고` · `_자재코드매칭` · `_부자재사용` · `_부자재연결` · `_부자재폐기` | 부자재 재고 | `RB_MST.*HEAD` | MatStock |
| `_실행판_협력사평가` · `_협력사종합` · `_협력사평가표` | 협력사 평가 | `RB_VEV`, `RB_VEV_TT` | VendorEval |
| `_실행판_품질` / `_실행판_이슈` | 품질 이력 / 이슈 | `RB_QUAL.HEAD` / `RB_ISS_HEAD` | Quality / Issues, Daily |
| `견적변환` / `_실행판_견적변환이력` | 견적서 변환 결과 | `QC_HEAD` / `QC_HIST_HEAD` | QcSave |
| `_실행판_GWP연동` · `GWP회신` · `GWP발주` · `GWP견적` · `GWP보내기` · `GWP받기` · `GWP파일` · `GWP보낸프로젝트` · `GWP점검` | GWP 매핑 · 송수신 기록 | 각 `RB_GWP*_HEAD` | Gwp*, GwpCheck |
| `_실행판_일일보고` / `_실행판_보고측정` | 일일보고 저장본 | 날짜, 저장 시각, 저장자, 병목·이슈(JSON), 보고서1… | Daily |
| `_실행판_메모장` | 개인 메모 | 계정, 최종수정, 판, 글자수, 내용1… | Notes |
| `업체휴가` | 업체 휴무 | 구분, 업체, 휴무일, 비고, 고친 사람, 고친 때 | Vacation |
| (BOM 시트) `원가검색_자동`, `실행판 최종 BOM` | 다른 팀 배포용(값만) | `RB_SHARE_BOM_HEAD`(Share.gs:14) | Share, Bom(`costTableRefresh_`) |
| (BOM 시트) `차수별BOM`, `차수별원가합계`, `원가표` | 폐지(지움) | — | Share.gs:151, Bom.gs:177 |
| 외부 재고시트(메디/히디프) | 입고예정 대조(읽기만) | 날짜 행, 마스터코드 열 | Stock |

> 개인용(빈 시트판, `RB.BLANK_SETUP=true`)은 `blankTabs_`(Code.gs:275)가 `_실행판_발주` · `_실행판_샘플` · `_실행판_지급` · `_실행판_BOM3` · `AP` 빈 양식을 만든다. 개인용에서는 Supabase를 쓰지 않는다(`sbKey_` Supabase.gs:8-12 — `SB_URL` 미설정 시 빈 키), GWP · 슬랙 · 견적변환 AI는 "회사용만".

---

## 4. 외부 연동

### 4.1 GWP (meditherapy-gwp.vercel.app)
- 원칙(GwpSync.gs:3): **구매팀 입력 = 실행판 → GWP 보내기만, 타 부서 입력 = GWP → 실행판 받기만.**
- 스크립트 속성(이름만): `GWP_BASE`(기본 `…/api/v1/execution`, Gwp.gs:73), `GWP_API_URL`(요청 목록, 기본 `GWP_BASE/requests`), `GWP_API_KEY`(서버간 키), `GWP_API_HEADER`(기본 `x-api-key`; `Bearer`/`Authorization`이면 `Authorization: Bearer`, Gwp.gs:196), `GWP_WEB`(화면 링크), `GWP_REPLY_URL`(기본 `/reply-requests`, Gwp.gs:488), `GWP_ORDER_URL`(기본 `/orders`, Gwp.gs:592). 설정 UI: `apiGwpKeySet`, `?diag=gwpset`.
- 사용 엔드포인트(origin + `/api/v1/…`): `projects`, `samples`, `schedules`, `quotations`, `purchase-orders`, `deliveries`, `vendors`, `…/attachments` (Gwp.gs:840-889, GwpFiles.gs:1-11).
- 주기: 1분 작업 안에서 `gwpOutTick_`(GwpSync.gs:347)가 5분마다 변경분만. 응답 칸 이름은 여러 별칭을 받아 맞춤(`GWP_F`, `GWP_PART_F` Gwp.gs:18-66) — API가 확정되면 이것만 고치면 된다.
- 외부 호출은 모두 `rbUf_`(UrlFetch 래퍼, 호출 수 계측) 경유.

### 4.2 AI 견적서 변환 (QcConv.gs)
- 키: 스크립트 속성 `QC_GEMINI_API_KEY`, `QC_ANTHROPIC_API_KEY`(변환기 화면 'AI 키' → `apiQcSetKey`).
- 순서(`apiQcReadPI` :27-60): Gemini 키가 있으면 **Gemini 먼저**(무료 등급), 붐빔/한도 오류이고 Anthropic 키가 있으면 **Claude로 대체**.
- Gemini(`qcReadGemini_` :91): `generativelanguage.googleapis.com/v1beta/models` 목록을 받아 최신 flash 계열 우선, 별칭 `gemini-flash-latest`·`gemini-flash-lite-latest` 보강. 상태 캐시 속성 `QC_GEMINI_MODELS/MODEL_AT/OK/BAD/GONE`(404 모델 영구 제외, 한도 모델 일시 제외). thinking 최소화.
- Anthropic: `POST https://api.anthropic.com/v1/messages`, 모델 `RB_QC_MODEL='claude-haiku-5-5'`(:8), `max_tokens 16000`, `output_config.effort='low'`, 이미지(base64 JPEG) + 프롬프트, `stop_reason==='refusal'` 처리.
- 결과 저장: `견적변환` 탭(`apiQcSave`), 이력 `_실행판_견적변환이력`, 드라이브 저장 `apiQcSaveDrive`.

### 4.3 알림 (Notify.gs) — 메일이 아니라 **슬랙**
- MailApp/GmailApp 사용 없음(권한 목록에만, MaBoot.gs:32). 실패 알림은 Apps Script 트리거 실패 메일에 의존(ApRun `strictSnap`).
- 신규 제품코드 채번 알림: 속성 `slack.newCodeHook`(Incoming Webhook), 멘션 그룹 `slack.newCodeGroups`, 대기열 → 1분 작업이 발송. 완제품 코드 형식 + 채번 출처(`RB_SLACK_NEW_SRC` :16)일 때만. api `apiSlackHookSet/Test`(:85/:99).
- 샘플 기한 DM: 봇 토큰 `slack.botToken`(chat:write, users:read.email), 담당자 매핑 `slack.dueMap`, 오후 4시 이후 하루 1회(`rb.slackDueDay`). api `apiSlackSampleDueTest`, `apiSlackDueSet/Get`(:182-254).

### 4.4 아마란스(전자결재) 연계 방식
- **API 연동 없음 — 사람 손 + 번호 기록 방식.** 설정 `link.amaranth`(Code.gs:313)로 ERP 링크만 제공.
- 품의서 엑셀 생성(PoTemplate) → 사용자가 아마란스에 직접 상신 → 실행판 [상신 대기]에서 **결재문서번호**를 넣고 [상신 완료](`apiPoSubmit`) / 일괄 `apiBulkApprovalNo`. 결재문서번호는 발주 DB `결재문서번호` 열(없으면 오른쪽 끝에 생성, Keys.gs:1026-1033).
- 승인일은 단계 항목 `q1`(d=approved)과 `apiSetDate`로 기록.

### 4.5 기타 외부
- Supabase(회사용): 속성 `SB_URL`, `SB_KEY`. 탭별 "Supabase 먼저" 스위치 `SB_*_FIRST`(BOM · PO · PODB · LINES · SAMPLE · PROG · CLOSE · ISSUE · QUAL · BLINK …) — 래퍼 `pdVirtual_`(TabShim.gs:674), `bomVirtual_`(BomShim.gs:700), `sampleVirtual_`(SampleShim.gs:264), `sbReadRun_`(Code.gs:3055).
- 재고시트 2종(Stock.gs), 배포용 BOM 시트(`RB.BOM_SS_ID`, Share.gs).

---

## 5. 추가 개발 시 확장 포인트

### 5.1 새 발주 단계 · 체크 항목 추가
1. **보통은 코드 수정 불필요**: 관리자 화면에서 단계 편집 → `apiSaveSteps`(Code.gs:4779) → `_실행판_프로세스` 행. 항목 JSON 속성(`k, t, o, chg, cats, d, bom, opts, h`)만으로 통과 규칙이 정해진다.
2. 항목 `k`는 **절대 재사용/변경 금지**(진행 JSON 열쇠, `itemKey_` Code.gs:3474). 순서를 바꿔도 체크가 따라간다.
3. 날짜가 붙는 항목: `d: 'submitted'|'approved'|'ordered'|'req'` — 새 날짜 종류가 필요하면 `RB_DATE_FIELDS`(Code.gs:3504) + `dateSlots_`(:3533) + `apiSetDate0_`(:3918) + 화면.
4. 통과 규칙 자체를 바꾸면 `RB_SHARED_FNS`(Code.gs:4881)에 등록된 함수라 화면에도 자동 반영되지만, **PageHtml 쪽 캐시/빌드 번호(`RB_BUILD`)**를 올려야 한다.
5. 기존 단계를 합치거나 열쇠를 바꾸는 재편이면 StepsV2.gs처럼 ① 별칭 표 ② 1회 이관(플래그 속성) ③ `stepKeyAlias_`로 옛 화면 호환을 만든다.
6. 단계 판별을 이름으로 하는 곳 주의: `datesStepId_`(제목에 '상신'), `orderStepId_`('발주서'/'발송'), `etaResetItem_`('지급일'/'재고시트'), 설정 `edit.stepTitle='입고'`.

### 5.2 발주 DB에 새 열 추가
1. 시트에 열 이름 추가(또는 코드로 `headEnsure_` Code.gs:216). 읽기는 이름 기반이라 `readStatusBase_`의 `S` 맵(Code.gs:1695~1716)에 `colIdx_(idx, ['새열', '별칭'])` 추가.
2. 건 객체에 싣기: `statusRowToItem_`(Code.gs:1518) — `S.x !== undefined && S.x >= 0` 가드 패턴 그대로.
3. 쓰기: `apiCreateOrder0_`의 `writeStatusRows_` 필드(Keys.gs:309-318), `apiEditOrder`(Keys.gs:968 — `put(...)` 패턴), 이력 기록 확인.
4. 개인용 빈 양식: `blankTabs_`(Code.gs:290-291) 머리글 배열에도 추가.
5. 회사용 직접 읽기/쓰기 경로: `PoDirect.gs`(:40-49 열 매핑 전달), `PodbLater.gs`, Supabase `sheet_rows` 사본 — 열 위치 기반 사본이면 전체 맞추기 필요.
6. AP에 나가야 하면 `orderAttrsForAp_`(Lines.gs:23) + `apFromLines_`(Lines.gs:63). AP A~R은 고정 양식(`MAPPING_CONFIG.DEST_COL_COUNT=18`), 새 열은 S 이후(`RB_LINE.AP_EXTRA`).
7. `STATUS_COLS=80` 상한(Code.gs:31).

### 5.3 새 숨김 탭 추가
1. 상수 `var RB_XXX = { TAB: '_실행판_…', HEAD: [...] }` 정의(모듈 맨 위 — 기존 관례).
2. 접근은 `tab_(name, head)`(Code.gs:179) — 없으면 생성 · 숨김, 있으면 `tabHeadFill_`(Code.gs:196)가 **빈 머리글 칸만** 채움(남이 고친 머리글은 안 덮음, 6시간 캐시 `tabhd:`). 열을 뒤에 추가하는 것은 안전, **중간 삽입은 금지**(값 위치로 읽는 코드 다수: `progRec_`, `RB_CLOSE_KEYS`, `RB_LINE.HEAD` 인덱스).
3. 머리글 길이를 바꾸면 `tabHeadFill_` 캐시 키에 길이가 들어가 자동 재확인된다.
4. 큰 JSON 칸은 셀 한도 5만 자 → 45,000자 분할 관례(Daily, Notes, `RB_NOTES_MAX`).
5. 사용자 저장이 잦은 탭이면 Supabase 가상 탭(TabShim 패턴: 플래그 `SB_xxx_FIRST`, `tabVirtual_`, 1분 작업 `tvLaterDrain_`)에 등록 여부 결정. 시트를 사람이 직접 고칠 수 있으면 `onPlanEditRB`(Code.gs:2779)처럼 dirty 표시.
6. 개인용에서도 써야 하면 Supabase 없이 시트 직접 경로가 동작하는지 확인(`typeof xxxDbOn_ === 'function' && xxxDbOn_()` 가드 관례, 예: Quality.gs:81, Issues.gs:49).

### 5.4 새 화면 기능(api) 추가 체크리스트
- 쓰기 함수는 `requireEditor_()`(Code.gs:562), 관리자 기능은 `requireAdmin_()`(:550).
- 발주 DB를 쓰면 `pdVirtual_` 래퍼 + `pdLock_()/waitLock_` + `deferVer_/endVer_`(변경 번호 반영) + `checkStatusRow_(sh,C,row,expect)`(화면이 본 행인지 확인) + `lockedRowCheck_`(종결/취소 건 보호) — `apiCloseRemain0_`(LinesWrite.gs:253) 구조를 복사.
- 이력은 `writeAudits_`/`appendHist_`(HIST_HEAD 14열).
- 캐시 무효화: 관련 캐시 키(`bom4:idx`, `rb:apSum`, `iss:v3`, `stock:plan:v3` 등) 제거 및 `bumpVer_`.
- 화면: PageHtml에서 `gsr().withSuccessHandler(..).apiNew(...)`. 읽기 함수면 `gsrIsRead` 목록 확인(재시도 · 요청번호 정책이 다름). 결과 캐시를 쓰는 부트스트랩이면 `apiBootstrap0_`/`bootResult_`(Code.gs:3082/:3223)에 필드 추가.
- 회사/개인 분기: 회사 전용 기능은 개인 빌드에서 파일을 빼므로 호출부는 `typeof fn === 'function'`으로 감쌀 것(Notify.gs:11 주석).

### 5.5 BOM 열 추가
`RB_BOM_HEAD`(Bom.gs:26) 이름 매핑 → `RB_BOM_SEND`(화면 전송) → 편집 대상이면 `RB_BOM_EDIT`/`RB_BOM_FIX` + 라벨 → `RB_BOM_V3_HEAD`(Migrate.gs:180, 빈 양식) → Supabase `bom_rows` 칸 · `BomShim.gs`/`BomDb.gs` 매핑 → 배포용이면 `RB_SHARE_BOM_HEAD`(Share.gs:14)와 `RB_SHARE_PROP` 버전 올리기(한 번 재작성 유도). 원가에 영향을 주는 열이면 `bomFixCost_`(Bom.gs:3128) 계산식과 검사(Bom.gs:3267)도 같이.

### 5.6 주의할 상수 · 하드코딩
- 스프레드시트 ID: `RB.SS_ID`, `RB.BOM_SS_ID`(Code.gs:21-22), 재고시트 `RB_STOCK_SRC`(Stock.gs:10-13), AP GID(ApGen.gs:45). 개인/회사 빌드에서 다르다.
- 브랜드 목록 `RB_BRANDS`(Code.gs:654), 주간보고 팀원 `RB_WK_TEAM`(Weekly.gs:9), GWP 브랜드 매핑 `GWPP_BRAND`(GwpPush.gs:12).
- 일회성 데이터 수정 파일(Fix1207.gs 등, `RB_LOCK_OFF` Code.gs:4134)은 재실행되지 않게 속성 플래그로 막혀 있으니 새 1회 작업도 같은 관례를 따른다.
