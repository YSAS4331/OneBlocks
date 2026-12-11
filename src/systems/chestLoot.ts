import { ItemStack, system, world } from "@minecraft/server";
import { POSITIONS } from "../config/positions.js";
import { randomInt, shuffle } from "../core/pool.js";
import { PHASE_DATA, type ChestLootEntry, type Phase } from "../data/phases.js";
import { logger } from "../utils/logger.js";

const MAX_ATTEMPTS = 20;

function createEntryStacks(entry: ChestLootEntry): ItemStack[] {
  let remaining = randomInt(entry.min, entry.max);
  const sample = new ItemStack(entry.item, 1);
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
    stacks.push(new ItemStack(entry.item, amount));
    remaining -= amount;
    stacksLeft--;
  }
  return stacks;
}

function createPlannedStacks(phase: Phase): ItemStack[] {
  const { chestRarityChance, chestGuaranteedRarity } = PHASE_DATA;

  // Every entry is rolled independently using its rarity's chance.
  const selected = phase.chestLoot.filter((entry) => {
    const chance = chestRarityChance[entry.rarity];
    return chance > 0 && Math.random() * 100 < chance;
  });

  // Guarantee at least one entry of the configured rarity in every chest.
  if (chestGuaranteedRarity) {
    const guaranteed = phase.chestLoot.filter((entry) => entry.rarity === chestGuaranteedRarity);
    if (guaranteed.length > 0 && !selected.some((entry) => entry.rarity === chestGuaranteedRarity)) {
      selected.push(guaranteed[randomInt(0, guaranteed.length - 1)]);
    }
  }

  // Decide every selected item's total amount before assigning inventory slots.
  return shuffle(selected.flatMap(createEntryStacks));
}

function tryPopulate(phase: Phase, attempt: number): void {
  try {
    const dimension = world.getDimension("overworld");
    const block = dimension.getBlock(POSITIONS.KEY_BLOCK);
    if (!block || block.typeId !== "minecraft:chest") {
      if (attempt < MAX_ATTEMPTS) system.runTimeout(() => tryPopulate(phase, attempt + 1), 1);
      return;
    }

    const inventory = block.getComponent("minecraft:inventory");
    const container = inventory?.container;
    if (!container) {
      if (attempt < MAX_ATTEMPTS) system.runTimeout(() => tryPopulate(phase, attempt + 1), 1);
      else logger.warn("[OneBlock] Chest inventory was not available.");
      return;
    }

    const plannedStacks = createPlannedStacks(phase);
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

export function scheduleOneBlockChestLoot(phase: Phase): void {
  system.runTimeout(() => tryPopulate(phase, 1), 1);
}
