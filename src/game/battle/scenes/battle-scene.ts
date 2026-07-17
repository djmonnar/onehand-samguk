import * as Phaser from "phaser";
import type {
  BattleSceneBridge,
  BattleViewEvent,
  BattleViewSnapshot,
  BattleViewSquad,
  SquadViewState,
} from "../adapters/battle-view";
import type { Lane } from "@/types";
import {
  type BattleSpriteClipDefinition,
  type BattleSpriteClipId,
  getBattleSpriteDefinition,
  getBattleSpriteClipFrameIndices,
  resolveAvailableBattleSpriteClip,
  shouldTransitionBattleSpriteClip,
} from "../presentation/battle-sprite-registry";
import {
  getBattleSpriteEventClipId,
  getBattleSpritePauseTransition,
} from "../presentation/battle-sprite-playback";

const WIDTH = 360;
const HEIGHT = 640;
const LANE_X: Readonly<Record<Lane, number>> = {
  left: 60,
  center: 180,
  right: 300,
};
const CLIP_BY_SQUAD_STATE: Readonly<Record<SquadViewState, BattleSpriteClipId>> = {
  idle: "idle",
  moving: "move",
  attacking: "attack",
  casting: "cast",
  stunned: "hit",
  defeated: "defeat",
};

interface SquadVisual {
  container: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Graphics;
  heroSprite?: Phaser.GameObjects.Sprite;
  activeHeroClipId?: BattleSpriteClipId;
  heroAnimationPausedBySnapshot?: boolean;
  soldierSprites: Phaser.GameObjects.Graphics[];
  hpBar: Phaser.GameObjects.Graphics;
  energyBar: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.Text;
}

export class BattleScene extends Phaser.Scene {
  private readonly bridge: BattleSceneBridge;
  private readonly visuals = new Map<string, SquadVisual>();
  private readonly renderedEventIds = new Set<string>();
  private reducedMotion = false;
  private warningOverlay?: Phaser.GameObjects.Graphics;
  private warningLabel?: Phaser.GameObjects.Text;

  constructor(bridge: BattleSceneBridge, reducedMotion = false) {
    super({ key: "one-hand-battle" });
    this.bridge = bridge;
    this.reducedMotion = reducedMotion;
  }

  preload(): void {
    const queuedTextureKeys = new Set<string>();
    for (const squad of this.bridge.getSnapshot().squads) {
      const definition = getBattleSpriteDefinition(squad.heroId);
      if (
        definition === undefined
        || squad.battleSpriteAsset === undefined
        || queuedTextureKeys.has(definition.textureKey)
        || this.textures.exists(definition.textureKey)
      ) {
        continue;
      }

      queuedTextureKeys.add(definition.textureKey);
      this.load.spritesheet(definition.textureKey, squad.battleSpriteAsset, {
        frameWidth: definition.frameWidth,
        frameHeight: definition.frameHeight,
      });
    }
  }

  create(): void {
    this.reducedMotion = this.reducedMotion
      || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    this.cameras.main.setRoundPixels(true);
    this.drawBattlefield();
    this.renderSnapshot(this.bridge.getSnapshot());
  }

  update(_time: number, delta: number): void {
    this.renderSnapshot(this.bridge.advance(delta));
  }

