# md — 서버로 남은 저장 옮기기 (f614 안 · 2026-11-30 · 배포 안 함)

**쉬운 한 줄**: [입고 완료 처리(잔량 마감)] · [마감 취소/종결 풀기]와 현황 오른쪽 공지 메모가 이제 누르는 순간 Supabase 에 저장되고 진짜 결과가 돌아옵니다(대기열 가짜 응답 · 서버 3~8초 없음). 같은 건의 앞선 저장이 아직 반영 전이라 직접 저장을 못 하던 경우(체크 · 날짜 · 표시 · 변경 여부 · 진행상태 · 발주 수정 · 샘플 · 일일보고)는 화면이 조용히 '지금 옮기기'를 시킨 뒤 다시 직접 저장합니다.

기준 = `$S/base613`(@1365 f613). `work/` = 고친 전체 사본 · `patch.diff` = `diff -ruN base613 work` (Code.js · Journal.js · LinesShim.js · MdDirect.js(새) · Notes.js · PageHtml.html · Supabase.js).

## 옮긴 것

| 서버 함수 | 예전 | 이제 | 서버(Apps Script)로 남는 조건 |
|---|---|---|---|
| apiCloseRemain(잔량 마감 · 마감 취소 · 진행상태 [종결] · [종결 풀기]) | 할 일 대기열(rb_pj_add · 화면이 만든 가짜 응답 · 1분 작업이 서버 함수) | `rb_md_cr_save` 한 트랜잭션: 발주 DB 사본(종결 칸 · 진행상태 · 발주잔량) + 지급 줄 사본(예정 줄 지움 · 남는 줄은 그 건 행에 차례로 · src '입고 완료 처리'). 진짜 결과 = 서버와 같은 모양(lines · inQty · remain · closed · arrivedAt · eta · cancelQty · autoClosed · state / 이관 건 kept) | 세션 md.cr 없음 · RB_FALLBACK(꺼짐 · 머리글 다름 · 지급 탭 시트 앞섬 gate:rb_ln_save · 할 일/발주 수정 대기열 · 진행 장부에 같은 건(다시 시도 3번 뒤) · 줄ID 없는 줄 · 숫자 모양 · 옛 열쇠) → **예전 길(할 일 대기열)** 그대로 |
| apiSaveNotice(공지 · 자동 저장) | 할 일 대기열(가짜 '저장됨') — 읽기(apiNotice 10.5초)가 옛 글을 돌려 칸을 되돌릴 수 있었음 | 원본을 `rb_conf 'notice'`(판 번호 ver)로. 화면 저장 `rb_md_notice_save`(진짜 저장 시각 · 저장한 사람 · 판), 읽기 `rb_md_notice_get`(보기 세션도) · 서버 apiSaveNotice/apiNotice 도 켜져 있으면 같은 SQL(`rb_md_notice_srv`)/rb_conf — 저장 길 하나. 화면은 받은/저장한 판보다 옛 판 읽기면 칸을 안 덮음(memoVer) | 세션 md.nt 없음 · RB_FALLBACK(꺼짐 · 4바이트 글자가 1000자 넘음 · 칸이 객체 · 이상한 숫자) → 예전 길 |
| '앞선 저장 반영 전' RB_FALLBACK 전부(rb_pg_save · rb_od_* · rb_pg_more · rb_od_state/rb_po_cancel · rb_po_* · rb_sm2_save · rb_dly_save/rb_bom_cfset · rb_md_cr_save) | 바로 예전 길(대기열 가짜 응답 · 또는 서버) → 같은 건 다음 저장도 줄줄이 직접을 못 탐 | 화면 `mdRpc`: 서버 `apiMdKick`(발주 수정 od → 할 일 pj · 진행 기록 pgx → 지급 줄 ln → 발주 DB 칸 pdx 를 지금 옮김) 뒤 같은 직접 저장을 다시(3번 · 0.3/1.8/3.3초 · 사람에게 안 보임) | 진행 장부(1분 작업만 옮김)는 기다리지 않고 예전 길 · 3번 뒤에도 남으면 예전 길 |
| 세션 표시 없는 옛 세션(apiDailySaveRep '세션 cf 꺼짐' · apiSampleEditRow '세션 sm 꺼짐' · md) | 예전 길 · 세션은 1시간 뒤에야 뒤에서 새로 | `mdSessMiss`: 표시가 없으면 그 자리에서 뒤에서 새 세션 받기(표시마다 10분에 한 번) — 다음 저장부터 직접 | 이번 한 번은 예전 길 |

