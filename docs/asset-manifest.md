# 에셋 매니페스트

## 참고 자료(런타임 미사용)

| 파일 | 참고 항목 | 런타임 사용 |
| --- | --- | --- |
| `references/01_main_reference.png` | 세로형 메인 정보 밀도, 남색·금색 패널, 붉은 전투 CTA | 사용하지 않음 |
| `references/02_battle_reference.png` | 세 전선 구도, 전장 상·하 배치, 스킬·속도 컨트롤 위치 | 사용하지 않음 |
| `references/03_shop_reference.png` | 상품 카드 그리드와 따뜻한 시장 톤 | 사용하지 않음 |
| `references/04_tavern_reference.png` | 등불·목재 톤과 등용 카드 연출 | 사용하지 않음 |

참고 이미지는 통째로 복사하거나 잘라서 UI로 쓰지 않는다.

## 현재 런타임 에셋

| 파일 | 규격 | 사용처 | 폴백 |
| --- | --- | --- | --- |
| `public/assets/heroes/battle/guan-yu.png` | 384×96 RGBA, 96×96 4프레임 | 메인 대표 장수, Phaser 관우 idle | 모션 감소 시 첫 프레임, 전투는 Phaser `Graphics` |
| `public/assets/heroes/battle/liu-bei.png` | 384×96 RGBA, 96×96 4프레임 | Phaser 유비 idle | Phaser `Graphics` |

- 두 시트는 공통 발 위치 기준과 투명 셀 경계에 맞춰 `NEAREST` 방식으로 정규화한 픽셀 에셋이다.
- `prefers-reduced-motion`에서는 첫 프레임에 고정한다.
- Phaser는 현재 편성에 포함된 지원 장수의 시트만 미리 읽으며, 영웅 데이터의 `battleSpriteAsset`와 배포 `basePath`를 사용한다.
- 생성 작업용 콘셉트·고해상도 원본은 로컬 `references/generated/`에 보관할 수 있지만 Git과 런타임에서는 제외한다.

## 공통 캐릭터 시트 계약

- 프레임 셀: 96×96, 클립당 4프레임, 발 기준선 `y=89`, 기준 x `48`
- 마스터 행: `idle`, `move`, `attack`, `cast`, `hit`, `defeat`
- idle 전용 호환 시트: 384×96
- 완성 마스터 시트: 384×576 RGBA
- `sheetMode: "auto"`는 idle 원본만 있으면 호환 시트를 만들고, 두 개 이상의 클립 원본이 있으면 6행 시트를 만든다.
- 6행 시트에서 아직 제작하지 않은 행은 idle strip로 채우며 장수별 `qa-report.json`의 `idleFilledClips`에 기록한다.
- 셀 외곽 픽셀, 완전 투명 픽셀의 잔여 RGB, 마젠타 fringe, 빈 프레임, coverage, baseline을 CLI로 검증한다.

장수별 제작 기록은 다음 위치에 둔다.

| 장수 | manifest·prompt·QA | 현재 런타임 상태 |
| --- | --- | --- |
| 기본 인간형 | `tools/character-pipeline/characters/humanoid-base/` | 384×96 idle 기준 PNG와 4배 preview 검수 완료 |
| 관우 | `tools/character-pipeline/characters/guan-yu/` | 384×96 idle 전용 |
| 유비 | `tools/character-pipeline/characters/liu-bei/` | 384×96 idle 전용 |
| 장비 | `tools/character-pipeline/characters/zhang-fei/` | manifest·정체성 prompt 준비, 생성 원본 대기 |

`qa-report.json`의 최상위 `status`는 자동 검사, `manualReview.status`는 4배 preview와 실제 전투의 눈 검사를 뜻한다. 둘 중 하나가 `pending`이면 최종 검수 완료가 아니다. manifest를 대상으로 `npm run character:validate -- <id>`를 실행하면 실제 PNG 분석값과 SHA-256을 갱신한다. 같은 해시의 재검사는 수동 기록을 보존하고 PNG가 달라지면 수동 판정을 다시 `pending`으로 돌린다. 전체 제작 절차와 고정 프롬프트는 `docs/character-production-pipeline.md`를 따른다.

## 1~7단계 MVP 및 잔여 임시 렌더링

- 메인 배경과 프레임: 실제 CSS 그라디언트·도형·테두리로 구성
- 장수 초상: 이름의 한자/색상/픽셀 도형으로 만든 교체 가능한 React 플레이스홀더
- 관우·유비를 제외한 전투 장수와 모든 병사: Phaser `Graphics`, `Rectangle`, `Text` 오브젝트로 렌더링
- 전투 이펙트: Phaser 원·선·알파 트윈과 실제 피해 팝업 텍스트
- 선술집·등용 결과: React/CSS 등불, 문양, 등급별 프레임과 카드 공개 효과
- 상점: React/CSS 상인, 목재 배경, 상품별 한자 아이콘과 상태 배지
- 장수·무구 관리: 실제 데이터 카드와 CSS 한자 초상·장비 아이콘
- 아이콘: 실제 텍스트 및 유니코드 기호를 접근성 레이블과 함께 사용
- 앱 아이콘: `src/app/icon.svg`의 자체 제작 남색·금색·옥색 벡터 문양

## 후속 교체 슬롯

데이터의 `portraitAsset`, `battleSpriteAsset`, `iconAsset`, `bannerAsset` 경로는 정식 픽셀 PNG/WebP와 스프라이트 시트로 교체할 수 있도록 분리한다. 현재는 관우·유비의 `battleSpriteAsset`만 실제 파일로 제공하며, 아직 제작하지 않은 경로는 네트워크로 요청하지 않고 도형 플레이스홀더로 대체한다.

전투 에셋 제작 순서는 장비(`zhang-fei`) idle → 관우·유비의 나머지 5개 클립 → 장각 보스 → 보병·창병·기병·궁병 병사다. 장비 화면용 연출과 장착 피드백은 이 전투 기반 뒤에 진행한다.
