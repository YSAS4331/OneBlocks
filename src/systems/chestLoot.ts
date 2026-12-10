import { ItemStack, system, world } from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";
import { PHASE_CHEST_LOOT, CHEST_RARITY_CHANCES } from "../config/chestLoot.js";
import { logger } from "../utils/logger.js";

const MAX_ATTEMPTS = 20;

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(0, i);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function createEntryStacks(item: string, minCount: number, maxCount: number): ItemStack[] {
  let remaining = randomInt(Math.max(1, Math.floor(minCount)), Math.max(1, Math.floor(maxCount)));
  const sample = new ItemStack(item, 1);
  const maxStack = sample.maxAmount;
  const minimumStacks = Math.ceil(remaining / maxStack);
  const maximumStacks = Math.min(4, remaining);
  const stackCount = remaining === 1
    ? 1
    : randomInt(Math.max(2, minimumStacks), Math.max(Math.max(2, minimumStacks), maximumStacks));

  const stacks: ItemStack[] = [];
  let stacksLeft = stackCount;
  while (stacksLeft > 0) {
    const minimumForThisStack = Math.max(1, remaining - maxStack * (stacksLeft - 1));
    const maximumForThisStack = Math.min(maxStack, remaining - (stacksLeft - 1));
    const amount = stacksLeft === 1
      ? remaining
      : randomInt(minimumForThisStack, maximumForThisStack);
    stacks.push(new ItemStack(item, amount));
    remaining -= amount;
    stacksLeft--;
  }
  return stacks;
}

function createPlannedStacks(phaseIndex: number): ItemStack[] {
  const entries = PHASE_CHEST_LOOT[phaseIndex] ?? [];
  const selected = entries.filter(entry => {
    const chance = CHEST_RARITY_CHANCES[entry.rarity];
    return Number.isFinite(chance) && chance > 0 && Math.random() * 100 < chance;
  });

  // Always include at least one common item in every generated chest.
  const commonEntries = entries.filter(entry => entry.rarity === "common");
  if (commonEntries.length > 0 && !selected.some(entry => entry.rarity === "common")) {
    selected.push(commonEntries[randomInt(0, commonEntries.length - 1)]);
  }

  // Decide every selected item's total amount before assigning inventory slots.
  const stacks = selected.flatMap(entry =>
    createEntryStacks(entry.item, entry.minCount, entry.maxCount)
  );
  return shuffle(stacks);
}

function tryPopulate(phaseIndex: number, attempt: number): void {
  try {
    const dimension = world.getDimension("overworld");
    const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
    if (!block || block.typeId !== "minecraft:chest") {
      if (attempt < MAX_ATTEMPTS) system.runTimeout(() => tryPopulate(phaseIndex, attempt + 1), 1);
      return;
    }

    const inventory = block.getComponent("minecraft:inventory");
    const container = inventory?.container;
    if (!container) {
      if (attempt < MAX_ATTEMPTS) system.runTimeout(() => tryPopulate(phaseIndex, attempt + 1), 1);
      else logger.warn("[OneBlock] Chest inventory was not available.");
      return;
    }

    const plannedStacks = createPlannedStacks(phaseIndex);
    if (plannedStacks.length > container.size) {
      logger.warn(`[OneBlock] Chest loot has ${plannedStacks.length} stacks for ${container.size} slots; excess stacks were omitted.`);
    }

    container.clearAll();
    const slots = shuffle(Array.from({ length: container.size }, (_, index) => index));
    for (let i = 0; i < Math.min(plannedStacks.length, slots.length); i++) {
      container.setItem(slots[i], plannedStacks[i]);
    }

    logger.info(`[OneBlock] Generated ${Math.min(plannedStacks.length, slots.length)} loot stacks in the OneBlock chest.`);
  } catch (error) {
    logger.warn(`[OneBlock] Failed to generate chest loot: ${String(error)}`);
  }
}

export function scheduleOneBlockChestLoot(phaseIndex: number): void {
  system.runTimeout(() => tryPopulate(phaseIndex, 1), 1);
}
