import { describe, expect, it } from "vitest";
import { SeededRng, deriveSeed, hashString } from "./seeded-rng";

describe("SeededRng", () => {
  it("replays the same sequence for the same seed", () => {
    const first = new SeededRng(123_456);
    const second = new SeededRng(123_456);

    expect(Array.from({ length: 20 }, () => first.next())).toEqual(
      Array.from({ length: 20 }, () => second.next()),
    );
  });

  it("produces a different sequence for a different seed", () => {
    const first = new SeededRng(1);
    const second = new SeededRng(2);

    expect(Array.from({ length: 6 }, () => first.next())).not.toEqual(
      Array.from({ length: 6 }, () => second.next()),
    );
  });

  it("can snapshot and restore an in-progress battle stream", () => {
    const rng = new SeededRng(42);
    rng.next();
    rng.next();
    const snapshot = rng.snapshot();
    const expected = [rng.next(), rng.next(), rng.next()];

    rng.restore(snapshot);
    expect([rng.next(), rng.next(), rng.next()]).toEqual(expected);
  });

  it("keeps bounded methods in range and validates invalid input", () => {
    const rng = new SeededRng(9_001);
    const integers = Array.from({ length: 100 }, () => rng.int(2, 5));
    const fractions = Array.from({ length: 100 }, () => rng.between(0.95, 1.05));

    expect(integers.every((value) => value >= 2 && value <= 5)).toBe(true);
    expect(fractions.every((value) => value >= 0.95 && value < 1.05)).toBe(true);
    expect(() => rng.chance(1.01)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it("derives stable independent seeds from string salts", () => {
    expect(hashString("chapter-1-stage-10")).toBe(hashString("chapter-1-stage-10"));
    expect(deriveSeed(777, "left")).toBe(deriveSeed(777, "left"));
    expect(deriveSeed(777, "left")).not.toBe(deriveSeed(777, "right"));
  });
});
