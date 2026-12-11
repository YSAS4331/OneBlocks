import {
  BlockPermutation,
  Player,
  system,
  world
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";
import { scheduleOneBlockChestLoot } from "./chestLoot.js";
import { logger } from "../utils/logger.js";

type BlockSelectionConfig = {
  weight?: number;
  chance?: number;
};

type WeightedBlockGroup = {
  weight?: number;
  blocks: Record<string, number | BlockSelectionConfig>;
};

type WeightedBlockGroups = Record<string, WeightedBlockGroup>;

type Phase = {
  name: string;
  blocksRequired: number;
  blocks: WeightedBlockGroups;
};

// Effective weight = category weight * block weight * (chance / 100).
// The final probability is normalized against the sum of all effective weights.
const phases: Phase[] = [
  {
    name: "Overworld",
    blocksRequired: 100,
    blocks: {
      logs: {
        blocks: {
          "minecraft:oak_log": { weight: 20 },
          "minecraft:birch_log": { weight: 20 }
        }
      },
      terrain: {
        blocks: {
          "minecraft:dirt": { chance: 50 },
          "minecraft:grass_block": 1,
          "minecraft:hay_block": { weight: 10 }
        }
      },
      special: {
        blocks: {
          "minecraft:chest": { weight: 5 }
        }
      }
    }
  },
  {
    name: "Underground",
    blocksRequired: Number.POSITIVE_INFINITY,
    blocks: {
      stone: {
        blocks: {
          "minecraft:stone": 1,
          "minecraft:deepslate": 1
        }
      },
      ores: {
        blocks: {
          "minecraft:coal_ore": 1,
          "minecraft:iron_ore": 1
        }
      }
    }
  }
];
const STORAGE_KEYS = {
  progress: "oneblock:progress",
  phase: "oneblock:phase",
  currentBlock: "oneblock:current_block"
} as const;

const PLAYER_BREAKS_KEY = "oneblock:blocks_broken";
const DIMENSION_ID = "overworld";

let progress = 0;
let phaseIndex = 0;
let currentBlockId = "";

function readNumber(key: string, fallback: number): number {
  const value = world.getDynamicProperty(key);
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function saveWorldState(): void {
  world.setDynamicProperty(STORAGE_KEYS.progress, progress);
  world.setDynamicProperty(STORAGE_KEYS.phase, phaseIndex);
  world.setDynamicProperty(STORAGE_KEYS.currentBlock, currentBlockId);
}

function getPhaseIndex(blocksBroken: number): number {
  let remaining = blocksBroken;

  for (let index = 0; index < phases.length - 1; index++) {
    remaining -= phases[index].blocksRequired;
    if (remaining < 0) return index;
  }

  return phases.length - 1;
}

function chooseNextBlock(index: number): string {
  const fixedChanceEntries: Array<readonly [string, number]> = [];
  const weightedEntries: Array<readonly [string, number]> = [];

  for (const group of Object.values(phases[index].blocks)) {
    const categoryWeight = group.weight ?? 1;
    if (!Number.isFinite(categoryWeight) || categoryWeight <= 0) continue;

    for (const [blockId, config] of Object.entries(group.blocks)) {
      const blockConfig = typeof config === "number"
        ? { weight: config }
        : config;

      if (blockConfig.chance !== undefined) {
        const chance = blockConfig.chance;
        if (!Number.isFinite(chance) || chance < 0 || chance > 100) {
          throw new Error(`Invalid chance for ${blockId}: ${chance}. Expected 0-100.`);
        }
        if (chance > 0) fixedChanceEntries.push([blockId, chance]);
        continue;
      }

      const blockWeight = blockConfig.weight ?? 1;
      const effectiveWeight = categoryWeight * blockWeight;
      if (Number.isFinite(effectiveWeight) && effectiveWeight > 0) {
        weightedEntries.push([blockId, effectiveWeight]);
      }
    }
  }

  const fixedChanceTotal = fixedChanceEntries.reduce((total, [, chance]) => total + chance, 0);
  if (fixedChanceTotal > 100) {
    throw new Error(`Phase "${phases[index].name}" has fixed chances totaling ${fixedChanceTotal}%, which exceeds 100%.`);
  }

  const remainingChance = 100 - fixedChanceTotal;
  const totalWeight = weightedEntries.reduce((total, [, weight]) => total + weight, 0);
  if (remainingChance > 0 && totalWeight <= 0) {
    throw new Error(`Phase "${phases[index].name}" has ${remainingChance}% unassigned probability and no weighted blocks.`);
  }

  let roll = Math.random() * 100;
  for (const [blockId, chance] of fixedChanceEntries) {
    if (roll < chance) return blockId;
    roll -= chance;
  }

  if (remainingChance <= 0) {
    return fixedChanceEntries[fixedChanceEntries.length - 1][0];
  }

  roll = (roll / remainingChance) * totalWeight;
  for (const [blockId, weight] of weightedEntries) {
    roll -= weight;
    if (roll < 0) return blockId;
  }

  return weightedEntries[weightedEntries.length - 1][0];
}

type BlockPlacementResult = "placed" | "existing" | false;

function setKeyBlock(blockId: string): BlockPlacementResult {
  try {
    const dimension = world.getDimension(DIMENSION_ID);
    const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
    if (!block) return false;

    logger.info(
      `[OneBlock] Current block at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z} is ${block.typeId}; expected ${blockId}.`
    );

    // Reuse an existing block instead of resetting its state. This is
    // especially important for chests, whose inventory is saved by the world.
    if (block.typeId === blockId) return "existing";

    block.setPermutation(BlockPermutation.resolve(blockId));
    return "placed";
  } catch (error) {
    logger.warn(`[OneBlock] Failed to set ${blockId}: ${String(error)}`);
    return false;
  }
}

function scheduleKeyBlockPlacement(blockId: string, player?: Player): void {
  let attempts = 0;
  const maxAttempts = 200;

  const place = (): void => {
    attempts += 1;

    const result = setKeyBlock(blockId);
    if (result === "existing") {
      logger.info(`[OneBlock] Kept existing ${blockId} at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z}; its state was preserved.`);
      return;
    }

    if (result === "placed") {
      logger.info(`[OneBlock] Placed ${blockId} at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z} (attempt ${attempts}).`);
      if (blockId === "minecraft:chest") scheduleOneBlockChestLoot(phaseIndex);
      return;
    }

    if (attempts < maxAttempts) {
      system.runTimeout(place, 1);
      return;
    }

    const message = `[OneBlock] Could not place the next block at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z} after ${maxAttempts} attempts.`;
    logger.warn(message);
    player?.sendMessage(message);
  };

  system.runTimeout(place, 1);
}

function initializeState(): void {
  progress = Math.max(0, Math.floor(readNumber(STORAGE_KEYS.progress, 0)));
  phaseIndex = getPhaseIndex(progress);

  // Do not access the target block during script initialization.
  // Its chunk may not be loaded yet; the saved ID (or a new phase block)
  // is enough to restore it later through the retry scheduler.
  const savedBlock = world.getDynamicProperty(STORAGE_KEYS.currentBlock);
  currentBlockId = typeof savedBlock === "string" && savedBlock.length > 0
    ? savedBlock
    : chooseNextBlock(phaseIndex);

  saveWorldState();
  logger.info(`[OneBlock] State initialized: progress=${progress}, phase=${phases[phaseIndex].name}, block=${currentBlockId}`);

  scheduleKeyBlockPlacement(currentBlockId);
}

function recordPlayerBreak(player: Player): void {
  const previous = player.getDynamicProperty(PLAYER_BREAKS_KEY);
  const count = typeof previous === "number" && Number.isFinite(previous)
    ? previous
    : 0;
  player.setDynamicProperty(PLAYER_BREAKS_KEY, count + 1);
}

function liftPlayerSlightly(player: Player): void {
  try {
    const location = player.location;
    player.teleport(
      {
        x: location.x,
        y: location.y + 0.5,
        z: location.z
      },
      { dimension: player.dimension }
    );
  } catch (error) {
    logger.warn(`[OneBlock] Failed to lift player after breaking the key block: ${String(error)}`);
  }
}

function handleKeyBlockBreak(player: Player): void {
  liftPlayerSlightly(player);
  progress += 1;
  phaseIndex = getPhaseIndex(progress);
  currentBlockId = chooseNextBlock(phaseIndex);

  // Save before changing the world so the shared progression survives reloads.
  saveWorldState();
  recordPlayerBreak(player);

  scheduleKeyBlockPlacement(currentBlockId, player);
}

export function initializeOneBlockSystem(): void {
  // Let vanilla handle the break and its normal item drops.
  // Only advance progression when the OneBlock key position is broken.
  world.afterEvents.playerBreakBlock.subscribe((event) => {
    const location = event.block.location;
    if (
      location.x !== POSITIONS.KEY_BLOCK.x ||
      location.y !== POSITIONS.KEY_BLOCK.y ||
      location.z !== POSITIONS.KEY_BLOCK.z
    ) {
      return;
    }

    logger.info("[OneBlock] Key block break detected.");
    handleKeyBlockBreak(event.player);
  });

  logger.info("[OneBlock] System subscribed to playerBreakBlock.");

  // Dynamic Properties are unavailable during early execution.
  // Defer all world-state reads and writes until the world is ready.
  system.run(() => {
    initializeState();
  });
}
