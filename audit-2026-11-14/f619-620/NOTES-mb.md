# mb — 일일보고 · BOM · 목록류 읽기를 서버 없이 (f614 후보 · SQL m210)

**한 줄 요약(사용자용):** 일일보고 · BOM · 품목/업체/이슈 목록을 열 때 서버(3~10초)를 기다리지 않고, 1분 작업이 미리 만들어 둔 '서버와 똑같은 결과'를 Supabase 에서 바로(0.3초 안팎) 받습니다. 그사이 무엇이 바뀌었으면 예전처럼 서버에서 받습니다.

## 방식 — 왜 '화면에서 다시 계산'이 아니라 '서버 결과 사본'인가
- 대상 28개 함수는 서버 쪽 로직이 매우 크다(일일보고 = apiWeeklyReport 전체 + 저장본 보기 + 피드백 덧입힘, apiBomGet = 색인 · 반제품 부모 · 구성 BOM · 링크 · 속성, apiScheduleRows 등). 화면에 옮겨 적으면 '한 칸도 다르지 않게'를 보장할 수 없다.
- 그래서 rb_boot(f508)를 일반화했다: **1분 작업이 서버 함수 그대로 실행 → JSON 을 Supabase `rb_mb_snap` 에** 두고, 화면은 `rb_mb_read(fn, args)` 한 번으로 묻는다. 결과는 서버가 만든 JSON 그대로라 정렬 · 거르기 · 날짜 글자 · 빈칸 · 숫자 모양이 구조적으로 같다.
- **'지금도 맞는지'는 SQL 이 판단**(`rb_mb_why_`): 
  1. 계산 *시작 전* Postgres 스냅숏(`rb_mb_vm` = `pg_current_snapshot()`) 이후에 그 함수가 읽는 곳의 바뀜 기록(`rb_mb_ev`)이 하나라도 생겼으면 틀림(`pg_visible_in_snapshot` — 계산 중 진행 중이던 트랜잭션도 잡음).
  2. 판(`RB_BUILD`, rb_conf `mbConf.build`)이 다르면 틀림(새 배포 즉시 옛 사본 무효).
  3. 수명(ttl, 함수마다 10분~6시간) 지나면 틀림 — 시트에 사람이 직접 적은 값 같은 '기록 안 되는 바뀜'의 상한.
  4. 시트 맞추기 일(rb_tab_job)을 *가져간 뒤 90초 안에* 만든 사본은 안 믿음(가져감=done_at 을 먼저 찍고 반영은 뒤 — 그 틈).
- **바뀜 기록**(넣기만 · 줄 잠금 없음 → 교착 없음):
  - 트리거(문장마다 1번, 값이 실제로 바뀐 것만): `sheet_rows`→`sr:<탭>` · `bom_rows`→`bom:<품목>`+`bom` (synced_at 만 바뀐 건 무시) · `bom_log`→`bl:<품목>`+`bl` · `rb_conf`→`cf:<키>`(값 속 `at` 만 바뀐 건 무시) · `rb_tab_job`→`job:<탭>`(넣기 · 가져감 c=true · 되돌림) · `rb_ver`→`v:<k>` · `rb_daily`→`dly` · `rb_dly_hide`→`dh`.
  - 서버 캐시 버리기: `cacheDrop_` → `mbCdBump_` → `cd:<열쇠>`(같은 실행 같은 열쇠는 그 뒤 새 사본이 나왔을 때만 다시 — `mb:pubat`).
  - 스크립트 속성(서버 길이 캐시를 안 버리는 설정 값 rb.semipin · bom:setx · bom:types · rb.hfee · rb.notice · rb:popend): 1분 작업이 해시 비교 → `pr:<키>`.
- 화면이 못 찾은(miss) 인자는 `rb_mb_want` 에 남고, 1분 작업이 다음에 만든다(BOM 품목 · 지난 일일보고 · 검색어 등). 기본 목록(인자 없는 것 + 오늘/다음 일일보고)은 늘 미리.
- 1분 작업은 **틀린 사본만** 다시(`rb_mb_stale`), 20초 안 · 사람이 잠금을 기다리면 멈춤 · 6~24시만.

