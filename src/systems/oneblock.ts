import {
  BlockPermutation,
  ItemStack,
  Player,
  system,
  world
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";
import { pick } from "../core/pool.js";
import { getPhaseIndex, PHASES, type Phase } from "../data/phases.js";
import { loadState, saveState, type OneBlockState } from "../state/worldState.js";
import { formatPos, isSamePos } from "../utils/position.js";
import { logger } from "../utils/logger.js";
import { scheduleOneBlockChestLoot } from "./chestLoot.js";

const PLAYER_BREAKS_KEY = "oneblock:blocks_broken";
const DIMENSION_ID = "overworld";
const CHEST_ID = "minecraft:chest";
const PLACE_MAX_ATTEMPTS = 200;

// "starting": waiting for the world to be ready. "disabled": a problem was
// found and nothing is read, written or placed until it is fixed.
type Status = "starting" | "ready" | "disabled";

let status: Status = "starting";
let state: OneBlockState = { v: 1, progress: 0, currentBlock: "" };

function disable(reason: string): void {
  status = "disabled";
  console.error(`[OneBlocks] OneBlock system disabled: ${reason}`);
}

function currentPhase(): Phase {
  return PHASES[getPhaseIndex(state.progress)];
}

type BlockPlacementResult = "placed" | "existing" | false;

function setKeyBlock(blockId: string): BlockPlacementResult {
  try {
    const dimension = world.getDimension(DIMENSION_ID);
    const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
    if (!block) return false;

    logger.info(
      `[OneBlock] Current block at ${formatPos(POSITIONS.KEY_BLOCK)} is ${block.typeId}; expected ${blockId}.`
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

function scheduleKeyBlockPlacement(blockId: string, phase: Phase, player?: Player): void {
  const where = formatPos(POSITIONS.KEY_BLOCK);
  let attempts = 0;

  const place = (): void => {
    attempts += 1;

    const result = setKeyBlock(blockId);
    if (result === "existing") {
      logger.info(`[OneBlock] Kept existing ${blockId} at ${where}; its state was preserved.`);
      return;
    }

    if (result === "placed") {
      logger.info(`[OneBlock] Placed ${blockId} at ${where} (attempt ${attempts}).`);
      if (blockId === CHEST_ID) scheduleOneBlockChestLoot(phase);
      return;
    }

    if (attempts < PLACE_MAX_ATTEMPTS) {
      system.runTimeout(place, 1);
      return;
    }

    const message = `[OneBlock] Could not place the next block at ${where} after ${PLACE_MAX_ATTEMPTS} attempts.`;
    logger.warn(message);
    player?.sendMessage(message);
  };

  system.runTimeout(place, 1);
}

// Block and item ids can only be checked by the game itself. An unknown id
// would make placement or chest generation fail in the middle of play, so every
// problem is collected and reported at once, and the system does not start.
function validateGameIds(): void {
  const problems: string[] = [];

  for (const phase of PHASES) {
    for (const id of phase.pool.ids) {
      try {
        BlockPermutation.resolve(id);
      } catch {
        problems.push(`unknown block "${id}" in phase "${phase.id}"`);
      }
    }

    for (const entry of phase.chestLoot) {
      try {
        new ItemStack(entry.item, 1);
      } catch {
        problems.push(`unknown item "${entry.item}" in phase "${phase.id}"`);
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`phases.json has invalid ids:\n  - ${problems.join("\n  - ")}`);
  }
}

function initializeState(): void {
  // Check the data before touching the saved state, so a bad phases.json can
  // never lead to a write.
  try {
    validateGameIds();
  } catch (error) {
    disable(error instanceof Error ? error.message : String(error));
    return;
  }

  // Do not access the target block during script initialization.
  // Its chunk may not be loaded yet; the saved ID (or a new phase block)
  // is enough to restore it later through the retry scheduler.
  const loaded = loadState();

  switch (loaded.kind) {
    case "blocked":
      // Saved by a newer pack: leave it untouched.
      disable(loaded.reason);
      return;

    case "loaded":
      state = loaded.state;
      if (loaded.source === "legacy") {
        console.warn("[OneBlocks] Migrated progress from the legacy save format.");
      }
      break;

    case "recovered":
      // The saved state was unreadable. It was copied to "oneblock:state_backup".
      console.error(
        `[OneBlocks] Saved state was unreadable (${loaded.reason}). ` +
        `A copy was kept in "oneblock:state_backup".` +
        (loaded.state ? " Progress was restored from the legacy save." : " Starting from the beginning.")
      );
      state = loaded.state ?? state;
      break;

    case "fresh":
      break;
  }

  const phase = currentPhase();
  if (state.currentBlock.length === 0) {
    state = { ...state, currentBlock: pick(phase.pool) };
  }

  saveState(state);
  status = "ready";
  logger.info(`[OneBlock] State initialized: progress=${state.progress}, phase=${phase.id}, block=${state.currentBlock}`);

  scheduleKeyBlockPlacement(state.currentBlock, phase);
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
      { x: location.x, y: location.y + 0.5, z: location.z },
      { dimension: player.dimension }
    );
  } catch (error) {
    logger.warn(`[OneBlock] Failed to lift player after breaking the key block: ${String(error)}`);
  }
}

function handleKeyBlockBreak(player: Player): void {
  liftPlayerSlightly(player);

  const progress = state.progress + 1;
  const phase = PHASES[getPhaseIndex(progress)];
  state = { v: 1, progress, currentBlock: pick(phase.pool) };

  // Save before changing the world so the shared progression survives reloads.
  saveState(state);
  recordPlayerBreak(player);

  scheduleKeyBlockPlacement(state.currentBlock, phase, player);
}

export function initializeOneBlockSystem(): void {
  // Let vanilla handle the break and its normal item drops.
  // Only advance progression when the OneBlock key position is broken.
  world.afterEvents.playerBreakBlock.subscribe((event) => {
    if (!isSamePos(event.block.location, POSITIONS.KEY_BLOCK)) return;

    if (status === "disabled") {
      event.player.sendMessage("§c[OneBlocks] 設定または保存データの問題により、OneBlock は無効化されています。管理者に連絡してください。");
      return;
    }
    if (status !== "ready") return;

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
