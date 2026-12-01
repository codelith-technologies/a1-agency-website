import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(name, client) {
  const compiled = ts.transpileModule(readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: id => id === "./client"
      ? { createSupabaseBrowserClient: () => client }
      : id === "./enquiry-schemas" ? load("enquiry-schemas") : require(id),
  });
  return exports;
}

function mock(result = { data: { id: "33000000-0000-4000-8000-000000000001" }, error: null }) {
  const calls = [];
  const query = {};
  for (const method of ["select", "eq", "insert", "update", "order", "range"]) {
    query[method] = (...args) => { calls.push([method, ...args]); return query; };
  }
  query.single = query.maybeSingle = () => Promise.resolve(result);
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return {
    calls,
    client: {
      from: table => { calls.push(["from", table]); return query; },
      rpc: (name, args) => { calls.push(["rpc", name, args]); return Promise.resolve(result); },
    },
  };
}

const employer = {
  companyName: "Fictional Company", country: "Qatar", website: "", contactPerson: "Fictional Contact",
  position: "Recruitment Manager", email: "fiction@example.invalid", phone: "+974 55500000",
  industry: "Fictional Industry", jobTitleRequired: "Fictional Role", numberOfWorkers: 2,
  requiredExperience: "1-2 years", qualifications: "", salary: "", benefits: "",
  expectedJoiningDate: "", additionalRequirements: "",
};
const contact = {
  fullName: "Fictional Sender", phone: "+94771234567", email: "sender@example.invalid",
  subject: "Fictional enquiry", message: "This is a fictional contact message.",
};
const id = "33000000-0000-4000-8000-000000000001";

test("public request schemas preserve consent validation and map only database business fields", () => {
  const schemas = load("enquiry-schemas");
  const request = schemas.mapPublicEmployerRequest({ ...employer, privacyConsent: true });
  assert.equal(request.company_name, "Fictional Company");
  assert.equal(request.website, null);
  assert.equal(request.expected_joining_date, null);
  for (const internal of ["privacyConsent", "status", "id", "submitted_at", "updated_at"]) assert.equal(internal in request, false);
  assert.equal(schemas.publicEmployerRequestSchema.safeParse({ ...employer, privacyConsent: false }).success, false);
  assert.equal(schemas.publicEmployerRequestSchema.safeParse({ ...employer, website: "not a URL", privacyConsent: true }).success, false);
  assert.equal(schemas.publicEmployerRequestSchema.safeParse({ ...employer, numberOfWorkers: 1.5, privacyConsent: true }).success, false);
});

test("public contact mapping validates shared fields and excludes read state and generated columns", () => {
  const schemas = load("enquiry-schemas");
  const payload = schemas.mapPublicContactMessage(contact);
  assert.equal(payload.full_name, contact.fullName);
  assert.equal(payload.message, contact.message);
  for (const internal of ["id", "read", "submitted_at", "status"]) assert.equal(internal in payload, false);
  assert.equal(schemas.contactMessageFormSchema.safeParse({ ...contact, message: "short" }).success, false);
});

test("employer request filters use a bounded POST RPC and reject invalid filters before database access", async () => {
  const { client, calls } = mock({ data: { rows: [], count: 0 }, error: null });
  const repo = load("enquiries", client);
  await repo.listEmployerRequests({ search: "Fictional Company", country: "Qatar", status: "pending", page: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), ["rpc", "enquiry_list_employer_requests", {
    filters: { search: "Fictional Company", country: "Qatar", status: "pending", page: 2 },
  }]);
  calls.length = 0;
  assert.ok((await repo.listEmployerRequests({ search: "x".repeat(201) })).error);
  assert.equal(calls.length, 0);
});

test("contact searches and read filters go through the private RPC body", async () => {
  const { client, calls } = mock({ data: { rows: [], count: 0 }, error: null });
  await load("enquiries", client).listContactMessages({ search: "private@example.invalid", read: "unread", page: 0 });
  assert.equal(calls[0][0], "rpc");
  assert.equal(calls[0][1], "enquiry_list_contact_messages");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0][2])), { filters: { search: "private@example.invalid", read: "unread", page: 0 } });
});

test("employer writes validate allowlisted payloads and use the latest optimistic concurrency timestamp", async () => {
  const { client, calls } = mock({ data: { id, updated_at: "latest" }, error: null });
  const repo = load("enquiries", client);
  const payload = load("enquiry-schemas").mapEmployerRequestForm(employer);
  assert.ok((await repo.createEmployerRequest({ ...payload, status: "closed" })).error);
  assert.equal(calls.length, 0);
  await repo.createEmployerRequest(payload);
  const inserted = calls.find(call => call[0] === "insert")[1];
  assert.equal(inserted.company_name, "Fictional Company");
  assert.equal("status" in inserted, false);
  assert.equal("id" in inserted, false);
  assert.equal("submitted_at" in inserted, false);

  calls.length = 0;
  await repo.updateEmployerRequest(id, "latest", payload);
  assert.ok(calls.some(call => call[0] === "eq" && call[1] === "updated_at" && call[2] === "latest"));
  calls.length = 0;
  await repo.updateEmployerRequestStatus(id, "latest", "closed");
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(call => call[0] === "update")[1])), { status: "closed" });
  assert.ok(calls.some(call => call[0] === "eq" && call[1] === "updated_at" && call[2] === "latest"));
  assert.ok((await repo.updateEmployerRequestStatus(id, "latest", "invalid")).error);
});

test("contact record creation and read updates cannot write content or generated fields", async () => {
  const { client, calls } = mock({ data: { id }, error: null });
  const repo = load("enquiries", client);
  const payload = load("enquiry-schemas").mapContactMessageForm(contact);
  assert.ok((await repo.createContactMessage({ ...payload, read: true })).error);
  assert.equal(calls.length, 0);
  await repo.createContactMessage(payload);
  const inserted = calls.find(call => call[0] === "insert")[1];
  assert.equal("read" in inserted, false);
  assert.equal("id" in inserted, false);
  assert.equal("submitted_at" in inserted, false);
  calls.length = 0;
  await repo.updateContactMessageRead(id, true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(call => call[0] === "update")[1])), { read: true });
});

test("configuration, authorization, conflicts and connectivity failures never become successes", async () => {
  assert.match((await load("enquiries", null).getEnquiryStats()).error, /configured/);
  const { client } = mock({ data: null, error: { code: "42501" } });
  assert.match((await load("enquiries", client).listEmployerRequests()).error, /permission/);
  assert.match((await load("enquiries", client).getContactMessage("bad")).error, /fields and filters/);
  assert.ok((await load("enquiries", { rpc() { throw new Error("private"); } }).getEnquiryStats()).error);
});
