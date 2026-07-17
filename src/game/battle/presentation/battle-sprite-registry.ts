import { getHeroById, HERO_IDS } from "@/data/heroes";

const DEFAULT_PUBLIC_BASE_PATH = "";

export interface BattleSpriteDefinition {
  heroId: string;
  textureKey: string;
  idleAnimationKey: string;
  frameWidth: number;
  frameHeight: number;
  frameIndices: readonly number[];
  frameRate: number;
}

function createBattleSpriteDefinition(heroId: string): BattleSpriteDefinition {
  return {
    heroId,
    textureKey: `battle-hero-${heroId}`,
    idleAnimationKey: `battle-hero-${heroId}-idle`,
    frameWidth: 96,
    frameHeight: 96,
    frameIndices: [0, 1, 2, 3],
    frameRate: 6,
  };
}

const BATTLE_SPRITE_BY_HERO_ID: Readonly<Record<string, BattleSpriteDefinition>> = {
  [HERO_IDS.guanYu]: createBattleSpriteDefinition(HERO_IDS.guanYu),
  [HERO_IDS.liuBei]: createBattleSpriteDefinition(HERO_IDS.liuBei),
};

export function getBattleSpriteDefinition(
  heroId: string | undefined,
): BattleSpriteDefinition | undefined {
  return heroId === undefined ? undefined : BATTLE_SPRITE_BY_HERO_ID[heroId];
}

export function resolvePublicAssetPath(
  assetPath: string,
  basePath = DEFAULT_PUBLIC_BASE_PATH,
): string {
  const normalizedAssetPath = assetPath.startsWith("/") ? assetPath : `/${assetPath}`;
  const normalizedBasePath = basePath.trim().replace(/^\/+|\/+$/g, "");
  return normalizedBasePath === ""
    ? normalizedAssetPath
    : `/${normalizedBasePath}${normalizedAssetPath}`;
}

export function resolveBattleSpriteAsset(
  heroId: string | undefined,
  basePath = DEFAULT_PUBLIC_BASE_PATH,
): string | undefined {
  const definition = getBattleSpriteDefinition(heroId);
  if (definition === undefined) {
    return undefined;
  }

  const hero = getHeroById(definition.heroId);
  return hero === undefined
    ? undefined
    : resolvePublicAssetPath(hero.battleSpriteAsset, basePath);
}

export function hasRequiredBattleSpriteFrames(
  definition: BattleSpriteDefinition,
  frameExists: (frame: number) => boolean,
): boolean {
  return definition.frameIndices.length > 0
    && definition.frameIndices.every((frame) => frameExists(frame));
}

export function getIdleFrameIndices(
  definition: BattleSpriteDefinition,
  reducedMotion: boolean,
): readonly number[] {
  return reducedMotion ? definition.frameIndices.slice(0, 1) : definition.frameIndices;
}
