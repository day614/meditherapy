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
