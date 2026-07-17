# Character battle-sprite pipeline

This local CLI turns four-pose character sources into the battle runtime contract:

- a compatible one-row `384x96` sheet or a six-row `384x576` master;
- four `96x96` RGBA frames per clip;
- feet aligned to `y=89`;
- one transparent pixel around every frame;
- nearest-neighbor `4x` review preview;
- no transparent RGB payload or magenta chroma fringe.

## Repeatable workflow

```powershell
npm run character:new -- zhang-fei --name "장비"
# Create references/generated/zhang-fei-idle-source.png from the shared humanoid guide.
npm run character:pack -- zhang-fei
npm run character:validate -- zhang-fei
```

`character:new` writes `tools/character-pipeline/characters/<id>/manifest.json`,
`prompt.md`, and deterministic `qa-report.json`. The source may contain real
transparency or an opaque chroma-key background, including an opaque RGBA PNG. The actual border color is sampled automatically;
an explicit manifest key is only an override. Poses do not need equal-width cells:
the packer labels connected alpha components, selects the four largest figures, groups
detached accessories by horizontal proximity, applies one common scale, aligns the lower
foot-band median to the frame anchor, and writes both runtime and preview PNGs. Sources with
meaningful alpha skip chroma removal; opaque sources use a border-sampled key unless the manifest overrides it.

With only `idle`, auto mode writes the compatible `384x96` sheet. Once two or more authored
clips exist, it writes the `384x576` six-row master. Missing rows are exact idle-strip copies
so Phaser never plays transparent frames; QA distinguishes authored and idle-filled clips.

Run `npm run character:validate` without an id to validate every shipped battle PNG,
including Guan Yu and Liu Bei. Use `--json` for CI-readable output. Manifest-targeted
validation writes the asset SHA-256. It preserves the human `manualReview` decision
and notes for the same asset hash, and resets review to pending when the PNG changes.

Tune per-character paths or thresholds in its JSON only when the standard defaults cannot
fit a genuinely unusual silhouette. Keep `frameCount`, frame size, and baseline fixed unless
the Phaser runtime contract changes at the same time.
