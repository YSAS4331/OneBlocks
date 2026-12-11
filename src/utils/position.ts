export type BlockPos = { readonly x: number; readonly y: number; readonly z: number };

export function isSamePos(a: BlockPos, b: BlockPos): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

export function formatPos(pos: BlockPos): string {
  return `${pos.x}, ${pos.y}, ${pos.z}`;
}
