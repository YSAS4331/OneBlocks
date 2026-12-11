// Verifies that the Script API versions requested by manifest.json are the
// versions the code is type-checked and built against.
//
// manifest.json  -> what Minecraft loads at runtime
// package.json   -> what is requested from npm (must be an exact version)
// node_modules   -> what is actually installed (and recorded in the lockfile)
//
// A mismatch means typecheck can pass against an API that the game does not provide.

import { readFile } from "node:fs/promises";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

const manifest = await readJson("manifest.json");
const pkg = await readJson("package.json");
const deps = { ...pkg.dependencies, ...pkg.devDependencies };

const errors = [];
const modules = (manifest.dependencies ?? []).filter((dep) => dep.module_name?.startsWith("@minecraft/"));

if (modules.length === 0) errors.push("manifest.json declares no @minecraft/* dependencies.");

for (const { module_name: name, version } of modules) {
  const requested = deps[name];
  if (requested !== version) {
    errors.push(`${name}: manifest.json requires ${version}, package.json has ${requested ?? "nothing"} (use the exact version).`);
  }

  let installed;
  try {
    installed = (await readJson(`node_modules/${name}/package.json`)).version;
  } catch {
    errors.push(`${name}: not installed. Run "npm ci".`);
    continue;
  }
  if (installed !== version) {
    errors.push(`${name}: manifest.json requires ${version}, but ${installed} is installed. Run "npm ci".`);
  }
}

if (errors.length > 0) {
  console.error("Minecraft API version check failed:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`Minecraft API versions match manifest.json: ${modules.map((m) => `${m.module_name}@${m.version}`).join(", ")}`);
