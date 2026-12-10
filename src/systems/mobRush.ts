import {
  Dimension,
  system,
  Vector3,
  world
} from "@minecraft/server";
import { getConfig } from "../utils/config.js";
import { logger } from "../utils/logger.js";

export type MobRushOptions = {
  dimensionId: string;
  center: Vector3;
  mobTypes: string[];
  spawnRadius: number;
  spawnIntervalTicks: number;
  maxAlive: number;
};

let activeRunId: number | undefined;
let activeOptions: MobRushOptions | undefined;

function validateOptions(options: MobRushOptions): void {
  if (options.mobTypes.length === 0) {
    throw new Error("Mob Rush requires at least one mob type.");
  }
  if (!Number.isFinite(options.spawnRadius) || options.spawnRadius < 0) {
    throw new Error("Mob Rush spawnRadius must be zero or greater.");
  }
  if (!Number.isInteger(options.spawnIntervalTicks) || options.spawnIntervalTicks < 1) {
    throw new Error("Mob Rush spawnIntervalTicks must be a positive integer.");
  }
  if (!Number.isInteger(options.maxAlive) || options.maxAlive < 1) {
    throw new Error("Mob Rush maxAlive must be a positive integer.");
  }
}

function randomSpawnLocation(options: MobRushOptions): Vector3 {
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.sqrt(Math.random()) * options.spawnRadius;
  return {
    x: options.center.x + Math.cos(angle) * distance,
    y: options.center.y,
    z: options.center.z + Math.sin(angle) * distance
  };
}

function spawnNextMob(dimension: Dimension, options: MobRushOptions): void {
  const nearby = dimension.getEntities({
    location: options.center,
    maxDistance: options.spawnRadius + 2
  });
  const aliveCount = nearby.filter(entity => options.mobTypes.includes(entity.typeId)).length;

  if (aliveCount >= options.maxAlive) return;

  const mobType = options.mobTypes[Math.floor(Math.random() * options.mobTypes.length)];
  const location = randomSpawnLocation(options);

  try {
    const entity = dimension.spawnEntity(mobType, location);
    logger.debug(`Mob Rush spawned ${entity.typeId} at ${Math.floor(location.x)}, ${Math.floor(location.y)}, ${Math.floor(location.z)} (alive: ${aliveCount + 1}/${options.maxAlive}).`);
  } catch (error) {
    logger.warn(`Mob Rush could not spawn ${mobType}: ${String(error)}`);
  }
}

export function startMobRush(options: MobRushOptions): boolean {
  if (!getConfig("mobRush")) {
    logger.warn("Mob Rush start ignored because it is disabled in settings.");
    return false;
  }

  if (activeRunId !== undefined) {
    logger.warn("Mob Rush start ignored because a run is already active.");
    return false;
  }

  validateOptions(options);
  activeOptions = {
    ...options,
    mobTypes: [...options.mobTypes],
    center: { ...options.center }
  };

  const dimension = world.getDimension(options.dimensionId);
  activeRunId = system.runInterval(() => {
    if (!activeOptions) return;
    if (!getConfig("mobRush")) {
      stopMobRush();
      return;
    }
    spawnNextMob(dimension, activeOptions);
  }, options.spawnIntervalTicks);

  logger.info("Mob Rush started.", {
    dimension: options.dimensionId,
    mobTypes: options.mobTypes,
    spawnRadius: options.spawnRadius,
    spawnIntervalTicks: options.spawnIntervalTicks,
    maxAlive: options.maxAlive
  });
  return true;
}

export function stopMobRush(): boolean {
  if (activeRunId === undefined) return false;

  system.clearRun(activeRunId);
  activeRunId = undefined;
  activeOptions = undefined;
  logger.info("Mob Rush stopped.");
  return true;
}

export function isMobRushRunning(): boolean {
  return activeRunId !== undefined;
}

export function initializeMobRushSystem(): void {
  logger.info("Mob Rush system initialized and ready.");
}
