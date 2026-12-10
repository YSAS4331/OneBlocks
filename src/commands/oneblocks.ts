import {
  CommandPermissionLevel,
  CustomCommandParamType,
  CustomCommandStatus,
  Player,
  system
} from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { getConfig, setConfig, type ConfigName } from "../utils/config.js";
import { setLoggingEnabled } from "../utils/logger.js";

function applyConfig(name: ConfigName, value: boolean): void {
  setConfig(name, value);

  if (name === "enableLogging") {
    setLoggingEnabled(value);
  }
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

export function registerOneBlocksCommands(): void {
  system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
    try {
      customCommandRegistry.registerEnum("ob:subcommand", [
        "enableLogging",
        "mobRush"
      ]);

      customCommandRegistry.registerCommand(
        {
          name: "ob:oneblocks",
          description: "OneBlocksの設定を開きます",
          permissionLevel: CommandPermissionLevel.GameDirectors,
          cheatsRequired: false,
          optionalParameters: [
            {
              name: "action",
              type: CustomCommandParamType.Enum,
              enumName: "ob:subcommand"
            },
            {
              name: "value",
              type: CustomCommandParamType.Boolean
            }
          ]
        },
        (origin, action, value) => {
          const sender = origin.sourceEntity;

          if (!action) {
            if (!(sender instanceof Player)) {
              return {
                status: CustomCommandStatus.Failure,
                message: "プレイヤーのみ実行できます"
              };
            }

            system.runTimeout(() => {
              if (sender.isValid) {
                void showSettingsUI(sender);
              }
            }, 5);

            return {
              status: CustomCommandStatus.Success,
              message: "OneBlocks 設定を開きます"
            };
          }

          if (action !== "enableLogging" && action !== "mobRush") {
            return {
              status: CustomCommandStatus.Failure,
              message: "不明な設定項目です"
            };
          }

          if (typeof value !== "boolean") {
            return {
              status: CustomCommandStatus.Failure,
              message: "true または false を指定してください"
            };
          }

          system.run(() => {
            applyConfig(action as ConfigName, value);
            if (sender instanceof Player && sender.isValid) {
              sender.sendMessage(
                `§a[OneBlocks] ${action} を ${value ? "有効" : "無効"}にしました`
              );
            }
          });

          return {
            status: CustomCommandStatus.Success
          };
        }
      );

      console.warn("[OneBlocks] Custom command registered: ob:oneblocks");
    } catch (error) {
      console.error("[OneBlocks] Custom command registration failed:", error);
    }
  });
}
