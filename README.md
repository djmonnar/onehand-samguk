# 한손삼국지

세 장수를 좌·중·우 전선에 편성해 실제 Phaser 전투를 지휘하고, 10연전 원정의 보상으로 장수와 무구를 성장시키는 모바일 세로형 전략 RPG입니다. `CODEX_MASTER_PROMPT.md`의 1~7단계를 플레이 가능한 흐름으로 구현했습니다.

플레이: <https://djmonnar.github.io/onehand-samguk/>

참고 이미지 4장은 색감·화면 밀도·픽셀 프레임의 디자인 방향만 참고했습니다. 이미지를 통째로 배경에 깔거나 클릭맵으로 사용하지 않았으며, 모든 화면은 React/CSS 컴포넌트이고 전투는 독립 엔진과 Phaser 오브젝트로 동작합니다.

## 실행

Node.js 20 이상과 npm이 필요합니다.

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3000`을 엽니다. Windows PowerShell의 실행 정책이 `npm.ps1`을 차단하면 `npm.cmd install`, `npm.cmd run dev`를 사용합니다.

로컬 production 실행:

```bash
npm run build
npm run start
```

GitHub Pages용 정적 export 확인:

```powershell
$env:NEXT_PUBLIC_BASE_PATH='/onehand-samguk'
npm.cmd run build
```

정적 결과물은 `out/`에 생성됩니다.

## 플레이 흐름

1. 메인에서 전투를 눌러 세 전선의 장수를 편성합니다.
2. 체력 10을 사용해 10전 원정을 시작합니다.
3. 실제 Phaser 전투에서 스킬·군령·전선 이동·속도·자동 스킬을 조작합니다.
4. 승리 보상을 즉시 받고 임시 강화 3개 중 하나를 골라 다음 전투에 적용합니다.
5. 10전 장각을 최초 격파하면 장각을 1성으로 확정 등용하고 선술집 풀에 추가합니다.
6. 장수 레벨·성급·스킬과 무구 장착·강화·잠금·판매·합성을 진행합니다.
7. 선술집에서 장수·무구·혼합 배너를 실제 확률과 저장된 천장으로 등용합니다.
8. 상점에서 기간별 구매 제한이 있는 상품을 사고 seed 기반 진열을 갱신합니다.

## 구현 범위

### 기반·메인·편성·전투

- Next.js App Router, React 19, strict TypeScript, Zustand, Zod, Phaser 3
- 360×640 논리 화면, 9:16 셸, safe-area, 44px 이상 주요 터치 영역, 모션 감소
- saveVersion 3 기반 localStorage, v1→v2→v3 마이그레이션, 백업 복구, debounce 저장
- 앱 실행 시 마지막 체력 시각 기준 5분당 체력 1 회복과 최대 체력 시간 누적 방지
- 장수 10명, 무구 18종, 임시 강화 12종, 챕터 1개·스테이지 10개
- 50ms fixed-step 시드 전투 엔진과 실제 Phaser 세 전선 렌더링
- 유비·관우·장비·조운·주유·장각 스킬, 병종 상성, 치명타, 기력, 인접 지원, 군령 3종
- 장각의 예고 낙뢰·황건의 광신 패턴, 승패·보상·재도전 처리

### 원정·성장

- 체력 10을 한 번만 소비하는 10연전, 현재 전투·강화·seed 저장과 이어하기
- 스테이지별 최초/반복 보상, 패배 시 임시 강화 초기화와 영구 보상 유지
- 승리 시 전혼·정련석·경험서와 출전 장수 경험치를 실제 저장 데이터에 지급
- 가중치·편성 시너지·중복 방지를 반영한 임시 강화 3택
- 임시 강화 12종과 일반/전용 무구 효과가 다음 실제 전투 계산에 반영
- 장수 경험서·금화 레벨업, 조각 성급, 전혼·금화 액티브 스킬 강화
- 선택형 필살기 대상 전선 UI와 주유의 6초 전선 화상 지대가 실제 전투 엔진에 반영
- 무구 레벨·성급 능력치, 장착/교체/해제, 잠금, 판매, 동일 무구 3개 합성

### 선술집

- 장수·무구·혼합 배너 3종과 별도 확률표
- 10회 내 희귀 이상, 30회 내 전설 보장과 배너별 영구 저장
- 픽업 전설 50%, 비픽업 획득 후 다음 전설 픽업 확정
- 중복 장수 등급별 조각 변환, 중복 무구 독립 UID 추가, 인벤토리 용량 차단
- 등용권/옥패 결제 확인, 1회·10회 카드 공개/전체 공개, 기록 100건 저장
- 신규·중복·픽업·보장 표시와 획득 무구 즉시 잠금
- 고정 RNG seed 결정성과 10,000회 분포 테스트

### 상점

- 추천·일반·재화·패키지 4개 탭과 실제 게임 재화 상품 8종
- 무료 선물, 경험서, 정련석, 체력, 등용권, 무작위 무구, 선택 장수 조각, 금화
- 현지 날짜/주차별 구매 제한, 남은 수량, 부족 재화·인벤토리 오류
- 일일 무료 갱신 1회 후 금화 2,000부터 누진 비용, seed 기반 상품 회전
- 선택 장수 조각과 무작위 무구가 즉시 실제 저장 데이터에 반영

### Firebase 로그인·클라우드 저장

- Google `signInWithPopup` 로그인과 로그아웃
- `users/{uid}/gameSaves/main` 문서에 사용자별 세이브 저장
- 로그인 직후 로컬/클라우드 `lastSavedAt` 비교, Firestore transaction 최신본 보호와 동시 쓰기 직렬화
- 최초 업로드, 수동 동기화, 900ms 자동 저장, 동기화 상태 UI
- Firestore 규칙은 본인 UID의 `main` 문서만 CRUD 허용하고 다른 모든 경로를 거부
- `djmonnar.github.io`를 Firebase Authentication 승인 도메인으로 등록

## 주요 구조

```text
src/
  app/                       # App Router, 전역 디자인, manifest
  components/                # 9:16 셸, 자원 바, 픽셀 UI, PWA
  data/                      # 장수·무구·스테이지·강화·배너·상점
  features/
    home/ formation/ battle/ result/
    boon/ hero-reveal/ heroes/ equipment/
    tavern/ shop/ cloud/ debug/
  game/battle/               # 순수 전투 엔진, 공식, 스킬/보스, Phaser adapter
  game/rng/                  # 결정적 시드 RNG
  schemas/                   # 저장 스키마와 교차 참조 검증
  services/                  # 원정·보상·성장·무구·등용·상점·클라우드
  stores/                    # 원자적 상태 전이와 저장 연결
