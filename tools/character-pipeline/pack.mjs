import { randomUUID } from "node:crypto";
import { access, mkdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import sharp from "sharp";
import { resolveConfigPaths, validateCharacterConfig } from "./config.mjs";
import { BATTLE_CLIP_IDS } from "./constants.mjs";
import { validateSprite } from "./validate.mjs";

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function parseHexColor(value) {
  return {
    red: Number.parseInt(value.slice(1, 3), 16),
    green: Number.parseInt(value.slice(3, 5), 16),
    blue: Number.parseInt(value.slice(5, 7), 16),
  };
}

export function detectBorderChromaKey(data, width, height) {
  const samples = [];
  const borderDepth = Math.max(1, Math.min(3, Math.floor(Math.min(width, height) / 4)));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (
        x >= borderDepth
        && x < width - borderDepth
        && y >= borderDepth
        && y < height - borderDepth
      ) {
        continue;
      }
      const offset = (y * width + x) * 4;
      if (data[offset + 3] > 0) {
        samples.push([data[offset], data[offset + 1], data[offset + 2]]);
      }
    }
  }
  if (samples.length === 0) {
    throw new Error("Cannot auto-detect chroma key from a fully transparent border.");
  }
  const median = (channel) => {
    const values = samples.map((sample) => sample[channel]).sort((left, right) => left - right);
    return values[Math.floor(values.length / 2)];
  };
  return { red: median(0), green: median(1), blue: median(2) };
}

function smoothstep(value) {
  return value * value * (3 - 2 * value);
}

export function removeChromaKey(data, config, keyOverride) {
  const output = Buffer.alloc(data.length);
  const key = keyOverride ?? parseHexColor(config.chromaKey);
  const low = config.chromaTransparentDistance;
  const high = config.chromaOpaqueDistance;

  for (let offset = 0; offset < data.length; offset += 4) {
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const sourceAlpha = data[offset + 3] / 255;
    const distance = Math.hypot(red - key.red, green - key.green, blue - key.blue);
    const linearMatte = Math.max(0, Math.min(1, (distance - low) / (high - low)));
    const matte = smoothstep(linearMatte) * sourceAlpha;
    const alpha = clampByte(matte * 255);
    if (alpha <= 1) {
      continue;
    }

    const safeMatte = Math.max(matte, 0.08);
    let foregroundRed = clampByte((red - key.red * (1 - matte)) / safeMatte);
    let foregroundGreen = clampByte((green - key.green * (1 - matte)) / safeMatte);
    let foregroundBlue = clampByte((blue - key.blue * (1 - matte)) / safeMatte);

    if (alpha < 250) {
      const magentaExcess = Math.max(
        0,
        Math.min(foregroundRed, foregroundBlue) - foregroundGreen,
      );
      foregroundRed = clampByte(foregroundRed - magentaExcess);
      foregroundBlue = clampByte(foregroundBlue - magentaExcess);
    }
    output[offset] = foregroundRed;
    output[offset + 1] = foregroundGreen;
    output[offset + 2] = foregroundBlue;
    output[offset + 3] = alpha;
  }

  return output;
}

function sanitizeAlpha(data) {
  const output = Buffer.from(data);
  for (let offset = 0; offset < output.length; offset += 4) {
    if (output[offset + 3] === 0) {
      output[offset] = 0;
      output[offset + 1] = 0;
      output[offset + 2] = 0;
    }
  }
  return output;
}

function hasMeaningfulTransparency(data) {
  for (let offset = 3; offset < data.length; offset += 4) {
    if (data[offset] < 250) {
      return true;
    }
  }
  return false;
}

function connectedComponents(data, width, height, alphaThreshold) {
  const pixelCount = width * height;
  const labels = new Uint32Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  const components = [];
  let nextLabel = 0;

  for (let start = 0; start < pixelCount; start += 1) {
    if (labels[start] !== 0 || data[start * 4 + 3] <= alphaThreshold) {
      continue;
    }
    nextLabel += 1;
    let head = 0;
    let tail = 1;
    queue[0] = start;
    labels[start] = nextLabel;
    const component = {
      label: nextLabel,
      count: 0,
      minX: width,
      minY: height,
      maxX: -1,
      maxY: -1,
      sumX: 0,
    };

    while (head < tail) {
      const pixel = queue[head];
      head += 1;
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      component.count += 1;
      component.minX = Math.min(component.minX, x);
      component.maxX = Math.max(component.maxX, x);
      component.minY = Math.min(component.minY, y);
      component.maxY = Math.max(component.maxY, y);
      component.sumX += x;

      const minNeighborX = Math.max(0, x - 1);
      const maxNeighborX = Math.min(width - 1, x + 1);
      const minNeighborY = Math.max(0, y - 1);
      const maxNeighborY = Math.min(height - 1, y + 1);
      for (let neighborY = minNeighborY; neighborY <= maxNeighborY; neighborY += 1) {
        for (let neighborX = minNeighborX; neighborX <= maxNeighborX; neighborX += 1) {
          const neighbor = neighborY * width + neighborX;
          if (
            labels[neighbor] === 0
            && data[neighbor * 4 + 3] > alphaThreshold
          ) {
            labels[neighbor] = nextLabel;
            queue[tail] = neighbor;
            tail += 1;
          }
        }
      }
    }
    components.push(component);
  }

  return { labels, components };
}

