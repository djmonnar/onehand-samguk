import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getHeroById, HERO_IDS } from "@/data/heroes";
import {
  BATTLE_SPRITE_CLIP_IDS,
  createHumanoidBattleSpriteDefinition,
  getBattleSpriteDefinition,
  getBattleSpriteClipFrameIndices,
  getIdleFrameIndices,
  hasRequiredBattleSpriteFrames,
  resolveAvailableBattleSpriteClip,
  resolveBattleSpriteAsset,
  resolvePublicAssetPath,
  SHIPPED_BATTLE_SPRITE_HERO_IDS,
  shouldTransitionBattleSpriteClip,
} from "./battle-sprite-registry";

const BATTLE_SPRITES = SHIPPED_BATTLE_SPRITE_HERO_IDS.map((heroId) => ({
  heroId,
  fileName: `${heroId}.png`,
}));

describe("battle sprite registry", () => {
  it.each(BATTLE_SPRITES)(
    "ships the declared RGBA spritesheet contract for $heroId",
    ({ fileName }) => {
      const png = readFileSync(
        join(process.cwd(), "public", "assets", "heroes", "battle", fileName),
      );

      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
      expect(png.readUInt32BE(16)).toBe(384);
      expect([96, 576]).toContain(png.readUInt32BE(20));
      expect(png[24]).toBe(8);
      expect(png[25]).toBe(6);
    },
  );

  it("keeps every shipped battle PNG and runtime registration in sync", () => {
    const shippedFiles = readdirSync(
      join(process.cwd(), "public", "assets", "heroes", "battle"),
      { withFileTypes: true },
    )
      .filter((entry) => entry.isFile() && entry.name.endsWith(".png"))
      .map((entry) => entry.name.replace(/\.png$/, ""))
      .sort();

    expect([...SHIPPED_BATTLE_SPRITE_HERO_IDS].sort()).toEqual(shippedFiles);
  });

  it.each(BATTLE_SPRITES)(
    "registers $heroId while keeping the asset path in hero data",
    ({ heroId, fileName }) => {
      expect(getBattleSpriteDefinition(heroId)).toMatchObject({
        heroId,
        textureKey: `battle-hero-${heroId}`,
        frameWidth: 96,
        frameHeight: 96,
        clips: {
          idle: {
            animationKey: `battle-hero-${heroId}-idle`,
            frameIndices: [0, 1, 2, 3],
          },
        },
      });
      expect(getHeroById(heroId)?.battleSpriteAsset).toBe(
        `/assets/heroes/battle/${fileName}`,
      );
    },
  );

  it("creates a reusable six-row humanoid combat template", () => {
    const definition = createHumanoidBattleSpriteDefinition("template-hero");

    expect(BATTLE_SPRITE_CLIP_IDS).toEqual([
      "idle",
      "move",
      "attack",
      "cast",
      "hit",
      "defeat",
    ]);
    expect(definition.clips.idle.frameIndices).toEqual([0, 1, 2, 3]);
    expect(definition.clips.move.frameIndices).toEqual([4, 5, 6, 7]);
    expect(definition.clips.attack.frameIndices).toEqual([8, 9, 10, 11]);
    expect(definition.clips.cast.frameIndices).toEqual([12, 13, 14, 15]);
    expect(definition.clips.hit.frameIndices).toEqual([16, 17, 18, 19]);
    expect(definition.clips.defeat.frameIndices).toEqual([20, 21, 22, 23]);
    expect(definition.clips.attack).toMatchObject({ repeat: 0, priority: 2 });
    expect(definition.clips.hit).toMatchObject({ repeat: 0, priority: 4 });
    expect(definition.clips.defeat).toMatchObject({ repeat: 0, priority: 5 });
  });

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
    "accepts the $heroId texture only when all idle frames are available",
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

  it("falls back to idle until an optional combat row is present", () => {
    const definition = createHumanoidBattleSpriteDefinition("template-hero");

    expect(
      resolveAvailableBattleSpriteClip(
        definition,
        "attack",
        (frame) => frame >= 0 && frame <= 3,
      )?.id,
    ).toBe("idle");
    expect(
      resolveAvailableBattleSpriteClip(
        definition,
        "attack",
        (frame) => frame >= 0 && frame <= 11,
      )?.id,
    ).toBe("attack");
    expect(
      resolveAvailableBattleSpriteClip(definition, "attack", () => false),
    ).toBeUndefined();
  });

  it.each(BATTLE_SPRITES)(
    "fixes reduced-motion rendering for $heroId to one still frame",
    ({ heroId }) => {
      const definition = getBattleSpriteDefinition(heroId);
      expect(definition).toBeDefined();
      if (definition === undefined) {
        return;
      }

      expect(getIdleFrameIndices(definition, true)).toEqual([0]);
      expect(getIdleFrameIndices(definition, false)).toEqual([0, 1, 2, 3]);
      expect(getBattleSpriteClipFrameIndices(definition.clips.attack, true)).toEqual([8]);
    },
  );

  it("lets higher-priority reactions interrupt one-shot actions", () => {
    const { clips } = createHumanoidBattleSpriteDefinition("template-hero");

    expect(shouldTransitionBattleSpriteClip(clips.attack, clips.idle, true, false)).toBe(false);
    expect(shouldTransitionBattleSpriteClip(clips.attack, clips.cast, true, false)).toBe(true);
    expect(shouldTransitionBattleSpriteClip(clips.cast, clips.hit, true, false)).toBe(true);
    expect(shouldTransitionBattleSpriteClip(clips.defeat, clips.hit, true, false)).toBe(false);
    expect(shouldTransitionBattleSpriteClip(clips.attack, clips.idle, false, false)).toBe(true);
    expect(shouldTransitionBattleSpriteClip(clips.attack, clips.idle, true, true)).toBe(true);
  });
});
