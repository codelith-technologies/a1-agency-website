import fs from "node:fs/promises";
import path from "node:path";
import { execSync } from "node:child_process";
import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const adminDir = path.join(rootDir, "apps", "admin");
const webOut = path.join(rootDir, "apps", "web", "out");
const adminOut = path.join(rootDir, "apps", "admin", "out");
const publicSupabaseVariables = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
];

loadEnvConfig(adminDir);

const sensitiveSupabaseValues = Object.keys(process.env)
  .filter((name) => /^((NEXT_PUBLIC_)?SUPABASE_)/.test(name)
    && !publicSupabaseVariables.includes(name))
  .map((name) => process.env[name])
  .filter((value) => typeof value === "string" && value.length > 0);
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
if (!supabaseUrl || !publishableKey) {
  throw new Error(
    "GitHub Pages admin preview requires NEXT_PUBLIC_SUPABASE_URL and " +
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Set both GitHub Actions repository " +
    "variables (for this deployment, use the development Supabase project), " +
    "or add them to apps/admin/.env.local for a local Pages build.",
  );
}

try {
  const parsedUrl = new URL(supabaseUrl);
  if (!["https:", "http:"].includes(parsedUrl.protocol)) throw new Error();
} catch {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP(S) URL.");
}

function buildEnvironment(basePath, includeSupabase) {
  const env = { ...process.env, NEXT_PUBLIC_BASE_PATH: basePath };
  for (const name of Object.keys(env)) {
    if (/^((NEXT_PUBLIC_)?SUPABASE_)/.test(name)
      && (!includeSupabase || !publicSupabaseVariables.includes(name))) {
      if (!includeSupabase && name.startsWith("NEXT_PUBLIC_SUPABASE_")) env[name] = "";
      else delete env[name];
    }
  }
  if (includeSupabase) {
    env.NEXT_PUBLIC_SUPABASE_URL = supabaseUrl;
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = publishableKey;
  } else {
    env.NEXT_PUBLIC_SUPABASE_URL = "";
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";
  }
  return env;
}

async function readFiles(directory) {
  const files = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await readFiles(entryPath));
    else files.push(entryPath);
  }
  return files;
}

function assertContains(files, value, message) {
  if (!files.some((file) => file.contents.includes(value))) {
    throw new Error(message);
  }
}

function containsPrivilegedCredential(contents) {
  if (/\bsb_secret_[A-Za-z0-9_-]+/i.test(contents)) return true;
  const tokens = contents.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? [];
  return tokens.some((token) => {
    try {
      const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
      return payload.role === "service_role";
    } catch {
      return false;
    }
  });
}

console.log("=== Building @a1/web with basePath /a1-agency-website ===");
execSync("npx turbo run build --filter=@a1/web --force", {
  stdio: "inherit",
  env: buildEnvironment("/a1-agency-website", false),
});

console.log("=== Building @a1/admin with basePath /a1-agency-website/admin ===");
execSync("npx turbo run build --filter=@a1/admin --force", {
  stdio: "inherit",
  env: buildEnvironment("/a1-agency-website/admin", true),
});

console.log("=== Assembling dist for GitHub Pages ===");
await fs.rm(distDir, { recursive: true, force: true });
await fs.mkdir(distDir, { recursive: true });

// 1. Copy web to dist
await fs.cp(webOut, distDir, { recursive: true });

// 2. Copy admin to dist/admin
const distAdmin = path.join(distDir, "admin");
await fs.mkdir(distAdmin, { recursive: true });
await fs.cp(adminOut, distAdmin, { recursive: true });

// 3. Add .nojekyll so GitHub Pages does not ignore _next folders
await fs.writeFile(path.join(distDir, ".nojekyll"), "");

// 4. Ensure admin/index.html points to login if accessed directly
const adminIndex = path.join(distAdmin, "index.html");
const loginIndex = path.join(distAdmin, "login.html");
try {
  await fs.access(loginIndex);
  await fs.copyFile(loginIndex, adminIndex);
} catch {
  // login.html already copied or handled
}

console.log("=== GitHub Pages build complete in dist/ ===");

const pageFiles = await readFiles(distDir);
const pageContents = await Promise.all(pageFiles.map(async (file) => ({
  file,
  contents: await fs.readFile(file, "utf8").catch(() => ""),
})));
const webFiles = pageContents.filter(({ file }) => file.startsWith(`${distDir}${path.sep}`)
  && !file.startsWith(`${path.join(distDir, "admin")}${path.sep}`));
const adminFiles = pageContents.filter(({ file }) => file.startsWith(`${path.join(distDir, "admin")}${path.sep}`));

for (const route of ["login.html", "dashboard.html", "reset-password.html"]) {
  if (!pageFiles.includes(path.join(distDir, "admin", route))) {
    throw new Error(`GitHub Pages admin route is missing from the static export: ${route}`);
  }
}
assertContains(
  adminFiles,
  supabaseUrl,
  "The admin static bundle does not contain NEXT_PUBLIC_SUPABASE_URL.",
);
assertContains(
  adminFiles,
  publishableKey,
  "The admin static bundle does not contain NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
);
assertContains(
  adminFiles,
  "/a1-agency-website/admin/reset-password",
  "The admin static bundle is missing the base-path-aware password recovery route.",
);
if (webFiles.some(({ contents }) => contents.includes(supabaseUrl)
  || contents.includes(publishableKey))) {
  throw new Error("The public website preview unexpectedly contains admin Supabase configuration.");
}

if (pageContents.some(({ contents }) => sensitiveSupabaseValues.some((value) => contents.includes(value)))) {
  throw new Error("A privileged Supabase credential was found in the GitHub Pages output.");
}
if (pageContents.some(({ contents }) => containsPrivilegedCredential(contents))) {
  throw new Error("A privileged Supabase secret or service-role token was found in the GitHub Pages output.");
}

console.log("Verified: admin routes, public Supabase configuration, sample-only website, and no privileged Supabase credentials.");

