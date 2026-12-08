import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);

function loadPublicJobs(createPublicReader) {
  const source = readFileSync(new URL("../src/lib/public-jobs.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loadedModule = { exports: {} };
  vm.runInNewContext(outputText, {
    exports: loadedModule.exports,
    require(id) {
      if (id === "server-only") return {};
      if (id === "react") return { cache: (callback) => callback };
      if (id === "./supabase-server") return { createPublicReader };
      return require(id);
    },
    module: loadedModule,
    URL,
    Date,
  }, { filename: "public-jobs.ts" });
  return loadedModule.exports;
}

function createReader(results, calls) {
  return {
    from(table) {
      const query = {
        select(columns) {
          calls.push({ table, operation: "select", value: columns });
          return this;
        },
        eq(column, value) {
          calls.push({ table, operation: "eq", column, value });
          return this;
        },
        lte(column, value) {
          calls.push({ table, operation: "lte", column, value });
          return this;
        },
        not(column, operator, value) {
          calls.push({ table, operation: "not", column, operator, value });
          return this;
        },
        order(column, options) {
          calls.push({ table, operation: "order", column, options });
          return this;
        },
        limit(value) {
          calls.push({ table, operation: "limit", value });
          return this;
        },
        maybeSingle() {
          return Promise.resolve(results[table]);
        },
        then(resolve, reject) {
          return Promise.resolve(results[table]).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

const publishedJob = {
  id: "ce4f410d-8a8d-4c8b-9ba9-0808945a86a1",
  reference: "A1-FICTIONAL-001",
  slug: "fictional-maintenance-technician",
  title: "Fictional Maintenance Technician",
  city: "Fictional City",
  employer_name: "Fictional Employer",
  salary_min: 125000,
  salary_max: 175000,
  currency: "LKR",
  minimum_age: 21,
  maximum_age: 40,
  vacancy_count: 2,
  employment_type: "full-time",
  experience_level: "entry",
  experience_requirements: "Fictional test requirement",
  description: "Fictional test description",
  responsibilities: ["Fictional test responsibility"],
  qualifications: ["Fictional test qualification"],
  benefits: ["Fictional test benefit"],
  accommodation: null,
  food: null,
  transportation: null,
  medical: null,
  insurance: null,
  working_hours: "Fictional test schedule",
  contract_duration: null,
  interview_information: null,
  other_conditions: null,
  closing_date: "2099-12-31",
  published_at: "2026-01-01T00:00:00.000Z",
  featured: false,
  image_path: "https://attacker.example/private-candidate-image.jpg",
  tags: [],
  status: "published",
  created_at: "2025-12-31T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  country: { slug: "fictional-country", name: "Fictional Country", flag: "FC", active: true },
  category: { slug: "fictional-category", name: "Fictional Category", is_published: true },
};

test("runtime directory maps only published records and excludes unsafe images", async () => {
  const calls = [];
  const results = {
    jobs: { data: [publishedJob], error: null },
    countries: { data: [{ slug: "fictional-country", name: "Fictional Country", short_name: null }], error: null },
    job_categories: { data: [{ slug: "fictional-category", name: "Fictional Category" }], error: null },
  };
  const { readPublishedJobsDirectory } = loadPublicJobs(() => createReader(results, calls));
  const result = await readPublishedJobsDirectory();

  assert.equal(result.error, null);
  assert.equal(result.jobs.length, 1);
  assert.equal(result.jobs[0].salaryDisplay, "LKR 125,000 - LKR 175,000 / month");
  assert.equal(result.jobs[0].ageMin, 21);
  assert.equal(result.jobs[0].ageMax, 40);
  assert.equal(result.jobs[0].image, undefined);
  assert.ok(calls.some((call) => call.table === "jobs" && call.operation === "eq"
    && call.column === "status" && call.value === "published"));

  const selectedJobColumns = calls.find((call) => call.table === "jobs" && call.operation === "select").value;
  assert.doesNotMatch(selectedJobColumns, /candidate|applicant|passport|nic|private|internal_notes/i);
});

test("directory errors do not fall back to demo vacancies and slug reads stay publication-gated", async () => {
  const calls = [];
  const results = {
    jobs: { data: null, error: new Error("fictional database failure") },
    countries: { data: [], error: null },
    job_categories: { data: [], error: null },
  };
  const { readPublishedJobsDirectory, readPublishedJobBySlug } = loadPublicJobs(
    () => createReader(results, calls),
  );
  const directory = await readPublishedJobsDirectory();
  assert.deepEqual(JSON.parse(JSON.stringify(directory)), {
    jobs: [],
    countries: [],
    jobCategories: [],
    error: "Published job information is temporarily unavailable.",
  });

  results.jobs = { data: null, error: null };
  assert.deepEqual(
    JSON.parse(JSON.stringify(await readPublishedJobBySlug("missing-fictional-slug"))),
    { kind: "not_found" },
  );
  assert.ok(calls.some((call) => call.table === "jobs" && call.operation === "eq"
    && call.column === "status" && call.value === "published"));
});