function groupComponents(components, frameCount) {
  if (components.length < frameCount) {
    throw new Error(
      `Detected only ${components.length} foreground components; expected at least ${frameCount}.`,
    );
  }
  const main = [...components]
    .sort((left, right) => right.count - left.count)
    .slice(0, frameCount)
    .sort((left, right) => left.sumX / left.count - right.sumX / right.count);
  const centers = main.map((component) => component.sumX / component.count);
  const totalPixels = components.reduce((sum, component) => sum + component.count, 0);
  const minimumAccessorySize = Math.max(3, Math.round(totalPixels * 0.00002));
  const labelToGroup = new Int32Array(components.length + 1);
  labelToGroup.fill(-1);

  for (let group = 0; group < main.length; group += 1) {
    labelToGroup[main[group].label] = group;
  }

  for (const component of components) {
    if (labelToGroup[component.label] >= 0) {
      continue;
    }
    if (component.count < minimumAccessorySize) {
      continue;
    }
    const center = component.sumX / component.count;
    let nearestGroup = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let group = 0; group < centers.length; group += 1) {
      const distance = Math.abs(center - centers[group]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestGroup = group;
      }
    }
    labelToGroup[component.label] = nearestGroup;
  }

  const groups = Array.from({ length: frameCount }, (_, index) => ({
    index,
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: -1,
    maxY: -1,
  }));
  for (const component of components) {
    const groupIndex = labelToGroup[component.label];
    if (groupIndex < 0) {
      continue;
    }
    const group = groups[groupIndex];
    group.minX = Math.min(group.minX, component.minX);
    group.minY = Math.min(group.minY, component.minY);
    group.maxX = Math.max(group.maxX, component.maxX);
    group.maxY = Math.max(group.maxY, component.maxY);
  }
  if (groups.some((group) => group.maxX < 0)) {
    throw new Error("Could not map every requested frame to a foreground figure.");
  }
  return { groups, labelToGroup };
}

function extractGroup(
  data,
  labels,
  sourceWidth,
  group,
  groupIndex,
  labelToGroup,
  alphaThreshold,
) {
  const width = group.maxX - group.minX + 1;
  const height = group.maxY - group.minY + 1;
  const output = Buffer.alloc(width * height * 4);
  const footXs = [];
  const footBandStart = group.maxY - Math.max(3, Math.round(height * 0.08));

  for (let sourceY = group.minY; sourceY <= group.maxY; sourceY += 1) {
    for (let sourceX = group.minX; sourceX <= group.maxX; sourceX += 1) {
      const sourcePixel = sourceY * sourceWidth + sourceX;
      const label = labels[sourcePixel];
      if (labelToGroup[label] !== groupIndex) {
        continue;
      }
      const sourceOffset = sourcePixel * 4;
      const targetOffset = ((sourceY - group.minY) * width + sourceX - group.minX) * 4;
      data.copy(output, targetOffset, sourceOffset, sourceOffset + 4);
      if (sourceY >= footBandStart && data[sourceOffset + 3] > alphaThreshold) {
        footXs.push(sourceX - group.minX);
      }
    }
  }

  footXs.sort((left, right) => left - right);
  return {
    data: output,
    width,
    height,
    footAnchor: footXs.length === 0
      ? Math.round(width / 2)
      : footXs[Math.floor(footXs.length / 2)],
  };
}

function extractFrames(keyed, width, height, config) {
  const { labels, components } = connectedComponents(
    keyed,
    width,
    height,
    config.alphaThreshold,
  );
  const { groups, labelToGroup } = groupComponents(components, config.frameCount);
  const extracted = groups.map((group, groupIndex) => (
    extractGroup(
      keyed,
      labels,
      width,
      group,
      groupIndex,
      labelToGroup,
      config.alphaThreshold,
    )
  ));
  return { figures: extracted, componentCount: components.length };
}

