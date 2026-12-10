import { getConfig, setConfig } from "./config.js";

let loggingEnabled = false;

type LogArguments = unknown[];

function write(level: "log" | "info" | "warn" | "error", args: LogArguments): void {
  if (!loggingEnabled) return;
  console[level]("[OneBlocks]", ...args);
}

export const logger = {
  debug: (...args: LogArguments): void => write("log", args),
  info: (...args: LogArguments): void => write("info", args),
  warn: (...args: LogArguments): void => write("warn", args),
  error: (...args: LogArguments): void => write("error", args)
};

export function loadLoggingSetting(): void {
  try {
    loggingEnabled = getConfig("enableLogging");
  } catch {
    loggingEnabled = false;
  }
}

export function setLoggingEnabled(enabled: boolean): void {
  loggingEnabled = enabled;
  try {
    setConfig("enableLogging", enabled);
  } catch (error) {
    loggingEnabled = false;
    console.error("[OneBlocks] Failed to save logging setting:", error);
    throw error;
  }
}

export function isLoggingEnabled(): boolean {
  return loggingEnabled;
}
