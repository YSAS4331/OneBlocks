import { world } from "@minecraft/server";

// World-wide OneBlock state, stored as a single versioned JSON string.
// The phase is not stored: it is derived from `progress`.
export type OneBlockState = {
  v: 1;
  progress: number;
  currentBlock: string;
};

const STATE_KEY = "oneblock:state";

// Keys written by versions before the state was consolidated.
const LEGACY_KEYS = {
  progress: "oneblock:progress",
  phase: "oneblock:phase",
  currentBlock: "oneblock:current_block"
} as const;

function sanitize(progress: unknown, currentBlock: unknown): OneBlockState | undefined {
  if (typeof progress !== "number" || !Number.isFinite(progress)) return undefined;

  return {
    v: 1,
    progress: Math.max(0, Math.floor(progress)),
    currentBlock: typeof currentBlock === "string" ? currentBlock : ""
  };
}

function loadLegacy(): OneBlockState | undefined {
  return sanitize(
    world.getDynamicProperty(LEGACY_KEYS.progress),
    world.getDynamicProperty(LEGACY_KEYS.currentBlock)
  );
}

let legacyCleared = false;

// Runs at most once per session, on the first save after loading.
function clearLegacy(): void {
  if (legacyCleared) return;
  legacyCleared = true;

  for (const key of Object.values(LEGACY_KEYS)) {
    world.setDynamicProperty(key, undefined);
  }
}

/** Reads the saved state, migrating the old three-key format when needed. */
export function loadState(): OneBlockState | undefined {
  const raw = world.getDynamicProperty(STATE_KEY);

  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as Partial<OneBlockState>;
      // Add `case 2:` etc. here when the format changes.
      if (parsed.v === 1) return sanitize(parsed.progress, parsed.currentBlock);
    } catch {
      // Fall through to the legacy keys.
    }
  }

  return loadLegacy();
}

export function saveState(state: OneBlockState): void {
  world.setDynamicProperty(STATE_KEY, JSON.stringify(state));
  clearLegacy();
}
