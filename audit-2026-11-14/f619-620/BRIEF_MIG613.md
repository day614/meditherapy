# 남은 이관 마무리 (2026-11-30) — 공통 안내 (모든 작업자 먼저 읽기)

## 배경
- Google Apps Script 웹앱 "발주 실행판". 화면(PageHtml.html)이 google.script.run(`gsr()`)으로 서버(.js)를 부르면 **호출마다 3~8초**(Apps Script 고정 비용 + 시트 읽기 + 잠금). 그래서 Supabase 로 옮기는 중이다:
  - 저장: 화면이 Supabase RPC(security definer · 세션 토큰 rb_session · `noteRpc` → `rb_once` 허용 목록)를 직접 부른다(대부분 끝남).
  - 읽기: 화면이 읽기 JWT(`SB_TOK`, role authenticated)로 PostgREST 를 직접 읽는다(`sbGet` · `sbGetAll`(1000줄씩)). 표는 RLS — authenticated 읽기 정책이 있는 탭만.
  - 시트는 1분 작업이 맞추는 사본. Supabase `sheet_rows(tab,row,cells jsonb)` 는 시트 행 사본(발주 DB '_실행판_발주' · 진행 '_실행판_진행' · 샘플진행 · 지급 '_실행판_지급' · 샘플 '_실행판_샘플' · 이슈 · 품목 등). `bom_rows` · `bom_log` · `rb_conf`(설정 · kv) · `rb_daily`(일일보고) · `rb_ver`(변경 번호 r·p·l…) · `rb_boot`(서버가 만든 첫 화면 결과 사본 — f508).
- 저장소 `/home/user/meditherapy/CLAUDE.md` 에 지금까지(f313~f613) 다 적혀 있다. **먼저 읽어라** (특히 f315~f317 직접 읽기, f485 rb_once, f489 rb_ver, f495 첫 화면 캐시, f500, f508).
- 담당자는 매우 화가 나 있다: "왜 아직도 다 안 넘어갔냐". 목표는 **사람이 기다리는 서버(Apps Script) 호출을 없애는 것**. 동시에 "이관하면서 사소한 기능(정렬 · 거르기 · 날짜 모양 · 표시 문구) 하나라도 빠지면 안 된다". 서버 함수와 **결과가 한 칸도 다르지 않게** 만들고 시험으로 보여라.

## 실측(최근 7일 · 3초 넘은 호출: 횟수 · 가운데 ms)
apiBootstrap 564 · 8099 / apiDailyReport 411 · 5656 / apiDailyList 320 · 5790 / apiBatch fg2 305 · 5556 / apiVer 278 · 3879 / apiBomGet 212 · 4801 (서버 단계: links 2189 · semi 1648 · log 1634 · idx 1456 · rows 1121) / apiStockPlan 185 · 8013 / apiItems 116 · 5012 / apiProgressOnly 108 · 6338 / apiGwpAttNow 63 · 7248 / apiFileList 60 · 4147 / apiGwpFiles 55 · 5202 / apiGwpCheckGet 52 · 5270 / apiNoteSession 47 · 7704 / apiSbToken 41 · 8248 / apiBomList 66 · 5376 / apiNotice 34 · 10543 / apiVendors 34 / apiQualityAll 34 / apiPoPendList 34 / apiItemLinksMany 32 / apiIssueOpen 28 / apiBomCodes 28 / apiBomSetXAll 33 / apiBomAllRows 27 / apiCloseList 31 / apiBomSemiPins 36 / apiItemDbList 34 / apiBomTypes 30 / apiDailyFbSync 34 / apiItemDbRefs 30 / apiLinesOnly 28 / apiPoLastPrices 21 / apiHfAll 9 / apiNegoData 9 / apiScheduleRows 3 / apiGetLines 3 / apiIssueList · apiIssueAll · apiBomSearch · apiBomWhereUsed …
쓰기 중 아직 서버로 가는 것: apiBomCodeSet(제품/반제품 줄 52초) · apiSampleEditRow(RB_FALLBACK 때 15초) · apiDailySaveRep · apiItemDelete · apiGwpCheckSave · apiCloseRemain(잔량 마감) · 설정 저장(apiSetChoices · apiSetSampleChoices · apiSaveSteps · apiSaveLinks) · apiSaveNotice · apiBulkItems/Undo · BOM 검토 일괄 · 신제품 BOM/반제품 연결의 남은 서버 길 · '직접→서버(조건)' 로 빠지는 RB_FALLBACK 들(apiSetChecks 진행 기록 · 앞선 저장 · apiSetDate · apiSetFlag · apiSetChange · rb_bom_codeset · rb_sm_edit · rb_bom_fixmany · apiDailySaveRep 세션 cf 꺼짐).

