"use client";

import { useMemo, useState } from "react";
import { TopResourceBar } from "@/components/top-resource-bar";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import {
  getEquipmentById,
  getHeroById,
  getSkillById,
} from "@/data";
import {
  HERO_EXP_BOOK_ITEM_ID,
  MAX_ACTIVE_SKILL_LEVEL,
  MAX_HERO_STARS,
  getActiveSkillPowerMultiplier,
  getHeroLevelCap,
} from "@/data/progression";
import { calculateHeroPower } from "@/features/formation/formation-utils";
import { calculateOwnedHeroBattleStats } from "@/services/combat-stats-service";
import {
  previewActiveSkillUpgrade,
  previewHeroLevelUp,
  previewHeroPromotion,
} from "@/services/progression-service";
import { useGameStore } from "@/stores/game-store";
import type {
  EquipmentSlot,
  Faction,
  HeroDefinition,
  HeroRole,
  OwnedHero,
  Rarity,
  TroopType,
} from "@/types";

type FilterValue<T extends string> = "all" | T;
type HeroSort = "rarity" | "level" | "power" | "obtained";
type LevelTarget = "plus-one" | "plus-five" | "cap";

const FACTION_LABELS: Readonly<Record<Faction, string>> = {
  shu: "촉",
  wei: "위",
  wu: "오",
  qun: "군웅",
};

const ROLE_LABELS: Readonly<Record<HeroRole, string>> = {
  tank: "수호",
  warrior: "맹장",
  assassin: "돌격",
  strategist: "책사",
  support: "지원",
};

const TROOP_LABELS: Readonly<Record<TroopType, string>> = {
  infantry: "보병",
  spear: "창병",
  cavalry: "기병",
  archer: "궁병",
};

const RARITY_LABELS: Readonly<Record<Rarity, string>> = {
  common: "일반",
  advanced: "고급",
  rare: "희귀",
  epic: "영웅",
  legendary: "전설",
};

const RARITY_ORDER: Readonly<Record<Rarity, number>> = {
  common: 0,
  advanced: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

const SLOT_LABELS: Readonly<Record<EquipmentSlot, string>> = {
  weapon: "무기",
  armor: "방어구",
  treasure: "보물",
};

const SLOT_UID_FIELD = {
  weapon: "weaponUid",
  armor: "armorUid",
  treasure: "treasureUid",
} as const satisfies Readonly<Record<EquipmentSlot, keyof OwnedHero["equipped"]>>;

const PASSIVE_LABELS: Readonly<Record<string, string>> = {
  "lowest-ally-healing-up": "구휼",
  "honor-bound-charge": "의기충천",
  "unyielding-vanguard": "불굴의 선봉",
  "silver-lance-momentum": "은창의 기세",
  "calculated-ignition": "계산된 점화",
  "yellow-turban-fanaticism": "황건의 광신",
};

const EQUIPMENT_SLOTS = ["weapon", "armor", "treasure"] as const satisfies readonly EquipmentSlot[];

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 }).format(value);
}

function HeroSigil({ hero }: { hero: HeroDefinition }) {
  return (
    <span
      className={`hero-sigil hero-sigil-${hero.id} rarity-${hero.rarity}`}
      aria-hidden="true"
    >
      <i />
      <b>{hero.name.slice(0, 1)}</b>
    </span>
  );
}

