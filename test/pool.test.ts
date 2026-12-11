import { describe, expect, it } from "vitest";
import { compilePool, pick, randomInt, shuffle } from "../src/core/pool.js";

// Small deterministic generator so distribution tests are reproducible.
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("compilePool", () => {
  it("multiplies group weight by block weight", () => {
    const pool = compilePool([
      { weight: 2, blocks: { a: 3 } },
      { weight: 1, blocks: { b: 4 } }
    ]);
    expect(pool.ids).toEqual(["a", "b"]);
    expect(pool.cumulative).toEqual([6, 10]);
    expect(pool.total).toBe(10);
  });

  it("rejects an empty pool", () => {
    expect(() => compilePool([])).toThrow(/empty/);
    expect(() => compilePool([{ weight: 1, blocks: {} }])).toThrow(/empty/);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects weight %s", (weight) => {
    expect(() => compilePool([{ weight: 1, blocks: { a: weight } }])).toThrow(/Invalid weight/);
    expect(() => compilePool([{ weight, blocks: { a: 1 } }])).toThrow(/Invalid weight/);
  });

  it("rejects a total that overflows to Infinity", () => {
    const huge = Number.MAX_VALUE;
    expect(() => compilePool([{ weight: 1, blocks: { a: huge, b: huge } }])).toThrow(/not finite/);
  });
});

describe("pick", () => {
  it("follows the configured weights", () => {
    const pool = compilePool([{ weight: 1, blocks: { half: 50, quarterA: 25, quarterB: 25 } }]);
    const random = seeded(1);
    const counts: Record<string, number> = { half: 0, quarterA: 0, quarterB: 0 };
    const rolls = 100_000;
    for (let i = 0; i < rolls; i++) counts[pick(pool, random)]++;

    expect(counts.half / rolls).toBeCloseTo(0.5, 1);
    expect(counts.quarterA / rolls).toBeCloseTo(0.25, 1);
  });

  it("handles the extremes of the random range", () => {
    const pool = compilePool([{ weight: 1, blocks: { a: 1, b: 1 } }]);
    expect(pick(pool, () => 0)).toBe("a");
    expect(pick(pool, () => 0.999999)).toBe("b");
  });
});

describe("randomInt / shuffle", () => {
  it("randomInt stays within bounds, inclusive", () => {
    const random = seeded(2);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(randomInt(3, 5, random));
    expect([...seen].sort()).toEqual([3, 4, 5]);
  });

  it("shuffle keeps every element", () => {
    const items = [1, 2, 3, 4, 5, 6];
    expect(shuffle([...items], seeded(3)).sort()).toEqual(items);
  });
});
