import { registerOneBlocksCommands } from "./commands/oneblocks.js";
import { initializeLoggingSystem } from "./systems/logging.js";
import { initializeMobRushSystem } from "./systems/mobRush.js";
import { initializeStartSystem } from "./systems/start.js";
import { initializeOneBlockSystem } from "./systems/oneblock.js";

initializeLoggingSystem();
registerOneBlocksCommands();
initializeStartSystem();
initializeOneBlockSystem();
initializeMobRushSystem();
