import { describe, expect, it } from "vitest";
import rawData from "../src/data/phases.json";
import { pick } from "../src/core/pool.js";
import { getPhaseIndex, parsePhaseData, PHASES } from "../src/data/phases.js";

// Tests edit a copy of the JSON freely, so its static shape is not useful here.
type Mutable = any;

function mutated(change: (data: Mutable) => void): unknown {
  const copy: Mutable = structuredClone(rawData);
  change(copy);
  return copy;
}

describe("shipped phases.json", () => {
  it("loads", () => {
    expect(PHASES.length).toBeGreaterThan(0);
    expect(PHASES.at(-1)?.blocksRequired).toBeUndefined();
  });

  it("switches phase at the configured block count", () => {
    const required = PHASES[0].blocksRequired as number;
    expect(getPhaseIndex(required - 1)).toBe(0);
    expect(getPhaseIndex(required)).toBe(1);
  });

  it("keeps dirt at about 50% in the first phase", () => {
    // Dirt used to be a fixed 50% chance before weights were unified.
    let state = 12345;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };

    const rolls = 100_000;
    let dirt = 0;
    for (let i = 0; i < rolls; i++) {
      if (pick(PHASES[0].pool, random) === "minecraft:dirt") dirt++;
    }
    expect(dirt / rolls).toBeCloseTo(0.5, 1);
  });
});

describe("parsePhaseData rejects bad data", () => {
  const cases: Array<[string, (data: Mutable) => void, RegExp]> = [
    ["unsupported version", (d) => { d.version = 2; }, /unsupported version/],
    ["fractional version", (d) => { d.version = 1.5; }, /version/],
    ["no phases", (d) => { d.phases = []; }, /at least one phase/],
    ["final phase with blocksRequired", (d) => { d.phases[1].blocksRequired = 5; }, /final phase/],
    ["non-final phase without blocksRequired", (d) => { delete d.phases[0].blocksRequired; }, /blocksRequired/],
    ["fractional blocksRequired", (d) => { d.phases[0].blocksRequired = 10.5; }, /integer/],
    ["zero block weight", (d) => { d.phases[0].blockGroups[0].blocks["minecraft:oak_log"] = 0; }, /greater than 0/],
    ["duplicate phase id", (d) => { d.phases[1].id = d.phases[0].id; }, /duplicate/],
    ["min greater than max", (d) => { d.phases[0].chestLoot[0].count = [5, 2]; }, /min must be/],
    ["fractional count", (d) => { d.phases[0].chestLoot[0].count = [1.5, 3]; }, /integer/],
    ["unknown rarity", (d) => { d.phases[0].chestLoot[0].rarity = "legendary"; }, /rarity/],
    ["rarity chance over 100", (d) => { d.chestRarityChance.common = 101; }, /<= 100/],
    [
      "guaranteed rarity missing from a phase",
      (d) => { d.phases[0].chestLoot = d.phases[0].chestLoot.filter((e: Mutable) => e.rarity !== "common"); },
      /no "common" entry/
    ],
    [
      "weights that overflow",
      (d) => { d.phases[0].blockGroups[0].blocks = { a: Number.MAX_VALUE, b: Number.MAX_VALUE }; },
      /not finite/
    ]
  ];

  it.each(cases)("%s", (_name, change, message) => {
    expect(() => parsePhaseData(mutated(change))).toThrow(message);
  });

  it("allows a phase with no chest loot even when a rarity is guaranteed", () => {
    expect(() => parsePhaseData(mutated((d) => { d.phases[1].chestLoot = []; }))).not.toThrow();
  });
});
