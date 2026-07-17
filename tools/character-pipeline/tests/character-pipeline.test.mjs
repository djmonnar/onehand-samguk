import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import {
  createDefaultCharacterConfig,
  validateCharacterConfig,
} from "../config.mjs";
import { detectBorderChromaKey, packCharacter } from "../pack.mjs";
import { writeQaReport } from "../qa.mjs";
import { scaffoldCharacter } from "../scaffold.mjs";
import { validateSprite } from "../validate.mjs";

async function temporaryProject() {
  return mkdtemp(join(tmpdir(), "onehand-character-pipeline-"));
}

async function writePoseSource(
  path,
  {
    color = [80, 120, 70],
    alpha = false,
    transparentBackground = true,
    sourceTop = 15,
    sourceBottom = 104,
  } = {},
) {
  const width = 240;
  const height = 120;
  const channels = alpha ? 4 : 3;
  const key = [251, 3, 249];
  const data = Buffer.alloc(width * height * channels);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * channels;
    data[offset] = key[0];
    data[offset + 1] = key[1];
    data[offset + 2] = key[2];
    if (alpha) {
      data[offset + 3] = transparentBackground ? 0 : 255;
    }
  }
  for (let frame = 0; frame < 4; frame += 1) {
    const center = 30 + frame * 60;
    for (let y = sourceTop; y <= sourceBottom; y += 1) {
      const halfWidth = y < 42 ? 7 : y < 78 ? 11 : 8;
      for (let x = center - halfWidth; x <= center + halfWidth; x += 1) {
        const offset = (y * width + x) * channels;
        data[offset] = color[0] + frame;
        data[offset + 1] = color[1];
        data[offset + 2] = color[2];
        if (alpha) {
          data[offset + 3] = 255;
        }
      }
    }
  }
  await sharp(data, { raw: { width, height, channels } }).png().toFile(path);
}

function fixtureConfig(root, id = "test-hero") {
  const config = createDefaultCharacterConfig(id, "Test Hero");
  config.clips.idle.source = "idle.png";
  config.clips.move.source = "move.png";
  config.clips.attack.source = "attack.png";
  config.output = "output.png";
  config.preview = "preview.png";
  return { config, root };
}

test("scaffold creates manifest, prompt, and pending QA without overwriting", async () => {
  const cwd = await temporaryProject();
  const result = await scaffoldCharacter("test-hero", { cwd, displayName: "Test Hero" });
  const manifest = JSON.parse(await readFile(result.path, "utf8"));
  const prompt = await readFile(result.promptPath, "utf8");
  const qa = JSON.parse(await readFile(result.qaPath, "utf8"));

  assert.equal(manifest.clips.attack.row, 2);
  assert.match(prompt, /Six clips/);
  assert.equal(qa.status, "pending");
  assert.equal(qa.manualReview.status, "pending");
  await assert.rejects(
    scaffoldCharacter("test-hero", { cwd }),
    /EEXIST|already exists/,
  );
});

