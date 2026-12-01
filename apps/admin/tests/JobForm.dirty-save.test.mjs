import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React, { act } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/jobs/edit?id=fictional-job" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.HTMLInputElement = dom.window.HTMLInputElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: dom.window.navigator });
const { createRoot } = await import("react-dom/client");
const userEvent = (await import("@testing-library/user-event")).default;
const { useForm } = await import("react-hook-form");
const warningSource = readFileSync(new URL("../src/lib/useUnsavedChangesWarning.ts", import.meta.url), "utf8");
const warningCompiled = ts.transpileModule(warningSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const warningExports = {};
vm.runInNewContext(warningCompiled, {
  exports: warningExports,
  require(id) {
    if (id === "react") return React;
    throw new Error(`Unexpected unsaved warning import: ${id}`);
  },
  window,
  document,
  Element: dom.window.Element,
  URL,
});
const { useUnsavedChangesWarning } = warningExports;

const source = readFileSync(new URL("../src/components/admin/jobs/JobForm.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText;
const sleep = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

test("React Hook Form dirty state warns on unload and internal navigation until reset", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const confirmations = [];
  window.confirm = message => {
    confirmations.push(message);
    return false;
  };
  function Probe() {
    const { register, reset, formState: { isDirty } } = useForm({ defaultValues: { title: "Original" } });
    useUnsavedChangesWarning(isDirty);
    return React.createElement(React.Fragment, null,
      React.createElement("input", { ...register("title") }),
      React.createElement("a", { href: "/jobs" }, "Leave"),
      React.createElement("button", { type: "button", onClick: () => reset({ title: "Changed" }) }, "Save"),
    );
  }
  const user = userEvent.setup({ document });
  await act(async () => { root.render(React.createElement(Probe)); });
  await act(async () => { await user.clear(host.querySelector("input")); await user.type(host.querySelector("input"), "Changed"); });
  const unload = new window.Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  assert.equal(unload.defaultPrevented, true);
  const blockedNavigation = new window.MouseEvent("click", { bubbles: true, cancelable: true });
  host.querySelector("a").dispatchEvent(blockedNavigation);
  assert.equal(blockedNavigation.defaultPrevented, true);
  assert.equal(confirmations.length, 1);
  await act(async () => { await user.click(host.querySelector("button")); });
  const cleanUnload = new window.Event("beforeunload", { cancelable: true });
  window.dispatchEvent(cleanUnload);
  assert.equal(cleanUnload.defaultPrevented, false);
  document.addEventListener("click", event => event.preventDefault(), { once: true });
  host.querySelector("a").dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(confirmations.length, 1);
  await act(async () => { root.unmount(); host.remove(); });
});

test("edit saves use the latest returned job and updated_at across consecutive writes", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const writes = [];
  const router = { refreshes: 0, replaces: [], refresh() { this.refreshes += 1; }, replace(path) { this.replaces.push(path); } };
  let savedJob = {
    id: "fictional-job",
    reference: "TEST-001",
    slug: "fictional-job",
    title: "Fictional Job",
    country_id: "country-1",
    category_id: "category-1",
    employer_name: "Fictional Employer",
    city: "Test City",
    salary_min: 100000,
    salary_max: 120000,
    currency: "LKR",
    minimum_age: 20,
    maximum_age: 40,
    vacancy_count: 1,
    employment_type: "full-time",
    experience_level: "no-experience",
    experience_requirements: null,
    description: "A fictional job used only for the form regression test.",
    responsibilities: ["Perform the fictional role"],
    qualifications: [],
    benefits: [],
    accommodation: null,
    food: null,
    transportation: null,
    medical: null,
    insurance: null,
    working_hours: null,
    contract_duration: null,
    interview_information: null,
    other_conditions: null,
    closing_date: null,
    published_at: null,
    featured: false,
    image_path: null,
    tags: [],
    status: "draft",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const modules = {
    "next/link": {
      __esModule: true,
      default: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children),
    },
    "next/navigation": { useRouter: () => router },
    "@a1/database": {
      insertAdminJob: async () => ({ job: null, error: "Not used by this test." }),
      listAdminJobOptions: async () => ({
        countries: [{ id: "country-1", name: "Fictional Country" }],
        categories: [{ id: "category-1", name: "Fictional Category" }],
        error: null,
      }),
      updateAdminJob: async (id, updatedAt, payload) => {
        writes.push({ id, updatedAt, payload });
        savedJob = { ...savedJob, ...payload, updated_at: `2026-01-01T00:00:0${writes.length}.000Z` };
        return { job: savedJob, conflict: false, error: null };
      },
    },
    "@/components/admin/ui": {
      FormSection: ({ title, children }) => React.createElement("section", null, React.createElement("h2", null, title), children),
      Field: ({ label, error, children }) => React.createElement("label", null, label, children, error && React.createElement("span", null, error)),
      Input: function MockInput({ error, ...props }) {
        return React.createElement("input", { ...props, "aria-invalid": Boolean(error) });
      },
      Textarea: React.forwardRef(function MockTextarea({ error, ...props }, ref) {
        return React.createElement("textarea", { ...props, "aria-invalid": Boolean(error), ref });
      }),
      Select: React.forwardRef(function MockSelect({ options = [], placeholder, error, ...props }, ref) {
        return React.createElement(
          "select",
          { ...props, "aria-invalid": Boolean(error), ref },
          placeholder && React.createElement("option", { value: "" }, placeholder),
          options.map(option => React.createElement("option", { key: option.value, value: option.value }, option.label)),
        );
      }),
    },
    "@/lib/useUnsavedChangesWarning": { useUnsavedChangesWarning },
    "lucide-react": Object.fromEntries(["ArrowLeft", "Loader2", "Plus", "Trash2"].map(name => [name, () => null])),
    "react": React,
    "react/jsx-runtime": jsxRuntime,
    "react-hook-form": require("react-hook-form"),
    "@hookform/resolvers/zod": require("@hookform/resolvers/zod"),
    "zod": require("zod"),
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require(id) {
      if (!(id in modules)) throw new Error(`Unexpected JobForm import: ${id}`);
      return modules[id];
    },
    window,
    document,
    Element: dom.window.Element,
    URL,
  });
  const JobForm = exports.JobForm;
  const user = userEvent.setup({ document });
  const changeInput = async (selector, value) => act(async () => {
    const input = host.querySelector(selector);
    assert.ok(input, `expected form field ${selector}`);
    await user.clear(input);
    await user.type(input, value);
    await sleep();
  });
  const submit = async () => act(async () => {
    await user.click(host.querySelector('button[type="submit"]'));
    await sleep(40);
  });

  await act(async () => {
    root.render(React.createElement(JobForm, { initialJob: savedJob }));
    await sleep();
  });
  await changeInput("#title", "Fictional Job First Edit");
  await submit();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload.title, "Fictional Job First Edit");
  assert.equal(writes[0].updatedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(router.refreshes, 0);
  assert.match(host.textContent, /Job saved successfully/);
  assert.equal(host.querySelector("#title").value, "Fictional Job First Edit");
  const cleanUnload = new window.Event("beforeunload", { cancelable: true });
  window.dispatchEvent(cleanUnload);
  assert.equal(cleanUnload.defaultPrevented, false);

  await changeInput("#title", "Fictional Job Second Edit");
  await submit();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].payload.title, "Fictional Job Second Edit");
  assert.equal(writes[1].updatedAt, "2026-01-01T00:00:01.000Z");
  assert.equal(router.refreshes, 0);
  const finalUnload = new window.Event("beforeunload", { cancelable: true });
  window.dispatchEvent(finalUnload);
  assert.equal(finalUnload.defaultPrevented, false);

  await act(async () => {
    root.unmount();
    await sleep();
    host.remove();
  });
});
