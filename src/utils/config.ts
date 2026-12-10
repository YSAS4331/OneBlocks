import { world } from "@minecraft/server";

export const CONFIG_SCHEMA = {
  enableLogging: {
    key: "oneblocks:enable_logging",
    default: false,
    label: "ログ出力を有効化"
  },
  mobRush: {
    key: "oneblocks:mob_rush_enabled",
    default: true,
    label: "モブラッシュを有効化"
  }
} as const;

export type ConfigName = keyof typeof CONFIG_SCHEMA;

export function getConfig(name: ConfigName): boolean {
  const schema = CONFIG_SCHEMA[name];
  const value = world.getDynamicProperty(schema.key);
  return typeof value === "boolean" ? value : schema.default;
}

export function setConfig(name: ConfigName, value: boolean): void {
  world.setDynamicProperty(CONFIG_SCHEMA[name].key, value);
}