## 코드 위치 (S=/tmp/claude-0/-home-user-meditherapy/6efaa76e-feff-567e-905e-d4f75ec9b4d0/scratchpad)
- **지금 배포된 회사판 = `$S/base613/`(@1365 f613 — 읽기 전용, 고치지 말 것)**. 작업은 `cp -r $S/base613 $S/<내폴더>/work && chmod -R u+w $S/<내폴더>/work`.
- 개인용판(Supabase 없음) = `$S/pn613/` (읽기만 — 화면 공용 코드가 개인용에서도 돌아야: Supabase 길은 SB_TOK/세션이 없으면 예전 서버 길).
- 화면 스크립트만 뽑기: `mkdir -p <out> && node $S/ext.js <PageHtml.html> <out>` → `<out>/s0.js` (node --check).
- 예전(f509 기준) 멈춘 미완 작업 — 참고만(그 뒤 다른 세션이 f510~f611 을 많이 바꿨다, 그대로 쓰지 말 것): `$S/rd2/m175_rd_direct.sql`(rb_rd 읽기 함수 초안) · `$S/rd1/tools`(closure.js — 화면 함수 범위 도구) · `$S/wr1/m180_cr_direct.sql`(잔량 마감 직접 초안) · `$S/wr1/defs/*.sql`(f509 때 함수 정의).
- 시험 본보기: `$S/directsql2/`(harness.js — 실제 서버 JS 를 node vm 으로 돌려 SQL 결과와 대조) · `$S/ui/run.js`, `$S/ui/note.js`(Playwright 목업 — google.script.run 가짜 · Chromium 은 require('playwright')).
- SQL 이주 원본은 코드에서 빠졌다(f560 — 적용 끝난 m001~m163 은 Supabase 저장소 archive). 새 SQL 은 `Supabase.js` 의 `SB_MIGRATIONS` 배열에 `{ id, sql }` 로 넣는다(JSON.stringify 로 · **U+2028 · U+2029 · U+FEFF 는 \uXXXX 로** — Apps Script 파서가 못 읽음).

## 로컬 Postgres 16 (이미 떠 있음)
- `su nobody -s /bin/sh -c "/usr/lib/postgresql/16/bin/psql -h /tmp/rbpg_once1 -p 5544 -U postgres -d <db>"` (SQL 은 stdin).
- 자기 DB 를 새로: `psql -d postgres -c 'create database <이름> template sf2_both'` (sf2_both ≈ m163 까지 적용된 시험 DB). 다른 DB 는 건드리지 말 것. m164 이후 live 에만 있는 것(m150 rb_boot · m167 rb_hist_po/sp 등)은 코드의 쓰임새를 보고 필요한 만큼만 시험 DB 에 만들어 써라.
- Supabase 실서버에 SQL 보내기 금지(토큰도 없다).

## 하지 말 것
- clasp push / create-version / 배포 / git 커밋 금지(통합 · 배포는 내가).
- `$S/base613` · `$S/pn613` · `$S/cn*` · `$S/v*` 원본 고치기 금지.
- 공유 목록은 고치지 말고 NOTES 에 이름만: SQL `rb_once` 허용 목록(ok[]) · 화면 `RB_ONCE_FN` · `rb_pj_do`. RLS 읽기 정책(rb_auth_read_tabs 등)을 바꿔야 하면 새 정책을 **새 이름으로 더하는** SQL 로(기존 정책 다시 만들지 말 것) · 이름을 NOTES 에.
- SQL 이주 id 는 받은 범위만. 새 SQL 함수 · 화면 함수 이름은 **자기 접두어**로(겹침 막기): 화면 함수 이름 중복 검사 `grep -o "^ *function [A-Za-z0-9_]*(" PageHtml.html | sort | uniq -d` 가 비어야.
- 다른 작업자와 같은 화면 함수를 고칠 수 있다 — 고친 곳을 NOTES 에 정확히(함수 이름 · 줄) 적어 내가 3-way 로 합치게. 큰 덩어리 재작성보다 **새 함수를 더하고 부르는 곳 한 줄을 바꾸는** 방식을 써라.

## 원칙
1. 읽기: 화면이 Supabase 를 직접 읽어 **서버 함수와 같은 결과**를 만든다(정렬 · 거르기 · 날짜 글자 · 빈칸 처리 · 숫자 모양 다 같게). 사본이 늦을 수 있는 경우(그 탭 시트 맞추기 대기 · gate 켜짐 · 머리글 다름 등)를 서버가 rb_conf 표시로 알려 주고, 그때만 예전 서버 길. 못 읽으면(연결 · 401) 서버 길.
2. 쓰기: f500 의 틀(security definer 함수 · rb_once · RB_FALLBACK 은 서버 길 · 시트는 rb_tab_job 1분 작업 · 진짜 결과 돌려주기).
3. **시험으로 증명**: 실제 서버 JS(node vm)와 새 화면/SQL 길을 같은 입력(실데이터 모양 가짜 자료)으로 돌려 결과 JSON 이 같음을 숫자로(경우 수 · 다른 것 0). 화면은 Playwright 목업으로 '서버 호출 없이 그려짐'(gsr 호출 0) 확인.

## 결과물 (`$S/<내폴더>/`)
- `NOTES.md`(한국어): 옮긴 것 표(서버 함수 → 새 길 · 서버로 남는 조건) · 고친 화면/서버 함수 이름 · 새 SQL 이름 · 시험 방법과 숫자 · 남은 위험 · 사용자용 쉬운 한 줄 요약.
- `work/`(고친 전체 사본) · `patch.diff` = `diff -ruN $S/base613 work`.
- 모든 .js `node --check` · 화면 s0.js `node --check` 통과 · 함수 이름 중복 없음.
- 서버 새 파일은 회사 전용(개인용에 없음) — 공용 파일에서 부를 땐 `typeof X === 'function'`.
