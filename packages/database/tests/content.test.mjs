import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(name, client) {
  const source = readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require: (id) => id === "./client" ? { createSupabaseBrowserClient: () => client } : require(id),
  });
  return exports;
}

function mockClient(result = { data: [], error: null }) {
  const calls = [];
  const client = {
    from(table) {
      let operation = "select";
      const getResult = () => typeof result === "function" ? result(table, operation) : result;
      const query = {
        table,
        select(value) { calls.push(["select", table, value]); return query; },
        order(...value) { calls.push(["order", table, ...value]); return query; },
        eq(...value) { calls.push(["eq", table, ...value]); return query; },
        limit(value) { calls.push(["limit", table, value]); return query; },
        lte(...value) { calls.push(["lte", table, ...value]); return query; },
        update(value) { operation = "update"; calls.push(["update", table, value]); return query; },
        insert(value) { operation = "insert"; calls.push(["insert", table, value]); return query; },
        delete() { operation = "delete"; calls.push(["delete", table]); return query; },
        maybeSingle: async () => getResult(),
        then(resolve, reject) { return Promise.resolve(getResult()).then(resolve, reject); },
      };
      return query;
    },
  };
  return { client, calls };
}

test("admin country listing includes inactive records for management", async () => {
  const { client, calls } = mockClient({ data: [{ id: "country-1", active: false }], error: null });
  const { listAdminCountries } = load("content", client);
  const result = await listAdminCountries();
  assert.equal(result.data[0].active, false);
  assert.equal(calls.some(([method]) => method === "eq"), false);
  assert.ok(calls.some(([method, table]) => method === "order" && table === "countries"));
});

test("new additional categories are unconfirmed and edits preserve confirmation", async () => {
  const { client, calls } = mockClient({ data: { id: "category-1" }, error: null });
  const { saveAdminJobCategory } = load("content", client);
  const payload = {
    slug: "demo-additional-field",
    name: "Additional field",
    icon: "Briefcase",
    description: "An additional category.",
    is_published: false,
  };
  await saveAdminJobCategory(undefined, payload);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(([method]) => method === "insert")[2])), {
    ...payload,
    agency_confirmed: false,
  });

  calls.length = 0;
  await saveAdminJobCategory("category-1", payload);
  const update = calls.find(([method]) => method === "update")[2];
  assert.deepEqual(JSON.parse(JSON.stringify(update)), payload);
  assert.equal(Object.hasOwn(update, "agency_confirmed"), false);
});

test("category deletion is blocked for confirmed fields and categories used by jobs", async () => {
  const confirmed = mockClient((table) => ({
    data: table === "job_categories" ? { id: "category-1", agency_confirmed: true } : null,
    error: null,
  }));
  const { deleteAdminJobCategory } = load("content", confirmed.client);
  const confirmedResult = await deleteAdminJobCategory("category-1");
  assert.match(confirmedResult.error, /Agency-confirmed/);
  assert.equal(confirmed.calls.some(([method]) => method === "delete"), false);

  const used = mockClient((table) => ({
    data: table === "job_categories" ? { id: "category-2", agency_confirmed: false } : { id: "job-1" },
    error: null,
  }));
  const usedResult = await load("content", used.client).deleteAdminJobCategory("category-2");
  assert.match(usedResult.error, /used by jobs/);
  assert.equal(used.calls.some(([method]) => method === "delete"), false);
});

test("country, event, and announcement changes use their existing database columns", async () => {
  const { client, calls } = mockClient({ data: { id: "record-1" }, error: null });
  const { updateAdminCountry, saveAdminEvent, saveAdminAnnouncement } = load("content", client);

  await updateAdminCountry("country-1", {
    name: "Test destination",
    short_name: null,
    flag: "XX",
    region: "Test region",
    summary: "Fictional test summary.",
    popular_categories: ["Hospitality"],
    image_path: null,
    featured: false,
    active: true,
  });
  await saveAdminEvent(undefined, {
    title: "Fictional test event",
    description: "A fictional event used only by repository tests.",
    event_date: "2030-01-01",
    location: null,
    image_path: null,
    status: "draft",
  });
  await saveAdminAnnouncement("announcement-1", {
    title: "Fictional test notice",
    body: "A fictional notice used only by repository tests.",
    published_at: null,
    status: "draft",
  });

  assert.ok(calls.some(([method, table]) => method === "update" && table === "countries"));
  assert.ok(calls.some(([method, table]) => method === "insert" && table === "events"));
  assert.ok(calls.some(([method, table]) => method === "update" && table === "announcements"));
});

test("unused additional categories can be deleted and database FK failures stay visible", async () => {
  const available = mockClient((table, operation) => ({
    data: table === "jobs" ? null : operation === "delete"
      ? { id: "category-3" }
      : { id: "category-3", agency_confirmed: false },
    error: null,
  }));
  const { deleteAdminJobCategory } = load("content", available.client);
  const deleted = await deleteAdminJobCategory("category-3");
  assert.equal(deleted.data.id, "category-3");
  assert.ok(available.calls.some(([method]) => method === "delete"));

  const race = mockClient((table, operation) => ({
    data: table === "jobs" ? null : { id: "category-4", agency_confirmed: false },
    error: operation === "delete" ? { code: "23503", message: "foreign key violation" } : null,
  }));
  const raceResult = await load("content", race.client).deleteAdminJobCategory("category-4");
  assert.match(raceResult.error, /used by jobs/);
});

test("FAQ management reads drafts and persists selected publication status", async () => {
  const { client, calls } = mockClient({ data: [], error: null });
  const { listAdminFAQs, saveAdminFAQ } = load("content", client);
  await listAdminFAQs();
  assert.equal(calls.some(([method]) => method === "eq"), false);
  await saveAdminFAQ(undefined, {
    question: "Fictional test question?",
    answer: "A fictional test answer for repository validation.",
    category: "Testing",
    display_order: 0,
    status: "draft",
  });
  assert.ok(calls.some(([method, table, payload]) =>
    method === "insert" && table === "faqs" && payload.status === "draft"));
});

test("public event and announcement readers require published status", async () => {
  const { client, calls } = mockClient({ data: [], error: null });
  const {
    readSupabasePublishedFaqs,
    readSupabasePublishedEvents,
    readSupabasePublishedAnnouncements,
  } = load("read", client);
  await readSupabasePublishedFaqs();
  await readSupabasePublishedEvents();
  await readSupabasePublishedAnnouncements();
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "faqs" && column === "status" && value === "published"));
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "events" && column === "status" && value === "published"));
  assert.ok(calls.some(([method, table, column, value]) =>
    method === "eq" && table === "announcements" && column === "status" && value === "published"));
  assert.ok(calls.some(([method, table, column]) =>
    method === "lte" && table === "announcements" && column === "published_at"));
});

test("database errors are returned instead of a success-shaped response", async () => {
  const { client } = mockClient({ data: null, error: { message: "permission denied" } });
  const { saveAdminFAQ } = load("content", client);
  const result = await saveAdminFAQ("faq-1", {
    question: "Fictional test question?",
    answer: "A fictional test answer for repository validation.",
    category: "Testing",
    display_order: 1,
    status: "published",
  });
  assert.equal(result.data, null);
  assert.match(result.error, /permission denied/);
});
