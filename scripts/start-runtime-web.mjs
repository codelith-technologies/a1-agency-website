import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(scriptDir, "..", "apps", "runtime-web");
const standaloneRoot = path.join(appDirectory, ".next", "standalone");
const standaloneCandidates = [
  path.join(standaloneRoot, "apps", "runtime-web"),
  standaloneRoot,
];
const standaloneApp = standaloneCandidates.find((candidate) =>
  existsSync(path.join(candidate, "server.js")),
);
if (!standaloneApp) {
  throw new Error("Runtime standalone server not found. Run npm run build:web:runtime first.");
}

const child = spawn(process.execPath, [path.join(standaloneApp, "server.js")], {
  cwd: standaloneApp,
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: process.env.PORT || "3001",
    HOSTNAME: process.env.HOSTNAME || "0.0.0.0",
  },
});

child.on("error", (error) => {
  console.error("Could not start the runtime web server.", error);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
