// Pure helper. Do not import @minecraft/server here.

/**
 * Returns the index of the phase for the given number of broken blocks.
 * `requirements[i]` is how many blocks phase `i` lasts; the last phase has no
 * requirement (it never ends), so it is not part of this list.
 */
export function phaseIndexAt(progress: number, requirements: readonly number[]): number {
  let remaining = progress;

  for (let index = 0; index < requirements.length; index++) {
    remaining -= requirements[index];
    if (remaining < 0) return index;
  }

  return requirements.length;
}