### apiDailySaveRep 이 '세션 cf 꺼짐'으로 간 까닭
세션(rb.noteSess2)은 12시간 기억하고 뒤에서 새로 받는 건 받은 지 1시간 뒤부터다. cf 켜기(rb.cfDirectTest ok) 전에 받은 세션 · apiNoteSession 이 한 번 실패해 `direct:0` 으로 5분 기억된 세션이면 cf 가 없다. 서버 쪽(cfDirectSelfTest_)은 한 번 ok 면 계속 ok. → `mdSessMiss` 로 해결(위 표).

## 고친 함수(3-way 합치기용 — 모두 한두 줄 바꿈 또는 새 함수)
- **PageHtml.html**
  - `GSR_KICK`(2868행): `|Md` 더함(apiMdKick 은 요청 번호 없이 — 안 넣으면 apiOnce 로 감).
  - `RB_DIRECT.apiCloseRemain` → 새 한 줄(mdCrDirect) + 예전 몸통은 이름만 `_CloseRemainQ`.
  - `RB_DIRECT.apiSaveNotice` → 새 한 줄(mdNtDirect) + `apiNotice`(읽기 직접) + 예전 몸통 `_SaveNoticeQ`.
  - `pgDirect` · `pdDirect` · `odDirect` · `poDirect` · `sm2Direct` · `cfDirect`: 안의 `noteRpc(` 한 군데를 `mdRpc(` 로. `cfDirect` 의 세션 없음 줄 · `RB_DIRECT.apiSampleEditRow` 의 세션 없음 줄에 `mdSessMiss(ss, …)`.
  - 공지: `var memoTimer…` 줄에 `memoVer` · `loadNotice` 2줄(옛 판 막기) · `saveNotice` 성공 1줄.
  - 새 함수(`function rbWhy` 바로 앞): `mdRpc` · `mdSessMiss`(+ `var MD_SESS_MISS`) · `mdCrDirect` · `mdNtDirect` · `mdNtGet`. 이름 있는 함수 중복 0(익명 `function (` 3줄은 base 와 같음).
- **Code.js**: `apiNotice` · `apiSaveNotice` 첫머리 한 줄씩(`typeof mdNotice…` — 개인용은 MdDirect 없음 → 예전 그대로).
- **Journal.js**: 1분 작업 `cfDirectTick_` 앞에 `mdDirectTick_` 한 줄.
- **Notes.js**: 세션에 `md: { cr, nt }`(mdSessFlags_ · typeof).
- **LinesShim.js `lnPostApply_`**(회사만): ① 발주 행 맞추기(syncOrderFromLines_)를 **건마다 마지막 일로 한 번** + `p.noAuto` 전달(마감 취소가 앞 일의 자동 종결에 지지 않게 — 줄은 이미 다 씀 · 같은 결과) ② `p.row`(저장이 고른 행 · 그 행의 실행판ID 가 같을 때만) 우선.
- **새 서버 파일 `MdDirect.js`(회사만)**: mdCrConfBuild_/mdCrConfPublish_(rb_conf 'mdCrConf' — 종결 · 제품입고일 열 · 머리글 이름 · 끄개 rb.mdCr=0) · mdCrSelfTest_(→ rb.mdCrTest) · mdNoticeConfPublish_(처음 켤 때 속성 rb.notice 로 채움 · 끄개 rb.mdNotice=0 — 끄면 원본을 속성으로 되돌려 씀) · mdNoticeGet_/mdNoticeSrv_/mdNoticeCopy_/mdNoticeTick_(원본 → 속성 사본) · mdNoticeSelfTest_(→ rb.mdNoticeTest) · mdSessFlags_ · mdDirectTick_ · `apiMdKick`.
- **Supabase.js**: SB_MIGRATIONS 에 m230 · m231(JSON · U+2028/2029/FEFF 0개 · 새 DB 에 두 번 적용 통과).

## 새 SQL (m230 · m231)
- m230_md_cr: `rb_md_cr_save(p_token, p_args)`(anon) · 안쪽 `rb_md_cr_do` · `rb_md_cr_ready` · `rb_md_busy`(pj · od 대기열 · 진행 장부만 — 지급 줄 ln 일은 사본 행을 이미 바꿨고 뒷정리가 마지막에 한 번 맞추므로 기다리지 않음) · `rb_md_ln_clean`(cleanLine_ — f514 '비용' 포함. 시험 DB 의 rb_ln_clean 엔 '비용'이 없어 따로 둠) · `rb_md_fmt` · `rb_md_cr_conf_put`(서버). 잠금 rb_tab_pd → rb_tab_ln(m081 · m014 와 같은 차례). 뒤처리 rb_tab_job 'pdx'(바꾼 칸) · 'ln'(행 + post{id,row,noAuto,hist,x:'cr'}) · rb_ver r · l.
- m231_md_notice: `rb_md_notice_save(p_token, p_texts)`(anon) · `rb_md_notice_get(p_token)`(anon · 읽기) · `rb_md_notice_srv(p_email, p_texts, p_raw)`(서버) · `rb_md_notice_conf_put(p_conf, p_seed)` · 안쪽 `rb_md_notice_do` · `rb_md_notice_ready` · `rb_md_notice_out`. rb_ver 'n'.
- 표 · RLS 정책 새로 없음.

