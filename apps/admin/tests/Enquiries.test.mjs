import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/employer-requests" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Element", "Node"]) {
  globalThis[key] = key === "window" ? dom.window : key === "document" ? dom.window.document : dom.window[key];
}
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const userEvent = (await import("@testing-library/user-event")).default;
const hookForm = await import("react-hook-form");
const formHooks = { useForm: options => hookForm.useForm({ ...options, defaultValues: JSON.parse(JSON.stringify(options.defaultValues)) }) };
const el = React.createElement;

function moduleAt(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: id => imports[id] ?? require(id), window, document, Element, URL, Object, Date, Array, Set, Map, console });
  return exports;
}

const ui = {
  ActionButton: ({ href, children, type = "button", ...props }) => href
    ? el("a", { href }, children)
    : el("button", { type, ...props }, children),
  Badge: ({ children }) => el("span", {}, children),
  Field: ({ children, id, label, error }) => el("label", { htmlFor: id }, label, children, error && el("span", { role: "alert" }, error)),
  FormSection: ({ children, title }) => el("section", {}, el("h2", {}, title), children),
  Input: props => el("input", props),
  PageHeader: ({ title, action }) => el("header", {}, el("h1", {}, title), action),
  Select: ({ options, ...props }) => el("select", props, options.map(option => el("option", { key: option.value, value: option.value }, option.label))),
  Textarea: props => el("textarea", props),
  StatCard: ({ label, value }) => el("div", {}, `${label}: ${value}`),
};
const schemas = moduleAt("../../../packages/database/src/enquiry-schemas.ts");
const warning = moduleAt("../src/lib/useUnsavedChangesWarning.ts", { "react": React });
const recruitmentShared = moduleAt("../src/components/admin/applicants/RecruitmentShared.tsx", { "@/components/admin/ui": ui });
const enquiryShared = moduleAt("../src/components/admin/enquiries/EnquiryShared.tsx", {
  "@/components/admin/ui": ui, "@/components/admin/applicants/RecruitmentShared": recruitmentShared,
});
const requestId = "33000000-0000-4000-8000-000000000001";

function requestRecord(overrides = {}) {
  return {
    id: requestId, company_name: "Fictional Company", country: "Qatar", website: null,
    contact_person: "Fictional Contact", position: "Recruitment Manager", email: "fiction@example.invalid",
    phone: "+974 55500000", industry: "Fictional Industry", job_title_required: "Fictional Role",
    number_of_workers: 2, required_experience: "1-2 years", qualifications: null, salary: null,
    benefits: null, expected_joining_date: null, additional_requirements: null, status: "pending",
    submitted_at: "2026-01-01T00:00:00Z", updated_at: "initial", ...overrides,
  };
}

async function mount(Component, props, { url = "http://localhost/employer-requests" } = {}) {
  dom.reconfigure({ url });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(el(Component, props)));
  const user = userEvent.setup({ document });
  return {
    host, root, user,
    async close() { await act(async () => { root.unmount(); host.remove(); }); },
  };
}

function dirty() {
  const event = new window.Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

test("employer request status and country filters submit privately and stay out of the URL", async () => {
  const calls = [];
  const database = {
    employerRequestStatuses: ["pending", "reviewed", "in_progress", "closed"],
    listEmployerRequests: async filters => { calls.push(filters); return { data: { rows: [], count: 0 }, error: null }; },
  };
  const Component = moduleAt("../src/components/admin/enquiries/EmployerRequestsList.tsx", {
    "react": React, "next/link": ({ children, ...props }) => el("a", props, children),
    "@a1/database": database, "@/components/admin/ui": ui, "./EnquiryShared": enquiryShared,
  }).default;
  const context = await mount(Component, {}, { url: "http://localhost/employer-requests" });
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    await act(async () => context.user.type(context.host.querySelector('[aria-label="Search employer requests"]'), "Private Company"));
    await act(async () => context.user.type(context.host.querySelector('[aria-label="Filter by country"]'), "Qatar"));
    await act(async () => context.user.selectOptions(context.host.querySelector('[aria-label="Filter by request status"]'), "pending"));
    await act(async () => context.user.click([...context.host.querySelectorAll("button")].find(button => button.textContent === "Search")));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))), { search: "Private Company", country: "Qatar", status: "pending", page: 0 });
    assert.equal(window.location.search, "");
  } finally {
    await context.close();
  }
});

