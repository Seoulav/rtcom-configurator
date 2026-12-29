# 0.283.0 배포 기록 (2026-12-29)

- PR #459를 squash 병합하여 `main` 커밋 `4e90e1d4c36eec86795271f1179569546161f70d`에 카드 호버 및 눌림 반응을 반영했습니다. 병합 전 최신 PR 커밋의 `RTCOM checks / verify`가 통과했습니다.
- `Deploy RTCOM to GitHub Pages` 실행 52471052154에서 build와 deploy가 모두 성공했습니다.
- 공개 주소 `https://seoulav.github.io/rtcom-configurator/`의 HTTP 200 및 0.283 표기를 확인했습니다. 공개 `src/styles.css`에서 카드 눌림 클래스와 다크 모드 그림자를 확인했고, 공개 `CLAUDE.md`는 HTTP 404였습니다.
- 로컬 단위 시험 230건, 제품 색인 34건, 다크 토큰 검사, 표기 통일 검사, 사이트 묶음 검사, 버전 검사, 전체 Edge E2E, 3D 회귀 시험, 카드 반응 전용 Edge 데스크톱·휴대폰 시험을 통과했습니다. 호버 범위, 누름 해제, 키보드 초점, 다크 모드, 동작 줄이기, 드래그 상태를 확인했습니다.
