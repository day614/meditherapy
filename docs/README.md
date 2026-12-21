# 발주 실행판 — 유지보수 문서

| 문서 | 내용 |
|---|---|
| [01-core.md](01-core.md) | 전체 구조, doGet, 권한, 잠금·캐시, 트리거, 진단 주소(?diag), 정리 후보 |
| [02-data-supabase.md](02-data-supabase.md) | 시트 ↔ Supabase 저장 구조, Script Properties 키, 토큰, 동기화·장애 대응 |
| [03-domain.md](03-domain.md) | 업무 흐름(발주·샘플·BOM·입고·지급·AP·마감·GWP·견적변환), 탭 사전, 확장 포인트 |
| [04-frontend.md](04-frontend.md) | PageHtml.html 지도, 화면·모달, gsr() 호출 래퍼, api 매핑 |
| [05-company-vs-personal.md](05-company-vs-personal.md) | 회사용·개인용 차이, 배포 ID, 주의점 |
| [_sheets_raw.md](_sheets_raw.md) | 회사/개인 시트 탭 목록·행 수 |

## 회사용 vs 개인용
- 소스는 같고 빌드만 다름: 개인용은 `RB.BLANK_SETUP = true`, "회사만" 표시된 Supabase 파일(약 25개) 제외 → 모든 저장이 시트 직접.
- 회사용 소스: `gas/company/` (Drive 내보내기). 개인용 소스: `gas/personal/` (clasp clone, 개인 계정).
- 개인용 배포: `clasp deploy -i AKfycbx8DuktVoqi_Dgx-aztSo9cix_ciXXAok0grG_au9qlRmoeZ8j82dC0spN38_PzC7CUEw -d "fNNNp 설명"` (RB_BUILD 끝에 p).
- `PageHtml.html` 은 원래 `Page.js` 에서 빌드된다고 주석에 있으나 원본은 없음 → 지금은 PageHtml.html 을 직접 고친다.

## 배포 체크리스트
1. 코드 수정 시 작업번호(fNNN) 주석을 남기고 `Code.gs` 의 `RB_BUILD` 를 올린다(화면의 "새 버전" 안내가 이걸 본다).
2. `clasp push` → 웹앱 배포 새 버전.
3. 배포 후 웹앱을 한 번 열어야 1분 작업의 데이터 수정 작업이 돈다(`deployedBuildOk_`).

## 우선 정리 권장 (분석 결과)
- Journal.gs 1분 작업에서 일회성 Fix*/Dbg1217 호출 15개가 매분 실행 중 → 결과 확인 후 제거.
- '구매포털' 탭에 외부 사이트 ID/비밀번호가 평문 저장.
- `edit.emails` 가 비어 있으면 도메인 전원이 저장 가능.
- Supabase 기반 SQL(m001~m199)이 코드에 없음 → live 스키마를 받아 저장소에 보관 권장.
- UrlFetch 일일 한도 초과 이력(2026-12-16), Script Properties 500KB 한도 주의.