## 옮긴 것 (서버 함수 → 새 길 · 서버로 남는 조건)
| 서버 함수 | 새 길 | 읽는 곳(deps) · 수명 | 서버로 가는 때 |
|---|---|---|---|
| apiDailyReport(열기 · refresh 없음) | 사본 · 오늘/다음 보고는 1분마다 미리 · 지난 날짜는 처음 연 뒤 | 전부(로그성 탭 빼고) · 10분 | `live` · 저장 · 덮어쓰기(쓰기) · 그사이 아무 저장 · 처음 여는 지난 날짜 |
| apiDailyList | 사본(미리) | dly · job:dly · sr:일일보고 · 30분 | 보고서 저장/풀기 직후 ~1분 |
| apiDailyFbSync | 사본(같은 인자 다시) | 이슈 탭 · job:is · cd:iss:v3 · 샘플진행 · job:sp/pgx · cd:prog: · v:p · 10분 | 피드백 · 회신이 바뀐 직후 |
| apiBomGet(code) | 사본(연 품목) | bom:그 품목 + 구성 품목 · bl:같음 · 품목링크 탭 · job:lk · cd:blink · pr:semipin/setx · cf:bomConf · 30분(자기 줄 없음/구성 BOM 못 찾음 → bom 전체) | 그 품목 · 구성 품목 BOM 저장 직후 · 처음 여는 품목 |
| apiBomList · apiBomCodes · apiBomAllRows | 사본(미리) | bom 전체 · job:bom · cd:bom · pr:semipin · cf:bomConf · 30분 | BOM 저장 직후 ~1분 |
| apiBomSearch(q) · apiBomWhereUsed(code) | 사본(쓴 검색어 · 코드) | 위와 같음 | 처음 쓰는 검색어 · BOM 저장 직후 |
| apiBomSemiPins · apiBomSetXAll · apiHfAll · apiBomTypes | 사본(미리) | pr:<그 속성> · cf:bomConf · job:bom · 30분(Types 15분 — BOM 파일 탭도 읽음) | 그 설정 바뀐 직후 |
| apiNotice | 사본(미리) | v:n · pr:rb.notice · 6시간 | 공지 저장 직후 · **첫 화면 맨 앞 1번**(아래) |
| apiPoPendList | 사본(미리) | cf:poPend · pr:rb:popend · job:po · 30분 | 상신 대기 바뀐 직후 |
| apiVendors | 사본(미리) | cd:<업체 캐시> · 15분(서버도 30분 캐시) | 업체 추가 직후 |
| apiIssueOpen · apiIssueAll · apiIssueList(ref) | 사본 | 이슈 탭 · job:is · cd:iss:v3 · 30분 | 이슈 저장 직후 |
| apiQualityAll · apiCloseList · apiItems · apiItemDbList · apiItemDbRefs · apiPoLastPrices · apiItemLinksMany · apiNegoData · apiScheduleRows | 사본(인자 없는 것은 미리) | 전부(로그성 · 이력 탭 · 일일보고 빼고) · 15분(Schedule 10분) | 그사이 아무 저장 직후 ~1분 |
| apiBatch 묶음 | 묶음 안의 위 함수가 사본으로 빠지면 묶음이 작아지거나 없어짐(남은 것만 예전처럼 묶음) | — | — |

- 서버 결과에 날짜 객체가 있으면(google.script.run 이 그 결과를 null 로 보냄) 사본으로 두지 않는다 — 서버 길 그대로.
- 결과의 맨 위 `timing`(서버 단계 시간)은 사본에서 뺐다(그때 값이라 의미 없음 — 화면은 BOM 에서 지우고 다른 곳은 안 씀).
- 개인용: PageHtml 공용 코드는 SB_TOK 이 없으면 `mbWant` 가 false → 예전 길 그대로. 서버 MbSnap.js 는 회사만(Code.js · Journal.js 의 부르기는 `typeof`).

## 고친 곳 (3-way 합치기용)
- **새 파일 `MbSnap.js`(회사만)**: RB_MB_FNS · MB_IGN · MB_HIST · MB_PROPS · mbOn_ · mbAll_ · mbDefs_ · mbBomGetDeps_ · mbArgs_ · mbArgsOk_ · mbSnapOne_ · mbCdBump_ · mbPropTick_ · mbConfPublish_ · mbSnapSelfTest_ · mbSnapTick_.
- `Code.js` `cacheDrop_` (2917행 부근): 첫 줄 뒤 한 줄 `if (typeof mbCdBump_ === 'function') { try { mbCdBump_(key); } catch … }`.
- `Journal.js` `journalDrainRun_` — `jdm('warmBoot_')` 바로 뒤 2줄: `mbSnapTick_()`(deployedBuildOk_ 일 때 · 실패는 rb.mbSnapErr) · `jdm('mbSnapTick_')`.
- `Supabase.js` `SB_MIGRATIONS` 배열에 `{ id: 'm210_mb_snap', sql }` 하나(U+2028/2029/FEFF 없음 확인).
- `PageHtml.html`
  - `gsr()` 안 (원래 `if (BQ_LANE !== "now" && bqOk(name, args)) { bqPut(BQ_LANE, …) } return direct();` 4줄): `lane0 = BQ_LANE` 를 잡고 `viaSrv`(같은 묶음/바로 길)로 감싼 뒤, `mbWant` 면 `mbRead` → 사본이면 `onOk(v)`, 아니면 `viaSrv()`. RB_DIRECT 검사 *뒤* · 묶음 *앞*(RB_DIRECT.apiBomGet 의 직접 저장 3분 규칙은 그대로 먼저).
  - `function sbTabOk(k)` 바로 앞에 새 블록: `MB_SNAP_FN` · `MB_OFF` · `MB_N` · `mbArgs` · `mbWant` · `mbRead`. (화면 함수 이름 중복 없음 확인)
