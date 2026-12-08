import {
  GameMode,
  InputPermissionCategory,
  Player,
  world,
  system
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";

const STARTED_TAG = "oneblock:started";
const TELEPORT_TICK = 10;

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

    player.teleport(POSITIONS.TP_POSITION);
    player.addEffect("slow_falling", 20 * 10, {
      amplifier: 0,
      showParticles: false
    });
    restoreMovement(player);
  }, TELEPORT_TICK);
}

export function initializeStartSystem(): void {
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) {
      // Players who have already started respawn directly at the OneBlock.
      // Keep their started state and Survival mode; they do not need START again.
      if (player.hasTag(STARTED_TAG)) {
        system.run(() => {
          if (!player.isValid) return;
          player.setGameMode(GameMode.Survival);
          player.teleport({ x: 0, y: 70, z: 0 });
        });
      }
      return;
    }

    if (player.hasTag(STARTED_TAG)) return;

    player.setGameMode(GameMode.Adventure);
    player.teleport(POSITIONS.SPAWN_POINT);
  });

  world.afterEvents.buttonPush.subscribe(({ block, source }) => {
    if (block.location.x !== POSITIONS.START_BUTTON.x
      || block.location.y !== POSITIONS.START_BUTTON.y
      || block.location.z !== POSITIONS.START_BUTTON.z) {
      return;
    }

    if (!(source instanceof Player)) return;
    beginPlayerStart(source);
  });

  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    activePlayers.delete(playerId);
    savedMovementPermissions.delete(playerId);
  });
}
