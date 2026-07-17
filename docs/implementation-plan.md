# 한손삼국지 구현 계획

## 1. 저장소·요구사항 분석

- 최초 프로젝트 루트에는 `CODEX_MASTER_PROMPT.md`, `README_FIRST.txt`, `references/` 참고 이미지 4장만 있었고 기존 앱 코드는 없었다.
- 마스터 프롬프트 기준으로 Next.js App Router, React, TypeScript, Zustand, Zod, Phaser, Vitest, Playwright 기반을 구성했다.
- 참고 이미지는 팔레트·세로 구도·픽셀 프레임 감각만 참고했으며 원본을 런타임 자산, 전체 배경, 투명 클릭맵으로 사용하지 않는다.
- 현재 구현 범위는 1~7단계와 Firebase 사용자별 클라우드 저장, GitHub Pages 배포다.

## 2. 공통 기술 기준

- 360×640 논리 화면과 9:16 중앙 셸, safe-area, 세로 우선 반응형
- 순수 전투 엔진과 Phaser 렌더링/입력 어댑터 분리
- 시드 기반 RNG, UI와 분리된 원정·성장·등용·상점 서비스
- saveVersion 3 Zod 검증, v1→v2→v3 마이그레이션, debounce localStorage
- Firebase Google Auth와 UID별 Firestore cloud save
- 각 단계 종료 시 lint, type check, 전체 단위 테스트, production build

## 3. 단계별 구현

### 1단계 — 기반 구축

- [x] 프로젝트 설정, 디자인 토큰, 9:16 게임 셸
- [x] 화면 상태 머신, 게임 타입, 기본 데이터
- [x] Zod 저장 스키마, 마이그레이션, 백업 복구, debounce/백그라운드 저장
- [x] 시드 RNG, 재화 서비스, PWA manifest와 오프라인 셸
- [x] 단계 품질 게이트

검증 기록: Vitest 4개 파일·17개 테스트, lint/type/build 통과.

### 2단계 — 메인·편성

- [x] 플레이어·재화 바, 삼형제, 챕터/원정 패널, 실제 메뉴 이동
- [x] 좌·중·우 편성, 탭/drag-and-drop, 중복 방지
- [x] 병종·무구 요약, 아군/권장 전투력, 적 정찰
- [x] 편성 저장·복원과 원정 시작 연결
- [x] 단계 품질 게이트

검증 기록: Vitest 8개 파일·36개 테스트, lint/type/build 통과.

### 3단계 — 실제 전투 수직 슬라이스

- [x] SSR 안전한 Phaser 동적 통합과 실제 360×640 canvas
- [x] 세 전선 Squad 이동·사거리·공격·인접 지원·HP·기력
- [x] 피해·치명타·병종 상성·화면 수치 일치
- [x] 유비·관우·장비 스킬과 군령 3종
- [x] 장각 예고 낙뢰·황건의 광신, 승패·결과
- [x] 자동 스킬, 속도, 일시정지, 재시작, 포기, debug 전투
- [x] 단계 품질 게이트와 모바일 E2E

검증 기록: Vitest 15개 파일·71개 테스트, Playwright 1개, lint/type/build 통과.

### 4단계 — 원정·임시 강화·보스 확정 등용

- [x] 체력 10을 1회 소비하는 10연전과 현재 단계/seed/편성 snapshot 저장
- [x] 스테이지별 최초·반복 보상 실제 지급과 중복 방지
- [x] 전혼·정련석·경험서 및 출전 장수 경험치의 전투 결과 연동
- [x] 승리 후 가중치·편성 시너지 기반 임시 강화 3택
- [x] 임시 강화 12종의 다음 실제 전투 적용
- [x] 이어하기, 패배 시 run/강화 초기화와 영구 보상 유지
- [x] 장각 최초 클리어 1성 확정 등용·공개 화면·선술집 풀 추가
- [x] 단계 품질 게이트

검증 기록: Vitest 130개 테스트, lint/type/build 통과.

### 5단계 — 장수·무구 성장

- [x] 장수 목록·상세, 세력/역할/병종/등급 필터와 정렬
- [x] 경험서·금화 레벨업, 조각 성급, 전혼·금화 스킬 강화
- [x] 무구 목록·필터·상세와 실제 성장 능력치
- [x] 장착/교체/해제, 강화, 잠금, 판매, 동일 무구 3개 합성
- [x] 장수·장비 성장과 전투력/실제 전투 능력치의 단일 계산 경로
- [x] 조운·주유·장각 필살기, 선택 전선 UI, 6초 전선 화상 지대의 실제 전투 연동
- [x] 전용무구 3종과 일반 무구 효과의 실제 엔진 적용
- [x] 단계 품질 게이트

검증 기록: Vitest 145개 테스트, lint/type/build 통과.

### 6단계 — 선술집

- [x] 장수·무구·혼합 3개 배너와 별도 확률표
- [x] 등용권/옥패 1회·10회 결제와 원자적 저장
- [x] 10회 희귀·30회 전설 천장, 배너별 진행도 저장
- [x] 픽업 전설 50%, 비픽업 후 다음 전설 픽업 확정 저장
- [x] 중복 장수 조각, 독립 무구 UID, 인벤토리 용량 차단
- [x] 순차 카드 공개/모두 공개, 신규·중복·픽업·보장·잠금 UI
- [x] 모집 기록 100건과 고정 seed/10,000회 분포 테스트
- [x] 단계 품질 게이트

