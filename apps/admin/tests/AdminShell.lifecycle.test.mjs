import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React, { act } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/jobs/new" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(document, "visibilityState", { configurable: true, writable: true, value: "visible" });
const { createRoot } = await import("react-dom/client");

const source = readFileSync(new URL("../src/components/admin/layout/AdminShell.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText;

const sleep = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
const ownerSession = { userId: "owner-1", email: "owner@example.test", role: "owner", displayName: "Owner" };
const transientFailure = { session: null, error: "Unable to connect to authentication services. Please try again." };
const verified = session => ({ session, error: null });

function harness(initialResult = verified(ownerSession)) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const requests = [initialResult];
  const intervals = new Map();
  const router = { replacements: [], replace(path) { this.replacements.push(path); } };
  const state = { mounts: 0, authCallback: null, session: ownerSession, route: "/jobs/new" };
  const staffContext = React.createContext(null);
  const client = {
    auth: {
      onAuthStateChange(callback) {
        state.authCallback = callback;
        return { data: { subscription: { unsubscribe() { state.authCallback = null; } } } };
      },
    },
  };
  const modules = {
    "next/link": {
      __esModule: true,
      default: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children),
    },
    "next/navigation": { usePathname: () => state.route, useRouter: () => router },
    "@a1/database": {
      createSupabaseBrowserClient: () => client,
      clearStaffSessionMarker() {},
      getStaffSession: async () => {
        const next = requests.shift();
        if (next === undefined) throw new Error("Missing test verification response.");
        return typeof next === "function" ? next() : next;
      },
      isTransientStaffSessionError: error => error === transientFailure.error,
      signOutStaff: async () => { state.authCallback?.("SIGNED_OUT", null); },
    },
    "@/lib/permissions": {
      canAccessAdminRoute: (role, pathname) => role !== "content_editor" || pathname === "/dashboard",
    },
    "./StaffContext": { StaffContext: staffContext },
    "./Sidebar": { AdminSidebar: () => null },
    "./Topbar": { AdminTopbar: () => null },
    "react": React,
    "react/jsx-runtime": jsxRuntime,
  };
  const exports = {};
  const timeoutIds = new Set();
  vm.runInNewContext(compiled, {
    exports,
    require(id) {
      if (!(id in modules)) throw new Error(`Unexpected AdminShell import: ${id}`);
      return modules[id];
    },
    window,
    document,
    setTimeout(callback, delay) {
      const id = setTimeout(() => {
        timeoutIds.delete(id);
        callback();
      }, delay);
      timeoutIds.add(id);
      return id;
    },
    clearTimeout(id) {
      timeoutIds.delete(id);
      clearTimeout(id);
    },
    setInterval(callback, delay) {
      const id = intervals.size + 1;
      intervals.set(id, { callback, delay });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
  });
  const AdminShell = exports.AdminShell;
  function TestJobForm() {
    const [initialTitle] = React.useState(() => {
      state.mounts += 1;
      return "initial fictional job title";
    });
    const staff = React.useContext(staffContext);
    return React.createElement(React.Fragment, null,
      React.createElement("input", { "data-testid": "job-title", defaultValue: initialTitle }),
      React.createElement("button", { "data-testid": "logout", type: "button", onClick: () => void staff.logout() }, "Sign out"),
    );
  }
  const render = async () => {
    act(() => { root.render(React.createElement(AdminShell, null, React.createElement(TestJobForm))); });
    await act(async () => { await sleep(); });
  };
  const settle = async () => act(async () => { await sleep(); });
  const enqueue = result => requests.push(result);
  const fireInterval = () => {
    const interval = [...intervals.values()].find(item => item.delay === 60_000);
    assert.ok(interval, "60-second staff verification interval should remain enabled");
    interval.callback();
  };
  const cleanup = async () => act(async () => {
    root.unmount();
    await sleep();
    host.remove();
  });
  return { host, state, router, render, settle, enqueue, fireInterval, cleanup };
}

test("background polling, focus, visibility, token refresh, and retry preserve a mounted job form", async () => {
  const app = harness();
  await app.render();
  const input = app.host.querySelector('[data-testid="job-title"]');
  assert.ok(input, app.host.innerHTML);
  input.value = "unsaved fictional job title";

  let resolveVerification;
  app.enqueue(() => new Promise(resolve => { resolveVerification = resolve; }));
  await act(async () => {
    app.fireInterval();
    await sleep();
  });
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);
  assert.equal(input.value, "unsaved fictional job title");
  assert.equal(app.state.mounts, 1);
  assert.ok(input.closest("[inert]"), "protected controls should be inert while checks are pending");
  await act(async () => {
    resolveVerification(verified(ownerSession));
    await sleep();
  });
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);
  assert.equal(input.value, "unsaved fictional job title");

  app.enqueue(verified(ownerSession));
  act(() => { window.dispatchEvent(new window.Event("focus")); });
  await app.settle();
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);

  document.visibilityState = "hidden";
  act(() => { document.dispatchEvent(new window.Event("visibilitychange")); });
  await app.settle();
  document.visibilityState = "visible";
  app.enqueue(verified(ownerSession));
  act(() => { document.dispatchEvent(new window.Event("visibilitychange")); });
  await app.settle();

  app.enqueue(transientFailure);
  act(() => { app.state.authCallback("TOKEN_REFRESHED", { user: { id: ownerSession.userId } }); });
  await app.settle();
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);
  assert.equal(input.value, "unsaved fictional job title");
  assert.match(app.host.textContent, /Unable to connect/);
  assert.ok(input.closest("[inert]"), "protected controls should remain locked after a transient failure");

  app.enqueue(verified(ownerSession));
  const retry = [...app.host.querySelectorAll("button")].find(button => button.textContent.includes("Retry verification"));
  assert.ok(retry);
  act(() => { retry.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); });
  await app.settle();
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);
  assert.equal(input.value, "unsaved fictional job title");
  assert.equal(app.state.mounts, 1);
  await app.cleanup();
});

