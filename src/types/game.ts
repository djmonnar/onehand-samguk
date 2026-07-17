export type Rarity =
  | "common"
  | "advanced"
  | "rare"
  | "epic"
  | "legendary";

export type Faction = "shu" | "wei" | "wu" | "qun";

export type HeroRole =
  | "tank"
  | "warrior"
  | "assassin"
  | "strategist"
  | "support";

export type TroopType = "infantry" | "spear" | "cavalry" | "archer";
export type EquipmentSlot = "weapon" | "armor" | "treasure";
export type DamageType = "physical" | "strategy" | "true";
export type Lane = "left" | "center" | "right";
export type AppScreen =
  | "home"
  | "formation"
  | "battle"
  | "result"
  | "boon"
  | "heroReveal"
  | "heroes"
  | "equipment"
  | "tavern"
  | "recruitResult"
  | "shop";

export interface BattleStats {
  maxHp: number;
  attack: number;
  defense: number;
  attackIntervalMs: number;
  range: number;
  moveSpeed: number;
  critRate: number;
  critDamage: number;
  skillPower: number;
}

export type StatKey = keyof BattleStats;

export type EffectTrigger =
  | "battle_start"
  | "basic_attack"
  | "on_hit"
  | "on_crit"
  | "on_kill"
  | "hp_below"
  | "skill_cast"
  | "skill_hit";

export interface EffectDefinition {
  id: string;
  trigger: EffectTrigger;
  description: string;
  params: Record<string, number | string | boolean>;
}

export type SkillTarget =
  | "self"
  | "all_allies"
  | "current_lane_enemies"
  | "selected_lane_enemies"
  | "lowest_hp_enemy";

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  damageType?: DamageType;
  target: SkillTarget;
  damageMultiplier?: number;
  healMultiplier?: number;
  durationMs?: number;
  stunMs?: number;
  attackBuffRate?: number;
  attackDebuffRate?: number;
  executeThreshold?: number;
  executeBonusRate?: number;
  energyOnKill?: number;
  damageOverTimeMultiplier?: number;
  damageOverTimeTicks?: number;
}

export interface HeroDefinition {
  id: string;
  name: string;
  faction: Faction;
  rarity: Rarity;
  role: HeroRole;
  troopType: TroopType;
  baseStats: BattleStats;
  growthPerLevel: Partial<BattleStats>;
  activeSkillId: string;
  passiveSkillIds: string[];
  exclusiveWeaponId?: string;
  tavernUnlockChapterId?: string;
  portraitAsset: string;
  battleSpriteAsset: string;
}

export interface EquippedItems {
  weaponUid?: string;
  armorUid?: string;
  treasureUid?: string;
}

export interface OwnedHero {
  heroId: string;
  level: number;
  exp: number;
  stars: number;
  shards: number;
  activeSkillLevel: number;
  passiveSkillLevels: Record<string, number>;
  equipped: EquippedItems;
  obtainedAt: string;
}

export interface EquipmentDefinition {
  id: string;
  name: string;
  slot: EquipmentSlot;
  rarity: Rarity;
  baseStats: Partial<BattleStats>;
  effects: EffectDefinition[];
  exclusiveHeroId?: string;
  exclusiveEffects?: EffectDefinition[];
  maxLevel: number;
  maxStars: number;
  iconAsset: string;
  cardAsset?: string;
  sellValue: {
    gold: number;
    refineStone: number;
  };
}

export interface OwnedEquipment {
  uid: string;
  equipmentId: string;
  level: number;
  stars: number;
  locked: boolean;
  equippedToHeroId?: string;
  obtainedAt: string;
}

export type CurrencyId =
  | "gold"
  | "jade"
  | "stamina"
  | "recruitmentTickets"
  | "souls"
  | "refineStones"
  | "playerExp";

export type Reward =
  | {
      kind: "currency";
      currency: CurrencyId;
      amount: number;
    }
  | {
      kind: "item";
      itemId: string;
      amount: number;
    }
  | {
      kind: "hero";
      heroId: string;
      amount: number;
    }
  | {
      kind: "equipment";
      equipmentId: string;
      amount: number;
    };

export interface EnemySquadDefinition {
  id: string;
  name: string;
  lane: Lane;
  troopType: TroopType;
  level: number;
  stats: BattleStats;
  isElite?: boolean;
  isBoss?: boolean;
  heroId?: string;
  activeSkillId?: string;
}

export type StageType = "normal" | "elite" | "boss";

export interface StageDefinition {
  id: string;
  chapterId: string;
  index: number;
  name: string;
  type: StageType;
  staminaCost: number;
  timeLimitSec: number;
  recommendedPower: number;
  enemySquads: EnemySquadDefinition[];
  firstClearRewards: Reward[];
  repeatRewards: Reward[];
  bossHeroId?: string;
  bossHint?: string;
}

