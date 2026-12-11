import { world } from "@minecraft/server";
import {
  decodeLegacyState,
  decodeState,
  encodeState,
  type OneBlockState
} from "../core/stateCodec.js";

export type { OneBlockState } from "../core/stateCodec.js";

const STATE_KEY = "oneblock:state";
// A copy of an unreadable state, kept so progress can be recovered by hand.
const BACKUP_KEY = "oneblock:state_backup";

// Keys written by versions before the state was consolidated.
const LEGACY_KEYS = {
  progress: "oneblock:progress",
  phase: "oneblock:phase",
  currentBlock: "oneblock:current_block"
} as const;

export type LoadResult =
  /** Usable state (current format, or migrated from the legacy keys). */
  | { kind: "loaded"; state: OneBlockState; source: "current" | "legacy" }
  /** Nothing has been saved yet: a brand-new world. */
  | { kind: "fresh" }
  /** The saved state was unreadable. It was copied to the backup key. */
  | { kind: "recovered"; state?: OneBlockState; reason: string }
  /** The saved state needs a newer version of this pack. Nothing must be written. */
  | { kind: "blocked"; reason: string };

function loadLegacy(): OneBlockState | undefined {
  return decodeLegacyState(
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

/**
 * Reads the saved state.
 *
 * The legacy keys are only used when the new key is absent, or after an
 * unreadable value was backed up. An unsupported (newer) version is never
 * replaced by older data, so a downgrade cannot lose progress.
 */
export function loadState(): LoadResult {
  const raw = world.getDynamicProperty(STATE_KEY);
  const decoded = decodeState(raw);

  switch (decoded.kind) {
    case "ok":
      return { kind: "loaded", state: decoded.state, source: "current" };

    case "unsupported":
      return {
        kind: "blocked",
        reason: `Saved state is version ${decoded.version}, but this pack only supports older versions. Update the pack.`
      };

    case "corrupt": {
      // Keep the unreadable value; never overwrite an earlier backup.
      if (world.getDynamicProperty(BACKUP_KEY) === undefined) {
        world.setDynamicProperty(BACKUP_KEY, typeof raw === "string" ? raw : String(raw));
      }
      return { kind: "recovered", state: loadLegacy(), reason: decoded.reason };
    }

    case "missing": {
      const legacy = loadLegacy();
      return legacy
        ? { kind: "loaded", state: legacy, source: "legacy" }
        : { kind: "fresh" };
    }
  }
}

export function saveState(state: OneBlockState): void {
  world.setDynamicProperty(STATE_KEY, encodeState(state));
  clearLegacy();
}
