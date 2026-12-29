# 0.282.0 배포 기록 (2026-12-29)

- PR #457을 squash 병합하여 main `1043f38e352311ffe2e929415de1846e4f7b2149`에 장비 30개 제품 상세의 선택형 3D 보기를 추가했다. 병합 전 `RTCOM checks / verify`가 최신 PR 커밋에서 통과했다.
- `Deploy RTCOM to GitHub Pages` run 52464980039의 build와 deploy가 모두 성공했다.
- 공개 주소 `https://seoulav.github.io/rtcom-configurator/`에서 `CATALOG BASED · 0.282`를 확인했다. 공개 매니페스트는 장비 ID 30개와 선택 항목 87개를 담고 케이블 4종은 제외했다. `src/products.js`와 `vdm-16x.glb`는 200, 공개 `CLAUDE.md`는 404였다.
- 로컬 단위 시험 230건, 제품 색인 34개 검사, 전체 Edge E2E, 제품 상세 34개 단추·선택 모형 다운로드·휴대폰·지연 로딩 시험, XDM-36 회귀 시험과 별도 세션의 연속 제품 전환 시험을 통과했다.
