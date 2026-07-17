# 캐릭터 제작 파이프라인

## 목적과 현재 상태

이 문서는 장수를 한 명씩 수작업으로 다시 정렬하는 비용을 줄이고, 같은 규격의 실제 Phaser 전투 캐릭터를 반복 생산하기 위한 기준이다.

현재 런타임에는 관우와 유비의 384×96 idle 전용 시트가 있다. `game/battle/presentation`은 6개 전투 클립을 이해하며, 없는 행은 idle로 대체하고 에셋 자체가 없으면 기존 Phaser `Graphics`로 대체한다. 제작 CLI는 투명 또는 단색 배경의 4포즈 원본을 분리하고, 공통 크기·발 위치로 정규화해 idle 전용 시트 또는 6행 마스터 시트를 만든다.

`package.json`에는 `character:new`, `character:pack`, `character:validate`, `test:character`가 등록되어 있다. 도구 동작이 변경되면 이 문서와 `tools/character-pipeline/README.md`를 함께 갱신한다.

## 파일 구분

```text
tools/character-pipeline/
  characters/<hero-id>/
    manifest.json                     # 장수별 제작 설정
    prompt.md                         # 고정 스타일 + 장수 정체성 + 클립 프롬프트
    qa-report.json                    # 최종 PNG의 결정적 QA 기록
  characters/humanoid-base/           # 공통 인간형 manifest·prompt·QA 기준
  templates/humanoid-base-idle.png    # 검수된 공통 인간형 idle 4포즈 기준
  templates/humanoid-base-idle-preview-4x.png
  character.schema.json
  cli.mjs
  pack.mjs
  validate.mjs

references/generated/                 # 생성 원본과 4배 preview, Git 제외
  <hero-id>-idle-source.png
  <hero-id>-move-source.png
  <hero-id>-attack-source.png
  <hero-id>-cast-source.png
  <hero-id>-hit-source.png
  <hero-id>-defeat-source.png
  <hero-id>-battle-preview-4x.png

public/assets/heroes/battle/
  <hero-id>.png                        # 게임이 읽는 최종 시트만 커밋
```

`references/generated/`는 `.gitignore`에 포함되어 있다. 고해상도 생성 원본을 런타임 경로로 복사하거나 Git에 강제로 추가하지 않는다. 대신 재현에 필요한 manifest, prompt, QA 기록을 작게 유지해 커밋한다. 검수된 `templates/humanoid-base-idle.png`와 4배 preview를 체형·카메라·발 위치의 공통 시각 기준으로 사용한다.

## 공통 인간형 규격

### 셀과 정렬

- 셀: 96×96
- 프레임 수: 클립마다 4
- 열: 4
- 발 기준선: `y=89`
- 발 기준 x: `48`
- 기본 목표 높이: 80px 이하
- 기본 목표 너비: 88px 이하
- 셀 외곽: 최소 1px 완전 투명
- 출력: 8-bit RGBA PNG
- 확대·축소: nearest-neighbor만 사용

무기나 망토를 포함한 모든 픽셀이 셀 경계를 벗어나지 않아야 한다. 큰 스킬 광원, 검기, 낙뢰, 화염 지대는 캐릭터 시트가 아니라 별도 effect sheet로 만든다.
defeat의 바닥에 누운 마지막 자세를 제외하면 무기·망토·효과 픽셀이 부츠 아래로 내려오지 않게 생성한다. packer는 가장 낮은 불투명 픽셀을 기준선에 맞추므로 이 규칙이 실제 발 위치의 안정성을 보장한다.

### 행과 재생 규칙

| 행 | 클립 | 기본 FPS | 반복 | 전투 연결 |
| ---: | --- | ---: | --- | --- |
| 0 | `idle` | 6 | 무한 | 대기 |
| 1 | `move` | 8 | 무한 | 이동·전선 이동 |
| 2 | `attack` | 10 | 1회 | 기본 공격 |
| 3 | `cast` | 8 | 1회 | 장수 스킬·보스 시전 |
| 4 | `hit` | 7 | 1회 | 일반 피해·치명타·기절 반응 |
| 5 | `defeat` | 6 | 1회 후 마지막 프레임 | 격파 |

완성 마스터는 384×576이다. 행 순서는 API 계약이므로 장수마다 바꾸지 않는다.

기존 384×96 파일은 `idle-only`로 계속 유효하다. 기본 `sheetMode: "auto"`에서는 idle 원본만 있으면 384×96을 만들고, 다른 클립 원본이 하나라도 준비되면 384×576을 만든다. 아직 생성하지 않은 전투 행은 idle 행으로 채워 기존 전투를 깨뜨리지 않는다. 이 채움은 임시 호환일 뿐이며 QA 기록에는 실제 제작된 클립과 idle 대체 클립을 구분한다.