e2e/                         # Playwright 모바일 전체 플레이 흐름
firestore.rules              # 사용자 UID 격리 보안 규칙
.github/workflows/           # GitHub Pages 품질 게이트와 배포
tools/character-pipeline/    # 인간형 시트 scaffold·정규화·검증 CLI
docs/character-production-pipeline.md # 캐릭터 제작·프롬프트·QA 규약
```

## 캐릭터 제작 파이프라인

전투 장수는 공통 96×96 인간형 셀을 사용합니다. 한 클립은 가로 4프레임이며, 완성 마스터 시트는 `idle → move → attack → cast → hit → defeat` 순서의 4열×6행, 384×576 RGBA PNG입니다. 현재 관우·유비처럼 384×96인 기존 idle 전용 시트도 그대로 동작하고, 없는 클립은 idle 또는 Phaser 도형으로 안전하게 대체됩니다.

`package.json`에 등록된 표준 흐름은 다음과 같습니다. 도구 동작을 바꾸면 `tools/character-pipeline/README.md`와 제작 규약도 함께 갱신해야 합니다.

```powershell
npm run character:new -- zhang-fei --name "장비"
# references/generated/zhang-fei-idle-source.png 등 생성 원본 준비
npm run character:pack -- zhang-fei
npm run character:validate -- zhang-fei
npm run test:character
```

생성 원본과 4배 preview는 Git에서 제외된 `references/generated/`에 두고, 검수된 최종 PNG만 `public/assets/heroes/battle/`에 커밋합니다. 캐릭터 제작 규격, 고정 프롬프트, manifest와 QA 절차는 [`docs/character-production-pipeline.md`](docs/character-production-pipeline.md)를 따릅니다.

## 검증

```bash
npm run lint
npm run typecheck
npm run test
npm run test:character
npm run test:e2e
npm run build
```

최종 검증 기준:

- ESLint 경고 0개
- TypeScript 오류 0개
- 전체 Vitest와 캐릭터 파이프라인 테스트 통과
- Playwright 모바일 Chrome E2E 1개 통과
- Next.js production build와 GitHub Pages 정적 export 통과
- 모바일 393×852 시각 검수: 가로 오버플로 0, 44px 미만 조작 요소 0
- 브라우저 콘솔 경고·오류, pageerror, HTTP 4xx/5xx 0건

E2E는 신규 저장 → 편성 변경 → 실제 Phaser 전투 → 1전 승리 → 임시 강화 → 다음 전투 → 장각 최초 클리어/확정 등용 → 선술집 1회 등용 → 상점 구매 → 무구 장착 → 새로고침 후 모든 상태 유지까지 검증합니다.

## Firebase 규칙 배포

Firebase CLI 로그인 후 다음 명령을 실행합니다.

```bash
npx firebase-tools deploy --only firestore:rules --project samguk-22169
```

현재 규칙은 `samguk-22169` 프로젝트에 배포되어 있습니다. Firebase 웹 구성 값은 공개 클라이언트 식별자이며, 데이터 권한은 Firestore 규칙과 Firebase Authentication으로 통제합니다.

## 에셋 현황과 알려진 제한

- 관우와 유비는 자체 제작한 96×96 4프레임 idle 픽셀 스프라이트 시트로 Phaser 전투에서 움직입니다. 관우는 정보량을 줄인 메인 화면의 대표 장수로도 표시됩니다.
- 스프라이트 시트는 영웅 데이터의 `battleSpriteAsset` 경로에서 읽고 GitHub Pages `basePath`를 반영합니다. 파일이 없거나 프레임이 손상된 장수는 기존 Phaser 도형으로 안전하게 대체됩니다.
- 표시 계층은 6개 전투 클립을 받을 수 있으며 384×96 idle 시트와 384×576 마스터 시트를 함께 지원합니다. 에셋 경로와 애니메이션 규격은 저장 데이터와 전투 계산에 포함되지 않습니다.
- 나머지 메인·선술집·상점·카드 장식과 미완성 장수·병사·배경·효과는 React/CSS 또는 Phaser 도형·문자 기반 플레이스홀더입니다.
- `references/`의 네 디자인 참고 이미지는 런타임에서 로드하지 않습니다. 생성 작업용 고해상도 원본도 런타임과 저장 데이터에서 분리합니다. 자세한 목록은 `docs/asset-manifest.md`에 있습니다.
- MVP 챕터는 황건적의 난 1개이며, 실제 결제·서버 권위형 치트 방지·다중 챕터는 포함하지 않습니다.
- 상점 일일/주간 기준은 기기 현지 시간입니다. 서비스 계층이 분리되어 있어 추후 서버 시간으로 교체할 수 있습니다.

다음 우선순위는 장비(`zhang-fei`) idle로 공통 파이프라인을 검증한 뒤 관우·유비 전투 클립, 장각 보스, 병종별 병사를 완성하는 것입니다. 장비 화면 연출과 장착 피드백은 이 전투 기반 뒤에 진행합니다.
