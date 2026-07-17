import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import {
  characterConfigPath,
  createDefaultCharacterConfig,
  validateCharacterConfig,
} from "./config.mjs";

function characterPrompt(config) {
  return `# ${config.displayName} (${config.id}) battle sprite brief

## Shared visual contract

- Stylized Three Kingdoms pixel-art humanoid; same body scale, camera, lighting, outline weight, and palette discipline as the shared humanoid base.
- Full body and every weapon/prop visible in all four poses. Keep the feet at a consistent source baseline.
- Except for a settled defeat pose, no weapon, cape, or effect pixel may extend below the boots; the lowest opaque body line is the ground anchor.
- Exactly four clearly separated left-to-right poses per clip. Do not use equal-width cell assumptions; leave visible empty space between figures.
- Flat chroma background reaching every outer border. Preferred key is #ff00ff, but the packer auto-samples the actual border color.
- No text, labels, UI, scenery, floor, shadow, particles crossing into another pose, cropped body parts, extra limbs, duplicate people, gradients, blur, semi-transparent glow, or baked background.

## Identity lock

- Character: ${config.displayName}
- Face and headgear: define the exact face shape, hair, facial hair, and headgear before generation.
- Build and silhouette: define height, build, shoulder width, and the one feature readable at 0.75x runtime scale.
- Costume: define the same armor layers, cloth shapes, and ornaments for every clip.
- Weapon: define the exact weapon, hand, grip, blade direction, and relative length.
- Palette: define one dominant color, one secondary color, skin tone, and metal color.
- Facing: keep the same 3/4 battle camera facing screen-right.
- Preserve the same face, hair/headgear, costume silhouette, equipment, proportions, dominant colors, and facing direction in every clip.
- Use the shared humanoid base as the scale and foot-placement reference, not as a finished character identity.

## Six clips (four frames each)

1. idle (row 0): subtle breathing and cloth motion; planted feet.
2. move (row 1): compact forward travel cycle; readable weight shift.
3. attack (row 2): anticipation, strike, impact, recovery.
4. cast (row 3): gather, channel, release, recovery; keep effects close to the body.
5. hit (row 4): brace, recoil, peak reaction, recover without changing identity.
6. defeat (row 5): stagger, collapse, settle, final still pose; remain inside frame.

Create each clip at the source path declared in manifest.json. Run pack only after idle exists; auto mode emits a 384x96 idle-only sheet for one clip, then upgrades to a 384x576 master sheet once a second authored clip exists. Missing master rows are filled with the idle strip for safe Phaser playback and are reported as idle-filled QA rows.
`;
}

function pendingQa(config) {
  return {
    version: 1,
    id: config.id,
    status: "pending",
    asset: config.output,
    mode: null,
    rowCount: 0,
    authoredClips: [],
    idleFilledClips: [],
    sha256: null,
    manualReview: {
      status: "pending",
      reviewedAt: null,
      reviewer: null,
      notes: [],
    },
    errors: [],
    frames: [],
  };
}

async function writeScaffoldFile(path, contents, force) {
  await writeFile(path, contents, {
    encoding: "utf8",
    flag: force ? "w" : "wx",
  });
}

async function assertScaffoldPathsAvailable(paths) {
  for (const path of paths) {
    try {
      await access(path);
      throw new Error(`Scaffold file already exists: ${path}`);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        continue;
      }
      throw error;
    }
  }
}

export async function scaffoldCharacter(
  slug,
  { cwd = process.cwd(), displayName = slug, force = false } = {},
) {
  const config = validateCharacterConfig(createDefaultCharacterConfig(slug, displayName));
  const manifestPath = characterConfigPath(slug, cwd);
  const directory = dirname(manifestPath);
  const promptPath = join(directory, "prompt.md");
  const qaPath = join(directory, "qa-report.json");
  await mkdir(directory, { recursive: true });
  if (!force) {
    await assertScaffoldPathsAvailable([manifestPath, promptPath, qaPath]);
  }
  await writeScaffoldFile(manifestPath, `${JSON.stringify(config, null, 2)}\n`, force);
  await writeScaffoldFile(promptPath, characterPrompt(config), force);
  await writeScaffoldFile(qaPath, `${JSON.stringify(pendingQa(config), null, 2)}\n`, force);
  return {
    config,
    path: manifestPath,
    promptPath,
    qaPath,
    relativePath: relative(cwd, directory),
  };
}
