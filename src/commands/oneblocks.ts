import {
  CommandPermissionLevel,
  CustomCommandStatus,
  Player,
  system
} from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { isLoggingEnabled, setLoggingEnabled } from "../utils/logger.js";

const openForms = new Set<string>();

async function showSettings(player: Player): Promise<void> {
  if (openForms.has(player.id)) return;
  openForms.add(player.id);

  try {
    const loggingEnabled = isLoggingEnabled();
    const response = await new ActionFormData()
      .title("OneBlocks Settings")
      .body("Configure OneBlocks runtime settings.")
      .button(`Logging: ${loggingEnabled ? "ON" : "OFF"}\n§7Click to toggle`)
      .button("Close")
      .show(player);

    if (response.canceled || response.selection !== 0) return;

    setLoggingEnabled(!loggingEnabled);
    player.sendMessage(`§a[OneBlocks] Logging ${!loggingEnabled ? "enabled" : "disabled"}.`);
  } catch (error) {
    player.sendMessage("§c[OneBlocks] Could not open settings. Close other forms and try again.");
    return;
  } finally {
    openForms.delete(player.id);
  }

  // Reopen after the previous form has fully closed.
  if (player.isValid) {
    system.run(() => {
      void showSettings(player);
    });
  }
}

export function registerOneBlocksCommands(): void {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    customCommandRegistry.registerCommand(
      {
        name: "oneblocks:oneblocks",
        description: "Open OneBlocks settings.",
        permissionLevel: CommandPermissionLevel.GameDirectors,
        cheatsRequired: false
      },
      (origin) => {
        const source = origin.sourceEntity;
        if (!source || source.typeId !== "minecraft:player") {
          return {
            status: CustomCommandStatus.Failure,
            message: "This command must be run by a player."
          };
        }

        const player = source as Player;
        system.run(() => {
          void showSettings(player);
        });

        return {
          status: CustomCommandStatus.Success,
          message: "Opening OneBlocks settings..."
        };
      }
    );
  });
}