export interface ChapterDefinition {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  description: string;
  stageIds: string[];
  unlockRequirement?: string;
  bossHeroId: string;
  firstClearHeroId: string;
  bannerAsset: string;
}

export type BoonRarity = "common" | "rare" | "epic";
export type BoonCategory =
  | "troop"
  | "skill"
  | "critical"
  | "survival"
  | "command";

export interface BoonDefinition {
  id: string;
  name: string;
  description: string;
  rarity: BoonRarity;
  category: BoonCategory;
  weight: number;
  relevantTroopTypes?: TroopType[];
  effects: EffectDefinition[];
  iconAsset: string;
}

export type BannerType = "hero" | "equipment" | "mixed";
export type RarityRates = Record<Rarity, number>;

export interface BannerDefinition {
  id: string;
  type: BannerType;
  title: string;
  subtitle: string;
  costSingle: number;
  costTen: number;
  pityLimit: number;
  rareGuaranteeLimit: number;
  featuredHeroIds: string[];
  featuredEquipmentIds: string[];
  rarityRates: RarityRates;
  heroRarityRates?: RarityRates;
  equipmentRarityRates?: RarityRates;
  heroResultRate?: number;
  artworkAsset: string;
}

export type ShopTab = "featured" | "general" | "currency" | "package";
export type PurchaseLimitPeriod = "daily" | "weekly" | "permanent";

export interface ShopPrice {
  currency: Exclude<CurrencyId, "playerExp">;
  amount: number;
}

export interface ShopProductDefinition {
  id: string;
  tab: ShopTab;
  name: string;
  description: string;
  price: ShopPrice;
  rewards: Reward[];
  purchaseLimit: number;
  limitPeriod: PurchaseLimitPeriod;
  badge?: "free" | "discount" | "limited" | "popular";
  iconAsset: string;
}

export interface PlayerState {
  nickname: string;
  level: number;
  exp: number;
  gold: number;
  jade: number;
  stamina: number;
  maxStamina: number;
  recruitmentTickets: number;
  souls: number;
  refineStones: number;
  lastStaminaAt: string;
}

export type Formation = Record<Lane, string | null>;

export interface RunState {
  chapterId: string;
  currentStageIndex: number;
  selectedHeroIds: string[];
  selectedBoonIds: string[];
  pendingBoonIds: string[];
  earnedRewards: Reward[];
  rngSeed: number;
  phase: "battle" | "boon";
  status: "active" | "won" | "lost";
}

export interface PendingHeroReveal {
  heroId: string;
  chapterId: string;
}

export interface BannerPityState {
  drawsSinceLegendary: number;
  drawsSinceRare: number;
  featuredGuaranteed: boolean;
  totalDraws: number;
}

export interface RecruitmentHistoryEntry {
  id: string;
  bannerId: string;
  obtainedAt: string;
  kind: "hero" | "equipment";
  definitionId: string;
  rarity: Rarity;
  isNew: boolean;
  isFeatured: boolean;
  convertedShards: number;
  equipmentUid?: string;
  guarantee: "none" | "rare" | "legendary" | "featured";
}

export interface TavernState {
  baseSeed: number;
  history: RecruitmentHistoryEntry[];
}

export interface ShopState {
  localDate: string;
  purchases: Record<string, number>;
  purchasePeriods: Record<string, string>;
  refreshCount: number;
  freeRefreshUsed: boolean;
  rotationSeed: number;
  offerIds: string[];
}

export interface GameSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  vibrationEnabled: boolean;
  autoSkill: boolean;
  skipRecruitAnimation: boolean;
  reducedMotion: boolean;
}

export interface BattleResultSummary {
  outcome: "victory" | "defeat";
  stageId: string;
  elapsedMs: number;
  rewards: Reward[];
  defeatedEnemyIds: string[];
}

export interface GameSave {
  saveVersion: number;
  player: PlayerState;
  heroes: Record<string, OwnedHero>;
  equipment: OwnedEquipment[];
  items: Record<string, number>;
  formation: Formation;
  unlockedHeroIds: string[];
  tavernPoolHeroIds: string[];
  clearedStageIds: string[];
  unlockedChapterIds: string[];
  currentRun?: RunState;
  bannerPity: Record<string, BannerPityState>;
  tavernState: TavernState;
  shopState: ShopState;
  settings: GameSettings;
  lastBattleResult?: BattleResultSummary;
  pendingHeroReveal?: PendingHeroReveal;
  debugRngSeed?: number;
  lastSavedAt: string;
}

export interface SaveLoadResult {
  save: GameSave;
  source: "primary" | "backup" | "initial";
  issue?: "primary-corrupt" | "backup-recovered" | "storage-unavailable";
}
