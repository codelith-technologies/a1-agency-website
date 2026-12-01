import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

const textExtensions = new Set([
  ".html", ".txt", ".json", ".js", ".mjs", ".cjs", ".css", ".svg",
  ".xml", ".map", ".webmanifest", ".rsc", ".md", ".jsonl",
]);
const fixturePattern =
  /Fictional Candidate|Fictional private notes|fiction@example\.invalid|32000000-0000-4000-8004-000000000001/;
const secretPattern = /sb_secret_[A-Za-z0-9_-]{20,}/;
const jwtPattern = /eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g;

async function* textFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      yield* textFiles(file);
    } else if (entry.isFile() && textExtensions.has(path.extname(file).toLowerCase())) {
      yield file;
    }
  }
}

const roots = process.argv.slice(2);
if (!roots.length) throw new Error("Pass static export directories, e.g. apps/admin/out apps/web/out");

let inspected = 0;
for (const root of roots) {
  for await (const file of textFiles(root)) {
    let tail = "";
    for await (const chunk of createReadStream(file, { encoding: "utf8" })) {
      const source = tail + chunk;
      assert.ok(!fixturePattern.test(source), `Recruitment fixture leaked into ${file}`);
      assert.ok(!secretPattern.test(source), `Privileged key found in ${file}`);
      for (const token of source.matchAll(jwtPattern)) {
        let payload;
        try {
          payload = JSON.parse(Buffer.from(token[1], "base64url").toString("utf8"));
        } catch {
          continue;
        }
        assert.notEqual(payload.role, "service_role", `Privileged JWT found in ${file}`);
      }
      tail = source.slice(-8192);
    }
    inspected++;
  }
}

console.log(`Checked ${inspected} static text assets: no recruitment fixture data or privileged credentials found.`);
