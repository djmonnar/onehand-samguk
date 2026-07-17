# 장비 (zhang-fei) battle sprite brief

## Shared visual contract

- Stylized Three Kingdoms pixel-art humanoid; same body scale, camera, lighting, outline weight, and palette discipline as the shared humanoid base.
- Full body and every weapon/prop visible in all four poses. Keep the feet at a consistent source baseline.
- Except for a settled defeat pose, no weapon, cape, or effect pixel may extend below the boots; the lowest opaque body line is the ground anchor.
- Exactly four clearly separated left-to-right poses per clip. Do not use equal-width cell assumptions; leave visible empty space between figures.
- Flat chroma background reaching every outer border. Preferred key is #ff00ff, but the packer auto-samples the actual border color.
- No text, labels, UI, scenery, floor, shadow, particles crossing into another pose, cropped body parts, extra limbs, duplicate people, gradients, blur, semi-transparent glow, or baked background.

## Identity lock

- Character: 장비
- Face and headgear: fierce broad adult East Asian face, thick brows, round intense eyes, short dense black beard, tied dark hair under a compact black-red warrior headpiece.
- Build and silhouette: stocky, exceptionally broad-shouldered tank; the short beard and long serpent spear must remain readable at 0.75x runtime scale.
- Costume: dark charcoal lamellar armor over muted crimson cloth, heavy bracers and boots, restrained bronze trim, no green robe or commander cape.
- Weapon: long Zhangba Serpent Spear held in both hands, sinuous dark-steel spearhead consistently pointing forward; never replace it with a guandao or straight sword.
- Palette: charcoal, oxblood crimson, warm skin, muted bronze, dark steel.
- Facing: same 3/4 battle camera facing screen-right in every clip.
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
