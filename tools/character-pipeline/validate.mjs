import { createHash } from "node:crypto";
import { access, readFile, readdir } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import sharp from "sharp";
import {
  BATTLE_CLIP_IDS,
  DEFAULT_CHARACTER_SPEC,
  PNG_SIGNATURE,
} from "./constants.mjs";

function addError(report, message) {
  report.errors.push(message);
  report.ok = false;
}

function readIhdr(buffer) {
  if (buffer.length < 29) {
    throw new Error("file is too short to contain a PNG IHDR chunk");
  }
  if (!PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)) {
    throw new Error("PNG signature is missing");
  }
  if (buffer.subarray(12, 16).toString("ascii") !== "IHDR") {
    throw new Error("IHDR must be the first PNG chunk");
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
  };
}

function isMagentaFringe(red, green, blue, alpha) {
  return alpha > 8
    && red > 120
    && blue > 120
    && red - green > 40
    && blue - green > 40;
}

function analyzeFrame(data, sheetWidth, row, frameIndex, spec) {
  const { frameWidth, frameHeight, alphaThreshold } = spec;
  let visiblePixels = 0;
  let transparentRgbPixels = 0;
  let magentaFringePixels = 0;
  let boundaryPixels = 0;
  let minX = frameWidth;
  let minY = frameHeight;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < frameHeight; y += 1) {
    for (let x = 0; x < frameWidth; x += 1) {
      const sheetX = frameIndex * frameWidth + x;
      const sheetY = row * frameHeight + y;
      const offset = (sheetY * sheetWidth + sheetX) * 4;
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const alpha = data[offset + 3];
      if (alpha === 0 && (red !== 0 || green !== 0 || blue !== 0)) {
        transparentRgbPixels += 1;
      }
      if (isMagentaFringe(red, green, blue, alpha)) {
        magentaFringePixels += 1;
      }
      if (alpha <= alphaThreshold) {
        continue;
      }
      visiblePixels += 1;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      if (x === 0 || x === frameWidth - 1 || y === 0 || y === frameHeight - 1) {
        boundaryPixels += 1;
      }
    }
  }

  return {
    clip: BATTLE_CLIP_IDS[row],
    row,
    index: frameIndex,
    globalIndex: row * spec.frameCount + frameIndex,
    visiblePixels,
    coverage: visiblePixels / (frameWidth * frameHeight),
    baseline: maxY,
    bounds: maxX < 0 ? null : { minX, minY, maxX, maxY },
    boundaryPixels,
    transparentRgbPixels,
    magentaFringePixels,
  };
}

function expectedRowCount(spec, encodedHeight) {
  if (spec.sheetMode === "master") {
    return BATTLE_CLIP_IDS.length;
  }
  if (spec.sheetMode === "idle-only") {
    return 1;
  }
  if (encodedHeight === spec.frameHeight) {
    return 1;
  }
  return encodedHeight === BATTLE_CLIP_IDS.length * spec.frameHeight
    ? BATTLE_CLIP_IDS.length
    : 0;
}