  private drawBattlefield(): void {
    const graphics = this.add.graphics();
    graphics.fillStyle(0x8e432e, 1);
    graphics.fillRect(0, 0, WIDTH, 150);
    graphics.fillStyle(0xd06c3d, 0.72);
    graphics.fillCircle(285, 70, 42);
    graphics.fillStyle(0x3c3b39, 1);
    graphics.fillRect(0, 150, WIDTH, HEIGHT - 150);

    for (let y = 156; y < HEIGHT; y += 24) {
      graphics.fillStyle(y % 48 === 12 ? 0x42413c : 0x343635, 0.9);
      graphics.fillRect(0, y, WIDTH, 12);
    }

    graphics.fillStyle(0x111922, 0.9);
    graphics.fillTriangle(0, 152, 68, 72, 122, 152);
    graphics.fillTriangle(82, 152, 170, 91, 230, 152);
    graphics.fillTriangle(200, 152, 293, 64, 360, 152);

    graphics.lineStyle(2, 0xd9a441, 0.26);
    graphics.lineBetween(120, 86, 120, 494);
    graphics.lineBetween(240, 86, 240, 494);

    graphics.lineStyle(1, 0xf4d27a, 0.18);
    for (let y = 170; y < 494; y += 35) {
      graphics.lineBetween(0, y, WIDTH, y);
    }

    (["left", "center", "right"] as const).forEach((lane) => {
      const label = lane === "left" ? "좌군" : lane === "center" ? "중군" : "우군";
      this.add.text(LANE_X[lane], 94, label, {
        fontFamily: '"Malgun Gothic", sans-serif',
        fontSize: "13px",
        fontStyle: "bold",
        color: "#ffe0a0",
        stroke: "#28160d",
        strokeThickness: 3,
      }).setOrigin(0.5).setDepth(2);
    });

    graphics.fillStyle(0x0a121b, 0.86);
    graphics.fillRect(0, 0, WIDTH, 82);
    graphics.fillRect(0, 494, WIDTH, 146);
    graphics.lineStyle(2, 0x76501e, 1);
    graphics.lineBetween(0, 82, WIDTH, 82);
    graphics.lineBetween(0, 494, WIDTH, 494);
  }

  private renderSnapshot(snapshot: BattleViewSnapshot): void {
    const visibleIds = new Set(snapshot.squads.map((squad) => squad.id));
    for (const squad of snapshot.squads) {
      this.renderSquad(squad, snapshot.elapsedMs, snapshot.paused);
    }
    for (const [id, visual] of this.visuals) {
      if (!visibleIds.has(id)) {
        visual.container.destroy(true);
        this.visuals.delete(id);
      }
    }

    this.renderWarning(snapshot);
    for (const event of snapshot.events) {
      this.renderEvent(event);
    }
    for (const visual of this.visuals.values()) {
      this.syncHeroAnimationPauseState(visual, snapshot.paused);
    }

    if (this.renderedEventIds.size > 240) {
      this.renderedEventIds.clear();
    }
  }

  private createSquadVisual(squad: BattleViewSquad): SquadVisual {
    const container = this.add.container(0, 0).setDepth(squad.side === "ally" ? 8 : 6);
    const soldiers = this.add.container(0, 0);
    const soldierSprites = this.createSoldiers(soldiers, squad);
    const body = this.add.graphics();
    const heroSprite = this.createHeroSprite(squad);
    body.setVisible(heroSprite === undefined);
    const hpBar = this.add.graphics();
    const energyBar = this.add.graphics();
    const name = this.add.text(0, -43, squad.name, {
      fontFamily: '"Malgun Gothic", sans-serif',
      fontSize: squad.isBoss ? "12px" : "10px",
      fontStyle: "bold",
      color: squad.side === "ally" ? "#e8ffd8" : "#ffe2c2",
      stroke: "#06090d",
      strokeThickness: 3,
    }).setOrigin(0.5);

    container.add([
      soldiers,
      body,
      ...(heroSprite === undefined ? [] : [heroSprite]),
      hpBar,
      energyBar,
      name,
    ]);
    const visual = {
      container,
      body,
      ...(heroSprite === undefined ? {} : { heroSprite }),
      soldierSprites,
      hpBar,
      energyBar,
      name,
    };
    this.visuals.set(squad.id, visual);
    return visual;
  }

  private renderSquad(
    squad: BattleViewSquad,
    elapsedMs: number,
    paused: boolean,
  ): void {
    const visual = this.visuals.get(squad.id) ?? this.createSquadVisual(squad);
    this.syncHeroAnimationPauseState(visual, paused);
    const attackBob = !this.reducedMotion && (squad.state === "attacking" || squad.state === "casting")
      ? Math.sin(elapsedMs / 70) * 3
      : 0;
    visual.container.setPosition(squad.x, squad.y + attackBob);
    visual.container.setAlpha(squad.alive ? 1 : 0.36);

    if (visual.heroSprite === undefined) {
      this.drawHero(visual.body, squad);
    } else {
      this.updateHeroSprite(visual, squad);
    }
    this.syncHeroAnimationPauseState(visual, paused);
    this.updateSoldiers(visual.soldierSprites, squad);
    this.drawBars(visual.hpBar, visual.energyBar, squad);
    visual.name.setText(squad.isBoss ? `BOSS · ${squad.name}` : squad.name);
  }