function commonFigureScale(extractedClips, config) {
  const figures = extractedClips.flatMap((clip) => clip.figures);
  const largestWidth = Math.max(...figures.map((figure) => figure.width));
  const largestHeight = Math.max(...figures.map((figure) => figure.height));
  return Math.min(
    config.targetWidth / largestWidth,
    config.targetHeight / largestHeight,
  );
}

async function renderFrames(figures, config, scale) {
  const sheetWidth = config.frameCount * config.frameWidth;
  const sheet = Buffer.alloc(sheetWidth * config.frameHeight * 4);
  const placements = [];

  for (let frame = 0; frame < figures.length; frame += 1) {
    const figure = figures[frame];
    const resizedWidth = Math.max(1, Math.round(figure.width * scale));
    const resizedHeight = Math.max(1, Math.round(figure.height * scale));
    const resized = await sharp(figure.data, {
      raw: { width: figure.width, height: figure.height, channels: 4 },
    })
      .resize(resizedWidth, resizedHeight, { kernel: "nearest" })
      .raw()
      .toBuffer();
    const scaledFootAnchor = Math.round(figure.footAnchor * scale);
    let frameX = config.footAnchorX - scaledFootAnchor;
    frameX = Math.max(1, Math.min(config.frameWidth - resizedWidth - 1, frameX));
    const frameY = config.baseline - resizedHeight + 1;
    if (frameY < 1) {
      throw new Error(`Frame ${frame} does not fit above baseline ${config.baseline}.`);
    }

    for (let y = 0; y < resizedHeight; y += 1) {
      for (let x = 0; x < resizedWidth; x += 1) {
        const sourceOffset = (y * resizedWidth + x) * 4;
        if (resized[sourceOffset + 3] === 0) {
          continue;
        }
        const sheetX = frame * config.frameWidth + frameX + x;
        const sheetY = frameY + y;
        const targetOffset = (sheetY * sheetWidth + sheetX) * 4;
        resized.copy(sheet, targetOffset, sourceOffset, sourceOffset + 4);
      }
    }
    placements.push({ frame, x: frameX, y: frameY, width: resizedWidth, height: resizedHeight });
  }

  return { sheet, sheetWidth, placements, scale };
}

