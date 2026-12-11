import { describe, expect, it } from "vitest";
import { phaseIndexAt } from "../src/core/phase.js";

describe("phaseIndexAt", () => {
  it("returns phase 0 until its requirement is met", () => {
    expect(phaseIndexAt(0, [100])).toBe(0);
    expect(phaseIndexAt(99, [100])).toBe(0);
  });

  it("moves on exactly at the boundary", () => {
    expect(phaseIndexAt(100, [100])).toBe(1);
    expect(phaseIndexAt(100, [100, 50])).toBe(1);
    expect(phaseIndexAt(149, [100, 50])).toBe(1);
    expect(phaseIndexAt(150, [100, 50])).toBe(2);
  });

  it("stays in the final phase forever", () => {
    expect(phaseIndexAt(Number.MAX_SAFE_INTEGER, [100, 50])).toBe(2);
  });

  it("works with a single phase", () => {
    expect(phaseIndexAt(5, [])).toBe(0);
  });
});