test("stale background verification cannot override a newer successful result", async () => {
  const app = harness();
  await app.render();
  const input = app.host.querySelector('[data-testid="job-title"]');
  assert.ok(input);
  input.value = "unsaved fictional job title";

  let resolveStale;
  app.enqueue(() => new Promise(resolve => { resolveStale = resolve; }));
  act(() => { app.fireInterval(); });
  await app.settle();
  app.enqueue(verified(ownerSession));
  act(() => { window.dispatchEvent(new window.Event("focus")); });
  await app.settle();
  resolveStale({ session: null, error: "This account is not an active staff account." });
  await app.settle();

  assert.equal(app.host.querySelector('[data-testid="job-title"]'), input);
  assert.equal(input.value, "unsaved fictional job title");
  assert.equal(app.state.mounts, 1);
  await app.cleanup();
});

test("deactivation and role revocation unmount protected forms", async () => {
  const app = harness();
  await app.render();
  const input = app.host.querySelector('[data-testid="job-title"]');
  assert.ok(input, app.host.innerHTML);

  app.enqueue(verified({ ...ownerSession, role: "content_editor" }));
  await act(async () => { app.fireInterval(); await sleep(); });
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), null);
  assert.match(app.host.textContent, /Access denied/);
  assert.equal(app.state.mounts, 1);

  await app.cleanup();
  const inactive = harness();
  await inactive.render();
  inactive.enqueue({ session: null, error: "This account is not an active staff account." });
  await act(async () => { inactive.fireInterval(); await sleep(); });
  assert.equal(inactive.host.querySelector('[data-testid="job-title"]'), null);
  assert.match(inactive.host.textContent, /not an active staff account/);
  await inactive.cleanup();
});

test("account changes and explicit logout immediately clear the previous protected form", async () => {
  const app = harness();
  await app.render();
  const oldInput = app.host.querySelector('[data-testid="job-title"]');
  assert.ok(oldInput, app.host.innerHTML);
  oldInput.value = "previous account unsaved data";
  const otherSession = { ...ownerSession, userId: "owner-2", email: "other@example.test" };
  app.enqueue(verified(otherSession));
  await act(async () => {
    app.state.authCallback("SIGNED_IN", { user: { id: otherSession.userId } });
    await sleep();
  });
  const newInput = app.host.querySelector('[data-testid="job-title"]');
  assert.ok(newInput);
  assert.notEqual(newInput, oldInput);
  assert.equal(newInput.value, "initial fictional job title");
  assert.equal(app.state.mounts, 2);

  await act(async () => {
    app.host.querySelector('[data-testid="logout"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    await sleep();
  });
  assert.equal(app.host.querySelector('[data-testid="job-title"]'), null);
  assert.ok(app.router.replacements.includes("/login"));
  await app.cleanup();
});
