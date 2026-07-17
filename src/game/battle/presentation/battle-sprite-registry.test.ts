import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getHeroById, HERO_IDS } from "@/data/heroes";
import {
  getBattleSpriteDefinition,
  getIdleFrameIndices,
  hasRequiredBattleSpriteFrames,
  resolveBattleSpriteAsset,
  resolvePublicAssetPath,
} from "./battle-sprite-registry";

const BATTLE_SPRITES = [
  { heroId: HERO_IDS.guanYu, fileName: "guan-yu.png" },
  { heroId: HERO_IDS.liuBei, fileName: "liu-bei.png" },
] as const;

describe("battle sprite registry", () => {
  it.each(BATTLE_SPRITES)(
    "ships the declared four-frame RGBA spritesheet for $heroId",
    ({ fileName }) => {
      const png = readFileSync(
        join(process.cwd(), "public", "assets", "heroes", "battle", fileName),
      );

      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
      expect(png.readUInt32BE(16)).toBe(384);
      expect(png.readUInt32BE(20)).toBe(96);
      expect(png[24]).toBe(8);
      expect(png[25]).toBe(6);
    },
  );

  it.each(BATTLE_SPRITES)(
    "registers $heroId while keeping the asset path in hero data",
    ({ heroId, fileName }) => {
      expect(getBattleSpriteDefinition(heroId)).toMatchObject({
        heroId,
        textureKey: `battle-hero-${heroId}`,
        idleAnimationKey: `battle-hero-${heroId}-idle`,
        frameWidth: 96,
        frameHeight: 96,
        frameIndices: [0, 1, 2, 3],
      });
      expect(getHeroById(heroId)?.battleSpriteAsset).toBe(
        `/assets/heroes/battle/${fileName}`,
      );
    },
  );

  it("leaves heroes without a shipped sprite on the graphics fallback", () => {
    expect(getBattleSpriteDefinition(HERO_IDS.zhangFei)).toBeUndefined();
    expect(resolveBattleSpriteAsset(HERO_IDS.zhangFei)).toBeUndefined();
    expect(resolveBattleSpriteAsset(undefined)).toBeUndefined();
  });

  it.each(BATTLE_SPRITES)(
    "prefixes the $heroId public asset with the deployment base path",
    ({ heroId, fileName }) => {
      expect(resolveBattleSpriteAsset(heroId, "/onehand-samguk/")).toBe(
        `/onehand-samguk/assets/heroes/battle/${fileName}`,
      );
    },
  );

  it("normalizes standalone public asset paths", () => {
    expect(resolvePublicAssetPath("assets/hero.png", "///preview///")).toBe(
      "/preview/assets/hero.png",
    );
    expect(resolvePublicAssetPath("/assets/hero.png")).toBe("/assets/hero.png");
  });

  it.each(BATTLE_SPRITES)(
    "accepts the $heroId texture only when all four frames are available",
    ({ heroId }) => {
      const definition = getBattleSpriteDefinition(heroId);
      expect(definition).toBeDefined();
      if (definition === undefined) {
        return;
      }

      expect(
        hasRequiredBattleSpriteFrames(definition, (frame) => frame >= 0 && frame <= 3),
      ).toBe(true);
      expect(
        hasRequiredBattleSpriteFrames(definition, (frame) => frame !== 2),
      ).toBe(false);
    },
  );

  it.each(BATTLE_SPRITES)(
    "fixes reduced-motion rendering for $heroId to frame zero",
    ({ heroId }) => {
      const definition = getBattleSpriteDefinition(heroId);
      expect(definition).toBeDefined();
      if (definition === undefined) {
        return;
      }

      expect(getIdleFrameIndices(definition, true)).toEqual([0]);
      expect(getIdleFrameIndices(definition, false)).toEqual([0, 1, 2, 3]);
    },
  );
});
