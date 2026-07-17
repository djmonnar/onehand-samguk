import { getHeroById, HERO_IDS } from "@/data/heroes";

const DEFAULT_PUBLIC_BASE_PATH = "";
const HUMANOID_FRAME_SIZE = 96;
const HUMANOID_FRAMES_PER_CLIP = 4;

export const BATTLE_SPRITE_CLIP_IDS = [
  "idle",
  "move",
  "attack",
  "cast",
  "hit",
  "defeat",
] as const;

export type BattleSpriteClipId = (typeof BATTLE_SPRITE_CLIP_IDS)[number];

export interface BattleSpriteClipDefinition {
  id: BattleSpriteClipId;
  animationKey: string;
  frameIndices: readonly number[];
  frameRate: number;
  repeat: number;
  priority: number;
}

export interface BattleSpriteDefinition {
  heroId: string;
  textureKey: string;
  frameWidth: number;
  frameHeight: number;
  clips: Readonly<Record<BattleSpriteClipId, BattleSpriteClipDefinition>>;
}

interface HumanoidClipTemplate {
  row: number;
  frameRate: number;
  repeat: number;
  priority: number;
}

/**
 * Standard 4-column humanoid sheet. New sheets can grow vertically one row at
 * a time; unavailable rows safely fall back to idle until their art ships.
 */
export const HUMANOID_BATTLE_CLIP_TEMPLATE: Readonly<
  Record<BattleSpriteClipId, HumanoidClipTemplate>
> = {
  idle: { row: 0, frameRate: 6, repeat: -1, priority: 0 },
  move: { row: 1, frameRate: 8, repeat: -1, priority: 1 },
  attack: { row: 2, frameRate: 10, repeat: 0, priority: 2 },
  cast: { row: 3, frameRate: 8, repeat: 0, priority: 3 },
  hit: { row: 4, frameRate: 7, repeat: 0, priority: 4 },
  defeat: { row: 5, frameRate: 6, repeat: 0, priority: 5 },
};

function clipFrames(row: number): readonly number[] {
  const firstFrame = row * HUMANOID_FRAMES_PER_CLIP;
  return Array.from(
    { length: HUMANOID_FRAMES_PER_CLIP },
    (_, index) => firstFrame + index,
  );
}

export function createHumanoidBattleSpriteDefinition(
  heroId: string,
): BattleSpriteDefinition {
  const textureKey = `battle-hero-${heroId}`;
  const clips = Object.fromEntries(
    BATTLE_SPRITE_CLIP_IDS.map((id) => {
      const template = HUMANOID_BATTLE_CLIP_TEMPLATE[id];
      return [
        id,
        {
          id,
          animationKey: `${textureKey}-${id}`,
          frameIndices: clipFrames(template.row),
          frameRate: template.frameRate,
          repeat: template.repeat,
          priority: template.priority,
        },
      ];
    }),
  ) as Record<BattleSpriteClipId, BattleSpriteClipDefinition>;

  return {
    heroId,
    textureKey,
    frameWidth: HUMANOID_FRAME_SIZE,
    frameHeight: HUMANOID_FRAME_SIZE,
    clips,
  };
}

export const SHIPPED_BATTLE_SPRITE_HERO_IDS = [
  HERO_IDS.guanYu,
  HERO_IDS.liuBei,
] as const;

const BATTLE_SPRITE_BY_HERO_ID: Readonly<Record<string, BattleSpriteDefinition>> =
  Object.fromEntries(
    SHIPPED_BATTLE_SPRITE_HERO_IDS.map((heroId) => [
      heroId,
      createHumanoidBattleSpriteDefinition(heroId),
    ]),
  );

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

export function hasRequiredBattleSpriteClipFrames(
  clip: BattleSpriteClipDefinition,
  frameExists: (frame: number) => boolean,
): boolean {
  return clip.frameIndices.length > 0
    && clip.frameIndices.every((frame) => frameExists(frame));
}

export function hasRequiredBattleSpriteFrames(
  definition: BattleSpriteDefinition,
  frameExists: (frame: number) => boolean,
): boolean {
  return hasRequiredBattleSpriteClipFrames(definition.clips.idle, frameExists);
}

export function resolveAvailableBattleSpriteClip(
  definition: BattleSpriteDefinition,
  preferredClipId: BattleSpriteClipId,
  frameExists: (frame: number) => boolean,
): BattleSpriteClipDefinition | undefined {
  const preferredClip = definition.clips[preferredClipId];
  if (hasRequiredBattleSpriteClipFrames(preferredClip, frameExists)) {
    return preferredClip;
  }

  const idleClip = definition.clips.idle;
  return hasRequiredBattleSpriteClipFrames(idleClip, frameExists)
    ? idleClip
    : undefined;
}

export function getBattleSpriteClipFrameIndices(
  clip: BattleSpriteClipDefinition,
  reducedMotion: boolean,
): readonly number[] {
  return reducedMotion ? clip.frameIndices.slice(0, 1) : clip.frameIndices;
}

export function getIdleFrameIndices(
  definition: BattleSpriteDefinition,
  reducedMotion: boolean,
): readonly number[] {
  return getBattleSpriteClipFrameIndices(definition.clips.idle, reducedMotion);
}

export function shouldTransitionBattleSpriteClip(
  currentClip: BattleSpriteClipDefinition | undefined,
  nextClip: BattleSpriteClipDefinition,
  currentAnimationIsPlaying: boolean,
  reducedMotion: boolean,
): boolean {
  if (currentClip?.id === nextClip.id) {
    return false;
  }
  if (currentClip === undefined || reducedMotion) {
    return true;
  }

  const currentOneShotIsPlaying = currentClip.repeat === 0
    && currentAnimationIsPlaying;
  return !currentOneShotIsPlaying || nextClip.priority > currentClip.priority;
}
