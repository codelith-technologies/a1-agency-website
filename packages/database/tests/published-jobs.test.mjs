import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(client) {
  const source = readFileSync(new URL("../src/read.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require(id) {
      if (id === "./client") return { createSupabaseBrowserClient: () => client };
      throw new Error(`Unexpected module import: ${id}`);
    },
  });
  return exports;
}

function mockClient(singleResult, listResult = { data: [], error: null }) {
  const calls = [];
  const client = {
    from(table) {
      const query = {
        select(value) { calls.push(["select", table, value]); return query; },
        eq(...value) { calls.push(["eq", table, ...value]); return query; },
        lte(...value) { calls.push(["lte", table, ...value]); return query; },
        order(...value) { calls.push(["order", table, ...value]); return query; },
        maybeSingle: async () => singleResult,
        then(resolve, reject) { return Promise.resolve(listResult).then(resolve, reject); },
      };
      return query;
    },
  };
  return { client, calls };
}

test("public job lookup filters by slug, publication status, and publication time", async () => {
  const row = { id: "fictional-job", slug: "fictional-job", status: "published" };
  const { client, calls } = mockClient({ data: row, error: null });
  const result = await load(client).readSupabasePublishedJobBySlug("fictional-job");

  assert.equal(result.data.id, row.id);
  assert.equal(result.error, null);
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "jobs" && column === "slug" && value === "fictional-job"));
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "jobs" && column === "status" && value === "published"));
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "lte" && table === "jobs" && column === "published_at"
      && typeof value === "string" && !Number.isNaN(Date.parse(value))));
  const columns = calls.find(([method]) => method === "select")[2];
  assert.match(columns, /country:countries/);
  assert.match(columns, /category:job_categories/);
  assert.doesNotMatch(columns, /applicant|recruiter_notes|audit_logs|contact_messages/i);
});

test("public job lookup returns not found for missing and unpublished rows", async () => {
  const { client } = mockClient({ data: null, error: null });
  const result = await load(client).readSupabasePublishedJobBySlug("missing");
  assert.equal(result.configured, true);
  assert.equal(result.data, null);
  assert.equal(result.error, null);
});

test("public job list applies the same publication-time filter", async () => {
  const { client, calls } = mockClient(null);
  await load(client).readSupabasePublishedJobs();
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "jobs" && column === "status" && value === "published"));
  assert.ok(calls.some(([method, table, column]) =>
    method === "lte" && table === "jobs" && column === "published_at"));
});

test("public job lookup converts client and network failures to an explicit read error", async () => {
  const configFailure = load(null);
  const result = await configFailure.readSupabasePublishedJobBySlug("fictional-job");
  assert.equal(result.configured, false);

  const throwingClient = {
    from() {
      return {
        select() { throw new Error("fictional network failure"); },
      };
    },
  };
  const failed = await load(throwingClient).readSupabasePublishedJobBySlug("fictional-job");
  assert.equal(failed.data, null);
  assert.match(failed.error, /temporarily unavailable/);
});
