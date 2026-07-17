#!/usr/bin/env node
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { loadCharacterConfig } from "./config.mjs";
import { packCharacter } from "./pack.mjs";
import { writeQaReport } from "./qa.mjs";
import { scaffoldCharacter } from "./scaffold.mjs";
import {
  formatValidationReport,
  listBattleSprites,
  validateSprite,
} from "./validate.mjs";

function parseArguments(args) {
  const positionals = [];
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (!value.startsWith("--")) {
      positionals.push(value);
      continue;
    }
    const key = value.slice(2);
    const next = args[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      options[key] = next;
      index += 1;
    } else {
      options[key] = true;
    }
  }
  return { positionals, options };
}

function printHelp() {
  console.log(`Character battle-sprite pipeline

Usage:
  npm run character:new -- <id> [--name <display name>] [--force]
  npm run character:pack -- <id-or-config.json>
  npm run character:validate -- [<id-or-png-or-config.json> ...] [--json]

Auto mode emits a 384x96 idle-only RGBA sheet for one authored clip and a 384x576
master sheet (4 columns x 6 clip rows) for two or more clips. Every 96x96 frame uses
baseline y=89; missing master rows are filled with the normalized idle strip.`);
}

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function resolveValidationTarget(target, cwd) {
  const directPath = resolve(cwd, target);
  if (target.endsWith(".png") && await fileExists(directPath)) {
    return { path: directPath, spec: {}, config: null };
  }
  try {
    const { config } = await loadCharacterConfig(target, cwd);
    return { path: resolve(cwd, config.output), spec: config, config };
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
    const fallback = resolve(cwd, "public", "assets", "heroes", "battle", `${target}.png`);
    if (await fileExists(fallback)) {
      return { path: fallback, spec: {}, config: null };
    }
    throw error;
  }
}

async function main() {
  const [command, ...rawArgs] = process.argv.slice(2);
  const { positionals, options } = parseArguments(rawArgs);
  const cwd = process.cwd();

  if (command === undefined || command === "help" || options.help) {
    printHelp();
    return;
  }
  if (command === "new") {
    const slug = positionals[0];
    if (slug === undefined) {
      throw new Error("character:new requires an id.");
    }
    const result = await scaffoldCharacter(slug, {
      cwd,
      displayName: typeof options.name === "string" ? options.name : slug,
      force: options.force === true,
    });
    console.log(`Created ${result.relativePath}`);
    console.log(`Prompt ${result.promptPath}`);
    console.log(`1. Create ${result.config.clips.idle.source}`);
    console.log(`2. Run npm run character:pack -- ${slug}`);
    return;
  }
  if (command === "pack") {
    const target = positionals[0];
    if (target === undefined) {
      throw new Error("character:pack requires an id or config path.");
    }
    const { config } = await loadCharacterConfig(target, cwd);
    const result = await packCharacter(config, { cwd });
    await writeQaReport(config, result.validation, cwd);
    console.log(`Packed ${result.output}`);
    console.log(`Preview ${result.preview}`);
    console.log(`Mode ${result.outputMode}; ${result.sheetWidth}x${result.sheetHeight}.`);
    console.log(`Authored clips: ${result.authoredClipIds.join(", ")}.`);
    console.log(`Idle-filled clips: ${result.idleFilledClipIds.join(", ") || "none"}.`);
    console.log(formatValidationReport(result.validation));
    if (config.output.startsWith("public/assets/heroes/battle/")) {
      console.log(
        `After manual QA passes, add ${config.id} to SHIPPED_BATTLE_SPRITE_HERO_IDS before shipping.`,
      );
    }
    return;
  }
  if (command === "validate") {
    const targets = positionals.length === 0
      ? (await listBattleSprites(cwd)).map((path) => ({ path, spec: {}, config: null }))
      : await Promise.all(positionals.map((target) => resolveValidationTarget(target, cwd)));
    const reports = [];
    for (const target of targets) {
      const report = await validateSprite(target.path, target.spec);
      reports.push(report);
      if (target.config !== null) {
        await writeQaReport(target.config, report, cwd);
      }
    }
    if (options.json) {
      console.log(JSON.stringify(reports, null, 2));
    } else {
      console.log(reports.map(formatValidationReport).join("\n\n"));
    }
    if (reports.some((report) => !report.ok)) {
      process.exitCode = 1;
    }
    return;
  }
  throw new Error(`Unknown command "${command}".`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
