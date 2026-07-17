# 한손삼국지 저장소 작업 규칙

이 파일은 저장소 전체에 적용한다. 더 하위 경로에 별도 `AGENTS.md`가 생기면 해당 범위에서는 더 가까운 파일의 규칙을 함께 따른다.

## 기본 원칙

- 작업 전 `CODEX_MASTER_PROMPT.md`, `docs/implementation-plan.md`, 관련 구현과 테스트를 먼저 읽는다.
- 기존 플레이 흐름, 저장 데이터, 전투 계산을 함부로 삭제하거나 전면 교체하지 않는다.
- 참고 이미지는 디자인 참고용이다. 화면 전체 배경이나 투명 클릭맵으로 사용하지 않는다.
- React UI는 실제 컴포넌트로, 전투는 실제 Phaser 오브젝트와 순수 전투 엔진으로 구현한다.
- 생성 원본은 `references/generated/`에 두며 Git과 런타임에서 제외한다. 검수된 최종 에셋만 `public/assets/`에 넣는다.
- 텍스트 파일은 UTF-8로 유지하고 Windows 경로는 PowerShell의 `-LiteralPath`와 따옴표를 우선 사용한다.

## 캐릭터 에셋

- 캐릭터를 새로 만들거나 교체할 때는 반드시 `docs/character-production-pipeline.md`와 `tools/character-pipeline/README.md`를 따른다.
- 인간형 전투 셀은 96×96, 한 클립은 4프레임, 발 기준선은 `y=89`, 기준 x는 `48`이다.
- 마스터 시트 행 순서는 `idle → move → attack → cast → hit → defeat`로 고정한다. 완성본은 4열×6행인 384×576 RGBA PNG다.
- 기존 384×96 idle 전용 시트는 호환 상태로 유지한다. 미완성 클립은 렌더러의 idle 또는 Phaser `Graphics` 폴백을 깨뜨리지 않는다.
- 장수별 설정 JSON은 manifest 역할을 하며, 고정 프롬프트와 QA 기록을 함께 남긴다. 프레임 수·행 순서·기준선을 장수마다 임의 변경하지 않는다.
- 이미지 생성 시 동일 인물의 얼굴, 수염, 머리장식, 복장, 무기, 주조색을 모든 클립에서 고정한다. 큰 검기·번개·화염은 캐릭터 셀에 억지로 넣지 않고 별도 효과 에셋으로 분리한다.
- 최종 PNG가 실제로 존재하고 validate를 통과한 장수만 `SHIPPED_BATTLE_SPRITE_HERO_IDS`에 등록한다. 미완성 경로를 미리 등록해 404를 만들지 않는다.

## 계층 분리

- `GameSave`에는 `heroId`, 성장 수치, 장착 UID처럼 게임 상태만 저장한다. PNG 경로, texture key, 클립명, FPS를 저장하지 않는다.
- 전투 엔진은 피해·이동·스킬·승패의 유일한 권위다. 애니메이션 완료 콜백으로 피해나 보상을 결정하지 않는다.
- `battle-view-mapper`와 `game/battle/presentation`을 엔진 상태와 Phaser 표시 사이의 경계로 유지한다.
- `basic_attack`, `damage_resolved`, `skill_cast`, `squad_defeated` 같은 엔진 이벤트는 표시 연출을 시작할 수 있지만 계산 결과를 바꾸면 안 된다.
- 병사는 독립 전투 유닛으로 저장하거나 계산하지 않고 Squad 상태와 체력 비율을 따라 표시한다.

## 검증

- 캐릭터 변경 시 먼저 `package.json`의 현재 `character:*` 스크립트를 확인한다. 표준 명령은 `character:new`, `character:pack`, `character:validate`, `test:character`다.
- 에셋 검증 뒤 `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`를 실행한다. 전투 표시가 바뀌면 관련 Playwright 흐름도 확인한다.
- 자동 검증 통과만으로 완료하지 않는다. 4배 preview와 실제 360×640 전투에서 실루엣, 발 떨림, 잘린 무기, 프레임 순서, 폴백을 눈으로 확인한다.
- 눈 검수 결과는 장수의 `qa-report.json` 안 `manualReview`에 기록한다. 최상위 자동 `status`와 수동 `manualReview.status`가 모두 통과해야 완성 에셋으로 본다.

## 제작 우선순위

장비 화면 연출이나 장착 피드백보다 실제 전투 캐릭터 기반을 먼저 완성한다.

1. 장비 idle 및 기본 전투 외형
2. 관우·유비의 move/attack/cast/hit/defeat
3. 장각 보스
4. 병종별 병사
5. 이후 장수·전투 효과·장비 화면 연출