export async function validateSprite(path, overrides = {}) {
  const spec = { ...DEFAULT_CHARACTER_SPEC, ...overrides };
  const report = {
    path,
    name: basename(path),
    ok: true,
    mode: "unknown",
    rowCount: 0,
    authoredClips: [],
    idleFilledClips: [],
    sha256: null,
    errors: [],
    frames: [],
  };

  try {
    const encoded = await readFile(path);
    report.sha256 = createHash("sha256").update(encoded).digest("hex");
    const ihdr = readIhdr(encoded);
    const expectedWidth = spec.frameCount * spec.frameWidth;
    const rowCount = expectedRowCount(spec, ihdr.height);
    report.rowCount = rowCount;
    report.mode = rowCount === 1 ? "idle-only" : rowCount === BATTLE_CLIP_IDS.length ? "master" : "partial";
    if (ihdr.width !== expectedWidth) {
      addError(report, `IHDR width must be ${expectedWidth}; received ${ihdr.width}.`);
    }
    const expectedHeight = rowCount * spec.frameHeight;
    if (rowCount !== 1 && rowCount !== BATTLE_CLIP_IDS.length) {
      addError(
        report,
        `IHDR height must be ${spec.frameHeight} (idle-only) or ${BATTLE_CLIP_IDS.length * spec.frameHeight} (master); received ${ihdr.height}.`,
      );
    } else if (ihdr.height !== expectedHeight) {
      addError(
        report,
        `${spec.sheetMode ?? "auto"} mode requires IHDR height ${expectedHeight}; received ${ihdr.height}.`,
      );
    }
    if (ihdr.bitDepth !== 8 || ihdr.colorType !== 6) {
      addError(
        report,
        `PNG must be 8-bit RGBA (IHDR color type 6); received depth ${ihdr.bitDepth}, type ${ihdr.colorType}.`,
      );
    }

    const decoded = await sharp(encoded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (
      decoded.info.width !== expectedWidth
      || decoded.info.height !== ihdr.height
      || (rowCount !== 1 && rowCount !== BATTLE_CLIP_IDS.length)
      || ihdr.height !== expectedHeight
    ) {
      addError(report, "Decoded dimensions do not match the battle sprite specification.");
      return report;
    }

    const rowByteLength = decoded.info.width * spec.frameHeight * 4;
    const idleRow = decoded.data.subarray(0, rowByteLength);
    for (let row = 0; row < rowCount; row += 1) {
      const id = BATTLE_CLIP_IDS[row];
      const rowData = decoded.data.subarray(row * rowByteLength, (row + 1) * rowByteLength);
      if (row > 0 && rowData.equals(idleRow)) {
        report.idleFilledClips.push(id);
      } else {
        report.authoredClips.push(id);
      }
    }

    for (let row = 0; row < rowCount; row += 1) {
      for (let frame = 0; frame < spec.frameCount; frame += 1) {
        const metrics = analyzeFrame(decoded.data, decoded.info.width, row, frame, spec);
        report.frames.push(metrics);
        const frameLabel = `${metrics.clip ?? `row-${row}`} frame ${frame}`;
        if (metrics.visiblePixels === 0) {
          addError(report, `${frameLabel}: no visible pixels found.`);
        }
        if (metrics.boundaryPixels > 0) {
          addError(report, `${frameLabel}: ${metrics.boundaryPixels} visible pixels touch the alpha boundary.`);
        }
        if (metrics.transparentRgbPixels > 0) {
          addError(
            report,
            `${frameLabel}: ${metrics.transparentRgbPixels} fully transparent pixels retain RGB data.`,
          );
        }
        if (metrics.magentaFringePixels > 0) {
          addError(report, `${frameLabel}: ${metrics.magentaFringePixels} magenta fringe pixels remain.`);
        }
        if (metrics.coverage < spec.coverageMin || metrics.coverage > spec.coverageMax) {
          addError(
            report,
            `${frameLabel}: coverage ${metrics.coverage.toFixed(3)} is outside ${spec.coverageMin}..${spec.coverageMax}.`,
          );
        }
        if (metrics.baseline !== spec.baseline) {
          addError(report, `${frameLabel}: baseline is ${metrics.baseline}; expected ${spec.baseline}.`);
        }
      }
    }
  } catch (error) {
    addError(report, error instanceof Error ? error.message : String(error));
  }

  return report;
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function listBattleSprites(cwd = process.cwd()) {
  const directory = resolve(cwd, "public", "assets", "heroes", "battle");
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === ".png")
    .map((entry) => resolve(directory, entry.name));
  const humanoidTemplate = resolve(
    cwd,
    "tools",
    "character-pipeline",
    "templates",
    "humanoid-base-idle.png",
  );
  if (await pathExists(humanoidTemplate)) {
    paths.push(humanoidTemplate);
  }
  return paths.sort();
}

export function formatValidationReport(report) {
  const prefix = report.ok ? "PASS" : "FAIL";
  const lines = [`${prefix} ${report.path} (${report.mode}, ${report.rowCount} row${report.rowCount === 1 ? "" : "s"})`];
  for (const frame of report.frames) {
    lines.push(
      `  ${frame.clip ?? `row-${frame.row}`}[${frame.index}]: coverage=${frame.coverage.toFixed(3)} baseline=${frame.baseline} bounds=${frame.bounds === null ? "empty" : `${frame.bounds.minX},${frame.bounds.minY}..${frame.bounds.maxX},${frame.bounds.maxY}`}`,
    );
  }
  for (const error of report.errors) {
    lines.push(`  ERROR ${error}`);
  }
  return lines.join("\n");
}