  private createHeroSprite(
    squad: BattleViewSquad,
  ): Phaser.GameObjects.Sprite | undefined {
    const definition = getBattleSpriteDefinition(squad.heroId);
    if (
      definition === undefined
      || squad.battleSpriteAsset === undefined
      || !this.textures.exists(definition.textureKey)
    ) {
      return undefined;
    }

    const texture = this.textures.get(definition.textureKey);
    const idleClip = resolveAvailableBattleSpriteClip(
      definition,
      "idle",
      (frame) => texture.has(String(frame)),
    );
    if (idleClip === undefined) {
      return undefined;
    }

    let sprite: Phaser.GameObjects.Sprite | undefined;
    try {
      const [firstFrame] = getBattleSpriteClipFrameIndices(
        idleClip,
        this.reducedMotion,
      );
      if (firstFrame === undefined) {
        return undefined;
      }

      sprite = this.add
        .sprite(0, 0, definition.textureKey, firstFrame)
        .setOrigin(0.5)
        .setScale(squad.isBoss ? 0.88 : 0.75);
      return sprite;
    } catch {
      sprite?.destroy();
      return undefined;
    }
  }

  private updateHeroSprite(visual: SquadVisual, squad: BattleViewSquad): void {
    this.transitionHeroSprite(
      visual,
      squad,
      CLIP_BY_SQUAD_STATE[squad.state],
    );
  }

  private transitionHeroSprite(
    visual: SquadVisual,
    squad: BattleViewSquad,
    preferredClipId: BattleSpriteClipId,
  ): void {
    const sprite = visual.heroSprite;
    const definition = getBattleSpriteDefinition(squad.heroId);
    if (sprite === undefined || definition === undefined) {
      return;
    }

    const texture = this.textures.get(definition.textureKey);
    const nextClip = resolveAvailableBattleSpriteClip(
      definition,
      preferredClipId,
      (frame) => texture.has(String(frame)),
    );
    if (nextClip === undefined) {
      return;
    }

    const currentClip = visual.activeHeroClipId === undefined
      ? undefined
      : definition.clips[visual.activeHeroClipId];
    if (
      !shouldTransitionBattleSpriteClip(
        currentClip,
        nextClip,
        sprite.anims.isPlaying,
        this.reducedMotion,
      )
    ) {
      return;
    }

    const [firstFrame] = getBattleSpriteClipFrameIndices(
      nextClip,
      this.reducedMotion,
    );
    if (firstFrame === undefined) {
      return;
    }

    try {
      if (this.reducedMotion) {
        sprite.anims.stop();
        sprite.setFrame(firstFrame);
      } else {
        this.ensureHeroAnimation(definition.textureKey, nextClip);
        if (!this.anims.exists(nextClip.animationKey)) {
          sprite.setFrame(firstFrame);
          return;
        }
        sprite.play(nextClip.animationKey);
      }
      visual.activeHeroClipId = nextClip.id;
    } catch {
      sprite.anims.stop();
      sprite.setFrame(firstFrame);
      visual.activeHeroClipId = nextClip.id;
    }
  }

  private ensureHeroAnimation(
    textureKey: string,
    clip: BattleSpriteClipDefinition,
  ): void {
    if (this.anims.exists(clip.animationKey)) {
      return;
    }

    this.anims.create({
      key: clip.animationKey,
      frames: this.anims.generateFrameNumbers(textureKey, {
        frames: [...clip.frameIndices],
      }),
      frameRate: clip.frameRate,
      repeat: clip.repeat,
    });
  }

