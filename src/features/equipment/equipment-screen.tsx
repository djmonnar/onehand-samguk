"use client";

import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { TopResourceBar } from "@/components/top-resource-bar";
import { PixelButton } from "@/components/ui/pixel-button";
import { PixelFrame } from "@/components/ui/pixel-frame";
import { getEquipmentById, getHeroById } from "@/data";
import {
  autoSelectFusionUids,
  isExclusiveEffectActive,
  previewEquipmentEnhancement,
  previewEquipmentFusion,
  previewEquipmentSale,
  resolveEquipmentStats,
  type EquipmentEnhancementPreview,
  type EquipmentFailureReason,
  type EquipmentFusionPreview,
  type EquipmentSalePreview,
} from "@/services/equipment-service";
import { useGameStore } from "@/stores/game-store";
import type {
  BattleStats,
  EquipmentDefinition,
  EquipmentSlot,
  GameSave,
  OwnedEquipment,
  Rarity,
} from "@/types";

const RARITIES = [
  "common",
  "advanced",
  "rare",
  "epic",
  "legendary",
] as const satisfies readonly Rarity[];

const RARITY_ORDER: Readonly<Record<Rarity, number>> = {
  common: 0,
  advanced: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

const RARITY_LABELS: Readonly<Record<Rarity, string>> = {
  common: "일반",
  advanced: "고급",
  rare: "희귀",
  epic: "영웅",
  legendary: "전설",
};

const SLOT_LABELS: Readonly<Record<EquipmentSlot, string>> = {
  weapon: "무기",
  armor: "방어구",
  treasure: "보물",
};

const STAT_LABELS: Readonly<Record<keyof BattleStats, string>> = {
  maxHp: "최대 체력",
  attack: "공격력",
  defense: "방어력",
  attackIntervalMs: "공격 간격",
  range: "사거리",
  moveSpeed: "이동 속도",
  critRate: "치명타 확률",
  critDamage: "치명타 피해",
  skillPower: "스킬 위력",
};

const FAILURE_MESSAGES: Readonly<Record<EquipmentFailureReason, string>> = {
  "equipment-not-found": "무구를 찾을 수 없습니다.",
  "equipment-definition-missing": "무구 기본 정보가 없습니다.",
  "hero-not-owned": "보유하지 않은 장수입니다.",
  "equipment-link-invalid": "장착 정보가 올바르지 않습니다.",
  "slot-empty": "해제할 무구가 없습니다.",
  "equipment-not-equipped": "장착 중인 무구가 아닙니다.",
  "invalid-equipment-state": "무구 성장 정보가 올바르지 않습니다.",
  "invalid-target-level": "강화 목표 레벨을 확인해 주세요.",
  "max-level": "이미 최대 레벨입니다.",
  "insufficient-gold": "금화가 부족합니다.",
  "insufficient-refine-stones": "정련석이 부족합니다.",
  "empty-selection": "선택된 무구가 없습니다.",
  "duplicate-uid": "같은 무구를 중복 선택할 수 없습니다.",
  "equipment-locked": "잠긴 무구는 재료로 사용할 수 없습니다.",
  "equipment-equipped": "장착 중인 무구는 재료로 사용할 수 없습니다.",
  "high-rarity-confirmation-required": "영웅 등급 이상 판매 확인이 필요합니다.",
  "unsafe-balance": "보유 재화 한도를 초과해 처리하지 못했습니다.",
  "fusion-requires-three": "동일한 무구 3개가 필요합니다.",
  "different-equipment": "같은 종류의 무구만 합성할 수 있습니다.",
  "different-stars": "같은 성급의 무구만 합성할 수 있습니다.",
  "max-stars": "이미 최대 성급입니다.",
  "fusion-confirmation-required": "합성 확인이 필요합니다.",
  "not-enough-fusion-materials": "같은 종류와 성급의 재료가 2개 더 필요합니다.",
};

type SlotFilter = "all" | EquipmentSlot;
type RarityFilter = "all" | Rarity;
type EquippedFilter = "all" | "equipped" | "unequipped";
type ExclusiveFilter = "all" | "exclusive" | "standard";
export type EquipmentSortKey = "rarity" | "stars" | "level" | "obtained";

export interface EquipmentFilterState {
  slot: SlotFilter;
  rarity: RarityFilter;
  equipped: EquippedFilter;
  exclusive: ExclusiveFilter;
}

export interface EquipmentListEntry {
  item: OwnedEquipment;
  definition: EquipmentDefinition;
}

type EquipmentModalState =
  | { kind: "equip" }
  | { kind: "sale"; preview: EquipmentSalePreview }
  | {
      kind: "fusion";
      uids: [string, string, string];
      preview: EquipmentFusionPreview;
    }
  | null;

interface EquipmentDialogProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  tone?: "default" | "danger";
}