## 장수별 manifest

`npm run character:new`은 `tools/character-pipeline/characters/<hero-id>/` 아래에 `manifest.json`, `prompt.md`, `qa-report.json`을 함께 만든다. ID는 `src/data/heroes.ts`의 kebab-case ID와 같아야 한다.

```json
{
  "version": 1,
  "id": "zhang-fei",
  "displayName": "장비",
  "sheetMode": "auto",
  "clips": {
    "idle": { "row": 0, "source": "references/generated/zhang-fei-idle-source.png" },
    "move": { "row": 1, "source": "references/generated/zhang-fei-move-source.png" },
    "attack": { "row": 2, "source": "references/generated/zhang-fei-attack-source.png" },
    "cast": { "row": 3, "source": "references/generated/zhang-fei-cast-source.png" },
    "hit": { "row": 4, "source": "references/generated/zhang-fei-hit-source.png" },
    "defeat": { "row": 5, "source": "references/generated/zhang-fei-defeat-source.png" }
  },
  "output": "public/assets/heroes/battle/zhang-fei.png",
  "preview": "references/generated/zhang-fei-battle-preview-4x.png"
}
```

일반 인간형은 기본 수치를 유지한다. 무기나 망토 때문에 실제로 맞지 않는 경우에만 `targetWidth`, `targetHeight`, coverage 허용 범위를 장수 설정에서 조정하고 QA에 이유를 기록한다. `frameCount`, 96×96 셀, baseline 89, 행 순서는 렌더러 계약을 함께 바꾸지 않는 한 수정하지 않는다.

## 표준 명령

`package.json`에 대응 스크립트가 등록된 상태의 표준 흐름은 다음과 같다.

```powershell
npm run character:new -- zhang-fei --name "장비"
npm run character:pack -- zhang-fei
npm run character:validate -- zhang-fei
npm run test:character
```

- `character:new`: 장수 설정 JSON을 만든다. 기존 파일은 기본적으로 덮어쓰지 않는다.
- `character:pack`: 존재하는 각 clip 원본을 분리·크로마 제거·정규화하고 최종 PNG와 4배 preview를 만든다.
- `character:validate`: 지정 장수 또는 PNG를 검사한다. 인자 없이 실행하면 배포된 전투 PNG와 공통 템플릿을 검사한다. `--json`은 기계 판독 결과를 출력한다.
- `test:character`: CLI의 크로마 감지, 프레임 분리, 정렬, master/idle 호환 동작을 검증하는 전용 테스트다. 실제 등록 여부와 정확한 범위는 현재 `package.json`을 기준으로 한다.

패키지 스크립트를 디버깅할 때만 동일 CLI를 직접 호출한다.

```powershell
node .\tools\character-pipeline\cli.mjs help
node .\tools\character-pipeline\cli.mjs validate
```

## 고정 이미지 생성 프롬프트

장수별 `characters/<hero-id>/prompt.md`는 아래 고정 블록을 그대로 유지하고 `{...}` 부분만 장수와 클립에 맞게 채운다. 한 장수의 모든 클립에서 정체성 블록을 동일하게 재사용한다.

```text
한손삼국지 전투용 현대적 16비트 고해상도 픽셀 아트.
360×640 세로 전장 안에서 읽히는 정면 또는 약한 3/4 정면 전신 인간형 캐릭터.
날카로운 정수 픽셀, 또렷한 실루엣, 제한된 명암 단계, 흐릿한 회화 질감 금지.

인물: {장수명과 인상}
고정 특징: {얼굴, 수염, 머리장식, 체형}
고정 복장: {갑옷과 의복}
고정 무기: {무기, 잡는 손, 길이}
고정 팔레트: {주조색, 보조색, 금속색}
이번 클립: {idle|move|attack|cast|hit|defeat}의 시간 순서대로 서로 다른 정확히 4포즈.

네 전신 인물을 한 줄에 왼쪽부터 오른쪽으로 충분히 분리한다.
각 인물과 무기는 서로 겹치지 않고 프레임 밖으로 잘리지 않는다.
발 높이와 카메라 크기를 같게 유지한다.
배경은 완전 투명 또는 테두리까지 균일한 단색 크로마 배경만 사용한다.
텍스트, UI, 지면 그림자, 풍경, 추가 인물, 추가 팔·손·무기, 워터마크 금지.
```

각 포즈의 의미는 prompt에 구체적으로 적는다. 예를 들어 attack은 `준비 → 휘두름 → 타격 → 회수`, defeat는 `충격 → 무릎 → 쓰러짐 → 완전히 멈춘 마지막 자세`로 고정한다. 이미지 생성 결과가 이 순서를 지키지 않으면 packer로 억지 보정하지 말고 다시 생성한다.

