import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDir, "..");
const appDirectory = path.join(repositoryRoot, "apps", "runtime-web");
const nextCli = path.join(repositoryRoot, "node_modules", "next", "dist", "bin", "next");

const build = spawnSync(process.execPath, [nextCli, "build"], {
  cwd: appDirectory,
  stdio: "inherit",
  env: process.env,
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const standaloneRoot = path.join(appDirectory, ".next", "standalone");
const appRelative = path.join("apps", "runtime-web");
const standaloneCandidates = [
  path.join(standaloneRoot, appRelative),
  standaloneRoot,
];
const standaloneApp = standaloneCandidates.find((candidate) =>
  existsSync(path.join(candidate, "server.js")),
);
if (!standaloneApp) throw new Error("Next.js did not produce the runtime standalone server.");

const staticSource = path.join(appDirectory, ".next", "static");
const publicSource = path.join(repositoryRoot, "apps", "web", "public");
const staticTarget = path.join(standaloneApp, ".next", "static");
const publicTarget = path.join(standaloneApp, "public");
if (!existsSync(staticSource) || !existsSync(publicSource)) {
  throw new Error("Runtime assets were not produced or the shared public asset directory is missing.");
}
mkdirSync(path.dirname(staticTarget), { recursive: true });
cpSync(staticSource, staticTarget, { recursive: true, force: true });
cpSync(publicSource, publicTarget, { recursive: true, force: true });
console.log(`Runtime standalone server and shared public assets are ready in ${standaloneRoot}.`);
