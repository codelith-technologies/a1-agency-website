import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? files(path.join(directory, entry.name)) : [path.join(directory, entry.name)]))).flat();
}
const roots = process.argv.slice(2);
if (!roots.length) throw new Error("Pass static export directories, e.g. apps/admin/out apps/web/out");
let inspected = 0;
for (const root of roots) {
  for (const file of await files(root)) {
    if (!/\.(html|txt|json|js)$/.test(file)) continue;
    const source = await readFile(file, "utf8"); inspected++;
    assert.ok(!/Fictional Candidate|Fictional private notes|fiction@example\.invalid|32000000-0000-4000-8004-000000000001/.test(source), `Recruitment fixture leaked into ${file}`);
    assert.ok(!/sb_secret_[A-Za-z0-9_-]{20,}/.test(source), `Privileged key found in ${file}`);
    for (const token of source.matchAll(/eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
      let payload;
      try { payload = JSON.parse(Buffer.from(token[1], "base64url").toString("utf8")); } catch { continue; }
      assert.notEqual(payload.role, "service_role", `Privileged JWT found in ${file}`);
    }
  }
}
console.log(`Checked ${inspected} static text assets: no recruitment fixture data or privileged credentials found.`);
