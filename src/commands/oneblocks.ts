import {
  CommandPermissionLevel,
  CustomCommandParamType,
  CustomCommandStatus,
  system
} from "@minecraft/server";
import { isLoggingEnabled, setLoggingEnabled } from "../utils/logger.js";

const ACTION_ENUM = "oneblocks:action";

export function registerOneBlocksCommands(): void {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerEnum(ACTION_ENUM, ["enableLogging"]);
    customCommandRegistry.registerCommand(
      {
        name: "oneblocks:oneblocks",
        description: "Manage OneBlocks settings.",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        mandatoryParameters: [
          { name: ACTION_ENUM, type: CustomCommandParamType.Enum },
          { name: "enabled", type: CustomCommandParamType.Boolean }
        ]
      },
      (_origin, action, enabled) => {
        if (action !== "enableLogging" || typeof enabled !== "boolean") {
          return {
            status: CustomCommandStatus.Failure,
            message: "Usage: /oneblocks enableLogging <true|false>"
          };
        }

        system.run(() => {
          try {
            setLoggingEnabled(enabled);
          } catch {
            return;
          }
        });

        return {
          status: CustomCommandStatus.Success,
          message: `OneBlocks logging will be ${enabled ? "enabled" : "disabled"}.`
        };
      }
    );
  });
}