## 제작과 QA 절차

1. `src/data/heroes.ts`에서 ID, 병종, 역할, 무기를 확인한다.
2. 공통 인간형 가이드로 manifest를 만든다.
3. prompt에 얼굴·수염·머리장식·복장·무기·주조색을 한 번 고정한다.
4. 우선 idle 4포즈를 생성해 `references/generated/`에 둔다.
5. `character:pack`과 `character:validate`를 실행한다.
6. 4배 preview에서 실루엣, 무기 손잡이, 프레임 순서, 발 떨림을 확인한다.
7. 최종 PNG가 준비된 장수만 `battle-sprite-registry.ts`의 `SHIPPED_BATTLE_SPRITE_HERO_IDS`에 등록하고, 에셋이 없는 장수는 네트워크 요청 없이 `Graphics` 폴백에 남긴다.
8. 실제 360×640 Phaser 전투에서 크기, 체력바 겹침, 이동과 공격 전환, reduced motion, 도형 폴백을 확인한다.
9. 같은 정체성 블록으로 나머지 clip을 순차 제작하고 매번 pack·validate한다.
10. pack 또는 manifest 대상 validate가 갱신하는 `characters/<hero-id>/qa-report.json`을 확인하고 `manualReview`에 4배 preview·실전 화면 판정과 메모를 기록한다. 같은 SHA-256 에셋의 자동 재검사는 이 필드를 보존하고, PNG가 바뀌면 다시 `pending`으로 돌린다.
11. 관련 lint, typecheck, unit test, production build, 전투 E2E를 실행한다.

자동 QA 최소 항목:

- PNG signature, 8-bit RGBA, 384px 너비
- 96px 또는 576px 높이와 96px 행 정렬
- 모든 제작 프레임이 비어 있지 않음
- 프레임 coverage 기본 0.12~0.55
- baseline 89
- 셀 경계 접촉 픽셀 0
- 완전 투명 픽셀의 잔여 RGB 0
- 마젠타 fringe 0
- manifest의 `output` 경로에 실제 검수 PNG가 존재함
- 최종 PNG의 SHA-256을 기록해 QA 보고서와 에셋 버전을 연결
- 미제작 행이 무엇으로 대체되었는지 기록

수동 QA 최소 항목:

- 네 포즈에서 동일 인물로 보임
- 무기 종류와 잡는 손이 바뀌지 않음
- 공격·시전·쓰러짐 순서가 자연스러움
- 발과 몸통 중심이 프레임 사이에서 불필요하게 튀지 않음
- 0.75배 Phaser 표시에서도 얼굴·무기·주조색이 구분됨
- 장수와 병사가 겹쳐도 실루엣이 읽힘

## 저장·엔진·표시 계층 분리

`GameSave`에는 영웅 ID와 성장 상태만 저장한다. 시트 높이, clip 행, texture key, FPS, 생성 모델 정보는 저장하지 않는다. 에셋이 교체되어도 save migration이 발생하지 않아야 한다.

전투 엔진은 이동·공격·피해·스킬·격파 이벤트를 계산한다. `battle-view-mapper`가 이를 표시 상태로 바꾸고 Phaser가 적절한 clip을 선택한다. 애니메이션이 끝났다는 이유로 피해를 가하거나 승패를 바꾸면 안 된다. 일반 피해와 치명타는 표시 계층에서 transient hit를 시작할 수 있지만 엔진 결과는 이미 확정된 상태다.

일반 병사는 독립 저장·전투 객체로 늘리지 않는다. Squad의 병종, 진영, 행동, 체력 비율로 병사 visual key와 표시 수를 결정한다.

## 다음 제작 순서

장비 화면 연출과 장착 피드백보다 다음 실제 전투 에셋을 먼저 끝낸다.

1. 장비(`zhang-fei`): 공통 인간형 템플릿 검증과 첫 신규 idle
2. 관우·유비: 기존 idle을 유지하면서 move/attack/cast/hit/defeat 완성
3. 장각: 보스 실루엣과 cast·hit·defeat 우선
4. 병사: 보병·창병·기병·궁병 공통 세트와 황건 색상 변형
5. 이후 조운·제갈량 등 추가 장수, 전투 효과, 장비 화면 연출

장비를 첫 대상으로 삼으면 신규 장수 scaffold부터 Phaser 폴백까지 전 과정을 검증할 수 있다. 관우·유비는 이미 배포된 idle 호환성을 검증하는 회귀 기준이고, 장각은 보스 크기·시전 우선순위를 검증한다.
