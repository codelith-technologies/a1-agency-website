import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React, { act } from "react";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/applicants" });
for (const key of ["window", "document", "HTMLElement", "HTMLInputElement", "Element", "Node"]) {
  globalThis[key] = key === "window" ? dom.window : key === "document" ? dom.window.document : dom.window[key];
}
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const userEvent = (await import("@testing-library/user-event")).default;
const el = React.createElement;

function moduleAt(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: id => imports[id] ?? require(id), window, document, Element, URL, Object, Date, Array, Set, Map, console });
  return exports;
}

const ui = {
  PageHeader: ({ title, action }) => el("header", {}, el("h1", {}, title), action),
  ActionButton: ({ href, children, variant, ...props }) => href
    ? el("a", { href, "data-variant": variant }, children)
    : el("button", { type: "button", "data-variant": variant, ...props }, children),
  Input: props => el("input", props),
  Select: ({ options, ...props }) => el("select", props, options.map(option => el("option", { key: option.value, value: option.value }, option.label))),
  Badge: ({ children }) => el("span", {}, children),
};
const recruitmentShared = moduleAt("../src/components/admin/applicants/RecruitmentShared.tsx", { "@/components/admin/ui": ui });
function button(host, label) {
  return [...host.querySelectorAll("button")].find(item => item.textContent === label);
}
async function settle() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}

test("Applicants defaults to candidates and switches search without leaking application-only filters", async () => {
  const calls = [];
  const database = {
    applicationStatuses: ["APPLIED", "SHORTLISTED"],
    listApplicants: async filters => { calls.push({ type: "candidates", filters }); return { data: { rows: [], count: 0 }, error: null }; },
    listApplications: async filters => { calls.push({ type: "applications", filters }); return { data: { rows: [], count: 0 }, error: null }; },
  };
  const Component = moduleAt("../src/components/admin/applicants/ApplicationsList.tsx", {
    "react": React, "next/link": ({ children, ...props }) => el("a", props, children),
    "@a1/database": database, "@/components/admin/ui": ui, "./RecruitmentShared": recruitmentShared,
  }).default;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const user = userEvent.setup({ document });
  try {
    await act(async () => root.render(el(Component)));
    await settle();
    assert.equal(calls[0].type, "candidates");
    assert.equal(calls[0].filters.candidates, true);
    assert.equal(button(host, "All candidates").getAttribute("data-variant"), "primary");

    await act(async () => user.type(host.querySelector('[aria-label="Search records"]'), "Mala"));
    await act(async () => user.click(button(host, "Applications")));
    await settle();
    assert.equal(calls.at(-1).type, "applications");
    assert.deepEqual({ ...calls.at(-1).filters, candidate: null }, { candidates: false, search: "Mala", page: 0, candidate: null });

    await act(async () => user.selectOptions(host.querySelector('[aria-label="Application status"]'), "APPLIED"));
    await act(async () => user.type(host.querySelector('[aria-label="Job vacancy"]'), "Warehouse"));
    await act(async () => user.type(host.querySelector('[aria-label="Destination country"]'), "Qatar"));
    await act(async () => user.click(button(host, "Search")));
    await settle();
    assert.equal(calls.at(-1).filters.status, "APPLIED");
    assert.equal(calls.at(-1).filters.job, "Warehouse");
    assert.equal(calls.at(-1).filters.country, "Qatar");
    const applicationCallCount = calls.length;
    await act(async () => user.click(button(host, "Applications")));
    assert.equal(calls.length, applicationCallCount);
    assert.equal(host.querySelector('[aria-label="Application status"]').value, "APPLIED");

    await act(async () => user.click(button(host, "All candidates")));
    await settle();
    assert.equal(calls.at(-1).type, "candidates");
    assert.deepEqual({ ...calls.at(-1).filters, candidate: null }, { candidates: true, search: "Mala", page: 0, candidate: null });
    assert.equal(host.querySelector('[aria-label="Search records"]').value, "Mala");

    await act(async () => user.click(button(host, "Applications")));
    await settle();
    assert.equal(host.querySelector('[aria-label="Application status"]').value, "");
    assert.equal(host.querySelector('[aria-label="Job vacancy"]').value, "");
    assert.equal(host.querySelector('[aria-label="Destination country"]').value, "");
    assert.deepEqual({ ...calls.at(-1).filters, candidate: null }, { candidates: false, search: "Mala", page: 0, candidate: null });
  } finally {
    await act(async () => { root.unmount(); host.remove(); });
  }
});