async function pathExists(path) {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function packClip(source, config) {
  const input = sharp(source);
  const metadata = await input.metadata();
  const decoded = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let keyed;
  let chromaKey = null;
  const alphaKeySkipped = metadata.hasAlpha === true && hasMeaningfulTransparency(decoded.data);
  if (alphaKeySkipped) {
    keyed = sanitizeAlpha(decoded.data);
  } else {
    chromaKey = config.chromaKey === "auto"
      ? detectBorderChromaKey(decoded.data, decoded.info.width, decoded.info.height)
      : parseHexColor(config.chromaKey);
    keyed = removeChromaKey(decoded.data, config, chromaKey);
  }
  const extracted = extractFrames(
    keyed,
    decoded.info.width,
    decoded.info.height,
    config,
  );
  return {
    ...extracted,
    chromaKey,
    sourceHadAlpha: metadata.hasAlpha === true,
    alphaKeySkipped,
  };
}

function copyRow(source, target, row, rowByteLength) {
  source.copy(target, row * rowByteLength, 0, rowByteLength);
}

function temporarySibling(path, kind, transactionId) {
  return join(
    dirname(path),
    `.${basename(path)}.${transactionId}.${kind}.tmp.png`,
  );
}

async function replaceFilesTransactionally(pairs, transactionId) {
  const states = pairs.map(({ temporaryPath, finalPath }) => ({
    temporaryPath,
    finalPath,
    backupPath: join(
      dirname(finalPath),
      `.${basename(finalPath)}.${transactionId}.backup`,
    ),
    backedUp: false,
    installed: false,
  }));

  try {
    for (const state of states) {
      if (await pathExists(state.finalPath)) {
        await rename(state.finalPath, state.backupPath);
        state.backedUp = true;
      }
    }
    for (const state of states) {
      await rename(state.temporaryPath, state.finalPath);
      state.installed = true;
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const state of [...states].reverse()) {
      try {
        if (state.installed) {
          await rm(state.finalPath, { force: true });
        }
        if (state.backedUp) {
          await rename(state.backupPath, state.finalPath);
        }
      } catch (rollbackError) {
        rollbackErrors.push(
          rollbackError instanceof Error ? rollbackError.message : String(rollbackError),
        );
      }
    }
    const cause = error instanceof Error ? error.message : String(error);
    const rollbackSuffix = rollbackErrors.length === 0
      ? ""
      : ` Rollback errors: ${rollbackErrors.join("; ")}`;
    throw new Error(`Could not replace packed character files: ${cause}.${rollbackSuffix}`);
  }

  for (const state of states) {
    if (state.backedUp) {
      await rm(state.backupPath, { force: true });
    }
  }
}

export async function packCharacter(inputConfig, { cwd = process.cwd() } = {}) {
  const config = validateCharacterConfig(inputConfig);
  const paths = resolveConfigPaths(config, cwd);
  const availableClipIds = [];
  for (const id of BATTLE_CLIP_IDS) {
    if (paths.clips[id] !== undefined && await pathExists(paths.clips[id].source)) {
      availableClipIds.push(id);
    }
  }
  if (!availableClipIds.includes("idle")) {
    throw new Error(`The idle source is required: ${paths.clips.idle.source}`);
  }
  const outputMode = config.sheetMode === "idle-only"
    || (config.sheetMode === "auto" && availableClipIds.length === 1)
    ? "idle-only"
    : "master";
  const authoredClipIds = outputMode === "idle-only" ? ["idle"] : availableClipIds;
  const extractedClips = {};
  for (const id of authoredClipIds) {
    extractedClips[id] = await packClip(paths.clips[id].source, config);
  }
  const sharedScale = commonFigureScale(Object.values(extractedClips), config);
  const packedClips = {};
  for (const id of authoredClipIds) {
    const extracted = extractedClips[id];
    const rendered = await renderFrames(extracted.figures, config, sharedScale);
    packedClips[id] = {
      ...rendered,
      componentCount: extracted.componentCount,
      chromaKey: extracted.chromaKey,
      sourceHadAlpha: extracted.sourceHadAlpha,
      alphaKeySkipped: extracted.alphaKeySkipped,
    };
  }
  const idle = packedClips.idle;
  const rowCount = outputMode === "idle-only" ? 1 : BATTLE_CLIP_IDS.length;
  const rowByteLength = idle.sheet.length;
  const master = Buffer.alloc(rowByteLength * rowCount);
  const idleFilledClipIds = [];
  for (let row = 0; row < rowCount; row += 1) {
    const id = BATTLE_CLIP_IDS[row];
    const clip = packedClips[id];
    if (clip === undefined) {
      idleFilledClipIds.push(id);
      copyRow(idle.sheet, master, row, rowByteLength);
    } else {
      copyRow(clip.sheet, master, row, rowByteLength);
    }
  }
  const sheetWidth = config.frameCount * config.frameWidth;
  const sheetHeight = rowCount * config.frameHeight;
  await mkdir(dirname(paths.output), { recursive: true });
  await mkdir(dirname(paths.preview), { recursive: true });
  const transactionId = randomUUID();
  const temporaryOutput = temporarySibling(paths.output, "runtime", transactionId);
  const temporaryPreview = temporarySibling(paths.preview, "preview", transactionId);
  let validation;
  try {
    await sharp(master, {
      raw: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
      },
    })
      .png({ compressionLevel: 9, palette: false })
      .toFile(temporaryOutput);
    await sharp(master, {
      raw: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
      },
    })
      .resize(
        sheetWidth * config.previewScale,
        sheetHeight * config.previewScale,
        { kernel: "nearest" },
      )
      .png({ compressionLevel: 9, palette: false })
      .toFile(temporaryPreview);

    validation = await validateSprite(temporaryOutput, {
      ...config,
      sheetMode: outputMode,
    });
    if (!validation.ok) {
      throw new Error(`Packed sprite failed validation:\n${validation.errors.join("\n")}`);
    }
    await replaceFilesTransactionally([
      { temporaryPath: temporaryOutput, finalPath: paths.output },
      { temporaryPath: temporaryPreview, finalPath: paths.preview },
    ], transactionId);
  } finally {
    await Promise.all([
      rm(temporaryOutput, { force: true }),
      rm(temporaryPreview, { force: true }),
    ]);
  }
  validation.path = paths.output;
  validation.name = basename(paths.output);
  return {
    ...paths,
    sheetWidth,
    sheetHeight,
    rowCount,
    outputMode,
    authoredClipIds,
    idleFilledClipIds,
    packedClips,
    validation,
  };
}
