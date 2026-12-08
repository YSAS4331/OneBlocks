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

// Edit this list to control chest contents.
// Counts are the total amount of that item in the chest before stacks are split.
export const CHEST_LOOT: ChestLootEntry[] = [
  { item: "minecraft:apple", minCount: 2, maxCount: 8, rarity: "common" },
  { item: "minecraft:bread", minCount: 2, maxCount: 6, rarity: "common" },
  { item: "minecraft:oak_log", minCount: 4, maxCount: 16, rarity: "common" },
  { item: "minecraft:iron_ingot", minCount: 2, maxCount: 6, rarity: "uncommon" },
  { item: "minecraft:gold_ingot", minCount: 1, maxCount: 4, rarity: "rare" },
  { item: "minecraft:diamond", minCount: 1, maxCount: 3, rarity: "epic" }
];
