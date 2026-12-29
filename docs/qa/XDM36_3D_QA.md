# XDM-36 3D 보기 검증 (0.281.0)

- `node --test tests/*.test.cjs`: 통과.
- `node scripts/build-product-index.cjs --check`: 통과.
- `node scripts/package-site.cjs`: 통과. 본체·카드·BLANK·슬롯·런타임·라이선스가 배포본에 있다.
- `node scripts/e2e-smoke.cjs` (Edge): 기존 화면 검사 320/320 통과.
- `node scripts/three-d-smoke.cjs` (Edge, 1440px·390px): 열기 전 3D 요청 0건, 18개 슬롯, BLANK, 입력·출력 카드 장착·교체·제거·실행 취소, 저장·재진입 복원, 2D 복귀 통과. WebGL 2 미지원 상황에서 2D 유지와 저장 상태 보존도 통과.
- `node scripts/check-version.cjs --against origin/main`, `git diff --check`: 통과.

모형은 제품 선택을 돕는 표시이며 기구 제작 도면으로 사용하지 않는다. 3D가 실패해도 기존 2D 구성과 저장 데이터는 유지한다.
