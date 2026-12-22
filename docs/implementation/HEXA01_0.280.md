# 0.280 HEXA-01 추가

## 배경

- **사용자 요청(2026-12-22):** 제품 소개서 `RTcom_HEXA-01_KV.03.pdf`를 올리고 "HEXA제품 추가"를 요청했습니다. 작업 중에 `KORUser_Manual_HEXA-01_Rev.02.pdf`(사용설명서, 8쪽)도 보내 주었습니다.
- **제품:** HEXA-01은 HDMI 신호에서 오디오를 추출해 S/PDIF 동축과 아날로그 스테레오로 내보내는 HDMI 오디오 추출기입니다. 2026-09-28 input_doc 첫 정리 때는 "사이트 30종에 없는 제품, 보관만"으로 처리했고(`docs/qa/INPUT_DOC_INTAKE_2026-09-28.md`), 이번에 정식 제품으로 등록했습니다.

## 사용자 결정(질문 창, 2026-12-22)

| 질문 | 답 |
|---|---|
| 소개서 사진(후면 가로 약 556px, 앞면에 다른 회사 로고 Digital Extender 인쇄)을 어떻게 쓸까 | 평면 그래픽으로 새로 그림 |
| 소개서만으로 먼저 추가할까, 매뉴얼을 기다릴까 | 소개서만으로 먼저 추가(이후 매뉴얼이 와서 매뉴얼 내용도 반영) |
| 소개서 PDF를 카탈로그 버튼으로 공개할까 | 공개하지 않음 |
| 소개서와 매뉴얼 값이 다를 때 | 매뉴얼 Rev.02 기준 |
| 매뉴얼 PDF를 공개할까 | 공개(작성자 정보를 지운 사본) |

## 값 충돌 정리

| 항목 | 소개서 KV.03(2018) | 매뉴얼 Rev.02(2019) | 적은 값 |
|---|---|---|---|
| HDMI 규격 | 1.4, 3D 지원 | Ver1.3 | HDMI 1.3, 3D는 적지 않음 |
| 데이터 전송 속도 | 6.75Ghz(본문은 Gbps) | 2.25Gbps | 2.25Gbps |
| 크기 | 119×111×38mm | 120×113×38mm | 120×113×38mm |
| 무게 | "HS-88M 3D - 3kg"(다른 제품 값으로 보임) | 0.46kg | 0.46kg |
| 동작 온도 | 0~40°C | 10~40°C | 10~40°C |
| 해상도 | HDTV 1080p/60, 1080p/30 3D, WUXGA | WUXGA 1920x1200 @ 60Hz, 480p~1080i/p | 매뉴얼 값 |
| 전원 | DC 12V 3.0A, 36W | DC 12V 3A, 최대 36W | 같음 |

소개서에만 있고 매뉴얼과 충돌하지 않는 값은 더했습니다(출처 S1): PCM 5.1채널까지 다운믹스·7.1채널 미지원, 입력 오디오 형식(Dolby TrueHD·DTS-HD Master Audio, 최대 192kHz/24bit), 전면 전원 스위치, 랙 날개 제공.

## 반영 내용

