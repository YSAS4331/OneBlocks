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
      .button(`Logging: ${loggingEnabled ? "ON" : "OFF"}\\n§7Click to toggle`)
      .button("Close")
      .show(player);

    if (response.canceled || response.selection !== 0) return;

    setLoggingEnabled(!loggingEnabled);
    player.sendMessage(`§a[OneBlocks] Logging ${!loggingEnabled ? "enabled" : "disabled"}.`);
  } catch (error) {
    console.error("[OneBlocks][diagnostic] Settings form failed:", error);
    player.sendMessage("§c[OneBlocks] Could not open settings. Close other forms and try again.");
    return;
  } finally {
    openForms.delete(player.id);
  }

  if (player.isValid) {
    system.run(() => {
      void showSettings(player);
    });
  }
}

console.warn("[OneBlocks][diagnostic] oneblocks command module loaded.");

export function registerOneBlocksCommands(): void {
  console.warn("[OneBlocks][diagnostic] Subscribing to system.beforeEvents.startup.");

  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    console.warn("[OneBlocks][diagnostic] Startup event fired; registering oneblocks:oneblocks.");

    try {
      customCommandRegistry.registerCommand(
        {
          name: "oneblocks:oneblocks",
          description: "Open OneBlocks settings.",
          permissionLevel: CommandPermissionLevel.GameDirectors,
          cheatsRequired: false
        },
        (origin) => {
          console.warn("[OneBlocks][diagnostic] /oneblocks callback invoked.");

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

      console.warn("[OneBlocks][diagnostic] Custom command registration completed.");
    } catch (error) {
      console.error("[OneBlocks][diagnostic] Custom command registration failed:", error);
    }
  });
}
