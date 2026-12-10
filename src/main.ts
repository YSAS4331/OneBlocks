import {
  CommandPermissionLevel,
  CustomCommandStatus,
  Player,
  system
} from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { getConfig, setConfig, type ConfigName } from "./utils/config.js";
import { setLoggingEnabled } from "./utils/logger.js";
import { initializeLoggingSystem } from "./systems/logging.js";
import { initializeMobRushSystem } from "./systems/mobRush.js";
import { initializeStartSystem } from "./systems/start.js";
import { initializeOneBlockSystem } from "./systems/oneblock.js";

console.error("[OneBlocks][DIAG] ENTRY_LOADED");

function applyConfig(name: ConfigName, value: boolean): void {
  setConfig(name, value);
  if (name === "enableLogging") setLoggingEnabled(value);
}

async function showSettingsUI(player: Player): Promise<void> {
  const form = new ModalFormData().title("OneBlocks 設定");
  form.toggle("ログ出力を有効化", {
    defaultValue: getConfig("enableLogging")
  });
  form.toggle("モブラッシュを有効化", {
    defaultValue: getConfig("mobRush")
  });

  try {
    const response = await form.show(player);
    if (response.canceled || !response.formValues) return;

    const [enableLogging, mobRush] = response.formValues;
    if (typeof enableLogging !== "boolean" || typeof mobRush !== "boolean") {
      throw new Error("Invalid settings form values.");
    }

    applyConfig("enableLogging", enableLogging);
    applyConfig("mobRush", mobRush);
    player.sendMessage("§a[OneBlocks] 設定を保存しました");
  } catch (error) {
    console.error("[OneBlocks] Settings form failed:", error);
    if (player.isValid) {
      player.sendMessage("§c[OneBlocks] 設定画面を開けませんでした");
    }
  }
}

system.beforeEvents.startup.subscribe((event) => {
  console.error("[OneBlocks][DIAG] STARTUP_RECEIVED");

  try {
    const registry = event.customCommandRegistry;
    console.error(
      "[OneBlocks][DIAG] REGISTRY_CHECK",
      registry ? "AVAILABLE" : "MISSING"
    );

    if (!registry) {
      throw new Error("customCommandRegistry is unavailable.");
    }

    registry.registerCommand(
      {
        name: "ob:oneblocks",
        description: "Open OneBlocks settings",
        // Diagnostic only: temporarily remove the permission gate.
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false
      },
      (origin) => {
        const sender = origin.sourceEntity;

        if (!(sender instanceof Player)) {
          return {
            status: CustomCommandStatus.Failure,
            message: "This command can only be used by a player."
          };
        }

        system.runTimeout(() => {
          if (sender.isValid) void showSettingsUI(sender);
        }, 5);

        return {
          status: CustomCommandStatus.Success,
          message: "Opening OneBlocks settings."
        };
      }
    );

    console.error("[OneBlocks][DIAG] REGISTER_SUCCESS ob:oneblocks");
  } catch (error) {
    console.error("[OneBlocks][DIAG] REGISTER_FAILED", error);
  }
});

initializeLoggingSystem();
initializeStartSystem();
initializeOneBlockSystem();
initializeMobRushSystem();
console.error("[OneBlocks][DIAG] INITIALIZERS_COMPLETED");
