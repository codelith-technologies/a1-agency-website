import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React, { act } from "react";
import { JSDOM } from "jsdom";
const require = createRequire(import.meta.url);
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/applicants/new" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Element", "Node"]) globalThis[key] = key === "window" ? dom.window : key === "document" ? dom.window.document : dom.window[key];
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const userEvent = (await import("@testing-library/user-event")).default;
const hookForm = await import("react-hook-form");
// VM literals have a different prototype; normalize defaults to the hook's realm,
// matching a real browser where the component and hook share one realm.
const formHooks = { useForm: options => hookForm.useForm({ ...options, defaultValues: JSON.parse(JSON.stringify(options.defaultValues)) }) };
const el = React.createElement;
function moduleAt(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: id => imports[id] ?? require(id), window, document, Element, URL, Object, Date, Array, Set, Map, console });
  return exports;
}
const schemas = moduleAt("../../../packages/database/src/recruitment-schemas.ts");
const warning = moduleAt("../src/lib/useUnsavedChangesWarning.ts");
const ui = {
  FormSection: ({ children }) => el("section", {}, children),
  Field: ({ children, id, label }) => el("label", { htmlFor: id }, label, children),
  Input: props => el("input", props),
  Textarea: props => el("textarea", props),
  Select: ({ options, placeholder, ...props }) => el("select", props, placeholder && el("option", { value: "" }, placeholder), options.map(o => el("option", { key: o.value, value: o.value }, o.label))),
  ActionButton: ({ href, children, variant, ...props }) => href ? el("a", { href, "data-variant": variant }, children) : el("button", { type: "button", "data-variant": variant, ...props }, children),
};
const fixture = { id: "32000000-0000-4000-8000-000000000001", full_name: "Fictional Candidate", nic: "901234567V", phone: "0771234567", email: null, updated_at: "first", created_at: "first" };
async function setup(database, candidate) {
  const navigation = { pushes: [], push(path) { this.pushes.push(path); } };
  const Component = moduleAt("../src/components/admin/applicants/CandidateForm.tsx", {
    "react": React, "react-hook-form": formHooks, "@a1/database": { ...schemas, ...database }, "@/components/admin/ui": ui,
    "@/lib/useUnsavedChangesWarning": warning, "next/link": ({ children, ...props }) => el("a", props, children), "next/navigation": { useRouter: () => navigation },
  }).default;
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  await act(async () => root.render(el(Component, { candidate })));
  const user = userEvent.setup({ document });
  return { host, root, user, navigation, async fill() {
    for (const [name, value] of Object.entries({ full_name: fixture.full_name, nic: fixture.nic, phone: fixture.phone })) await act(async () => user.type(host.querySelector(`#${name}`), value));
  }, async close() { await act(async () => { root.unmount(); host.remove(); }); } };
}
function dirty() { const event = new window.Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; }
test("candidate failure preserves entries/dirty state; retry success clears dirty; duplicate submit is blocked", async () => {
  let complete; let calls = 0;
  const context = await setup({ registerCandidate: () => { calls++; return new Promise(resolve => { complete = resolve; }); } });
  await context.fill(); assert.equal(dirty(), true);
  await act(async () => context.host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })));
  await act(async () => context.host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })));
  assert.equal(calls, 1);
  await act(async () => complete({ data: null, error: "Database unavailable" }));
  assert.match(context.host.textContent, /Database unavailable/); assert.doesNotMatch(context.host.textContent, /Candidate saved/);
  assert.equal(context.host.querySelector("#full_name").value, fixture.full_name); assert.equal(dirty(), true);
  await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
  await act(async () => complete({ data: fixture, error: null }));
  assert.match(context.host.textContent, /Candidate saved/); assert.equal(dirty(), false);
  assert.deepEqual(context.navigation.pushes, [`/applicants/candidate?id=${fixture.id}`]);
  await context.close();
});
test("duplicate registration offers existing candidate inspection without overwriting", async () => {
  const context = await setup({ registerCandidate: async () => ({ data: null, error: "A candidate with this NIC is already registered.", code: "23505" }), findCandidateByNic: async () => ({ data: fixture, error: null }) });
  await context.fill(); await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
  assert.match(context.host.textContent, /A candidate with this NIC is already registered\./);
  assert.match(context.host.textContent, /Existing details have not been changed/);
  assert.ok(context.host.querySelector(`a[href="/applicants/candidate?id=${fixture.id}"]`));
  assert.equal(dirty(), true); await context.close();
});
test("candidate corrections require confirmation and subsequent saves use new timestamp", async () => {
  const stamps = []; window.confirm = () => false;
  const context = await setup({ updateCandidate: async (id, stamp, values) => { stamps.push(stamp); return { data: { ...fixture, ...values, updated_at: `saved-${stamps.length}` }, error: null }; } }, fixture);
  await act(async () => context.user.type(context.host.querySelector("#full_name"), " Edited"));
  await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
  assert.equal(stamps.length, 0); assert.equal(dirty(), true);
  window.confirm = () => true;
  await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
  assert.equal(dirty(), false);
  await act(async () => context.user.type(context.host.querySelector("#full_name"), " Again"));
  await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
  assert.deepEqual(stamps, ["first", "saved-1"]); assert.deepEqual(context.navigation.pushes, []); await context.close();
});

test("application unsaved notes survive parent/status re-renders and save uses latest timestamp", async () => {
  const writes = [];
  let saved;
  const app = { id: fixture.id, applicant_id: fixture.id, job_id: fixture.id, date_of_birth: "1990-01-01", district: "Colombo", address: "Fictional address", whatsapp: "", current_occupation: "Fictional occupation", years_of_experience: "2", highest_qualification: "Fictional qualification", professional_qualifications: "", relevant_skills: "", driving_licence: false, overseas_experience: "", privacy_consent: true, recruiter_notes: "", updated_at: "first", status: "APPLIED" };
  const Component = moduleAt("../src/components/admin/applicants/ApplicationForm.tsx", {
    "react": React, "react-hook-form": formHooks, "@a1/database": { ...schemas, getEligibleJobs() {}, updateApplication: async (id, stamp, values, notes) => { writes.push(stamp); return { data: { ...app, ...values, recruiter_notes: notes, updated_at: "notes-saved" }, error: null }; } },
    "@/components/admin/ui": ui, "@/lib/useUnsavedChangesWarning": warning,
    "next/link": ({ children, ...props }) => el("a", props, children),
    "./RecruitmentShared": { useRecruitmentRead: () => ({ result: { data: [], error: null }, retry() {} }), ReadState: () => null },
  }).default;
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  const render = application => root.render(el(Component, { application, candidateId: fixture.id, onSaved: value => { saved = value; } }));
  await act(async () => render(app));
  const user = userEvent.setup({ document });
  await act(async () => user.type(host.querySelector('[aria-label="Recruiter notes"]'), "Fictional unsaved notes"));
  assert.equal(dirty(), true);
  await act(async () => render({ ...app, updated_at: "status-saved", status: "REVIEWED" }));
  assert.equal(host.querySelector('[aria-label="Recruiter notes"]').value, "Fictional unsaved notes");
  await act(async () => user.click(host.querySelector('button[type="submit"]')));
  assert.deepEqual(writes, ["status-saved"]); assert.equal(saved.recruiter_notes, "Fictional unsaved notes"); assert.equal(dirty(), false);
  await act(async () => { root.unmount(); host.remove(); });
});