- 공유 목록: **rb_once 허용 목록 · RB_ONCE_FN · rb_pj_do 는 안 건드림**(쓰기 아님). RLS 읽기 정책도 안 바꿈(새 표 3개는 RLS 켜고 정책 없음 · anon/authenticated 표 권한 회수 — 읽기는 security definer 함수 `rb_mb_read` 만, authenticated 에게만 EXECUTE).

## 새 SQL (m210_mb_snap — `$S/mb/sql/m210_mb_snap.sql` · 다시 돌려도 됨)
- 표: `rb_mb_ev`(바뀜 기록 · xid8) · `rb_mb_snap`(사본) · `rb_mb_want`(화면이 못 찾은 인자).
- 트리거 함수: `rb_mb_tr_sr` · `rb_mb_tr_bom` · `rb_mb_tr_bl` · `rb_mb_tr_cf`(+`rb_mb_cfv_`) · `rb_mb_tr_job` · `rb_mb_tr_ver` · `rb_mb_tr_one`; 트리거 이름 `rb_mb_i` · `rb_mb_u` · `rb_mb_d` · `rb_mb_a`(rb_daily · rb_dly_hide 는 있을 때만).
- 함수: `rb_mb_read`(authenticated) · `rb_mb_why_` · `rb_mb_vm` · `rb_mb_put`(늦게 온 옛 계산은 안 덮음) · `rb_mb_stale` · `rb_mb_wants` · `rb_mb_gc` · `rb_mb_ev_add` · `rb_mb_fns_`(서버 RB_MB_FNS 와 같은 목록) · `rb_mb_key_`(fn + md5(jsonb 정규화 인자)).
- 켜기: 자체 시험 1단계(꺼진 채 JWT 로 rb_mb_read → 'off' · JWT 로 rb_mb_put 막힘) → `mbConf on` → 2단계(다음 1분, JWT 로 읽은 사본 = 서버 apiNotice JSON) → `rb.mbSnap=ok …`. 실패하면 mbConf off. 끄기 `rb.mbSnap=0`. 상태: `rb.mbSnapLast`(틀림 · 만듦 · ms · 오류) · `rb.mbSnapErr`.

## 시험 (전부 통과)
1. **SQL 판정** `test/sqltest.js` → `test/sqltest.out`: **48/48** — 꺼짐 · 없음 · 넣기 · 로그성 탭 무시 · 같은 값 다시 올리기 무시 · 칸 바뀜/지움 · rb_ver · **동시 트랜잭션(계산 때 진행 중 → 끝난 뒤 틀림)** · 가져감 90초 · 되돌림 · 판 · 수명 · 옛 계산 안 덮음 · rb_conf at 무시 · BOM 품목별(다른 품목 무관 · 줄 옮겨 옴) · 이력 소문자 · rb_daily · 권한(anon 못 부름 · authenticated 표 직접 읽기/쓰기/넣기 함수 막힘) · 인자 검사 · jsonb 열쇠 정규화 · 원함 목록 · stale.
2. **서버 JS ↔ 화면 새 길** `test/harness.js` → `test/harness.out`: 실제 회사판 .js 전부를 node vm 에(가짜 시트 · 캐시 · 속성, Supabase 만 로컬 Postgres) · 실제 `mbSnapTick_`/`mbSnapOne_` 가 사본을 넣고, 화면 쪽은 PageHtml 의 `mbArgs` 그대로 + `rb_mb_read`(role authenticated) → JSON.parse. **28가지 함수·인자 경우 서버 결과 = 화면 사본, 다른 칸 0**(apiNotice · SemiPins · SetXAll · HfAll · BomTypes · PoPendList · IssueOpen/All/List×3 · DailyList · BomList/Codes/AllRows · BomSearch×4 · WhereUsed×2 · BomGet×5(완제품 · 세트 · 반제품(자기 줄 없음) · 이전 버전 · 소문자) · ItemLinksMany · DailyFbSync) + 처음 miss 28 + 서버 길 쓰기(cacheDrop_) 뒤 즉시 miss · 상관없는 사본은 유지 · 다시 만든 사본 = 새 서버 결과 · 같은 실행 재알림 규칙 · 속성 바뀜 · 새 판 · 날짜 객체 결과 거부 · 화면/서버 인자 정리 같음 → **합계 67/67**.
   - 이 가짜 환경으로 못 돌린 것: apiDailyReport(주간보고 계산 전체) · apiItems · apiItemDbList · apiVendors · apiQualityAll · apiCloseList · apiNegoData · apiScheduleRows · apiPoLastPrices · apiItemDbRefs(시트 많음). 이들도 **같은 길**(RB_BATCH_ 와 같은 함수 호출 → JSON.stringify → JSON.parse)이라 구조상 같다 — 다른 점은 위 '날짜 객체' 거부와 timing 빼기뿐.
