# 견적서 변환기 — 구글 웹 앱 버전 (팀 공유용)

링크 하나로 팀원 누구나 씁니다. 설치 없음, 회사 구글 계정(@meditherapy.co.kr) 로그인만 하면 됩니다.
Claude API 키는 구글 서버(스크립트 속성)에만 있고 팀원 화면이나 파일에는 나오지 않습니다.

## 처음 한 번만: 배포 (관리자, 약 10분)

1. https://script.google.com 에서 **새 프로젝트** → 이름 `견적서 변환기`
2. 파일 4개 넣기
   - 기본 `Code.gs` 내용을 지우고 이 폴더의 `Code.gs` 내용을 붙여넣기
   - 왼쪽 **파일 +** → **HTML** → 이름 `Index` → `Index.html` 내용 붙여넣기
   - 같은 방법으로 `Gen` ← `Gen.html`, `Tpl` ← `Tpl.html`
   - (이름은 확장자 없이 `Index`, `Gen`, `Tpl` 그대로)
3. 왼쪽 톱니바퀴 **프로젝트 설정** → 맨 아래 **스크립트 속성 추가**
   - 속성: `ANTHROPIC_API_KEY` / 값: 회사 Claude API 키 (Claude Console > API Keys 에서 발급)
4. 오른쪽 위 **배포 → 새 배포** → 유형 **웹 앱**
   - 다음 사용자 인증 정보로 실행: **웹 앱에 액세스하는 사용자**
   - 액세스 권한이 있는 사용자: **메디테라피 내 모든 사용자** (도메인 이름으로 표시됨)
   - **배포** → 권한 승인 → 나오는 **웹 앱 URL**을 팀에 공유

## 팀원 사용법

1. 웹 앱 URL 열기 → 처음 한 번 구글 권한 승인 (드라이브 저장·외부 요청)
2. PI(PDF·이미지) 올리기 → **AI로 읽기** → 값·체크박스 확인
3. **드라이브에 저장**(폴더 링크를 넣으면 그 폴더에, 비우면 `내 드라이브/견적서 변환기`에) 또는 **통합본 받기 / 품목별 받기**

## 고칠 때

- 코드를 바꾼 뒤 **배포 → 배포 관리 → 수정(연필) → 버전: 새 버전 → 배포** 하면 같은 URL로 반영됩니다.
- 단가 기준 기본값(0.06 / 0.06 / 0.5)은 `Index.html`의 `rules` 줄에서 바꿉니다. 화면에서 바꾼 값은 각자 브라우저에 저장됩니다.
- 허용 도메인은 `Code.gs`의 `ALLOWED_DOMAIN`, 모델은 `MODEL`.
- `Gen.html`은 `../quote-converter/gen.js`를, `Tpl.html`은 `../quote-converter/template.xlsx`(base64)를 감싼 것입니다. 양식을 바꾸면 두 파일을 다시 만듭니다:
  ```bash
  (echo '<script>'; cat ../quote-converter/gen.js; echo '</script>') > Gen.html
  (printf '<script>var TPL_B64="'; base64 -w0 ../quote-converter/template.xlsx; printf '";</script>\n') > Tpl.html
  ```

## 현재 배포 (2026-12-07)
- 독립 Apps Script 프로젝트 「견적서 변환기 (메디테라피)」 — 발주 실행판과 별개
- Script ID: `1b2JGEg7SVyk2iBO_QwPXANl-KRoIMfg2OjHf1yL30hgBBr9KItlRaAb_`
- 웹앱 배포 ID: `AKfycbxG0Al1xsyPO4_6CYlIsOis0GUhobrM5qVb6lSQF7jIVfJEtG1iZx5uhGW6Wm-d3cXu` (v1)
- 코드 수정 후 같은 주소로 갱신: `clasp push -f && clasp create-deployment -i <배포 ID>`