## 통합 담당에게 — 공유 목록에 넣을 이름
- SQL `rb_once` 허용 목록(ok[]): **`rb_md_cr_save`, `rb_md_notice_save`** (rb_md_notice_get 은 읽기 — once 아님).
- 화면 `RB_ONCE_FN`: `md_(cr|notice)_save` 추가(예: `|md_(cr|notice)_save`).
- 안 넣으면 자체 시험이 'RB_FALLBACK 모르는 저장'으로 실패 → 세션 md 0 → 예전 길(안전).
- rb_pj_do 는 그대로(옛 대기열 일 처리 — apiCloseRemain · apiSaveNotice 대기열 일도 그대로 돈다).
- 개인용: MdDirect.js · LinesShim 없음. 공용 파일 바꿈은 모두 `typeof` · 세션 표시로 꺼짐 → 예전 그대로. RB_BUILD · CLAUDE.md 안 고침.

## 시험 (로컬 Postgres 16 · DB `md1` = wr1(m001~m163 전부) 사본 + m230 + m231 + test/once_test.sql(시험 DB rb_once 에 두 이름))
- `TZ=Asia/Seoul RB_DB=md1 node test/harness_cr.js ../base613 work` — **실제 서버 `apiCloseRemain0_`(base613 Code · Keys · Lines · LinesWrite, 가짜 시트)** ↔ rb_once → rb_md_cr_save + **고친 lnPostApply_(실제 syncOrderFromLines_)로 뒷정리**: 돌려준 값 · 오류 문구 · 지급 탭 줄(수정시각 빼고) · 발주 DB 행 전 칸 · 이력 · 자동 진행상태 감사.
  **332가지 — 같음 329 · 다름 0 · 의도된 차이 3**(이관 건 kept 에서 서버는 제품입고일 날짜 칸을 `str_(Date)` = 'Tue Nov 03 2026 …' 글자로 돌려줌 — 화면 lnApplyResult 가 arrivedAt 을 안 씀, SQL 은 '26/11/03').
  경우: 머리글 2양식(종결 칸 · 제품입고일 / 새 양식 입고기록) × 진행상태 8(발주 · 승인 · 계획 · 입고 · 상신 · 빈칸 · 종결 · 취소) × 지급 줄 9모양(없음 · 예정만 · 선금+입고+예정(채널) · 입고 순서 뒤섞임+취소+날짜 없는 예정+같은 날 예정 둘 · 비용 줄 · 지급월 없는 입고(검사 오류) · 목록 밖 채널(오류) · 지급월 없음 줄 · 다 받음) × 마감/취소 · 이관 건(kept) 12 · 행 번호 6모양(0 · 글자 · 다른 행 · 없는 행 · 빈칸 · null) · on 모양 5 · ID 없음/못 찾음/두 줄 · 수량 글자/빈칸.
  조건 **10/10**: 꺼짐 · 보기 세션 RB_SESSION · 할 일 대기열 · 발주 수정 대기열 · 진행 장부 → RB_FALLBACK 앞선 저장(사본 그대로 · 일 0) · 지급 탭 시트 앞섬 · 머리글 다름 · 앞선 지급 줄 일은 통과 · 같은 요청 번호 두 번 = 한 번 · anon 은 rb_md_cr_do 못 부름.
- `node test/harness_notice.js ../base613 work` — 실제 서버 apiSaveNotice · apiNotice(속성) ↔ ① 화면 직접(rb_once → save → get) ↔ ② 고친 서버 길(work Code + MdDirect → rb_md_notice_srv · rb_conf 읽기): **12가지 같음 · 다름 0**(세 칸 · 한 칸 · 배열 아님 · null/undefined · 숫자/참거짓 · 2000자 넘음 · 네 칸 · 빈 배열 · 공백/줄바꿈 · 이모지 900 · 2000/2001자) + 흔치 않은 모양 **5/5**(이모지 1200 · 반쪽 이모지에서 잘림 · 객체 칸 · 배열 칸 · 큰 숫자/1e21) → 화면은 RB_FALLBACK(아무것도 안 바뀜), 서버 길은 서버와 같은 값.
- `node test/ui_test.js work`(Playwright · 실제 work/PageHtml · google.script.run 가짜 · Supabase 주소 → 로컬 Postgres) **11/11 · 페이지 오류 0** (run_ui.txt): 잔량 마감 직접(서버 길 · apiOnce 0번 · apiLinesKick · apiPdKick) · 사본 칸 · 마감 취소(이전 상태 승인 · noAuto) · **앞선 저장 남음 → apiMdKick 1번 뒤 다시 직접**(대기열에 안 들어감) · 진행 장부는 기다리지 않고 예전 길 · 취소 건 같은 문구 · 공지 읽기/저장 직접(판 2 · 저장한 사람) · 옛 판 읽기가 칸을 안 덮음 · 세션 md 없으면 예전 길.
- m230 · m231 같은 DB 에 두 번 적용 · Supabase.js 에서 꺼낸 SQL 을 새 DB(wr1 사본)에 두 번 적용 통과. 모든 .js `node --check` · 화면 ext s0.js `node --check` 통과.

