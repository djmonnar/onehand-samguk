import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { characterConfigPath } from "./config.mjs";

function slash(path) {
  return path.replaceAll("\\", "/");
}

export const DEFAULT_MANUAL_REVIEW = Object.freeze({
  status: "pending",
  reviewedAt: null,
  reviewer: null,
  notes: [],
});

function normalizedManualReview(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULT_MANUAL_REVIEW };
  }
  return {
    status: ["pending", "pass", "fail"].includes(value.status)
      ? value.status
      : "pending",
    reviewedAt: typeof value.reviewedAt === "string" ? value.reviewedAt : null,
    reviewer: typeof value.reviewer === "string" ? value.reviewer : null,
    notes: Array.isArray(value.notes)
      ? value.notes.filter((note) => typeof note === "string")
      : [],
  };
}

export function deterministicQaReport(
  config,
  validation,
  cwd = process.cwd(),
  manualReview = DEFAULT_MANUAL_REVIEW,
) {
  return {
    version: 1,
    id: config.id,
    status: validation.ok ? "pass" : "fail",
    asset: slash(relative(cwd, resolve(validation.path))),
    mode: validation.mode,
    rowCount: validation.rowCount,
    authoredClips: validation.authoredClips,
    idleFilledClips: validation.idleFilledClips,
    sha256: validation.sha256,
    manualReview: normalizedManualReview(manualReview),
    errors: validation.errors,
    frames: validation.frames.map((frame) => ({
      clip: frame.clip,
      row: frame.row,
      index: frame.index,
      globalIndex: frame.globalIndex,
      coverage: Number(frame.coverage.toFixed(6)),
      baseline: frame.baseline,
      bounds: frame.bounds,
      boundaryPixels: frame.boundaryPixels,
      transparentRgbPixels: frame.transparentRgbPixels,
      magentaFringePixels: frame.magentaFringePixels,
    })),
  };
}

export async function writeQaReport(config, validation, cwd = process.cwd()) {
  const path = resolve(dirname(characterConfigPath(config.id, cwd)), "qa-report.json");
  await mkdir(dirname(path), { recursive: true });
  let manualReview = DEFAULT_MANUAL_REVIEW;
  try {
    const previous = JSON.parse(await readFile(path, "utf8"));
    if (previous.sha256 === validation.sha256) {
      manualReview = previous.manualReview;
    }
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
  const report = deterministicQaReport(config, validation, cwd, manualReview);
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return { path, report };
}