- **새 제품 `data/products/hexa-01.json`(34번째, 분배기·선택기 분류):** 별칭 `HEXA01`, 04 제품 사양(비디오·오디오·전원·크기·환경), 05 주요 기능 8줄, 단자 표 4행(HDMI IN·OUT, S/PDIF OUT, 아날로그 OUT), 02 Port Map 전면 6개·후면 5개, 07 딥 스위치 설정 카드(빨간 스위치 3개, ON이 위).
- **출처 코드:** M1(매뉴얼 Rev.02, 공개), S1(소개서 KV.03, 비공개), U(사용자 결정).
- **전면 LED(매뉴얼 5.4):** POWER·VIDEO·HDCP는 각각 전원 인가·영상 입력·HDCP 영상 입력 때 켜짐, EDID는 설정이 정상이면 3~4초 켜졌다 꺼지고 이상이면 계속 깜빡임, BITSTREAM·MULTI CH·2CH는 해당 오디오 입력 때, DOWN MIX는 다운믹스 출력 때 켜집니다. Port Map 설명(2·3번)에 적었습니다.
- **그림:** `scripts/tools/draw_hexa01_panels.cjs`가 전면·후면 평면 그림 2장(`hexa-01-front-art.webp`·`hexa-01-rear-art.webp`, 각 2000×650)을 만듭니다. 소개서 사진에 보이는 글자와 배치만 옮기고 로고는 그리지 않았습니다. 실행 때 portMap 좌표(px)도 출력합니다.
- **매뉴얼 공개본:** `output/design/assets/docs/hexa-01-manual.pdf`. 원본 PDF 속성에는 작성자(XPuser), 제작 프로그램(Word 2010), 옛 문서 제목(DVI MULTIPLEXER CHAMELEON OPERATION), 작성·수정 날짜가 있어 `pypdf`로 쪽만 옮겨 새 파일을 만들고 제목("HEXA-01 사용설명서 Rev.02")만 남겼습니다(XMP 없음). 쪽 안의 글자·그림은 원본 그대로입니다(쪽 머리글 "DVI Link by RTCOM."은 원본 문서 서식입니다). 소개서 PDF는 공개 폴더에 넣지 않았습니다.
- **공유 미리보기:** `output/design/assets/share/hexa-01.jpg`를 만들었습니다. 이를 위해 `scripts/tools/make_share_cards.cjs`에 제품 id 인자를 더했습니다(`node scripts/tools/make_share_cards.cjs hexa-01`, 인자가 없으면 이전처럼 전부 만듭니다). 다른 제품 이미지는 건드리지 않았습니다. `product-hexa-01.html`·`share/hexa-01/`는 `package-site.cjs`가 만듭니다.
- **코드 수정 1건:** `src/products.js`의 `shortResolution`은 4K·8K가 아닌 해상도 값에서 주사율을 따로 붙이는데, HEXA-01 값(`최대 WUXGA 1920x1200 @ 60Hz`)에 `@ 60Hz`가 이미 있어 03 Signal Flow 위쪽에 "60Hz60Hz"로 보였습니다. 값에 Hz가 이미 있으면 붙이지 않게 고쳤습니다(`hzInValue`). 4K·8K 값과 기존 제품 33종 문구는 그대로입니다.
- **딥 스위치 제목:** 카드 제목이 "전면"을 자동으로 붙이므로 `dipSwitch.label`은 "딥 스위치"로 두었습니다(처음 "전면 딥 스위치"로 적어 "전면 전면"이 되었던 것을 화면 확인에서 발견해 고침).
- **시험 기대값:** 제품 수 33 → 34, 분배기·선택기 8 → 9(`tests/site.test.cjs` 4곳, `scripts/e2e-smoke.cjs` 2곳). 새 시험은 매뉴얼 값 기준·로고 없음·매뉴얼 사본의 작성자 정보 없음·소개서 비공개를 검사하고, 화면 검사는 HEXA-01 상세(단자 지도 6·5개, 딥 스위치 3행, 매뉴얼 버튼, 신호 흐름, 깨진 사진 없음)를 확인합니다.

## 넣지 않은 값과 이유

- **3D 지원·6.75Gbps·HDMI 1.4:** 소개서에만 있고 매뉴얼과 충돌해 적지 않았습니다.
- **소개서 무게 3kg:** 다른 제품(HS-88M 3D) 값으로 보여 쓰지 않았습니다.
- **HDCP 버전:** 두 자료 모두 버전이 없어 "HDCP 지원"으로 적었습니다.
- **DC IN 단자 모양:** 소개서 사진은 3핀 피닉스(+12V·GND)이고 매뉴얼 입력단자 표는 "DC Power Jack"입니다. 후면 그림은 소개서 사진을 따라 3핀 피닉스로 그렸고, Port Map·사양 설명에는 단자 모양을 적지 않았습니다(`OPEN_ITEMS.md`에 확인 항목으로 남김).
- **알티컴 공식 홈페이지 제품 글 주소:** 확인하지 못해 `officialLinks`를 넣지 않았습니다.
- **관련 제품:** 비워 두었습니다(오디오 추출 기능이 있는 HDS-21U·HDS-42MU와 서로 잇는 일은 다른 제품 데이터를 바꾸므로 이번 묶음에서 제외).

## 검증

- `node --test tests/*.test.cjs`(227개)
- `node scripts/build-product-index.cjs --check`(제품 34개)
- `node scripts/package-site.cjs`
- `node scripts/e2e-smoke.cjs`(320/320). 처음에는 새 검사를 끼워 넣은 자리 때문에 바로 뒤 XDM-MR4S 검사가 실패해 화면을 되돌리는 줄을 더했고, 한 번은 단위 시험(`dist/`를 다시 만듦)을 동시에 돌려 서버 파일이 사라져 실패했습니다. 단독으로 다시 돌려 통과했습니다.
- `node scripts/tools/unify_notation.cjs`(바뀔 곳 0건)
- `node scripts/check-version.cjs --against origin/main`
- `git diff --check`

## 되돌리기

이 묶음의 병합 커밋을 `git revert`한 뒤 Pages 배포를 다시 실행합니다. 제품 목록이 33종으로 돌아가고 `hexa-01-manual.pdf`도 공개 폴더에서 사라집니다(이미 받아 간 사본은 회수할 수 없습니다).
