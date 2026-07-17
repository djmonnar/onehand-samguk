export const DEFAULT_CHARACTER_SPEC = Object.freeze({
  version: 1,
  frameCount: 4,
  frameWidth: 96,
  frameHeight: 96,
  baseline: 89,
  footAnchorX: 48,
  targetHeight: 80,
  targetWidth: 88,
  alphaThreshold: 24,
  chromaKey: "auto",
  chromaTransparentDistance: 12,
  chromaOpaqueDistance: 220,
  previewScale: 4,
  coverageMin: 0.12,
  coverageMax: 0.55,
});

export const BATTLE_CLIP_IDS = Object.freeze([
  "idle",
  "move",
  "attack",
  "cast",
  "hit",
  "defeat",
]);

export const BATTLE_CLIP_ROWS = Object.freeze(
  Object.fromEntries(BATTLE_CLIP_IDS.map((id, row) => [id, row])),
);

export const CHARACTER_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const PNG_SIGNATURE = Object.freeze([137, 80, 78, 71, 13, 10, 26, 10]);
