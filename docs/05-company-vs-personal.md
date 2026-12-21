# 회사용 vs 개인용 (2026-12-21 기준, f823 / f823p)

| | 회사용 | 개인용 |
|---|---|---|
| 스크립트 | 1FZuAuWl…(회사 계정) | 1Wn8a5Od…(개인 Gmail) |
| 시트 | 구매팀 업무 한판 | 발주 실행판 (개인용) |
| 웹앱 배포 ID | AKfycbxDxIa0…_nWw (@1572) | AKfycbx8Dukt…CEw (@497) |
| 빌드 표시 | `RB_BUILD = '…fNNN'` | `…fNNNp` |
| `RB.BLANK_SETUP` | false | true |
| 웹앱 접근 | DOMAIN (회사 도메인 로그인) | **ANYONE_ANONYMOUS (링크만 있으면 로그인 없이)** |
| 파일 수 | 98 | 51 |
| 저장 | Supabase 먼저 + 시트 1분 사본 | 시트에 바로 |

## 개인용에만 있는 파일
- `Setup.gs` — 빈 시트에 실행판 탭·머리글·기본 단계 만들기(`rbSetup`).
- `ShimOff.gs` — 회사판 Shim/Supabase 파일이 빠진 자리를 "늘 꺼짐"으로 대신 답함.
- `Custom.gs` — **회사 맞춤 설정**(단계·항목 이름, 중국 업체 통화·배수, 업체별 지급일, AP 제외 상태 등)을 `_실행판_설정` 키로 뺀 것. 회사판에는 아직 없음 → 회사판은 같은 값이 코드에 박혀 있음.
- `PoCancelHelp.gs` — 품의 취소 뒷정리(회사판은 PdDirect.gs 에 있음).

## 개인용에서 빠진 파일 (회사만)
Supabase·Shim·*Db·*Direct·McPub/MbSnap/MaBoot·PodbLater, GWP 연동(Gwp*), 견적서 변환(Qc*), Notify(슬랙), Share, Stock, Files, Archive, Audit, Fix*/Dbg*, UfMeter, VevImport1209 등.

## 같은 이름 파일도 내용이 다름
Code·Journal·Keys·Updates·Bom·PageHtml 등 33개 파일이 빌드 때 개인용으로 바뀐 상태(회사 전용 경로 제거, 문구 차이). 따라서 **한쪽 파일을 다른 쪽에 그대로 복사하면 안 된다** — 수정은 양쪽에 같은 변경(패치)으로 넣는다(f823 이 그 예).

## 주의
- 개인용 웹앱이 `ANYONE_ANONYMOUS` + 배포자 권한 실행이라, 주소를 아는 누구나 로그인 없이 열고 시트에 쓸 수 있다. 테스트용이라도 `MYSELF` 또는 `ANYONE`(구글 로그인 필요)으로 바꾸는 것을 권장.
