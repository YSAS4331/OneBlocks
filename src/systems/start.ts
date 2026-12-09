import {
  GameMode,
  InputPermissionCategory,
  Player,
  Vector3,
  world,
  system
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";

const STARTED_TAG = "oneblock:started";
const TELEPORT_TICK = 10;
const SAFE_SPAWN_MAX_Y = 317;
const SAFE_SPAWN_RETRY_LIMIT = 40;

const activePlayers = new Set<string>();
const savedMovementPermissions = new Map<string, boolean>();

function restoreMovement(player: Player): void {
  const previous = savedMovementPermissions.get(player.id);
  if (previous === undefined || !player.isValid) return;

  player.inputPermissions.setPermissionCategory(
    InputPermissionCategory.Movement,
    previous
  );

  savedMovementPermissions.delete(player.id);
  activePlayers.delete(player.id);
}

function findSafeSpawnPosition(player: Player): Vector3 | undefined {
  const origin = POSITIONS.TP_POSITION;
  const x = Math.floor(origin.x);
  const z = Math.floor(origin.z);

  for (let floorY = origin.y; floorY <= SAFE_SPAWN_MAX_Y; floorY++) {
    const floor = player.dimension.getBlock({ x, y: floorY, z });
    const feet = player.dimension.getBlock({ x, y: floorY + 1, z });
    const head = player.dimension.getBlock({ x, y: floorY + 2, z });

    if (!floor || !feet || !head) continue;

    if (!floor.isAir && !floor.isLiquid && feet.isAir && head.isAir) {
      return {
        x: origin.x,
        y: floorY + 1,
        z: origin.z
      };
    }
  }

  return undefined;
}

function teleportToSafeOneBlockPosition(
  player: Player,
  onArrive?: () => void
): void {
  if (!player.isValid) return;

  const origin = POSITIONS.TP_POSITION;

  // Move into the OneBlock chunk first so its blocks can be inspected.
  player.teleport({
    x: origin.x,
    y: origin.y + 40,
    z: origin.z
  });

  let attempts = 0;
  const search = (): void => {
    if (!player.isValid) return;

    try {
      const safePosition = findSafeSpawnPosition(player);
      if (safePosition) {
        player.teleport(safePosition);
        onArrive?.();
        return;
      }
    } catch (error) {
      console.warn(`[START] Safe spawn search failed: ${String(error)}`);
    }

    attempts += 1;
    if (attempts < SAFE_SPAWN_RETRY_LIMIT) {
      system.runTimeout(search, 1);
      return;
    }

    console.warn("[START] Could not find a safe OneBlock spawn position.");
    player.sendMessage("Could not find a safe spawn position. Please contact an administrator.");
    onArrive?.();
  };

  system.runTimeout(search, 1);
}

function beginPlayerStart(player: Player): void {
  if (!player.isValid || player.hasTag(STARTED_TAG) || activePlayers.has(player.id)) {
    return;
  }

  activePlayers.add(player.id);
  player.addTag(STARTED_TAG);
  player.setGameMode(GameMode.Survival);

  savedMovementPermissions.set(
    player.id,
    player.inputPermissions.isPermissionCategoryEnabled(
      InputPermissionCategory.Movement
    )
  );
  player.inputPermissions.setPermissionCategory(
    InputPermissionCategory.Movement,
    false
  );

  // Camera presentation will be implemented separately.
  system.runTimeout(() => {
    if (!player.isValid) return;

    teleportToSafeOneBlockPosition(player, () => {
      if (!player.isValid) return;

      player.addEffect("slow_falling", 20 * 10, {
        amplifier: 0,
        showParticles: false
      });
      restoreMovement(player);
    });
  }, TELEPORT_TICK);
}

export function initializeStartSystem(): void {
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) {
      // Players who have already started respawn at the first safe position
      // above the OneBlock origin. Their Survival mode and started state persist.
      if (player.hasTag(STARTED_TAG)) {
        system.run(() => {
          if (!player.isValid) return;
          player.setGameMode(GameMode.Survival);
          teleportToSafeOneBlockPosition(player);
        });
      }
      return;
    }

    if (player.hasTag(STARTED_TAG)) return;

    player.setGameMode(GameMode.Adventure);
    player.teleport(POSITIONS.SPAWN_POINT);
  });

  console.warn("[START DEBUG] buttonPush listener registered.");

  world.afterEvents.buttonPush.subscribe(({ block, source }) => {
    console.warn("[START DEBUG] buttonPush event received.", JSON.stringify({
      block: block.location,
      blockTypeId: block.typeId,
      sourceTypeId: source?.typeId ?? null,
      sourceId: source?.id ?? null
    }));

    if (block.location.x !== POSITIONS.START_BUTTON.x
      || block.location.y !== POSITIONS.START_BUTTON.y
      || block.location.z !== POSITIONS.START_BUTTON.z) {
      return;
    }

    // Avoid instanceof checks on Script API entity wrappers. Resolve the
    // player from the current world session using the source entity ID.
    if (!source || source.typeId !== "minecraft:player") {
      console.warn("[START DEBUG] START button was pushed, but source was not a player.");
      return;
    }

    const player = world.getPlayers().find((candidate) => candidate.id === source.id);
    if (!player) {
      console.warn("[START DEBUG] START button source player was not found in world.getPlayers().");
      return;
    }

    player.sendMessage("[START DEBUG] START button event detected.");
    console.warn(`[START DEBUG] Starting player: ${player.name} (${player.id}).`);
    beginPlayerStart(player);
  });

  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    activePlayers.delete(playerId);
    savedMovementPermissions.delete(playerId);
  });
}
