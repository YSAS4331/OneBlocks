import { registerOneBlocksCommands } from "./commands/oneblocks.js";
import { initializeLoggingSystem } from "./systems/logging.js";
import { initializeStartSystem } from "./systems/start.js";
import { initializeOneBlockSystem } from "./systems/oneblock.js";

console.warn("[OneBlocks] main.ts loaded.");

registerOneBlocksCommands();
initializeLoggingSystem();
initializeStartSystem();
initializeOneBlockSystem();
