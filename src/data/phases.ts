// Loads and validates phases.json once at startup.
// Any configuration mistake throws here, before the game starts, instead of
// surfacing in the middle of a player's block break.

import rawData from "./phases.json";
import { compilePool, type Pool } from "../core/pool.js";
import { phaseIndexAt } from "../core/phase.js";

export const SUPPORTED_VERSION = 1;

export const RARITIES =["common", "uncommon", "rare", "epic"] as const;
export type Rarity = (typeof RARITIES)[number];

export type ChestLootEntry = {
  item: string;
  min: number;
  max: number;
  rarity: Rarity;
};

export type Phase = {
  id: string;
  name: string;
  /** Blocks needed to finish this phase. `undefined` only for the final phase. */
  blocksRequired?: number;
  pool: Pool;
  chestLoot: readonly ChestLootEntry[];
};

export type PhaseData = {
  version: number;
  phases: readonly Phase[];
  /** Chance (0-100) for each chest loot entry of a rarity to be included. */
  chestRarityChance: Readonly<Record<Rarity, number>>;
  /** At least one entry of this rarity is always included in a chest. */
  chestGuaranteedRarity?: Rarity;
};

type Json = Record<string, unknown>;

function fail(path: string, message: string): never {
  throw new Error(`[phases.json] ${path}: ${message}`);
}

function asObject(value: unknown, path: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected an object.");
  }
  return value as Json;
}

function asArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, "expected an array.");
  return value as unknown[];
}

function asString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) fail(path, "expected a non-empty string.");
  return value as string;
}

function asNumber(value: unknown, path: string, min = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) {
    fail(path, min === Number.MIN_VALUE ? "expected a number greater than 0." : `expected a finite number >= ${min}.`);
  }
  return value as number;
}

/** Whole numbers only: a fractional count is a mistake, not something to round. */
function asInteger(value: unknown, path: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    fail(path, `expected an integer >= ${min}.`);
  }
  return value as number;
}

function asRarity(value: unknown, path: string): Rarity {
  if (!RARITIES.includes(value as Rarity)) {
    fail(path, `expected one of ${RARITIES.join(", ")}.`);
  }
  return value as Rarity;
}

function parseChestLoot(value: unknown, path: string): ChestLootEntry[] {
  return asArray(value, path).map((entry, index) => {
    const entryPath = `${path}[${index}]`;
    const obj = asObject(entry, entryPath);
    const count = asArray(obj.count, `${entryPath}.count`);
    if (count.length !== 2) fail(`${entryPath}.count`, "expected [min, max].");

    const min = asInteger(count[0], `${entryPath}.count[0]`, 1);
    const max = asInteger(count[1], `${entryPath}.count[1]`, 1);
    if (min > max) fail(`${entryPath}.count`, "min must be <= max.");

    return {
      item: asString(obj.item, `${entryPath}.item`),
      min,
      max,
      rarity: asRarity(obj.rarity, `${entryPath}.rarity`)
    };
  });
}

function parsePhase(value: unknown, index: number, isLast: boolean): Phase {
  const path = `phases[${index}]`;
  const obj = asObject(value, path);

  let blocksRequired: number | undefined;
  if (isLast) {
    if (obj.blocksRequired !== undefined) {
      fail(`${path}.blocksRequired`, "must be omitted on the final phase.");
    }
  } else {
    blocksRequired = asInteger(obj.blocksRequired, `${path}.blocksRequired`, 1);
  }

  const groups = asArray(obj.blockGroups, `${path}.blockGroups`).map((group, groupIndex) => {
    const groupPath = `${path}.blockGroups[${groupIndex}]`;
    const groupObj = asObject(group, groupPath);
    const blocks = asObject(groupObj.blocks, `${groupPath}.blocks`);
    const weights: Record<string, number> = {};
    for (const [id, weight] of Object.entries(blocks)) {
      weights[id] = asNumber(weight, `${groupPath}.blocks.${id}`, Number.MIN_VALUE);
    }
    return {
      weight: asNumber(groupObj.weight ?? 1, `${groupPath}.weight`, Number.MIN_VALUE),
      blocks: weights
    };
  });

  return {
    id: asString(obj.id, `${path}.id`),
    name: asString(obj.name, `${path}.name`),
    blocksRequired,
    pool: compilePool(groups),
    chestLoot: parseChestLoot(obj.chestLoot ?? [], `${path}.chestLoot`)
  };
}

export function parsePhaseData(raw: unknown): PhaseData {
  const root = asObject(raw, "$");
  const version = asInteger(root.version, "version", 1);
  if (version !== SUPPORTED_VERSION) {
    fail("version", `unsupported version ${version}; this build supports version ${SUPPORTED_VERSION}.`);
  }

  const phaseList = asArray(root.phases, "phases");
  if (phaseList.length === 0) fail("phases", "at least one phase is required.");
  const phases = phaseList.map((phase, index) =>
    parsePhase(phase, index, index === phaseList.length - 1)
  );

  const seen = new Set<string>();
  for (const phase of phases) {
    if (seen.has(phase.id)) fail("phases", `duplicate phase id "${phase.id}".`);
    seen.add(phase.id);
  }

  const chances = asObject(root.chestRarityChance, "chestRarityChance");
  const chestRarityChance = {} as Record<Rarity, number>;
  for (const rarity of RARITIES) {
    const chance = asNumber(chances[rarity], `chestRarityChance.${rarity}`);
    if (chance > 100) fail(`chestRarityChance.${rarity}`, "must be <= 100.");
    chestRarityChance[rarity] = chance;
  }

  const guaranteed = root.chestGuaranteedRarity === undefined
    ? undefined
    : asRarity(root.chestGuaranteedRarity, "chestGuaranteedRarity");

  // A guaranteed rarity that a phase cannot supply would silently do nothing.
  if (guaranteed) {
    for (const phase of phases) {
      if (phase.chestLoot.length > 0 && !phase.chestLoot.some((entry) => entry.rarity === guaranteed)) {
        fail(
          `phases.${phase.id}.chestLoot`,
          `chestGuaranteedRarity is "${guaranteed}" but this phase has no "${guaranteed}" entry.`
        );
      }
    }
  }

  return { version, phases, chestRarityChance, chestGuaranteedRarity: guaranteed };
}

export const PHASE_DATA: PhaseData = parsePhaseData(rawData);
export const PHASES: readonly Phase[] = PHASE_DATA.phases;

const REQUIREMENTS: readonly number[] = PHASES
  .slice(0, -1)
  .map((phase) => phase.blocksRequired as number);

export function getPhaseIndex(progress: number): number {
  return phaseIndexAt(progress, REQUIREMENTS);
}