검증 기록: Vitest 32개 파일·166개 테스트, lint/type/build 통과.

### 7단계 — 상점

- [x] 추천·일반·재화·패키지 4개 탭과 상품 8종
- [x] 가격·부족 재화·남은 수량·구매 확인
- [x] 일일/주간/영구 기간 키와 기기 현지 날짜 초기화
- [x] 무료 1회 후 누진 금화 새로고침과 seed 상품 회전
- [x] 무료 보상·경험서·정련석·체력·등용권 실제 지급
- [x] 무작위 무구 UID와 선택 장수 조각 실제 저장
- [x] 단계 품질 게이트

검증 기록: Vitest 32개 파일·166개 테스트, lint/type/build 통과.

### 배포·클라우드 저장

- [x] Firebase v12.16 지연 초기화와 Google 팝업 로그인
- [x] 최신 `lastSavedAt` 우선 충돌 해결, Firestore transaction 보호, 최초/수동/자동 업로드, 쓰기 직렬화
- [x] 앱 실행 시 경과 시간 기반 체력 회복과 최대 체력 시간 누적 방지
- [x] 앱 scope 요청만 캐시하고 자기 prefix 캐시만 정리하는 서비스 워커
- [x] `users/{uid}/gameSaves/main` 문서 Zod 검증과 migration 재사용
- [x] 본인 UID만 허용하는 Firestore rules 작성·컴파일·실제 배포
- [x] Firebase Auth 승인 도메인 `djmonnar.github.io` 등록
- [x] Next.js GitHub Pages 정적 export, basePath, PWA scope
- [x] Actions 품질 게이트·Pages 배포 workflow

### 8단계 — 반복 캐릭터 제작 기반

- [x] 96×96 셀, 4프레임, baseline 89의 공통 인간형 계약 정의
- [x] `idle → move → attack → cast → hit → defeat` 4열×6행 Phaser clip registry와 우선순위 정의
- [x] 기존 384×96 idle 시트, 누락 clip의 idle 대체, 에셋 누락 시 Phaser `Graphics` 폴백 유지
- [x] 투명/자동 크로마 원본의 연결 요소 분리, 공통 스케일, 발 정렬, nearest-neighbor packer 구성
- [x] `character:new`, `character:pack`, `character:validate`, `test:character` 명령과 장수별 manifest·prompt·QA scaffold 구성
- [x] 일반 피해·치명타의 transient hit, 일시정지·reduced motion을 표시 계층에서 처리
- [x] `tools/character-pipeline/templates/humanoid-base-idle.png` 공통 기준 이미지 제작·시각 검수
- [ ] 장비(`zhang-fei`) idle로 신규 장수 전체 흐름 검증
- [ ] 관우·유비 move/attack/cast/hit/defeat 제작
- [ ] 장각 보스와 병종별 병사 제작
- [x] 캐릭터 validator와 전용 테스트를 PR·배포 품질 게이트에 연결

상세 규격: `docs/character-production-pipeline.md`

## 4. 테스트 전략과 최종 E2E

- 전투: 피해, 치명타, 병종 상성, 기력, 스킬, 군령, 이동, 장각 패턴, 무구/강화 효과
- 원정: 보상 중복 방지, 3택 결정성, 승·패·보스 전이
- 성장: 비용·상한·성급·장착 관계·판매 보호·합성
- 선술집: 10/30 보장, 픽업 보정, 중복, 용량, 비용, 확률 분포
- 상점: 날짜/주차, 한도, 부족 재화, 무료/유료 갱신, 랜덤/선택 보상
- 저장: 마이그레이션, 손상 복구, 로컬 영속성, 클라우드 envelope/최신본 선택
- E2E: 신규 저장 → 편성 → Phaser 전투 → 1전 승리 → 임시 강화 → 다음 전투 → 장각 최초 등용 → 선술집 1회 등용 → 상점 구매 → 무구 장착 → 새로고침 영속성
- 브라우저 시각 감사: 393×852, 가로 오버플로 0, 44px 미만 조작 요소 0, 콘솔 오류 0
- 캐릭터: `npm run test:character`, 전체 런타임 PNG validate, 4배 preview, 실제 360×640 Phaser 상태 전환·폴백 확인

## 5. 완료 후 확장 경계

- 현재 MVP 챕터는 황건적의 난 1개이며 실제 결제 패키지는 없다.
- 상점 날짜는 기기 현지 시간을 사용하며 서비스 계층을 추후 서버 시간으로 교체한다.
- [x] 메인 정보 밀도를 줄이고 실제 이동 경로가 있는 핵심 메뉴 4개와 원정 CTA만 남긴다.
- [x] 관우·유비 96×96 4프레임 idle 시트를 제작하고 영웅 데이터 경로, Phaser 프리로드, 애니메이션, 도형 폴백에 연결한다.
- [x] 전투 계산과 저장 데이터를 바꾸지 않는 6클립 표시 계약, packer, validator, 장수별 제작 기록 구조를 마련한다.
- 도형·문자 기반 임시 픽셀 에셋은 같은 데이터 경로와 렌더러 경계에서 장수별로 점진 교체한다.
- 다음 우선순위는 장비(`zhang-fei`) → 관우·유비 전투 클립 → 장각 → 병종별 병사다. 장비 화면 연출과 장착 피드백, 추가 배너, 효과음은 그 뒤에 진행한다.
