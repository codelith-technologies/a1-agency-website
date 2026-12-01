import { lstat, realpath, readdir, rm } from "node:fs/promises";
import path from "node:path";

const options = process.argv.slice(2);
if (options.some((option) => option !== "--dry-run")) {
  throw new Error("Usage: npm run cache:clean [-- --dry-run]");
}
const dryRun = options.includes("--dry-run");
const workspace = await realpath(process.cwd());
const turboPath = path.join(workspace, ".turbo");

let turboStat;
try {
  turboStat = await lstat(turboPath);
} catch (error) {
  if (error.code === "ENOENT") {
    console.log("No local Turbo cache exists.");
    process.exit(0);
  }
  throw error;
}

if (!turboStat.isDirectory() || turboStat.isSymbolicLink()) {
  throw new Error("Refusing to clean: .turbo is not a local directory.");
}

const turboDirectory = await realpath(turboPath);
const cachePath = path.join(turboDirectory, "cache");

let cacheStat;
try {
  cacheStat = await lstat(cachePath);
} catch (error) {
  if (error.code === "ENOENT") {
    console.log("No local Turbo cache exists.");
    process.exit(0);
  }
  throw error;
}

if (!cacheStat.isDirectory() || cacheStat.isSymbolicLink()) {
  throw new Error("Refusing to clean: .turbo/cache is not a local directory.");
}

const resolvedCache = await realpath(cachePath);
if (path.dirname(resolvedCache) !== turboDirectory || path.basename(resolvedCache) !== "cache") {
  throw new Error("Refusing to clean: cache path escaped .turbo.");
}

async function directorySize(directory) {
  let total = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) total += await directorySize(entryPath);
    else if (entry.isFile()) total += (await lstat(entryPath)).size;
  }
  return total;
}

const bytes = await directorySize(resolvedCache);
if (dryRun) {
  console.log(`Would remove only .turbo/cache (${(bytes / 1024 ** 3).toFixed(2)} GB).`);
  process.exit(0);
}

await rm(resolvedCache, { recursive: true });
console.log(`Removed only .turbo/cache (${(bytes / 1024 ** 3).toFixed(2)} GB).`);