## 서버(Apps Script)로 아직 남은 것 — 이번에 못 옮김(까닭 · 하는 법)
- **설정 저장(apiSetChoices · apiSetSampleChoices · apiSaveSteps · apiSaveLinks)**: f582 이후 서버 길(진짜 결과 · 대기열 아님). 원본이 '설정' 시트(readConfig_ — 거의 모든 서버 함수 · metaFast_ 캐시 · 관리자 판정 · 단계 정의 dateSlots_ · pgConf/odConf 지문)라 옮기려면 rb_conf 'cfg' 원본 + readConfig_ 실행마다 맞추기 + 단계 저장은 pgConf · odConf 를 같은 트랜잭션에서 다시 만들어야 함. 관리자만 가끔 쓰는 저장이라 위험 대비 이득이 작아 두었다.
- **apiItemDelete · apiBulkItems/Undo · BOM 검토 일괄(apiBomReviewRegAll · apiBomReviewFix 등록 쪽) · apiWaitReply · apiWriteSheet(발주일 외)**: 아직 대기열/서버. 품목 DB(it) · 진행 기록 묶음 · 발주 DB 와 함께 옮겨야 해서 이번 범위에서 손대지 않음.
- **RB_FALLBACK 중 '앞선 저장'이 아닌 것**:
  - apiSetChecks 등 '진행 기록 직접 저장 꺼짐(…)'(9): pgConf 가 꺼진 동안(진행 기록 시트가 Supabase 보다 앞섬 rb.pgdirty/spdirty · 전체 맞추기 · 단계 정의 바뀜). 기다려 다시 해도 안 풀리는 상태라 손대지 않음 — 왜 시트가 앞서는지(서버 길 쓰기) 따로 봐야 함. 메시지 끝 괄호 안 까닭이 속도 기록에 있다.
  - rb_bom_codeset(4) — 제품 줄 · 반제품 줄 코드 바꾸기(서버 52초): BOM 쪽 작업(다른 에이전트 범위) — 손대지 않음.
  - rb_sm_edit(2): '업체 바꾸기(진행 메모 옮김)' · '샘플ID 없음' · '샘플 열 정보 없음'. 업체 바꾸기는 진행 기록(sp) 메모 옮기기를 같은 트랜잭션에 넣어야 함 — 못 함. 세션 표시 없음 쪽만 mdSessMiss.
  - rb_bom_fixmany(2): 공용 줄 더(shares) · 공용 표시(commons) · 품목 DB 이름 맞추기 · 초도 발주일 있는 줄 삭제 등 — BOM 쪽.

## 남은 위험
- 실제 Supabase · GAS 로 돌려 보지 않음. 켜짐은 자체 시험 뒤(rb.mdCrTest · rb.mdNoticeTest), 끄개 rb.mdCr=0 · rb.mdNotice=0.
- 잔량 마감 직접은 발주 행 표시 칸(입고수량 · 입고일정 · 제품입고일 · 입고기록)을 뒷정리(lnKick · 1분 작업)가 맞춘다 — 그 몇 초 동안 다른 사람의 Supabase 직접 읽기는 옛 입고일정을 볼 수 있다(잔량 · 종결 · 상태는 바로).
- 서버 길 apiCloseRemain(대기열 · 다른 호출)은 예전대로 pd 가상 저장(p_chk · 3-way)로 쓴다 — SQL 길과 '저장 길 하나'가 아님(같은 규칙 · 칸 단위 겹침 보호는 있음).
- mdRpc 다시 시도 동안(최대 apiMdKick 3번) 그 저장의 '저장 중'이 몇 초~수십 초 이어질 수 있다(예전엔 바로 가짜 '저장됨').
- 공지: 같은 순간 두 사람이 고치면 예전처럼 나중 저장이 이긴다(판 번호는 '옛 읽기가 되돌림'만 막음). 서버 길 저장에서 2000자 자르기가 이모지 반쪽을 남기면 그 반쪽만 뺀다(예전 속성엔 깨진 글자) — 의도된 차이.
- lnPostApply_ 를 '건마다 마지막 일로 한 번'으로 바꿈 — 같은 건의 일이 여럿 쌓였을 때 앞 일의 자동 종결 감사가 한 번만 남는다(결과 칸은 같다).
