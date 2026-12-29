# 0.281.0 배포 기록 (2026-12-29)

- PR #456을 squash 병합하여 main `a574b66b5e1bd644a58ba9865647f086a9510e3a`에 XDM-36 카드 슬롯 3D 보기를 추가했다. 병합 전 `RTCOM checks / verify`가 최신 PR 커밋에서 통과했다.
- `Deploy RTCOM to GitHub Pages` run 52460409946의 build와 deploy가 모두 성공했다.
- 공개 주소 `https://seoulav.github.io/rtcom-configurator/`에서 `CATALOG BASED · 0.281`을 확인했다. 3D 매니페스트와 `src/xdm-3d.js`는 200, 공개 `CLAUDE.md`는 404였다.
- 로컬 단위 시험과 전체 Edge E2E, XDM-36 데스크톱·모바일·WebGL 대체 화면 시험, 별도 세션 검토를 통과했다. 기존 2D와 구성 저장 형식은 유지했다.
