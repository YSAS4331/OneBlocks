import { system } from "@minecraft/server";
import { loadLoggingSetting, logger } from "../utils/logger.js";

export function initializeLoggingSystem(): void {
  system.run(() => {
    loadLoggingSetting();
    logger.info("Logging system initialized.", {
      enabled: true
    });
  });
}
