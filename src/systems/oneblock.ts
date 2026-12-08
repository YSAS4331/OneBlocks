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
      "minecraft:grass_block",
      "minecraft:dirt",
      "minecraft:stone",
      "minecraft:oak_log"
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

function setKeyBlock(blockId: string): void {
  const dimension = world.getDimension(DIMENSION_ID);
  const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
  if (!block) return;

  block.setPermutation(BlockPermutation.resolve(blockId));
}

function initializeState(): void {
  progress = Math.max(0, Math.floor(readNumber(STORAGE_KEYS.progress, 0)));
  phaseIndex = getPhaseIndex(progress);

  const savedBlock = world.getDynamicProperty(STORAGE_KEYS.currentBlock);
  if (typeof savedBlock === "string" && savedBlock.length > 0) {
    currentBlockId = savedBlock;
  } else {
    const existing = world.getDimension(DIMENSION_ID).getBlock(POSITIONS.KEY_BLOCK);
    currentBlockId = existing && existing.typeId !== "minecraft:air"
      ? existing.typeId
      : chooseNextBlock(phaseIndex);
  }

  saveWorldState();

  // Restore the persisted OneBlock if it is missing (for example after a reload).
  const block = world.getDimension(DIMENSION_ID).getBlock(POSITIONS.KEY_BLOCK);
  if (block && block.typeId === "minecraft:air") {
    setKeyBlock(currentBlockId);
  }
}

function recordPlayerBreak(player: Player): void {
  const previous = player.getDynamicProperty(PLAYER_BREAKS_KEY);
  const count = typeof previous === "number" && Number.isFinite(previous)
    ? previous
    : 0;
  player.setDynamicProperty(PLAYER_BREAKS_KEY, count + 1);
}

function handleKeyBlockBreak(player: Player): void {
  progress += 1;
  phaseIndex = getPhaseIndex(progress);
  currentBlockId = chooseNextBlock(phaseIndex);

  // Save before changing the world so the shared progression survives reloads.
  saveWorldState();
  recordPlayerBreak(player);

  system.run(() => {
    setKeyBlock(currentBlockId);
  });
}

export function initializeOneBlockSystem(): void {
  initializeState();

  world.afterEvents.playerBreakBlock.subscribe(({ block, player }) => {
    const location = block.location;
    if (
      location.x !== POSITIONS.KEY_BLOCK.x ||
      location.y !== POSITIONS.KEY_BLOCK.y ||
      location.z !== POSITIONS.KEY_BLOCK.z
    ) {
      return;
    }

    handleKeyBlockBreak(player);
  });
}
