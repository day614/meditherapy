# 견적서 변환기

협력사 PI(PDF·이미지)를 메디테라피 용기 견적서 양식(MT-PUR-F-001)으로 바꾸고,
맨사출 단가와 후가공 단가를 나눠 품목별 엑셀을 만드는 웹 페이지입니다.

- 배포 페이지: https://claude.ai/artifact/B4885i9mG7CZCabyxzoWTH
- 단가 기준 (페이지에서 수정 가능): 인쇄 0.06元/도, 색사출 0.06元, 코팅 0.5元/건 (튜브 바니쉬, 캡 스프레이 각 1건)
- 맨사출 = PI 단가 − (색사출 + 인쇄 × 도수 + 코팅 × 건수)

## 파일
- `index.html` — 화면 (업로드, AI 읽기, 품목 편집, 받기)
- `gen.js` — 엑셀 생성 로직 (ExcelJS, 브라우저·Node 공용)
- `tpl.json` — 양식 템플릿 (`template.xlsx`를 ExcelJS 모델로 바꾼 것)
- `template.xlsx` — 양식 원본 (용기 견적서 시트만, 값 비움)

양식을 바꾸면 `template.xlsx`를 고친 뒤 ExcelJS로 `wb.model`을 JSON으로 저장해 `tpl.json`을 다시 만듭니다.