function EquipmentDialog({
  title,
  description,
  onClose,
  children,
  tone = "default",
}: EquipmentDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop equipment-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <PixelFrame
        className={`equipment-modal equipment-modal-${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description === undefined ? undefined : descriptionId}
      >
        <header>
          <div>
            <span>무구 관리</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="창 닫기">
            ×
          </button>
        </header>
        {description !== undefined && <p id={descriptionId}>{description}</p>}
        {children}
      </PixelFrame>
    </div>
  );
}

function equipmentComparator(
  sortKey: EquipmentSortKey,
): (left: EquipmentListEntry, right: EquipmentListEntry) => number {
  const stableFallback = (
    left: EquipmentListEntry,
    right: EquipmentListEntry,
  ) => left.definition.name.localeCompare(right.definition.name, "ko-KR") ||
    left.item.uid.localeCompare(right.item.uid);

  return (left, right) => {
    if (sortKey === "rarity") {
      return RARITY_ORDER[right.definition.rarity] -
        RARITY_ORDER[left.definition.rarity] ||
        right.item.stars - left.item.stars ||
        right.item.level - left.item.level ||
        stableFallback(left, right);
    }
    if (sortKey === "stars") {
      return right.item.stars - left.item.stars ||
        RARITY_ORDER[right.definition.rarity] - RARITY_ORDER[left.definition.rarity] ||
        right.item.level - left.item.level ||
        stableFallback(left, right);
    }
    if (sortKey === "level") {
      return right.item.level - left.item.level ||
        RARITY_ORDER[right.definition.rarity] - RARITY_ORDER[left.definition.rarity] ||
        right.item.stars - left.item.stars ||
        stableFallback(left, right);
    }
    return right.item.obtainedAt.localeCompare(left.item.obtainedAt) ||
      stableFallback(left, right);
  };
}

export function filterAndSortEquipment(
  save: Readonly<GameSave>,
  filters: Readonly<EquipmentFilterState>,
  sortKey: EquipmentSortKey,
): EquipmentListEntry[] {
  return save.equipment
    .flatMap((item) => {
      const definition = getEquipmentById(item.equipmentId);
      return definition === undefined ? [] : [{ item, definition }];
    })
    .filter(({ item, definition }) =>
      (filters.slot === "all" || definition.slot === filters.slot) &&
      (filters.rarity === "all" || definition.rarity === filters.rarity) &&
      (filters.equipped === "all" ||
        (filters.equipped === "equipped") ===
          (item.equippedToHeroId !== undefined)) &&
      (filters.exclusive === "all" ||
        (filters.exclusive === "exclusive") ===
          (definition.exclusiveHeroId !== undefined)),
    )
    .sort(equipmentComparator(sortKey));
}

export function getBulkSaleCandidateUids(save: Readonly<GameSave>): string[] {
  return save.equipment.flatMap((item) => {
    const definition = getEquipmentById(item.equipmentId);
    if (
      definition === undefined ||
      (definition.rarity !== "common" && definition.rarity !== "advanced") ||
      item.locked ||
      item.equippedToHeroId !== undefined
    ) {
      return [];
    }
    return [item.uid];
  });
}

function formatStatValue(key: keyof BattleStats, value: number): string {
  if (key === "critRate" || key === "critDamage" || key === "skillPower") {
    return `+${Math.round(value * 1000) / 10}%`;
  }
  if (key === "attackIntervalMs") {
    return `${Math.round(value).toLocaleString("ko-KR")}ms`;
  }
  return `+${Math.round(value).toLocaleString("ko-KR")}`;
}

function EnhancementCost({
  preview,
}: {
  preview: EquipmentEnhancementPreview | undefined;
}) {
  if (preview === undefined) {
    return <small>MAX</small>;
  }
  return (
    <small>
      금화 {preview.goldCost.toLocaleString("ko-KR")}
      {preview.refineStonesCost > 0 && ` · 정련석 ${preview.refineStonesCost}`}
    </small>
  );
}

export function EquipmentScreen() {
  const save = useGameStore((state) => state.save);
  const setScreen = useGameStore((state) => state.setScreen);
  const equipItem = useGameStore((state) => state.equipItem);
  const unequipItem = useGameStore((state) => state.unequipItem);
  const enhanceItem = useGameStore((state) => state.enhanceItem);
  const setItemLocked = useGameStore((state) => state.setItemLocked);
  const sellItems = useGameStore((state) => state.sellItems);
  const fuseItems = useGameStore((state) => state.fuseItems);
  const [selectedUid, setSelectedUid] = useState<string | null>(
    save.equipment[0]?.uid ?? null,
  );
  const [filters, setFilters] = useState<EquipmentFilterState>({
    slot: "all",
    rarity: "all",
    equipped: "all",
    exclusive: "all",
  });
  const [sortKey, setSortKey] = useState<EquipmentSortKey>("rarity");
  const [feedback, setFeedback] = useState(
    "무구를 선택하면 장착, 강화, 판매와 합성을 진행할 수 있습니다.",
  );
  const [modal, setModal] = useState<EquipmentModalState>(null);

  const visibleEntries = useMemo(
    () => filterAndSortEquipment(save, filters, sortKey),
    [filters, save, sortKey],
  );
  const selectedEntry = visibleEntries.find(({ item }) => item.uid === selectedUid) ??
    visibleEntries[0];
  const selectedItem = selectedEntry?.item;
  const selectedDefinition = selectedEntry?.definition;
  const selectedOwner = selectedItem?.equippedToHeroId === undefined
    ? undefined
    : getHeroById(selectedItem.equippedToHeroId);
  const exclusiveOwner = selectedDefinition?.exclusiveHeroId === undefined
    ? undefined
    : getHeroById(selectedDefinition.exclusiveHeroId);
  const exclusiveActive = selectedDefinition !== undefined &&
    selectedItem?.equippedToHeroId !== undefined &&
    isExclusiveEffectActive(
      selectedDefinition,
      selectedItem.equippedToHeroId,
    );
  const resolvedStats = selectedDefinition === undefined || selectedItem === undefined
    ? {}
    : resolveEquipmentStats(selectedDefinition, selectedItem);
  const bulkSaleUids = useMemo(() => getBulkSaleCandidateUids(save), [save]);

  const enhancementPreview = (steps: number) => {
    if (selectedItem === undefined || selectedDefinition === undefined) {
      return undefined;
    }
    const targetLevel = Math.min(
      selectedDefinition.maxLevel,
      selectedItem.level + steps,
    );
    if (targetLevel <= selectedItem.level) {
      return undefined;
    }
    const result = previewEquipmentEnhancement(
      save,
      selectedItem.uid,
      targetLevel,
    );
    return result.ok ? result.preview : undefined;
  };

  const plusOnePreview = enhancementPreview(1);
  const plusFivePreview = enhancementPreview(5);

  const openSalePreview = (uids: readonly string[]) => {
    const result = previewEquipmentSale(save, uids);
    if (!result.ok) {
      setFeedback(FAILURE_MESSAGES[result.reason]);
      return;
    }
    setModal({ kind: "sale", preview: result.preview });
  };

  const openFusionPreview = () => {
    if (selectedItem === undefined) {
      setFeedback("합성할 무구를 먼저 선택하세요.");
      return;
    }
    const autoSelected = autoSelectFusionUids(save, selectedItem.uid);
    if (!autoSelected.ok) {
      setFeedback(FAILURE_MESSAGES[autoSelected.reason]);
      return;
    }
    const result = previewEquipmentFusion(save, autoSelected.preview);
    if (!result.ok) {
      setFeedback(FAILURE_MESSAGES[result.reason]);
      return;
    }
    setModal({
      kind: "fusion",
      uids: autoSelected.preview,
      preview: result.preview,
    });
  };

  const performEnhancement = (preview: EquipmentEnhancementPreview | undefined) => {
    if (preview === undefined) {
      setFeedback("이미 최대 레벨입니다.");
      return;
    }
    if (!preview.canAfford) {
      const shortages = [
        preview.missingGold > 0
          ? `금화 ${preview.missingGold.toLocaleString("ko-KR")}`
          : null,
        preview.missingRefineStones > 0
          ? `정련석 ${preview.missingRefineStones}`
          : null,
      ].filter((value): value is string => value !== null);
      setFeedback(`${shortages.join(", ")}이(가) 부족합니다.`);
      return;
    }
    if (enhanceItem(preview.uid, preview.levelAfter)) {
      setFeedback(
        `강화 성공: Lv.${preview.levelBefore} → Lv.${preview.levelAfter} · 저장 완료`,
      );
    } else {
      setFeedback("강화 중 보유 재화가 변경되었습니다. 다시 확인해 주세요.");
    }
  };

  const handleEquip = (heroId: string) => {
    if (selectedItem === undefined || selectedDefinition === undefined) {
      return;
    }
    const heroName = getHeroById(heroId)?.name ?? "장수";
    if (equipItem(heroId, selectedItem.uid)) {
      const exclusiveCopy = isExclusiveEffectActive(selectedDefinition, heroId)
        ? " 전용 효과가 활성화되었습니다."
        : "";
      setFeedback(
        `${heroName}에게 ${selectedDefinition.name}을(를) 장착했습니다.${exclusiveCopy}`,
      );
      setModal(null);
    } else {
      setFeedback("장착 정보가 변경되어 처리하지 못했습니다.");
    }
  };

  const handleUnequip = () => {
    if (selectedItem === undefined || selectedDefinition === undefined) {
      return;
    }
    if (unequipItem(selectedItem.uid)) {
      setFeedback(`${selectedDefinition.name} 장착을 해제했습니다. 저장 완료.`);
    } else {
      setFeedback("장착 해제 중 정보가 변경되었습니다.");
    }
  };

  const confirmSale = (preview: EquipmentSalePreview) => {
    if (sellItems(preview.uids, preview.requiresHighRarityConfirmation)) {
      setFeedback(
        `${preview.itemCount}개 판매 완료 · 금화 +${preview.gold.toLocaleString("ko-KR")} · 정련석 +${preview.refineStones}`,
      );
      setModal(null);
    } else {
      setFeedback("판매 대상이 변경되었습니다. 다시 선택해 주세요.");
      setModal(null);
    }
  };

  const confirmFusion = (
    uids: [string, string, string],
    preview: EquipmentFusionPreview,
  ) => {
    if (fuseItems(uids)) {
      setFeedback(
        `합성 성공: ${"★".repeat(preview.starsBefore)} → ${"★".repeat(preview.starsAfter)} · 재료 2개 소모`,
      );
      setModal(null);
    } else {
      setFeedback("합성 재료가 변경되었습니다. 다시 확인해 주세요.");
      setModal(null);
    }
  };

  const resourceFeedback = {
    gold: "금화는 무구 강화에 사용합니다.",
    jade: "옥패는 선술집과 상점에서 사용합니다.",
    stamina: "체력은 원정 출전에 사용합니다.",
    mail: "우편함은 준비 중입니다.",
    event: "이벤트 전장은 준비 중입니다.",
    attendance: "출석 보상은 준비 중입니다.",
    more: "추가 설정은 준비 중입니다.",
  } as const;

  return (
    <main className="equipment-screen" aria-labelledby="equipment-title">
      <TopResourceBar
        compact
        onAction={(action) => setFeedback(resourceFeedback[action])}
      />

      <header className="feature-header equipment-header">
        <button
          type="button"
          onClick={() => setScreen("home")}
          aria-label="메인 화면으로 돌아가기"
        >
          ‹
        </button>
        <div>
          <span>병기고</span>
          <h1 id="equipment-title">무구 관리</h1>
        </div>
        <b>{save.equipment.length}/200</b>
      </header>

      <section className="equipment-toolbar" aria-label="무구 필터와 정렬">
        <div className="equipment-filter-row">
          <label>
            <span>부위</span>
            <select
              aria-label="부위 필터"
              value={filters.slot}
              onChange={(event) => setFilters((current) => ({
                ...current,
                slot: event.target.value as SlotFilter,
              }))}
            >
              <option value="all">전체</option>
              <option value="weapon">무기</option>
              <option value="armor">방어구</option>
              <option value="treasure">보물</option>
            </select>
          </label>
          <label>
            <span>등급</span>
            <select
              aria-label="등급 필터"
              value={filters.rarity}
              onChange={(event) => setFilters((current) => ({
                ...current,
                rarity: event.target.value as RarityFilter,
              }))}
            >
              <option value="all">전체</option>
              {RARITIES.map((rarity) => (
                <option key={rarity} value={rarity}>{RARITY_LABELS[rarity]}</option>
              ))}
            </select>
          </label>
          <label>
            <span>상태</span>
            <select
              aria-label="장착 상태 필터"
              value={filters.equipped}
              onChange={(event) => setFilters((current) => ({
                ...current,
                equipped: event.target.value as EquippedFilter,
              }))}
            >
              <option value="all">전체</option>
              <option value="equipped">장착</option>
              <option value="unequipped">미장착</option>
            </select>
          </label>
          <label>
            <span>전용</span>
            <select
              aria-label="전용 무구 필터"
              value={filters.exclusive}
              onChange={(event) => setFilters((current) => ({
                ...current,
                exclusive: event.target.value as ExclusiveFilter,
              }))}
            >
              <option value="all">전체</option>
              <option value="exclusive">전용</option>
              <option value="standard">공용</option>
            </select>
          </label>
          <label>
            <span>정렬</span>
            <select
              aria-label="무구 정렬"
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as EquipmentSortKey)}
            >
              <option value="rarity">등급순</option>
              <option value="stars">성급순</option>
              <option value="level">레벨순</option>
              <option value="obtained">획득순</option>
            </select>
          </label>
        </div>
        <div className="equipment-bulk-row">
          <span>표시 {visibleEntries.length}개</span>
          <button
            type="button"
            disabled={bulkSaleUids.length === 0}
            onClick={() => openSalePreview(bulkSaleUids)}
          >
            저등급 일괄 판매 ({bulkSaleUids.length})
          </button>
        </div>
      </section>

      <section className="equipment-workspace">
        <div className="equipment-inventory" aria-label="보유 무구 목록">
          {visibleEntries.length === 0 ? (
            <p className="equipment-empty">조건에 맞는 무구가 없습니다.</p>
          ) : (
            <div className="equipment-grid">
              {visibleEntries.map(({ item, definition }) => {
                const owner = item.equippedToHeroId === undefined
                  ? undefined
                  : getHeroById(item.equippedToHeroId);
                return (
                  <button
                    type="button"
                    key={item.uid}
                    className={`equipment-grid-card rarity-${definition.rarity}${selectedItem?.uid === item.uid ? " equipment-grid-card-selected" : ""}`}
                    aria-pressed={selectedItem?.uid === item.uid}
                    onClick={() => setSelectedUid(item.uid)}
                  >
                    <span className="equipment-card-icon" aria-hidden="true">
                      {definition.name.slice(0, 1)}
                    </span>
                    <strong>{definition.name}</strong>
                    <small>Lv.{item.level} · {"★".repeat(item.stars)}</small>
                    <i>{SLOT_LABELS[definition.slot]}</i>
                    {item.locked && <b aria-label="잠김">▣</b>}
                    {owner !== undefined && <em>{owner.name}</em>}
                    {definition.exclusiveHeroId !== undefined && (
                      <span className="equipment-exclusive-mark" aria-label="전용 무구">專</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <PixelFrame className="equipment-detail">
          {selectedItem === undefined || selectedDefinition === undefined ? (
            <p className="equipment-empty">표시할 무구를 선택하세요.</p>
          ) : (
            <>
              <header>
                <span className={`equipment-detail-icon rarity-${selectedDefinition.rarity}`} aria-hidden="true">
                  {selectedDefinition.name.slice(0, 1)}
                </span>
                <div>
                  <small>{RARITY_LABELS[selectedDefinition.rarity]} · {SLOT_LABELS[selectedDefinition.slot]}</small>
                  <h2>{selectedDefinition.name}</h2>
                  <strong>Lv.{selectedItem.level}/{selectedDefinition.maxLevel} · {"★".repeat(selectedItem.stars)}</strong>
                </div>
                <span>{selectedItem.locked ? "잠김" : "사용 가능"}</span>
              </header>

              <div className="equipment-detail-status">
                <span>{selectedOwner === undefined ? "미장착" : `${selectedOwner.name} 장착 중`}</span>
                {exclusiveOwner !== undefined && (
                  <b className={exclusiveActive ? "exclusive-active" : "exclusive-inactive"}>
                    {exclusiveOwner.name} 전용 · {exclusiveActive ? "활성" : "비활성"}
                  </b>
                )}
              </div>

              <dl className="equipment-stats">
                {(Object.entries(resolvedStats) as [keyof BattleStats, number][]).map(
                  ([key, value]) => (
                    <div key={key}>
                      <dt>{STAT_LABELS[key]}</dt>
                      <dd>{formatStatValue(key, value)}</dd>
                    </div>
                  ),
                )}
              </dl>

              <div className="equipment-effects">
                <h3>고유 효과</h3>
                {selectedDefinition.effects.length === 0 ? (
                  <p>추가 효과 없음</p>
                ) : (
                  <ul>
                    {selectedDefinition.effects.map((effect) => (
                      <li key={effect.id}>{effect.description}</li>
                    ))}
                  </ul>
                )}
                {selectedDefinition.exclusiveEffects !== undefined && (
                  <div className={exclusiveActive ? "exclusive-effect-active" : "exclusive-effect-inactive"}>
                    <strong>전용 효과 {exclusiveActive ? "활성" : "비활성"}</strong>
                    {selectedDefinition.exclusiveEffects.map((effect) => (
                      <p key={effect.id}>{effect.description}</p>
                    ))}
                  </div>
                )}
              </div>

              <div className="equipment-primary-actions">
                <PixelButton
                  variant="secondary"
                  disabled={plusOnePreview === undefined}
                  onClick={() => performEnhancement(plusOnePreview)}
                >
                  <span>+1 강화</span>
                  <EnhancementCost preview={plusOnePreview} />
                </PixelButton>
                <PixelButton
                  variant="secondary"
                  disabled={plusFivePreview === undefined}
                  onClick={() => performEnhancement(plusFivePreview)}
                >
                  <span>+5 강화</span>
                  <EnhancementCost preview={plusFivePreview} />
                </PixelButton>
                <PixelButton
                  variant="ghost"
                  onClick={() => {
                    if (setItemLocked(selectedItem.uid, !selectedItem.locked)) {
                      setFeedback(selectedItem.locked ? "잠금을 해제했습니다." : "무구를 잠갔습니다.");
                    } else {
                      setFeedback("잠금 상태를 변경하지 못했습니다.");
                    }
                  }}
                >
                  {selectedItem.locked ? "잠금 해제" : "잠금"}
                </PixelButton>
                {selectedItem.equippedToHeroId === undefined ? (
                  <PixelButton variant="primary" onClick={() => setModal({ kind: "equip" })}>
                    장착
                  </PixelButton>
                ) : (
                  <PixelButton variant="primary" onClick={handleUnequip}>
                    장착 해제
                  </PixelButton>
                )}
              </div>

              <div className="equipment-secondary-actions">
                <button
                  type="button"
                  disabled={selectedItem.locked || selectedItem.equippedToHeroId !== undefined}
                  onClick={() => openSalePreview([selectedItem.uid])}
                >
                  판매 미리보기
                </button>
                <button
                  type="button"
                  disabled={selectedItem.locked || selectedItem.equippedToHeroId !== undefined}
                  onClick={openFusionPreview}
                >
                  3개 자동 합성
                </button>
              </div>
            </>
          )}
        </PixelFrame>
      </section>

      <p className="equipment-feedback" role="status" aria-live="polite">
        {feedback}
      </p>

      {modal?.kind === "equip" && selectedItem !== undefined && selectedDefinition !== undefined && (
        <EquipmentDialog
          title={`${selectedDefinition.name} 장착`}
          description={`${SLOT_LABELS[selectedDefinition.slot]} 슬롯에 장착할 장수를 선택하세요. 기존 무구는 자동으로 해제됩니다.`}
          onClose={() => setModal(null)}
        >
          <div className="equipment-hero-picker">
            {Object.keys(save.heroes).map((heroId, index) => {
              const hero = getHeroById(heroId);
              if (hero === undefined) {
                return null;
              }
              const exclusive = isExclusiveEffectActive(selectedDefinition, heroId);
              const equippedUid = save.heroes[heroId]?.equipped[
                selectedDefinition.slot === "weapon"
                  ? "weaponUid"
                  : selectedDefinition.slot === "armor"
                    ? "armorUid"
                    : "treasureUid"
              ];
              const equippedDefinition = equippedUid === undefined
                ? undefined
                : getEquipmentById(
                  save.equipment.find((item) => item.uid === equippedUid)?.equipmentId ?? "",
                );
              return (
                <button
                  type="button"
                  key={heroId}
                  autoFocus={index === 0}
                  onClick={() => handleEquip(heroId)}
                >
                  <span aria-hidden="true">{hero.name.slice(0, 1)}</span>
                  <div>
                    <strong>{hero.name}</strong>
                    <small>
                      현재 {equippedDefinition?.name ?? "비어 있음"}
                    </small>
                  </div>
                  <b>{exclusive ? "전용 효과 ON" : "장착"}</b>
                </button>
              );
            })}
          </div>
          <PixelButton variant="ghost" fullWidth onClick={() => setModal(null)}>
            취소
          </PixelButton>
        </EquipmentDialog>
      )}

      {modal?.kind === "sale" && (
        <EquipmentDialog
          title={`${modal.preview.itemCount}개 판매 확인`}
          description={modal.preview.requiresHighRarityConfirmation
            ? "영웅 등급 이상의 무구가 포함되어 있습니다. 판매하면 복구할 수 없습니다."
            : "선택한 무구를 판매하고 아래 재화를 받습니다."}
          tone={modal.preview.requiresHighRarityConfirmation ? "danger" : "default"}
          onClose={() => setModal(null)}
        >
          <dl className="equipment-preview-rewards">
            <div><dt>금화</dt><dd>+{modal.preview.gold.toLocaleString("ko-KR")}</dd></div>
            <div><dt>정련석</dt><dd>+{modal.preview.refineStones}</dd></div>
          </dl>
          <div className="equipment-modal-actions">
            <PixelButton variant="ghost" onClick={() => setModal(null)}>
              취소
            </PixelButton>
            <PixelButton
              variant="primary"
              autoFocus
              onClick={() => confirmSale(modal.preview)}
            >
              {modal.preview.requiresHighRarityConfirmation ? "영웅+ 판매 확정" : "판매 확정"}
            </PixelButton>
          </div>
        </EquipmentDialog>
      )}

      {modal?.kind === "fusion" && (
        <EquipmentDialog
          title="3개 합성 확인"
          description="선택된 동일 무구 3개 중 재료 2개가 영구 소모됩니다. 이 작업은 되돌릴 수 없습니다."
          tone="danger"
          onClose={() => setModal(null)}
        >
          <div className="equipment-fusion-preview">
            <div>
              <span>{"★".repeat(modal.preview.starsBefore)}</span>
              <small>현재</small>
            </div>
            <b aria-hidden="true">→</b>
            <div>
              <span>{"★".repeat(modal.preview.starsAfter)}</span>
              <small>Lv.{modal.preview.levelAfter} 결과</small>
            </div>
          </div>
          <p className="equipment-fusion-materials">
            기준 1개 + 자동 선택 재료 {modal.preview.ingredientUids.length}개
          </p>
          <div className="equipment-modal-actions">
            <PixelButton variant="ghost" onClick={() => setModal(null)}>
              취소
            </PixelButton>
            <PixelButton
              variant="primary"
              autoFocus
              onClick={() => confirmFusion(modal.uids, modal.preview)}
            >
              되돌릴 수 없음 · 합성
            </PixelButton>
          </div>
        </EquipmentDialog>
      )}
    </main>
  );
}
