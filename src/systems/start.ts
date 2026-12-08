import {
  GameMode,
  InputPermissionCategory,
  Player,
  world,
  system
} from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";

const STARTED_TAG = "oneblock:started";
const START_DURATION_TICKS = 120;
const TELEPORT_TICK = 10;

type SavedPermissions = {
  movement: boolean;
  camera: boolean;
};

const activePlayers = new Set<string>();
const savedPermissions = new Map<string, SavedPermissions>();

function restoreControls(player: Player): void {
  const previous = savedPermissions.get(player.id);
  if (!previous || !player.isValid) return;

  player.inputPermissions.setPermissionCategory(
    InputPermissionCategory.Movement,
    previous.movement
  );
  player.inputPermissions.setPermissionCategory(
    InputPermissionCategory.Camera,
    previous.camera
  );

  savedPermissions.delete(player.id);
  activePlayers.delete(player.id);
}

function beginPlayerStart(player: Player): void {
  if (!player.isValid || player.hasTag(STARTED_TAG) || activePlayers.has(player.id)) {
    return;
  }

  activePlayers.add(player.id);
  player.addTag(STARTED_TAG);
  player.setGameMode(GameMode.Survival);

  savedPermissions.set(player.id, {
    movement: player.inputPermissions.isPermissionCategoryEnabled(
      InputPermissionCategory.Movement
    ),
    camera: player.inputPermissions.isPermissionCategoryEnabled(
      InputPermissionCategory.Camera
    )
  });

  player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false);
  player.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, false);

  // Six-second transition: fade to black, move while hidden, then fade back in.
  player.camera.fade({
    fadeColor: { red: 0, green: 0, blue: 0 },
    fadeTime: { fadeInTime: 0.5, holdTime: 5, fadeOutTime: 0.5 }
  });

  system.runTimeout(() => {
    if (!player.isValid) return;

    player.teleport(POSITIONS.TP_POSITION);
    player.addEffect("slow_falling", 20 * 10, {
      amplifier: 0,
      showParticles: false
    });
  }, TELEPORT_TICK);

  system.runTimeout(() => {
    restoreControls(player);
  }, START_DURATION_TICKS);
}

export function initializeStartSystem(): void {
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn || player.hasTag(STARTED_TAG)) return;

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
    savedPermissions.delete(playerId);
  });
}
