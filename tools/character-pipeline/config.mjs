import { access, readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import {
  BATTLE_CLIP_IDS,
  BATTLE_CLIP_ROWS,
  CHARACTER_SLUG_PATTERN,
  DEFAULT_CHARACTER_SPEC,
} from "./constants.mjs";

const INTEGER_KEYS = [
  "frameCount",
  "frameWidth",
  "frameHeight",
  "baseline",
  "footAnchorX",
  "targetHeight",
  "targetWidth",
  "alphaThreshold",
  "chromaTransparentDistance",
  "chromaOpaqueDistance",
  "previewScale",
];

function assertRelativeProjectPath(value, key) {
  if (
    typeof value !== "string"
    || value.trim() === ""
    || isAbsolute(value)
    || /^[a-z]:/i.test(value)
    || value.split(/[\\/]+/).includes("..")
  ) {
    throw new Error(`${key} must be a non-empty project-relative path.`);
  }
}

function resolveProjectPath(cwd, value, key) {
  assertRelativeProjectPath(value, key);
  const projectRoot = resolve(cwd);
  const resolvedPath = resolve(projectRoot, value);
  const projectRelativePath = relative(projectRoot, resolvedPath);
  if (
    projectRelativePath === ""
    || projectRelativePath === ".."
    || projectRelativePath.startsWith(`..\\`)
    || projectRelativePath.startsWith("../")
    || isAbsolute(projectRelativePath)
  ) {
    throw new Error(`${key} resolves outside the project root.`);
  }
  return resolvedPath;
}

export function createDefaultCharacterConfig(slug, displayName = slug) {
  if (!CHARACTER_SLUG_PATTERN.test(slug)) {
    throw new Error(
      `Invalid character id "${slug}". Use lowercase kebab-case (for example: zhang-fei).`,
    );
  }

  return {
    ...DEFAULT_CHARACTER_SPEC,
    id: slug,
    displayName,
    sheetMode: "auto",
    clips: Object.fromEntries(BATTLE_CLIP_IDS.map((id) => [
      id,
      {
        row: BATTLE_CLIP_ROWS[id],
        source: `references/generated/${slug}-${id}-source.png`,
      },
    ])),
    output: `public/assets/heroes/battle/${slug}.png`,
    preview: `references/generated/${slug}-battle-preview-4x.png`,
  };
}

export function validateCharacterConfig(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Character config must be a JSON object.");
  }

  const config = { ...DEFAULT_CHARACTER_SPEC, ...value };
  if (typeof config.id !== "string" || !CHARACTER_SLUG_PATTERN.test(config.id)) {
    throw new Error("Character config id must use lowercase kebab-case.");
  }
  if (typeof config.displayName !== "string" || config.displayName.trim() === "") {
    throw new Error("Character config displayName must be a non-empty string.");
  }
  if (!["auto", "master", "idle-only"].includes(config.sheetMode)) {
    throw new Error('sheetMode must be "auto", "master", or "idle-only".');
  }
  if (config.clips === null || typeof config.clips !== "object" || Array.isArray(config.clips)) {
    throw new Error("clips must be an object keyed by battle clip id.");
  }
  const requiredClipIds = config.sheetMode === "idle-only" ? ["idle"] : BATTLE_CLIP_IDS;
  for (const id of requiredClipIds) {
    const clip = config.clips[id];
    if (clip === null || typeof clip !== "object" || Array.isArray(clip)) {
      throw new Error(`clips.${id} must define row and source.`);
    }
    if (clip.row !== BATTLE_CLIP_ROWS[id]) {
      throw new Error(`clips.${id}.row must be ${BATTLE_CLIP_ROWS[id]}.`);
    }
    assertRelativeProjectPath(clip.source, `clips.${id}.source`);
  }
  assertRelativeProjectPath(config.output, "output");
  assertRelativeProjectPath(config.preview, "preview");

  for (const key of INTEGER_KEYS) {
    if (!Number.isInteger(config[key]) || config[key] < 0) {
      throw new Error(`${key} must be a non-negative integer.`);
    }
  }
  if (config.frameCount < 1 || config.frameWidth < 3 || config.frameHeight < 3) {
    throw new Error("frameCount must be positive and frames must be at least 3x3.");
  }
  if (
    config.frameCount !== 4
    || config.frameWidth !== 96
    || config.frameHeight !== 96
    || config.baseline !== 89
    || config.footAnchorX !== 48
  ) {
    throw new Error(
      "Runtime contract is fixed to frameCount=4, frameWidth=96, frameHeight=96, baseline=89, and footAnchorX=48.",
    );
  }
  if (config.baseline >= config.frameHeight - 1) {
    throw new Error("baseline must leave at least one transparent row below it.");
  }
  if (config.footAnchorX < 1 || config.footAnchorX >= config.frameWidth - 1) {
    throw new Error("footAnchorX must be inside the frame boundary.");
  }
  if (config.targetHeight > config.frameHeight - 2 || config.targetWidth > config.frameWidth - 2) {
    throw new Error("targetHeight and targetWidth must leave a one-pixel transparent boundary.");
  }
  if (config.chromaTransparentDistance >= config.chromaOpaqueDistance) {
    throw new Error("chromaTransparentDistance must be smaller than chromaOpaqueDistance.");
  }
  if (config.chromaKey !== "auto" && !/^#[0-9a-f]{6}$/i.test(config.chromaKey)) {
    throw new Error('chromaKey must be "auto" or a six-digit hex color.');
  }
  if (
    typeof config.coverageMin !== "number"
    || typeof config.coverageMax !== "number"
    || config.coverageMin < 0
    || config.coverageMax > 1
    || config.coverageMin >= config.coverageMax
  ) {
    throw new Error("coverageMin and coverageMax must form an increasing range within 0..1.");
  }

  return config;
}

export function characterConfigPath(slug, cwd = process.cwd()) {
  return resolve(
    cwd,
    "tools",
    "character-pipeline",
    "characters",
    slug,
    "manifest.json",
  );
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function loadCharacterConfig(target, cwd = process.cwd()) {
  if (typeof target !== "string" || target.trim() === "") {
    throw new Error("Pass a character id or config JSON path.");
  }

  const directPath = resolve(cwd, target);
  const path = target.endsWith(".json") || await pathExists(directPath)
    ? directPath
    : characterConfigPath(target, cwd);
  const contents = await readFile(path, "utf8");
  const config = validateCharacterConfig(JSON.parse(contents));
  return { config, path };
}

export function resolveConfigPaths(config, cwd = process.cwd()) {
  const paths = {
    clips: Object.fromEntries(
      Object.entries(config.clips).map(([id, clip]) => [id, {
        ...clip,
        source: resolveProjectPath(cwd, clip.source, `clips.${id}.source`),
      }]),
    ),
    output: resolveProjectPath(cwd, config.output, "output"),
    preview: resolveProjectPath(cwd, config.preview, "preview"),
  };
  if (paths.output === paths.preview) {
    throw new Error("output and preview must resolve to different project paths.");
  }
  return paths;
}
