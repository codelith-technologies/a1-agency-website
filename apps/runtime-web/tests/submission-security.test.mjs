import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const originalEnvironment = new Map();
const environmentKeys = [
  "PUBLIC_PRIVACY_POLICY_APPROVED",
  "PUBLIC_RETENTION_ENFORCED",
  "PUBLIC_RETENTION_DAYS",
  "PUBLIC_SITE_ORIGIN",
  "PUBLIC_TRUSTED_CLIENT_IP_HEADER",
  "PUBLIC_RATE_LIMIT_SECRET",
  "PUBLIC_PRIVACY_NOTICE_VERSION",
  "PUBLIC_EMPLOYER_AUTHORIZATION_APPROVED",
  "PUBLIC_EMPLOYER_AUTHORIZATION_VERSION",
  "SUPABASE_SERVICE_ROLE_KEY",
];
for (const key of environmentKeys) originalEnvironment.set(key, process.env[key]);

after(() => {
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function loadTypeScript(relativePath, mocks = {}) {
  const source = readFileSync(new URL(relativePath, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loadedModule = { exports: {} };
  vm.runInNewContext(outputText, {
    exports: loadedModule.exports,
    require(id) {
      if (Object.hasOwn(mocks, id)) return mocks[id];
      return require(id);
    },
    module: loadedModule,
    process,
    console,
    URL,
    Headers,
    Response,
    TextDecoder,
    Uint8Array,
  }, { filename: relativePath });
  return loadedModule.exports;
}

const security = loadTypeScript("../src/lib/submission-security.ts");

test("same-origin validation rejects absent, foreign and cross-site request origins", () => {
  assert.equal(security.isTrustedSameOriginRequest(
    new Request("https://agency.example/api", { headers: { Origin: "https://agency.example" } }),
    "https://agency.example/",
  ), true);
  assert.equal(security.isTrustedSameOriginRequest(
    new Request("https://agency.example/api", { headers: { Origin: "https://attacker.example" } }),
    "https://agency.example",
  ), false);
  assert.equal(security.isTrustedSameOriginRequest(
    new Request("https://agency.example/api"),
    "https://agency.example",
  ), false);
  assert.equal(security.isTrustedSameOriginRequest(
    new Request("https://agency.example/api", {
      headers: { Origin: "https://agency.example", "Sec-Fetch-Site": "cross-site" },
    }),
    "https://agency.example",
  ), false);
});

test("rate-limit identity is an HMAC of a validated trusted proxy address", () => {
  const headers = new Headers({ "x-trusted-client-ip": "192.0.2.45" });
  const first = security.hashTrustedClientAddress(headers, "x-trusted-client-ip", "x".repeat(32));
  const second = security.hashTrustedClientAddress(headers, "x-trusted-client-ip", "y".repeat(32));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.ok(!first.includes("192.0.2.45"));
  assert.equal(security.hashTrustedClientAddress(
    new Headers({ "x-trusted-client-ip": "192.0.2.45, 198.51.100.1" }),
    "x-trusted-client-ip",
    "x".repeat(32),
  ), null);
  assert.equal(security.hashTrustedClientAddress(headers, "x-trusted-client-ip", "short"), null);
});

test("JSON body parsing rejects wrong media types, invalid JSON and size overflow", async () => {
  const wrongType = await security.readBoundedJson(new Request("https://agency.example/api", {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "{}",
  }));
  assert.equal(wrongType.status, 415);

  const invalid = await security.readBoundedJson(new Request("https://agency.example/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid",
  }));
  assert.equal(invalid.status, 400);

  const tooLarge = await security.readBoundedJson(new Request("https://agency.example/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": "9" },
    body: "{}",
  }), 8);
  assert.equal(tooLarge.status, 413);

  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("123456789"));
      controller.close();
    },
  });
  const streamed = await security.readBoundedJson(new Request("https://agency.example/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    duplex: "half",
  }), 8);
  assert.equal(streamed.status, 413);

  const valid = await security.readBoundedJson(new Request("https://agency.example/api", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: '{"fictional":true}',
  }));
  assert.equal(valid.ok, true);
  assert.equal(valid.value.fictional, true);
});

test("submission service stays disabled until legal, retention, proxy and feature gates are satisfied", async (t) => {
  const previous = new Map(environmentKeys.map((key) => [key, process.env[key]]));
  let featureEnabled = true;
  const submissions = loadTypeScript("../src/lib/public-submissions.ts", {
    "server-only": {},
    "./submission-security": security,
    "./supabase-server": {
      readRuntimeFeature: async () => featureEnabled,
    },
  });
  for (const key of environmentKeys) delete process.env[key];
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  assert.equal(await submissions.getPublicSubmissionState("public_applications"), "disabled");
  Object.assign(process.env, {
    PUBLIC_PRIVACY_POLICY_APPROVED: "true",
    PUBLIC_RETENTION_ENFORCED: "true",
    PUBLIC_RETENTION_DAYS: "180",
    PUBLIC_SITE_ORIGIN: "https://agency.example",
    PUBLIC_TRUSTED_CLIENT_IP_HEADER: "x-trusted-client-ip",
    PUBLIC_RATE_LIMIT_SECRET: "x".repeat(32),
    PUBLIC_PRIVACY_NOTICE_VERSION: "fictional-v1",
    SUPABASE_SERVICE_ROLE_KEY: "fictional-service-key",
  });
  assert.equal(await submissions.getPublicSubmissionState("public_applications"), "enabled");
  process.env.PUBLIC_EMPLOYER_AUTHORIZATION_VERSION = "fictional-auth-v1";
  assert.equal(await submissions.getPublicSubmissionState("public_employer_requests"), "disabled");
  process.env.PUBLIC_EMPLOYER_AUTHORIZATION_APPROVED = "true";
  assert.equal(await submissions.getPublicSubmissionState("public_employer_requests"), "enabled");
  featureEnabled = false;
  assert.equal(await submissions.getPublicSubmissionState("public_contact_messages"), "disabled");
});

test("idempotency fingerprints change with form, payload or consent version", () => {
  const submissions = loadTypeScript("../src/lib/public-submissions.ts", {
    "server-only": {},
    "./submission-security": security,
    "./supabase-server": { readRuntimeFeature: async () => false },
  });
  const payload = { email: "fictional@example.invalid", message: "Fictional enquiry." };
  const first = submissions.fingerprintPublicSubmission("public_contact_messages", payload, "notice-v1");
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(submissions.fingerprintPublicSubmission("public_contact_messages", payload, "notice-v1"), first);
  assert.notEqual(
    submissions.fingerprintPublicSubmission("public_contact_messages", { ...payload, message: "Changed." }, "notice-v1"),
    first,
  );
  assert.notEqual(
    submissions.fingerprintPublicSubmission("public_contact_messages", payload, "notice-v2"),
    first,
  );
  assert.notEqual(
    submissions.fingerprintPublicSubmission("public_applications", payload, "notice-v1"),
    first,
  );
});

test("JSON responses are explicitly non-cacheable", () => {
  const response = security.jsonResponse({ error: "Fictional test response." }, 400);
  assert.equal(response.status, 400);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});