  private syncHeroAnimationPauseState(
    visual: SquadVisual,
    snapshotPaused: boolean,
  ): void {
    const sprite = visual.heroSprite;
    if (sprite === undefined) {
      return;
    }

    const transition = getBattleSpritePauseTransition({
      snapshotPaused,
      animationIsPlaying: sprite.anims.isPlaying,
      pausedBySnapshot: visual.heroAnimationPausedBySnapshot ?? false,
    });
    if (transition.command === "pause") {
      sprite.anims.pause();
    } else if (transition.command === "resume") {
      sprite.anims.resume();
    }
    visual.heroAnimationPausedBySnapshot = transition.pausedBySnapshot;
  }

  private drawHero(graphics: Phaser.GameObjects.Graphics, squad: BattleViewSquad): void {
    graphics.clear();
    const ally = squad.side === "ally";
    const bodyColor = squad.isBoss ? 0xa77a21 : ally ? 0x20704c : 0x8c3425;
    const accent = squad.isBoss ? 0xf0c85b : ally ? 0xd7aa47 : 0xe2a04d;
    const size = squad.isBoss ? 1.18 : 1;

    graphics.fillStyle(0x11100f, 0.35);
    graphics.fillEllipse(0, 28, 50 * size, 13);
    graphics.fillStyle(bodyColor, 1);
    graphics.fillRect(-15 * size, -10 * size, 30 * size, 38 * size);
    graphics.fillStyle(accent, 1);
    graphics.fillRect(-17 * size, -9 * size, 5 * size, 31 * size);
    graphics.fillRect(12 * size, -9 * size, 5 * size, 31 * size);
    graphics.fillStyle(0xe0aa78, 1);
    graphics.fillCircle(0, -19 * size, 11 * size);
    graphics.fillStyle(0x17100e, 1);
    graphics.fillRect(-12 * size, -28 * size, 24 * size, 8 * size);
    graphics.fillStyle(accent, 1);
    graphics.fillRect(-8 * size, -31 * size, 16 * size, 4 * size);

    graphics.lineStyle(4, squad.troopType === "archer" ? 0xb2864c : 0xc3c9c5, 1);
    if (squad.troopType === "archer") {
      graphics.strokeCircle(20, -2, 14);
      graphics.lineBetween(20, -17, 20, 13);
    } else {
      graphics.lineBetween(20, -25, 20, 28);
      graphics.lineStyle(2, 0xf0e2b5, 1);
      graphics.lineBetween(15, -25, 25, -25);
    }

    if (squad.state === "stunned") {
      graphics.fillStyle(0xf4d27a, 1);
      graphics.fillCircle(-10, -41, 3);
      graphics.fillCircle(0, -45, 3);
      graphics.fillCircle(10, -41, 3);
    }
  }

  private createSoldiers(
    container: Phaser.GameObjects.Container,
    squad: BattleViewSquad,
  ): Phaser.GameObjects.Graphics[] {
    const offsets = [
      [-33, -6], [33, -6], [-39, 18], [39, 18], [-25, 31], [25, 31],
    ] as const;
    return offsets.map(([x, y]) => {
      const soldier = this.add.graphics({ x, y });
      soldier.fillStyle(squad.side === "ally" ? 0x245f43 : 0x703025, 1);
      soldier.fillRect(-5, -4, 10, 15);
      soldier.fillStyle(0xd5a275, 1);
      soldier.fillCircle(0, -8, 5);
      soldier.lineStyle(2, 0xaaa693, 1);
      soldier.lineBetween(7, -10, 7, 12);
      container.add(soldier);
      return soldier;
    });
  }

  private updateSoldiers(
    soldierSprites: Phaser.GameObjects.Graphics[],
    squad: BattleViewSquad,
  ): void {
    const ratio = squad.maxHp <= 0 ? 0 : Phaser.Math.Clamp(squad.hp / squad.maxHp, 0, 1);
    const soldierCount = squad.alive ? Math.max(1, Math.ceil(6 * ratio)) : 0;
    soldierSprites.forEach((soldier, index) => soldier.setVisible(index < soldierCount));
  }

