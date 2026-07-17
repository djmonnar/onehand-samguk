export interface RandomSource {
  next(): number;
  between(min: number, max: number): number;
  int(min: number, max: number): number;
  chance(probability: number): boolean;
}

function toUint32(seed: number): number {
  if (!Number.isFinite(seed)) {
    throw new RangeError("RNG seed must be a finite number");
  }
  return Math.trunc(seed) >>> 0;
}

/** Deterministic Mulberry32 generator. The state is serializable for battle replays. */
export class SeededRng implements RandomSource {
  private state: number;

  public constructor(seed: number) {
    this.state = toUint32(seed);
  }

  public next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  }

  public between(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
      throw new RangeError("between requires finite bounds with max >= min");
    }
    return min + (max - min) * this.next();
  }

  public int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new RangeError("int requires integer bounds with max >= min");
    }
    return Math.floor(this.between(min, max + 1));
  }

  public chance(probability: number): boolean {
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new RangeError("chance probability must be between 0 and 1");
    }
    return this.next() < probability;
  }

  public pick<T>(values: readonly T[]): T {
    if (values.length === 0) {
      throw new RangeError("Cannot pick from an empty collection");
    }
    return values[this.int(0, values.length - 1)];
  }

  public shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = this.int(0, index);
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
  }

  public snapshot(): number {
    return this.state;
  }

  public restore(state: number): void {
    this.state = toUint32(state);
  }

  public fork(salt: number | string): SeededRng {
    return new SeededRng(deriveSeed(this.state, salt));
  }
}

export const SeededRandom = SeededRng;

export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deriveSeed(baseSeed: number, salt: number | string): number {
  const saltValue = typeof salt === "string" ? hashString(salt) : toUint32(salt);
  let value = toUint32(baseSeed) ^ saltValue ^ 0x9e3779b9;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return (value ^ (value >>> 15)) >>> 0;
}

export function createSeededRng(seed: number): SeededRng {
  return new SeededRng(seed);
}

export function seededRandomBetween(
  rng: RandomSource,
  min: number,
  max: number,
): number {
  return rng.between(min, max);
}
