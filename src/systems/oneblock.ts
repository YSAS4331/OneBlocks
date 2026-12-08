import {
  BlockPermutation,
  Player,
  system,
  world
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";

type Phase = {
  name: string;
  blocksRequired: number;
  blocks: string[];
};

// Progression is shared by the whole world. The last phase continues indefinitely.
const phases: Phase[] = [
  {
    name: "Overworld",
    blocksRequired: 100,
    blocks: [
      "minecraft:oak_log",
      "minecraft:birch_log",
      "minecraft:dirt",
      "minecraft:hay_block",
      "minecraft:chest",
      "minecraft:grass_block"
    ]
  },
  {
    name: "Underground",
    blocksRequired: Number.POSITIVE_INFINITY,
    blocks: [
      "minecraft:stone",
      "minecraft:coal_ore",
      "minecraft:iron_ore",
      "minecraft:deepslate"
    ]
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
  const pool = phases[index].blocks;
  return pool[Math.floor(Math.random() * pool.length)];
}

function setKeyBlock(blockId: string): boolean {
  try {
    const dimension = world.getDimension(DIMENSION_ID);
    const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
    if (!block) return false;

    block.setPermutation(BlockPermutation.resolve(blockId));
    return true;
  } catch (error) {
    console.warn(`[OneBlock] Failed to set ${blockId}: ${String(error)}`);
    return false;
  }
}

function scheduleKeyBlockPlacement(blockId: string, player?: Player): void {
  let attempts = 0;
  const maxAttempts = 200;

  const place = (): void => {
    attempts += 1;

    if (setKeyBlock(blockId)) {
      console.info(`[OneBlock] Placed ${blockId} at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z} (attempt ${attempts}).`);
      return;
    }

    if (attempts < maxAttempts) {
      system.runTimeout(place, 1);
      return;
    }

    const message = `[OneBlock] Could not place the next block at ${POSITIONS.KEY_BLOCK.x}, ${POSITIONS.KEY_BLOCK.y}, ${POSITIONS.KEY_BLOCK.z} after ${maxAttempts} attempts.`;
    console.warn(message);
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
  console.info(`[OneBlock] State initialized: progress=${progress}, phase=${phases[phaseIndex].name}, block=${currentBlockId}`);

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
    console.warn(`[OneBlock] Failed to lift player after breaking the key block: ${String(error)}`);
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
  // Cancel vanilla breaking so the key block produces no normal item drops.
  // Remove it on the next tick, then advance the OneBlock progression.
  world.beforeEvents.playerBreakBlock.subscribe((event) => {
    const location = event.block.location;
    if (
      location.x !== POSITIONS.KEY_BLOCK.x ||
      location.y !== POSITIONS.KEY_BLOCK.y ||
      location.z !== POSITIONS.KEY_BLOCK.z
    ) {
      return;
    }

    event.cancel = true;
    const player = event.player;

    system.run(() => {
      try {
        const block = world.getDimension(DIMENSION_ID).getBlock(location);
        if (!block) return;
        block.setType("minecraft:air");
        console.info("[OneBlock] Key block break handled without vanilla drops.");
        handleKeyBlockBreak(player);
      } catch (error) {
        console.warn(`[OneBlock] Failed to process key block break: ${String(error)}`);
      }
    });
  });

  console.info("[OneBlock] System subscribed to playerBreakBlock.");

  // Dynamic Properties are unavailable during early execution.
  // Defer all world-state reads and writes until the world is ready.
  system.run(() => {
    initializeState();
  });
}
