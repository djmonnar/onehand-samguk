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