  private drawBars(
    hpBar: Phaser.GameObjects.Graphics,
    energyBar: Phaser.GameObjects.Graphics,
    squad: BattleViewSquad,
  ): void {
    const width = squad.isBoss ? 78 : 64;
    const hpRatio = squad.maxHp <= 0 ? 0 : Phaser.Math.Clamp(squad.hp / squad.maxHp, 0, 1);
    const energyRatio = squad.maxEnergy <= 0
      ? 0
      : Phaser.Math.Clamp(squad.energy / squad.maxEnergy, 0, 1);

    hpBar.clear();
    hpBar.fillStyle(0x05080b, 1);
    hpBar.fillRect(-width / 2 - 1, -36, width + 2, 7);
    hpBar.fillStyle(squad.side === "ally" ? 0x45bf61 : 0xd5483b, 1);
    hpBar.fillRect(-width / 2, -35, width * hpRatio, 5);

    energyBar.clear();
    energyBar.fillStyle(0x05080b, 1);
    energyBar.fillRect(-width / 2 - 1, -28, width + 2, 5);
    energyBar.fillStyle(0x2e87d8, 1);
    energyBar.fillRect(-width / 2, -27, width * energyRatio, 3);
  }

  private renderWarning(snapshot: BattleViewSnapshot): void {
    const warning = snapshot.warning;
    if (warning === undefined) {
      this.warningOverlay?.setVisible(false);
      this.warningLabel?.setVisible(false);
      return;
    }

    if (this.warningOverlay === undefined) {
      this.warningOverlay = this.add.graphics().setDepth(4);
    }
    if (this.warningLabel === undefined) {
      this.warningLabel = this.add.text(0, 0, "", {
        fontFamily: '"Malgun Gothic", sans-serif',
        fontSize: "12px",
        fontStyle: "bold",
        color: "#fff0c6",
        stroke: "#6c110b",
        strokeThickness: 4,
      }).setOrigin(0.5).setDepth(12);
    }

    const alpha = this.reducedMotion
      ? 0.42
      : 0.22 + Math.abs(Math.sin(snapshot.elapsedMs / 120)) * 0.28;
    this.warningOverlay.clear();
    this.warningOverlay.fillStyle(0xe53525, alpha);
    this.warningOverlay.fillRect(LANE_X[warning.lane] - 56, 104, 112, 374);
    this.warningOverlay.lineStyle(3, 0xffd06a, 0.9);
    this.warningOverlay.strokeRect(LANE_X[warning.lane] - 56, 104, 112, 374);
    this.warningOverlay.setVisible(true);
    this.warningLabel
      .setText(`${warning.label} ${(warning.remainingMs / 1000).toFixed(1)}초`)
      .setPosition(LANE_X[warning.lane], 122)
      .setVisible(true);
  }

  private renderEvent(event: BattleViewEvent): void {
    if (this.renderedEventIds.has(event.id)) {
      return;
    }
    this.renderedEventIds.add(event.id);
    const squad = this.bridge.getSnapshot().squads.find((candidate) => candidate.id === event.squadId);
    const visual = this.visuals.get(event.squadId);
    if (squad === undefined || visual === undefined) {
      return;
    }

    const eventClipId = getBattleSpriteEventClipId(event.kind);
    if (eventClipId !== undefined) {
      this.transitionHeroSprite(visual, squad, eventClipId);
    }

    const text = event.text
      ?? (event.kind === "heal" ? `+${event.amount ?? 0}` : `-${event.amount ?? 0}`);
    const color = event.kind === "heal"
      ? "#62e891"
      : event.kind === "critical"
        ? "#ffe15c"
        : event.kind === "status"
          ? "#92d8ff"
          : "#fff0dc";
    const popup = this.add.text(visual.container.x, visual.container.y - 48, text, {
      fontFamily: '"Malgun Gothic", sans-serif',
      fontSize: event.kind === "critical" ? "16px" : "13px",
      fontStyle: "bold",
      color,
      stroke: "#1a0b08",
      strokeThickness: 4,
    }).setOrigin(0.5).setDepth(30);

    if (this.reducedMotion) {
      this.time.delayedCall(450, () => popup.destroy());
    } else {
      this.tweens.add({
        targets: popup,
        y: popup.y - 30,
        alpha: 0,
        duration: 720,
        ease: "Stepped",
        onComplete: () => popup.destroy(),
      });
    }
  }
}
