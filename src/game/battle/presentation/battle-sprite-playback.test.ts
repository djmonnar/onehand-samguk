import { describe, expect, it } from "vitest";
import {
  getBattleSpriteEventClipId,
  getBattleSpritePauseTransition,
} from "./battle-sprite-playback";

describe("battle sprite playback", () => {
  it("pauses a running animation with the battle snapshot", () => {
    expect(
      getBattleSpritePauseTransition({
        snapshotPaused: true,
        animationIsPlaying: true,
        pausedBySnapshot: false,
      }),
    ).toEqual({ command: "pause", pausedBySnapshot: true });
  });

  it("does not mark an already completed animation for resume", () => {
    expect(
      getBattleSpritePauseTransition({
        snapshotPaused: true,
        animationIsPlaying: false,
        pausedBySnapshot: false,
      }),
    ).toEqual({ command: "none", pausedBySnapshot: false });
  });

  it("resumes only an animation paused by the snapshot", () => {
    expect(
      getBattleSpritePauseTransition({
        snapshotPaused: false,
        animationIsPlaying: false,
        pausedBySnapshot: true,
      }),
    ).toEqual({ command: "resume", pausedBySnapshot: false });
    expect(
      getBattleSpritePauseTransition({
        snapshotPaused: false,
        animationIsPlaying: false,
        pausedBySnapshot: false,
      }),
    ).toEqual({ command: "none", pausedBySnapshot: false });
  });

  it("re-pauses a replacement clip that starts while the snapshot is paused", () => {
    expect(
      getBattleSpritePauseTransition({
        snapshotPaused: true,
        animationIsPlaying: true,
        pausedBySnapshot: true,
      }),
    ).toEqual({ command: "pause", pausedBySnapshot: true });
  });

  it("maps only damage events to a transient hit clip", () => {
    expect(getBattleSpriteEventClipId("damage")).toBe("hit");
    expect(getBattleSpriteEventClipId("critical")).toBe("hit");
    expect(getBattleSpriteEventClipId("heal")).toBeUndefined();
    expect(getBattleSpriteEventClipId("skill")).toBeUndefined();
    expect(getBattleSpriteEventClipId("status")).toBeUndefined();
  });
});
