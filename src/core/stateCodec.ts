// Pure helpers. Do not import @minecraft/server here.

export const STATE_VERSION = 1;

// World-wide OneBlock state. The phase is not stored: it is derived from `progress`.
export type OneBlockState = {
  v: typeof STATE_VERSION;
  progress: number;
  currentBlock: string;
};

export type DecodeResult =
  | { kind: "ok"; state: OneBlockState }
  /** Nothing is stored under the key. */
  | { kind: "missing" }
  /** Something is stored, but it cannot be trusted (bad JSON, wrong shape, bad values). */
  | { kind: "corrupt"; reason: string }
  /** Written by a newer version of this pack. Must not be read or overwritten. */
  | { kind: "unsupported"; version: number };

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function encodeState(state: OneBlockState): string {
  return JSON.stringify(state);
}

export function decodeState(raw: unknown): DecodeResult {
  if (raw === undefined) return { kind: "missing" };
  if (typeof raw !== "string") return { kind: "corrupt", reason: `expected a string, got ${typeof raw}` };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { kind: "corrupt", reason: `invalid JSON: ${String(error)}` };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { kind: "corrupt", reason: "expected a JSON object" };
  }

  const { v, progress, currentBlock } = parsed as Record<string, unknown>;

  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) {
    return { kind: "corrupt", reason: `invalid version: ${String(v)}` };
  }
  if (v > STATE_VERSION) return { kind: "unsupported", version: v };

  // Add migrations for older versions here (v < STATE_VERSION) when the format changes.
  if (!isCount(progress)) return { kind: "corrupt", reason: `invalid progress: ${String(progress)}` };
  if (typeof currentBlock !== "string") return { kind: "corrupt", reason: "invalid currentBlock" };

  return { kind: "ok", state: { v: STATE_VERSION, progress, currentBlock } };
}

/**
 * Decodes the three separate keys used before the state was consolidated.
 * Returns undefined when no usable legacy progress exists.
 */
export function decodeLegacyState(progress: unknown, currentBlock: unknown): OneBlockState | undefined {
  if (!isCount(progress)) return undefined;
  return {
    v: STATE_VERSION,
    progress,
    currentBlock: typeof currentBlock === "string" ? currentBlock : ""
  };
}