export function HeroesScreen() {
  const save = useGameStore((state) => state.save);
  const levelUpHero = useGameStore((state) => state.levelUpHero);
  const promoteHero = useGameStore((state) => state.promoteHero);
  const upgradeHeroSkill = useGameStore((state) => state.upgradeHeroSkill);
  const setScreen = useGameStore((state) => state.setScreen);

  const ownedHeroIds = Object.keys(save.heroes).filter(
    (heroId) => getHeroById(heroId) !== undefined,
  );
  const [selectedHeroId, setSelectedHeroId] = useState(ownedHeroIds[0] ?? "");
  const [factionFilter, setFactionFilter] = useState<FilterValue<Faction>>("all");
  const [roleFilter, setRoleFilter] = useState<FilterValue<HeroRole>>("all");
  const [troopFilter, setTroopFilter] = useState<FilterValue<TroopType>>("all");
  const [rarityFilter, setRarityFilter] = useState<FilterValue<Rarity>>("all");
  const [sortBy, setSortBy] = useState<HeroSort>("rarity");
  const [levelTarget, setLevelTarget] = useState<LevelTarget>("plus-one");
  const [feedback, setFeedback] = useState("장수를 선택해 성장 상태를 확인하세요.");

  const visibleHeroes = useMemo(() => {
    const heroes = ownedHeroIds.flatMap((heroId) => {
      const definition = getHeroById(heroId);
      const owned = save.heroes[heroId];
      return definition === undefined || owned === undefined
        ? []
        : [{ definition, owned }];
    }).filter(({ definition }) => (
      (factionFilter === "all" || definition.faction === factionFilter)
      && (roleFilter === "all" || definition.role === roleFilter)
      && (troopFilter === "all" || definition.troopType === troopFilter)
      && (rarityFilter === "all" || definition.rarity === rarityFilter)
    ));

    return [...heroes].sort((left, right) => {
      if (sortBy === "level") return right.owned.level - left.owned.level;
      if (sortBy === "power") {
        return calculateHeroPower(right.definition.id, save)
          - calculateHeroPower(left.definition.id, save);
      }
      if (sortBy === "obtained") {
        return right.owned.obtainedAt.localeCompare(left.owned.obtainedAt);
      }
      return RARITY_ORDER[right.definition.rarity]
        - RARITY_ORDER[left.definition.rarity]
        || right.owned.stars - left.owned.stars
        || right.owned.level - left.owned.level;
    });
  }, [
    factionFilter,
    ownedHeroIds,
    rarityFilter,
    roleFilter,
    save,
    sortBy,
    troopFilter,
  ]);

  const selectedDefinition = getHeroById(selectedHeroId);
  const selectedOwned = save.heroes[selectedHeroId];
  const levelCap = selectedOwned === undefined ? 0 : getHeroLevelCap(selectedOwned.stars);
  const targetLevel = selectedOwned === undefined
    ? 0
    : levelTarget === "cap"
      ? levelCap
      : Math.min(
          levelCap,
          selectedOwned.level + (levelTarget === "plus-five" ? 5 : 1),
        );
  const levelPreview = selectedOwned !== undefined && targetLevel > selectedOwned.level
    ? previewHeroLevelUp(save, selectedHeroId, targetLevel)
    : undefined;
  const promotionPreview = selectedOwned === undefined
    ? undefined
    : previewHeroPromotion(save, selectedHeroId);
  const skillPreview = selectedOwned === undefined
    ? undefined
    : previewActiveSkillUpgrade(save, selectedHeroId);
  const displayedStats = selectedOwned === undefined
    ? undefined
    : calculateOwnedHeroBattleStats(save, selectedHeroId);
  const activeSkill = selectedDefinition === undefined
    ? undefined
    : getSkillById(selectedDefinition.activeSkillId);

  const handleLevelUp = () => {
    if (selectedOwned === undefined || levelPreview === undefined || !levelPreview.ok) {
      setFeedback("현재 성급의 레벨 상한에 도달했습니다. 먼저 성급을 올려 주세요.");
      return;
    }
    if (!levelUpHero(selectedHeroId, targetLevel)) {
      const { preview } = levelPreview;
      const missing = [
        preview.missingExpBooks > 0 ? `경험서 ${preview.missingExpBooks}개` : "",
        preview.missingGold > 0 ? `금화 ${formatNumber(preview.missingGold)}` : "",
      ].filter(Boolean).join(", ");
      setFeedback(`${missing || "재료"}이(가) 부족해 레벨업하지 못했습니다.`);
      return;
    }
    setFeedback(
      `${selectedDefinition?.name ?? "장수"} Lv.${levelPreview.preview.levelAfter} 달성 · 경험서 ${levelPreview.preview.expBooksCost}개, 금화 ${formatNumber(levelPreview.preview.goldCost)} 사용`,
    );
  };

  const handlePromotion = () => {
    if (selectedOwned === undefined || promotionPreview === undefined || !promotionPreview.ok) {
      setFeedback("이미 최고 성급에 도달했습니다.");
      return;
    }
    if (!promoteHero(selectedHeroId)) {
      setFeedback(`조각 ${promotionPreview.preview.missingShards}개가 부족해 성급을 올리지 못했습니다.`);
      return;
    }
    setFeedback(
      `${selectedDefinition?.name ?? "장수"} ${promotionPreview.preview.starsAfter}성 달성 · 레벨 상한 ${promotionPreview.preview.levelCapAfter}`,
    );
  };

  const handleSkillUpgrade = () => {
    if (selectedOwned === undefined || skillPreview === undefined || !skillPreview.ok) {
      setFeedback("액티브 스킬이 최고 레벨입니다.");
      return;
    }
    if (!upgradeHeroSkill(selectedHeroId)) {
      const missing = [
        skillPreview.preview.missingSouls > 0
          ? `혼백 ${skillPreview.preview.missingSouls}`
          : "",
        skillPreview.preview.missingGold > 0
          ? `금화 ${formatNumber(skillPreview.preview.missingGold)}`
          : "",
      ].filter(Boolean).join(", ");
      setFeedback(`${missing || "재료"}이(가) 부족해 스킬을 강화하지 못했습니다.`);
      return;
    }
    setFeedback(`${activeSkill?.name ?? "액티브 스킬"} Lv.${skillPreview.preview.levelAfter} 달성`);
  };

  return (
    <main className="heroes-screen" aria-labelledby="heroes-title">
      <TopResourceBar
        compact
        onAction={(action) => {
          if (action === "gold") setFeedback("금화는 레벨업과 스킬 강화에 사용합니다.");
          else if (action === "jade") setFeedback("옥패는 선술집 등용에 사용합니다.");
          else setFeedback("장수 성장 재료는 전투와 상점에서 획득할 수 있습니다.");
        }}
      />

      <header className="heroes-header">
        <button
          type="button"
          className="screen-back-button"
          onClick={() => setScreen("home")}
          aria-label="메인 화면으로 돌아가기"
        >
          ‹
        </button>
        <div>
          <span>휘하 전력</span>
          <h1 id="heroes-title">장수 관리</h1>
        </div>
        <span className="heroes-count">{ownedHeroIds.length}명</span>
      </header>

      <section className="hero-filter-panel" aria-label="장수 필터와 정렬">
        <label>
          <span>세력</span>
          <select
            aria-label="세력 필터"
            value={factionFilter}
            onChange={(event) => setFactionFilter(event.target.value as FilterValue<Faction>)}
          >
            <option value="all">전체</option>
            {Object.entries(FACTION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>역할</span>
          <select
            aria-label="역할 필터"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as FilterValue<HeroRole>)}
          >
            <option value="all">전체</option>
            {Object.entries(ROLE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>병종</span>
          <select
            aria-label="병종 필터"
            value={troopFilter}
            onChange={(event) => setTroopFilter(event.target.value as FilterValue<TroopType>)}
          >
            <option value="all">전체</option>
            {Object.entries(TROOP_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>등급</span>
          <select
            aria-label="등급 필터"
            value={rarityFilter}
            onChange={(event) => setRarityFilter(event.target.value as FilterValue<Rarity>)}
          >
            <option value="all">전체</option>
            {Object.entries(RARITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="hero-sort-control">
          <span>정렬</span>
          <select
            aria-label="장수 정렬"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as HeroSort)}
          >
            <option value="rarity">등급순</option>
            <option value="level">레벨순</option>
            <option value="power">전투력순</option>
            <option value="obtained">획득순</option>
          </select>
        </label>
      </section>

      <section className="hero-collection" aria-labelledby="hero-collection-title">
        <header>
          <h2 id="hero-collection-title">보유 장수</h2>
          <span>{visibleHeroes.length}/{ownedHeroIds.length}</span>
        </header>
        {visibleHeroes.length === 0 ? (
          <p className="hero-filter-empty">조건에 맞는 보유 장수가 없습니다.</p>
        ) : (
          <div className="hero-card-grid">
            {visibleHeroes.map(({ definition, owned }) => (
              <button
                type="button"
                key={definition.id}
                className={`hero-management-card rarity-${definition.rarity}${selectedHeroId === definition.id ? " is-selected" : ""}`}
                aria-pressed={selectedHeroId === definition.id}
                aria-label={`${definition.name} 상세 보기`}
                onClick={() => {
                  setSelectedHeroId(definition.id);
                  setFeedback(`${definition.name}의 성장 정보를 불러왔습니다.`);
                }}
              >
                <span className="hero-card-rarity">{RARITY_LABELS[definition.rarity]}</span>
                <HeroSigil hero={definition} />
                <strong>{definition.name}</strong>
                <small>Lv.{owned.level} · {"★".repeat(owned.stars)}</small>
                <span>{FACTION_LABELS[definition.faction]} · {TROOP_LABELS[definition.troopType]}</span>
                <b>전투력 {formatNumber(calculateHeroPower(definition.id, save))}</b>
              </button>
            ))}
          </div>
        )}
      </section>

      {selectedDefinition !== undefined && selectedOwned !== undefined && displayedStats !== undefined && (
        <section className="hero-detail" aria-labelledby="hero-detail-title">
          <PixelFrame className={`hero-detail-summary rarity-${selectedDefinition.rarity}`}>
            <div className="hero-detail-identity">
              <HeroSigil hero={selectedDefinition} />
              <div>
                <span>{RARITY_LABELS[selectedDefinition.rarity]} · {FACTION_LABELS[selectedDefinition.faction]}</span>
                <h2 id="hero-detail-title">{selectedDefinition.name}</h2>
                <p>{ROLE_LABELS[selectedDefinition.role]} · {TROOP_LABELS[selectedDefinition.troopType]}</p>
              </div>
              <strong>{formatNumber(calculateHeroPower(selectedDefinition.id, save))}</strong>
            </div>

            <div className="hero-stars" aria-label={`${selectedOwned.stars}성`}>
              {Array.from({ length: MAX_HERO_STARS }, (_, index) => (
                <span key={index} className={index < selectedOwned.stars ? "is-filled" : ""}>★</span>
              ))}
            </div>

            <dl className="hero-stat-grid">
              <div><dt>병력</dt><dd>{formatNumber(displayedStats.maxHp)}</dd></div>
              <div><dt>공격</dt><dd>{formatNumber(displayedStats.attack)}</dd></div>
              <div><dt>방어</dt><dd>{formatNumber(displayedStats.defense)}</dd></div>
              <div><dt>치명</dt><dd>{(displayedStats.critRate * 100).toFixed(1)}%</dd></div>
              <div><dt>치명 피해</dt><dd>{(displayedStats.critDamage * 100).toFixed(0)}%</dd></div>
              <div><dt>책략 위력</dt><dd>{(displayedStats.skillPower * 100).toFixed(0)}%</dd></div>
            </dl>
          </PixelFrame>

          <PixelFrame className="hero-growth-panel">
            <header>
              <div>
                <span>장수 레벨</span>
                <strong>Lv.{selectedOwned.level} / {levelCap}</strong>
              </div>
              <small>경험서 {formatNumber(save.items[HERO_EXP_BOOK_ITEM_ID] ?? 0)}개</small>
            </header>
            <div className="level-target-tabs" role="group" aria-label="레벨업 목표">
              {([
                ["plus-one", "+1"],
                ["plus-five", "+5"],
                ["cap", "상한"],
              ] as const).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={levelTarget === value ? "is-active" : ""}
                  aria-pressed={levelTarget === value}
                  onClick={() => setLevelTarget(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {levelPreview?.ok ? (
              <div className="growth-preview" aria-label="레벨업 비용 미리보기">
                <span>Lv.{levelPreview.preview.levelBefore} → <b>Lv.{levelPreview.preview.levelAfter}</b></span>
                <span className={levelPreview.preview.missingExpBooks > 0 ? "is-missing" : ""}>
                  경험서 {levelPreview.preview.expBooksCost}
                </span>
                <span className={levelPreview.preview.missingGold > 0 ? "is-missing" : ""}>
                  금화 {formatNumber(levelPreview.preview.goldCost)}
                </span>
              </div>
            ) : (
              <p className="growth-limit-copy">현재 성급 레벨 상한입니다.</p>
            )}
            <PixelButton
              variant="primary"
              fullWidth
              onClick={handleLevelUp}
              disabled={targetLevel <= selectedOwned.level}
            >
              {targetLevel > selectedOwned.level ? `Lv.${targetLevel} 레벨업` : "레벨 상한 도달"}
            </PixelButton>
          </PixelFrame>

          <div className="hero-growth-columns">
            <PixelFrame className="hero-promotion-panel">
              <header>
                <span>성급 상승</span>
                <strong>{selectedOwned.stars}성 → {Math.min(MAX_HERO_STARS, selectedOwned.stars + 1)}성</strong>
              </header>
              {promotionPreview?.ok ? (
                <p>
                  조각 <b className={promotionPreview.preview.missingShards > 0 ? "is-missing" : ""}>
                    {selectedOwned.shards}/{promotionPreview.preview.shardsCost}
                  </b>
                  <small>레벨 상한 {promotionPreview.preview.levelCapBefore} → {promotionPreview.preview.levelCapAfter}</small>
                </p>
              ) : (
                <p>최고 성급에 도달했습니다.</p>
              )}
              <PixelButton
                variant="secondary"
                fullWidth
                onClick={handlePromotion}
                disabled={selectedOwned.stars >= MAX_HERO_STARS}
              >
                성급 상승
              </PixelButton>
            </PixelFrame>

            <PixelFrame className="hero-skill-panel">
              <header>
                <span>액티브 스킬</span>
                <strong>{activeSkill?.name ?? selectedDefinition.activeSkillId} Lv.{selectedOwned.activeSkillLevel}</strong>
              </header>
              <p>{activeSkill?.description ?? "전투 중 기력이 가득 차면 사용하는 고유 스킬입니다."}</p>
              {skillPreview?.ok ? (
                <div className="skill-upgrade-cost">
                  <span>위력 ×{skillPreview.preview.powerMultiplierBefore.toFixed(1)} → ×{skillPreview.preview.powerMultiplierAfter.toFixed(1)}</span>
                  <span className={skillPreview.preview.missingSouls > 0 ? "is-missing" : ""}>혼백 {skillPreview.preview.soulsCost}</span>
                  <span className={skillPreview.preview.missingGold > 0 ? "is-missing" : ""}>금화 {formatNumber(skillPreview.preview.goldCost)}</span>
                </div>
              ) : (
                <p>현재 위력 ×{getActiveSkillPowerMultiplier(selectedOwned.activeSkillLevel).toFixed(1)} · 최고 레벨</p>
              )}
              <PixelButton
                variant="secondary"
                fullWidth
                onClick={handleSkillUpgrade}
                disabled={selectedOwned.activeSkillLevel >= MAX_ACTIVE_SKILL_LEVEL}
              >
                스킬 강화
              </PixelButton>
            </PixelFrame>
          </div>

          <PixelFrame className="hero-equipment-panel">
            <header>
              <div>
                <span>장착 무구</span>
                <strong>3개 슬롯</strong>
              </div>
              <button type="button" onClick={() => setScreen("equipment")}>무구 관리 ›</button>
            </header>
            <div className="hero-equipment-slots">
              {EQUIPMENT_SLOTS.map((slot) => {
                const uid = selectedOwned.equipped[SLOT_UID_FIELD[slot]];
                const item = uid === undefined
                  ? undefined
                  : save.equipment.find((candidate) => candidate.uid === uid);
                const definition = item === undefined
                  ? undefined
                  : getEquipmentById(item.equipmentId);
                return (
                  <button
                    type="button"
                    key={slot}
                    className={`hero-equipment-slot${definition === undefined ? " is-empty" : ` rarity-${definition.rarity}`}`}
                    onClick={() => setScreen("equipment")}
                    aria-label={`${SLOT_LABELS[slot]} ${definition?.name ?? "미장착"}, 무구 관리 열기`}
                  >
                    <span>{SLOT_LABELS[slot]}</span>
                    <b>{definition?.name ?? "＋"}</b>
                    <small>{item === undefined ? "미장착" : `Lv.${item.level} · ${"★".repeat(item.stars)}`}</small>
                  </button>
                );
              })}
            </div>
          </PixelFrame>

          <PixelFrame className="hero-passive-panel">
            <header>
              <span>패시브</span>
              <strong>{selectedDefinition.passiveSkillIds.length}개</strong>
            </header>
            <ul>
              {selectedDefinition.passiveSkillIds.map((passiveId) => (
                <li key={passiveId}>
                  <b>{PASSIVE_LABELS[passiveId] ?? passiveId}</b>
                  <span>Lv.{selectedOwned.passiveSkillLevels[passiveId] ?? 1}</span>
                </li>
              ))}
            </ul>
          </PixelFrame>
        </section>
      )}

      <p className="heroes-feedback" role="status" aria-live="polite">{feedback}</p>

      <footer className="heroes-actions">
        <PixelButton variant="secondary" onClick={() => setScreen("home")}>메인</PixelButton>
        <PixelButton variant="primary" onClick={() => setScreen("formation")}>편성 바로가기</PixelButton>
      </footer>
    </main>
  );
}