test("QA records the asset hash while preserving manual review notes", async () => {
  const cwd = await temporaryProject();
  const scaffold = await scaffoldCharacter("test-hero", {
    cwd,
    displayName: "Test Hero",
  });
  await writePoseSource(join(cwd, "idle.png"));
  const config = scaffold.config;
  config.clips.idle.source = "idle.png";
  config.output = "output.png";
  config.preview = "preview.png";
  const packed = await packCharacter(config, { cwd });
  const pending = JSON.parse(await readFile(scaffold.qaPath, "utf8"));
  pending.sha256 = packed.validation.sha256;
  pending.manualReview = {
    status: "pass",
    reviewedAt: "2026-07-17T00:00:00.000Z",
    reviewer: "visual-qa",
    notes: ["Silhouette and foot baseline checked at 4x."],
  };
  await writeFile(scaffold.qaPath, `${JSON.stringify(pending, null, 2)}\n`, "utf8");

  await writeQaReport(config, packed.validation, cwd);
  const report = JSON.parse(await readFile(scaffold.qaPath, "utf8"));
  assert.match(report.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(report.manualReview, pending.manualReview);

  await writeQaReport(config, {
    ...packed.validation,
    sha256: "f".repeat(64),
  }, cwd);
  const changedAssetReport = JSON.parse(await readFile(scaffold.qaPath, "utf8"));
  assert.equal(changedAssetReport.manualReview.status, "pending");
});

test("config enforces the Phaser runtime contract and project-contained paths", () => {
  const invalidContract = createDefaultCharacterConfig("test-hero", "Test Hero");
  invalidContract.frameWidth = 95;
  assert.throws(
    () => validateCharacterConfig(invalidContract),
    /Runtime contract/,
  );

  const traversal = createDefaultCharacterConfig("test-hero", "Test Hero");
  traversal.output = "../outside.png";
  assert.throws(
    () => validateCharacterConfig(traversal),
    /project-relative path/,
  );

  const clipTraversal = createDefaultCharacterConfig("test-hero", "Test Hero");
  clipTraversal.clips.attack.source = "sources/../../outside.png";
  assert.throws(
    () => validateCharacterConfig(clipTraversal),
    /project-relative path/,
  );
});

test("border auto-key packs a non-cell-aligned four-pose RGB source", async () => {
  const cwd = await temporaryProject();
  await writePoseSource(join(cwd, "idle.png"));
  const { config } = fixtureConfig(cwd);
  const result = await packCharacter(config, { cwd });

  assert.equal(result.outputMode, "idle-only");
  assert.deepEqual([result.sheetWidth, result.sheetHeight], [384, 96]);
  assert.deepEqual(result.packedClips.idle.chromaKey, { red: 251, green: 3, blue: 249 });
  assert.equal(result.validation.ok, true);
  assert.equal(result.validation.path, join(cwd, "output.png"));
  assert.deepEqual(result.validation.frames.map((frame) => frame.baseline), [89, 89, 89, 89]);
});

test("differently sized idle and attack clips share scale in an idle-filled master", async () => {
  const cwd = await temporaryProject();
  await writePoseSource(join(cwd, "idle.png"), { alpha: true, color: [100, 60, 60] });
  await writePoseSource(join(cwd, "attack.png"), {
    alpha: true,
    color: [50, 90, 160],
    sourceTop: 12,
    sourceBottom: 107,
  });
  const { config } = fixtureConfig(cwd);
  const result = await packCharacter(config, { cwd });

  assert.equal(result.outputMode, "master");
  assert.deepEqual([result.sheetWidth, result.sheetHeight], [384, 576]);
  assert.equal(result.packedClips.idle.sourceHadAlpha, true);
  assert.equal(result.packedClips.idle.alphaKeySkipped, true);
  assert.equal(result.packedClips.idle.chromaKey, null);
  assert.deepEqual(result.authoredClipIds, ["idle", "attack"]);
  assert.deepEqual(result.idleFilledClipIds, ["move", "cast", "hit", "defeat"]);
  assert.deepEqual(result.validation.authoredClips, ["idle", "attack"]);
  assert.deepEqual(result.validation.idleFilledClips, ["move", "cast", "hit", "defeat"]);
  assert.equal(result.packedClips.idle.scale, result.packedClips.attack.scale);
  assert.notEqual(
    result.packedClips.idle.placements[0].height,
    result.packedClips.attack.placements[0].height,
  );
});

test("fully opaque RGBA chroma input is keyed instead of treated as transparent art", async () => {
  const cwd = await temporaryProject();
  await writePoseSource(join(cwd, "idle.png"), {
    alpha: true,
    transparentBackground: false,
  });
  const { config } = fixtureConfig(cwd);
  const result = await packCharacter(config, { cwd });

  assert.equal(result.packedClips.idle.sourceHadAlpha, true);
  assert.equal(result.packedClips.idle.alphaKeySkipped, false);
  assert.deepEqual(result.packedClips.idle.chromaKey, { red: 251, green: 3, blue: 249 });
  assert.equal(result.validation.ok, true);
});

test("an existing but corrupt optional clip fails loudly", async () => {
  const cwd = await temporaryProject();
  await writePoseSource(join(cwd, "idle.png"));
  await writeFile(join(cwd, "move.png"), "not a png", "utf8");
  const { config } = fixtureConfig(cwd);

  await assert.rejects(
    packCharacter(config, { cwd }),
    /unsupported image format|Input file/i,
  );
});

test("failed temporary validation preserves existing output and preview", async () => {
  const cwd = await temporaryProject();
  await writePoseSource(join(cwd, "idle.png"));
  const oldOutput = Buffer.from("old runtime");
  const oldPreview = Buffer.from("old preview");
  await writeFile(join(cwd, "output.png"), oldOutput);
  await writeFile(join(cwd, "preview.png"), oldPreview);
  const { config } = fixtureConfig(cwd);
  config.coverageMin = 0.9;
  config.coverageMax = 0.95;

  await assert.rejects(packCharacter(config, { cwd }), /failed validation/i);
  assert.deepEqual(await readFile(join(cwd, "output.png")), oldOutput);
  assert.deepEqual(await readFile(join(cwd, "preview.png")), oldPreview);
  assert.equal(
    (await readdir(cwd)).some((name) => name.includes(".tmp.") || name.includes(".backup")),
    false,
  );
});

test("validator rejects invalid IHDR size and visible frame boundaries", async () => {
  const cwd = await temporaryProject();
  const invalidPath = join(cwd, "invalid.png");
  const data = Buffer.alloc(383 * 96 * 4);
  data[3] = 255;
  await sharp(data, { raw: { width: 383, height: 96, channels: 4 } })
    .png()
    .toFile(invalidPath);
  const report = await validateSprite(invalidPath);

  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.includes("IHDR width")));
});

test("validator rejects partial 2-5 row sheets and enforces explicit modes", async () => {
  const cwd = await temporaryProject();
  const partialPath = join(cwd, "partial.png");
  await sharp(Buffer.alloc(384 * 192 * 4), {
    raw: { width: 384, height: 192, channels: 4 },
  }).png().toFile(partialPath);

  const partial = await validateSprite(partialPath);
  assert.equal(partial.ok, false);
  assert.ok(partial.errors.some((error) => error.includes("96 (idle-only) or 576")));

  const idlePath = join(cwd, "idle.png");
  await writePoseSource(join(cwd, "source.png"));
  const { config } = fixtureConfig(cwd);
  config.clips.idle.source = "source.png";
  config.output = "idle.png";
  await packCharacter(config, { cwd });
  const wrongMode = await validateSprite(idlePath, { sheetMode: "master" });
  assert.equal(wrongMode.ok, false);
  assert.ok(wrongMode.errors.some((error) => error.includes("master mode requires")));
});

test("border key detector uses the actual border instead of the requested color", () => {
  const data = Buffer.from([
    251, 3, 249, 255,
    251, 3, 249, 255,
    251, 3, 249, 255,
    251, 3, 249, 255,
  ]);
  assert.deepEqual(detectBorderChromaKey(data, 2, 2), {
    red: 251,
    green: 3,
    blue: 249,
  });
});
