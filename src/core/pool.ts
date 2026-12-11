// Pure helpers. Do not import @minecraft/server here so they stay unit-testable.

export type RandomSource = () => number;

export type WeightedGroup = {
  weight: number;
  blocks: Readonly<Record<string, number>>;
};

export type Pool = {
  ids: readonly string[];
  cumulative: readonly number[];
  total: number;
};

/**
 * Effective weight = group weight * block weight.
 * Throws on invalid input so configuration mistakes surface at startup.
 */
export function compilePool(groups: readonly WeightedGroup[]): Pool {
  const ids: string[] = [];
  const cumulative: number[] = [];
  let total = 0;

  for (const group of groups) {
    for (const [id, weight] of Object.entries(group.blocks)) {
      const effective = group.weight * weight;
      if (!Number.isFinite(effective) || effective <= 0) {
        throw new Error(`Invalid weight for ${id}: ${effective}`);
      }
      total += effective;
      ids.push(id);
      cumulative.push(total);
    }
  }

  if (ids.length === 0) throw new Error("Block pool is empty.");
  // Each weight can be finite while their sum overflows to Infinity.
  if (!Number.isFinite(total)) throw new Error("Block pool total weight is not finite.");
  return { ids, cumulative, total };
}

export function pick(pool: Pool, random: RandomSource = Math.random): string {
  const roll = random() * pool.total;
  const index = pool.cumulative.findIndex((limit) => roll < limit);
  return pool.ids[index === -1 ? pool.ids.length - 1 : index];
}

export function randomInt(min: number, max: number, random: RandomSource = Math.random): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

export function shuffle<T>(items: T[], random: RandomSource = Math.random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(0, i, random);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
