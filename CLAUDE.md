# 작업 규칙 (세션마다 다시 묻지 말 것)

## 구글 로그인 / 스크립트 받기
- 회사용 스크립트(발주 실행판, scriptId 1FZuAuWlsQu8qX6UzH49pOiaNY90fICD3JhqjkLET6uvJCIkd6qBHDhIc)는 Google Drive 커넥터로 받는다:
  download_file_content(fileId=scriptId, exportMimeType="application/vnd.google-apps.script+json") → gas/company/ 에 풀기.
- 개인용 스크립트(scriptId 1Wn8a5OdWSQLAB8EYzOHkkMmzG4gXTXwZm1QC1yP1s8BW4fCs9mbcX8_j)는 개인 Gmail 소유라 Drive 커넥터로 안 열린다.
  → 사용자에게 묻지 말고 바로 `clasp login`(localhost 방식, --no-localhost 는 구글이 막음)을 백그라운드로 띄워 로그인 URL을 준다.
  → 사용자가 로그인 후 브라우저 주소창의 `http://localhost:PORT/?code=...` 주소를 붙여 넣으면, 컨테이너 안에서 그 주소를 curl 해서 로그인을 끝낸다.
  → 그다음 `clasp clone <scriptId>` 로 gas/personal/ 에 받는다.

## 링크
- 회사 시트: 1pmCAw1qqxUOlQGtYJhq672ieg1w0cGJMC-KiDB66fzs (구매팀 업무 한판)
- 개인 시트: 10paAvV2epEwVcDvRM6REVohSf1q_fX1SxDq_IUKEe80 (발주 실행판 (개인용))
- BOM 시트: 1krXu_Vf7WahKKgIW6oVK4cDVbpcRX04lTo885-yrZpA
- 분석 문서: docs/

## 배포 (회사용) — 묻지 말고 이 순서로
1. `clasp login`(회사 계정 day@meditherapy.co.kr) — 위와 같은 localhost 방식.
2. 스크래치에 `clasp clone 1FZuAuWlsQu8qX6UzH49pOiaNY90fICD3JhqjkLET6uvJCIkd6qBHDhIc` → gas/company 의 기준본과 diff(다른 사람이 고친 게 있으면 먼저 합친다).
3. 고친 파일을 clone 폴더에 복사(.gs → .js 이름) → `clasp push -f`.
4. `clasp deploy -i AKfycbxDxIa0VfBSUfkBhfSVsLb4S2udMPkWFE8Viu1FpDcolSvL42bHTKwE2d3dnqAvnt_nWw -d "fNNN 설명"` (실행판 주소 그대로 새 버전).
5. Code.gs 의 RB_BUILD 를 올리고, 작업번호 fNNN 주석을 남긴다.
