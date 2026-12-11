import { describe, expect, it } from "vitest";
import { decodeLegacyState, decodeState, encodeState } from "../src/core/stateCodec.js";

describe("decodeState", () => {
  it("round-trips a valid state", () => {
    const state = { v: 1 as const, progress: 42, currentBlock: "minecraft:dirt" };
    expect(decodeState(encodeState(state))).toEqual({ kind: "ok", state });
  });

  it("reports a missing value, which is not an error", () => {
    expect(decodeState(undefined)).toEqual({ kind: "missing" });
  });

  it("treats a version newer than supported as unsupported, not corrupt", () => {
    // Must never be replaced by older data: a downgrade could lose progress.
    expect(decodeState(JSON.stringify({ v: 2, progress: 1, currentBlock: "x" })))
      .toEqual({ kind: "unsupported", version: 2 });
  });

  const corrupt: Array<[string, unknown]> = [
    ["invalid JSON", "{not json"],
    ["not a string", 12],
    ["not an object", JSON.stringify([1, 2])],
    ["null", "null"],
    ["missing version", JSON.stringify({ progress: 1, currentBlock: "x" })],
    ["version zero", JSON.stringify({ v: 0, progress: 1, currentBlock: "x" })],
    ["fractional version", JSON.stringify({ v: 1.5, progress: 1, currentBlock: "x" })],
    ["negative progress", JSON.stringify({ v: 1, progress: -1, currentBlock: "x" })],
    ["fractional progress", JSON.stringify({ v: 1, progress: 1.5, currentBlock: "x" })],
    ["progress not a number", JSON.stringify({ v: 1, progress: "5", currentBlock: "x" })],
    ["currentBlock not a string", JSON.stringify({ v: 1, progress: 1, currentBlock: 3 })]
  ];

  it.each(corrupt)("reports corrupt data: %s", (_name, raw) => {
    expect(decodeState(raw).kind).toBe("corrupt");
  });
});

describe("decodeLegacyState", () => {
  it("reads the old separate keys", () => {
    expect(decodeLegacyState(7, "minecraft:stone"))
      .toEqual({ v: 1, progress: 7, currentBlock: "minecraft:stone" });
  });

  it("falls back to an empty block when it was never saved", () => {
    expect(decodeLegacyState(0, undefined)).toEqual({ v: 1, progress: 0, currentBlock: "" });
  });

  it("returns undefined when there is no usable progress", () => {
    expect(decodeLegacyState(undefined, "x")).toBeUndefined();
    expect(decodeLegacyState(-3, "x")).toBeUndefined();
    expect(decodeLegacyState(Number.NaN, "x")).toBeUndefined();
  });
});
