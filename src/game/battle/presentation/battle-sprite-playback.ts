import type { BattleSpriteClipId } from "./battle-sprite-registry";

export type BattleSpritePauseCommand = "pause" | "resume" | "none";

export interface BattleSpritePauseTransition {
  command: BattleSpritePauseCommand;
  pausedBySnapshot: boolean;
}

export function getBattleSpritePauseTransition({
  snapshotPaused,
  animationIsPlaying,
  pausedBySnapshot,
}: {
  snapshotPaused: boolean;
  animationIsPlaying: boolean;
  pausedBySnapshot: boolean;
}): BattleSpritePauseTransition {
  if (snapshotPaused && animationIsPlaying) {
    return { command: "pause", pausedBySnapshot: true };
  }
  if (!snapshotPaused && pausedBySnapshot) {
    return { command: "resume", pausedBySnapshot: false };
  }
  return { command: "none", pausedBySnapshot };
}

export function getBattleSpriteEventClipId(
  eventKind: string,
): BattleSpriteClipId | undefined {
  return eventKind === "damage" || eventKind === "critical"
    ? "hit"
    : undefined;
}