3. **Playwright 목업** `test/ui.js`(google.script.run 가짜가 apiBatch 안 이름까지 셈 · Supabase 는 route): 
   - 사본 있음(`ui_hit.out`): 일일보고 열기 · BOM 보기 열기(M0086AA1) **대상 서버 호출 0 / 0**, rb_mb_read 16번, 보고서 · 날짜 목록 · BOM 줄 · 이력 그려짐, 화면 오류 0.
   - 사본 없음(`ui_miss.out`): 4 / 22 — **바꾸기 전 판(`ui_base.out`) 4 / 22 와 같음**(예전 길 그대로).
   - 첫 화면 맨 앞 apiNotice 1번은 두 판 다 서버(그 줄이 MB_SNAP_FN 정의보다 먼저 돎 — `mbWant` 가 미정의면 예전 길).
4. 트리거 부담 `test/perf.out`: 3000줄 upsert 17ms → 21ms(문장마다 기록 1줄).
5. `node --check` 모든 .js · 화면 s0.js 통과 · 함수 이름 중복 없음.

## 남은 위험 · 할 일
- **사본이 맞는 동안에도 서버와 다를 수 있는 틈**: ① 시트에 사람이 직접 적은 값(사본 맞추기 10분 전) — 수명(10~30분)이 상한. ② 서버 길이 캐시를 안 버리고 속성만 바꾸는 설정(반제품 차수 등) — 1분 작업 해시까지 ≤1분. ③ 서버 자체가 캐시로 늦은 값(업체 30분 · 저장본 보기 6시간 캐시)은 사본도 같은 값(서버와 같음). ④ 직접 CacheService.remove 로 버리는 BOM 캐시(bom4:idx 등)는 cd: 기록이 안 남지만 BOM 데이터는 bom_rows 트리거가 잡음.
- 자체 시험 1단계 뒤 다음 1분까지(최대 ~1분) 2단계 확인 전에 켜져 있다.
- 사본이 틀린 동안(저장 직후 ~1~2분, 가져감 90초 규칙 포함)은 예전처럼 서버 — 바쁜 시간대 '전부' 읽는 함수(일일보고 · 품목 목록류)는 맞는 비율이 낮을 수 있다. `rb.mbSnapLast` · 속도 기록(apiXxx 시간)으로 실측 후 deps 를 좁히는 게 다음 일.
- 1분 작업 부담: 틀린 사본만 · 20초 상한 · 사람 대기 시 멈춤. 실측 필요(`jdm('mbSnapTick_')`).
- 처음 여는 인자(새 BOM 품목 · 새 검색어 · 지난 보고서)는 한 번 서버 → 다음부터 사본.
- 첫 배포 후 확인: rb.sbMig 에 m210 · rb.mbSnap=ok · rb.mbSnapLast · Supabase `select count(*) from rb_mb_snap` · 화면 속도 기록에서 apiDailyReport/apiBomGet/apiItems 3초 넘는 횟수 감소.

## 파일
- `$S/mb/work/`(고친 전체) · `$S/mb/patch.diff` · `$S/mb/sql/m210_mb_snap.sql` · `$S/mb/sql/stubs.sql`(시험 DB 에만 rb_daily 흉내) · `$S/mb/test/{sqltest.js,harness.js,ui.js,perf.sql}` + `*.out` · 시험 DB `mb1`.