test("employer edits retain failed input, then use each returned updated_at on later saves", async () => {
  const writes = [];
  let callCount = 0;
  const request = requestRecord();
  const database = {
    ...schemas,
    updateEmployerRequest: async (id, updatedAt, payload) => {
      writes.push({ id, updatedAt, payload });
      callCount++;
      if (callCount === 1) return { data: null, error: "Database unavailable." };
      return { data: requestRecord({ company_name: payload.company_name, updated_at: `saved-${callCount}` }), error: null };
    },
  };
  const navigation = { push() {} };
  const Component = moduleAt("../src/components/admin/enquiries/EmployerRequestForm.tsx", {
    "react": React, "react-hook-form": formHooks, "@hookform/resolvers/zod": await import("@hookform/resolvers/zod"),
    "@a1/database": database, "@/components/admin/ui": ui, "@/lib/useUnsavedChangesWarning": warning,
    "next/navigation": { useRouter: () => navigation },
  }).default;
  function StatefulForm() {
    const [current, setCurrent] = React.useState(request);
    return el(Component, { request: current, onSaved: setCurrent });
  }
  const context = await mount(StatefulForm, {});
  const company = context.host.querySelector("#companyName");
  try {
    await act(async () => { await context.user.clear(company); await context.user.type(company, "Edited Company"); });
    assert.equal(dirty(), true);
    await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
    assert.match(context.host.textContent, /Database unavailable/);
    assert.equal(company.value, "Edited Company");
    assert.equal(dirty(), true);

    await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
    assert.equal(dirty(), false);
    await act(async () => { await context.user.clear(company); await context.user.type(company, "Second Edit"); });
    await act(async () => context.user.click(context.host.querySelector('button[type="submit"]')));
    assert.deepEqual(writes.map(item => item.updatedAt), ["initial", "initial", "saved-2"]);
    assert.equal(writes[1].payload.company_name, "Edited Company");
    assert.equal(writes[2].payload.company_name, "Second Edit");
  } finally {
    await context.close();
  }
});

test("contact detail supports read and unread transitions without editing the original message", async () => {
  const writes = [];
  const message = {
    id: requestId, full_name: "Fictional Sender", phone: "+94771234567", email: "sender@example.invalid",
    subject: "Fictional subject", message: "Fictional message content.", read: false, submitted_at: "2026-01-01T00:00:00Z",
  };
  const database = {
    getContactMessage: async () => ({ data: message, error: null }),
    updateContactMessageRead: async (id, read) => {
      writes.push({ id, read });
      return { data: { ...message, read }, error: null };
    },
  };
  const Component = moduleAt("../src/components/admin/enquiries/ContactMessageDetail.tsx", {
    "react": React, "next/navigation": { useSearchParams: () => new URLSearchParams(`id=${requestId}`) },
    "@a1/database": database, "@/components/admin/ui": ui, "./EnquiryShared": enquiryShared,
  }).default;
  const context = await mount(Component, {});
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    await act(async () => context.user.click([...context.host.querySelectorAll("button")].find(button => button.textContent === "Mark as read")));
    assert.match(context.host.textContent, /Status: Read/);
    await act(async () => context.user.click([...context.host.querySelectorAll("button")].find(button => button.textContent === "Mark as unread")));
    assert.match(context.host.textContent, /Status: Unread/);
    assert.deepEqual(writes.map(write => write.read), [true, false]);
    assert.equal(context.host.textContent.includes("Fictional message content."), true);
  } finally {
    await context.close();
  }
});

test("public demo forms use shared validation but do not import persistence operations", () => {
  const employerSource = readFileSync(new URL("../../web/src/components/forms/EmployerRequestForm.tsx", import.meta.url), "utf8");
  const contactSource = readFileSync(new URL("../../web/src/components/forms/ContactForm.tsx", import.meta.url), "utf8");
  assert.match(employerSource, /publicEmployerRequestSchema/);
  assert.match(employerSource, /consent choice and other entries are only validated locally/);
  assert.match(contactSource, /contactMessageFormSchema/);
  for (const source of [employerSource, contactSource]) {
    assert.doesNotMatch(source, /createEmployerRequest|createContactMessage/);
    assert.match(source, /did not transmit or store|nothing is sent or saved|not transmitted or recorded/);
  }
});
