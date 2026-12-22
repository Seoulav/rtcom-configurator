# 0.280.0 배포 기록 (2026-12-22)

- PR: #454 "0.280.0 HEXA-01(HDMI 오디오 추출기) 제품 추가"
- 병합: squash, main `b483d42` (`sha` 8c9cfb7 고정, GitHub `RTCOM checks / verify` success, e2e 단계 포함). 병합 직전 main은 `92721c1` 그대로였고 열린 PR은 이 PR뿐이었습니다.
- 경위: 사용자가 HEXA-01 제품 소개서 KV.03을 올리며 "HEXA제품 추가"를 요청했고(2026-12-22), 작업 중에 사용설명서 Rev.02를 보냈습니다. 사진 처리(평면 그래픽)·값 기준(매뉴얼 Rev.02)·매뉴얼 공개(작성자 정보 지운 사본)·소개서 비공개는 질문 창으로 받은 사용자 결정입니다.
- Pages 배포: `Deploy RTCOM to GitHub Pages` run 50976294760(build·deploy 모두 success), main `b483d42` 기준

## 공개 주소 확인

| 항목 | 결과 |
|---|---|
| 화면 버전 표기 | `CATALOG BASED · 0.280` |
| 제품 색인 | 34종, `hexa-01` 포함 |
| `data/products/hexa-01.json`, 전면·후면 그림 2장, `share/hexa-01.jpg`, `product-hexa-01.html`, `share/hexa-01/` | 모두 200 |
| 카카오톡 수집기 접속 정보로 본 `product-hexa-01.html` | `og:title` = `HEXA-01 \| RTCOM 제품정보`, `og:image` = `…/share/hexa-01.jpg` |
| 공개 매뉴얼 `hexa-01-manual.pdf` | 200, 8쪽, 제목 "HEXA-01 사용설명서 Rev.02", 작성자·제작 프로그램·Producer 비어 있음 |
| 공개 `CLAUDE.md`·`docs/implementation/HEXA01_0.280.md` | 404 |

## 로컬 검증 메모

- 단위 시험 227/227, 화면 시험(e2e) 320/320, `build-product-index --check` 34개, 표기 통일 0건, `check-version` 0.279 → 0.280, `git diff --check` 통과. PC(1280px)·휴대폰(390px) 화면을 직접 확인했습니다.
- 화면 확인에서 03 Signal Flow의 "60Hz60Hz" 중복과 06 딥 스위치 제목의 "전면 전면" 중복을 찾아 같은 PR에서 고쳤습니다.

## 남은 확인 사항

- DC IN 단자 모양(소개서 사진 3핀 피닉스 ↔ 매뉴얼 DC Power Jack), 고해상도 실물 사진, 알티컴 공식 홈페이지 제품 글 주소, 오디오 추출 기능이 있는 HDS-21U·HDS-42MU와의 관련 제품 연결은 `docs/handoff/OPEN_ITEMS.md`에 남겼습니다.
- 이 배포에서 공개 폴더에 올린 PDF는 `hexa-01-manual.pdf` 한 파일입니다. 소개서 KV.03은 올리지 않았습니다.
