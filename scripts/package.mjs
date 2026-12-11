import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const inputPath = resolve(
  process.env.ONEBLOCK_TEMPLATE ?? "template/oneblock-amulet-test.mctemplate"
);
const outputPath = resolve("dist/packages/OneBlock.mctemplate");
const behaviorPackPath = "behavior_packs/OneBlock/";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function walk(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await walk(fullPath));
    else if (entry.isFile() && entry.name !== ".gitkeep") result.push(fullPath);
  }
  return result;
}

const templateBytes = await readFile(inputPath);
const files = unzipSync(templateBytes);

for (const required of ["manifest.json", "level.dat", "db/CURRENT"]) {
  if (!files[required]) throw new Error(`Template is missing required entry: ${required}`);
}

const dbPaths = Object.keys(files).filter((name) => name.startsWith("db/"));
if (dbPaths.length === 0) throw new Error("Template does not contain a db/ directory.");

const dbHashes = new Map(dbPaths.map((name) => [name, hash(files[name])]));

const worldManifest = JSON.parse(strFromU8(files["manifest.json"]));
if (!worldManifest.header) {
  throw new Error("World template manifest is missing its header.");
}
worldManifest.header.base_game_version = [1, 26, 70];
files["manifest.json"] = strToU8(JSON.stringify(worldManifest, null, 2) + "\n");

const packManifest = JSON.parse(await readFile("manifest.json", "utf8"));

// Remove the previous overlong pack directory from the template before writing the new one.
for (const name of Object.keys(files)) {
  if (name.startsWith("behavior_packs/OneBlock_BP/")) delete files[name];
}
if ("OneBlock".length > 10) {
  throw new Error("Behavior pack folder name must be 10 characters or shorter.");
}

for (const sourcePath of await walk("behavior_pack")) {
  const relativePath = relative("behavior_pack", sourcePath).split("\\\\").join("/");
  const targetPath = behaviorPackPath + relativePath;
  files[targetPath] = await readFile(sourcePath);
}

files[behaviorPackPath + "manifest.json"] = await readFile("manifest.json");
const scriptPath = resolve("dist/behavior_packs/OneBlock_BP/scripts/main.js");
files[behaviorPackPath + "scripts/main.js"] = await readFile(scriptPath);

const worldPacksPath = "world_behavior_packs.json";
const worldPacks = files[worldPacksPath]
  ? JSON.parse(strFromU8(files[worldPacksPath]))
  : [];
if (!Array.isArray(worldPacks)) {
  throw new Error("world_behavior_packs.json must contain a JSON array.");
}

const existingIndex = worldPacks.findIndex((item) => item.pack_id === packManifest.header.uuid);
const packReference = {
  pack_id: packManifest.header.uuid,
  version: packManifest.header.version
};
if (existingIndex >= 0) worldPacks[existingIndex] = packReference;
else worldPacks.push(packReference);
files[worldPacksPath] = strToU8(JSON.stringify(worldPacks, null, 2) + "\n");

for (const [name, expectedHash] of dbHashes) {
  if (hash(files[name]) !== expectedHash) {
    throw new Error(`LevelDB data changed before packaging: ${name}`);
  }
}

const outputBytes = zipSync(files, { level: 6 });
const verifiedFiles = unzipSync(outputBytes);
for (const [name, expectedHash] of dbHashes) {
  if (!verifiedFiles[name] || hash(verifiedFiles[name]) !== expectedHash) {
    throw new Error(`LevelDB integrity verification failed: ${name}`);
  }
}

const verifiedWorldManifest = JSON.parse(strFromU8(verifiedFiles["manifest.json"]));
const verifiedPackManifest = JSON.parse(strFromU8(verifiedFiles[behaviorPackPath + "manifest.json"]));
if (!verifiedFiles[behaviorPackPath + "scripts/main.js"]) {
  throw new Error("Behavior pack script is missing from the packaged template.");
}
const verifiedWorldPacks = JSON.parse(strFromU8(verifiedFiles[worldPacksPath]));
const matchingReferences = verifiedWorldPacks.filter((item) => item.pack_id === verifiedPackManifest.header.uuid && JSON.stringify(item.version) === JSON.stringify(verifiedPackManifest.header.version));
if (matchingReferences.length !== 1) {
  throw new Error("Packaged world_behavior_packs.json must contain exactly one matching behavior pack reference.");
}
if (JSON.stringify(verifiedWorldManifest.header.base_game_version) !== JSON.stringify([1, 26, 70])) {
  throw new Error("World template base_game_version verification failed.");
}
if (JSON.stringify(verifiedPackManifest.header.min_engine_version) !== JSON.stringify([1, 26, 70])) {
  throw new Error("Behavior pack min_engine_version verification failed.");
}

await mkdir(dirname(outputPath), { recursive: true });
await rm(outputPath, { force: true });
await writeFile(outputPath, outputBytes);

console.log(`Created: ${relative(process.cwd(), outputPath)}`);
console.log(`Template input: ${relative(process.cwd(), inputPath)}`);
console.log("World template base_game_version: 1.26.70");
console.log("Behavior pack min_engine_version: 1.26.70");
console.log(`LevelDB files preserved: ${dbPaths.length}`);
console.log(`Output size: ${outputBytes.byteLength.toLocaleString()} bytes`);
