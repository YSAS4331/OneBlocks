export type ChestRarity = "common" | "uncommon" | "rare" | "epic";

export type ChestLootEntry = {
  item: string;
  minCount: number;
  maxCount: number;
  rarity: ChestRarity;
};

// Chance for each configured item to be included in a chest.
// Every entry is rolled independently.
export const CHEST_RARITY_CHANCES: Record<ChestRarity, number> = {
  common: 85,
  uncommon: 50,
  rare: 20,
  epic: 5
};

// Loot candidates are selected by the current OneBlock phase.
// Counts are the total amount of each item before stacks are split.
export const PHASE_CHEST_LOOT: Record<number, ChestLootEntry[]> = {
  // Phase 1: basic supplies for the Overworld.
  0: [
    { item: "minecraft:apple", minCount: 2, maxCount: 6, rarity: "common" },
    { item: "minecraft:bread", minCount: 2, maxCount: 6, rarity: "common" },
    { item: "minecraft:cobblestone", minCount: 8, maxCount: 24, rarity: "common" },
    { item: "minecraft:oak_sapling", minCount: 1, maxCount: 3, rarity: "uncommon" },
    { item: "minecraft:bone_meal", minCount: 4, maxCount: 12, rarity: "common" }
  ],

  // Phase 2: underground supplies (keeps the previous loot pool for now).
  1: [
    { item: "minecraft:apple", minCount: 2, maxCount: 8, rarity: "common" },
    { item: "minecraft:bread", minCount: 2, maxCount: 6, rarity: "common" },
    { item: "minecraft:oak_log", minCount: 4, maxCount: 16, rarity: "common" },
    { item: "minecraft:iron_ingot", minCount: 2, maxCount: 6, rarity: "uncommon" },
    { item: "minecraft:gold_ingot", minCount: 1, maxCount: 4, rarity: "rare" },
    { item: "minecraft:diamond", minCount: 1, maxCount: 3, rarity: "epic" }
  ]
};
