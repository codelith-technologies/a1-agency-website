import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
const require = createRequire(import.meta.url);
function load(name, client) {
  const compiled = ts.transpileModule(readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, crypto: globalThis.crypto, require: id => id === "./client" ? { createSupabaseBrowserClient: () => client } : id === "./recruitment-schemas" ? load("recruitment-schemas") : require(id) });
  return exports;
}
const schemas = load("recruitment-schemas");
const id = "32000000-0000-4000-8000-000000000001";
const candidate = { full_name: " Fictional Candidate ", nic: " 901234567v ", phone: "077 123 4567", email: "" };
const application = { applicant_id: id, job_id: id, date_of_birth: "1990-01-01", district: "Colombo", address: "Fictional address", whatsapp: "", current_occupation: "Fictional occupation", years_of_experience: "2", highest_qualification: "Fictional qualification", professional_qualifications: "", relevant_skills: "", driving_licence: false, overseas_experience: "", privacy_consent: true };
function mock(result = { data: { id }, error: null }) {
  const calls = [];
  const query = {};
  for (const method of ["select", "eq", "insert", "update", "order", "range"]) query[method] = (...args) => { calls.push([method, ...args]); return query; };
  query.single = query.maybeSingle = () => Promise.resolve(result);
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  return { calls, client: { from: table => { calls.push(["from", table]); return query; }, rpc: (name, args) => { calls.push(["rpc", name, args]); return Promise.resolve(result); } } };
}
test("NIC normalization preserves old/new identities and rejects ambiguous formatting", () => {
  assert.equal(schemas.nicSchema.parse(candidate.nic), "901234567V");
  assert.equal(schemas.nicSchema.parse("199012345678"), "199012345678");
  assert.equal(schemas.nicSchema.safeParse("901-234567V").success, false);
  assert.equal(schemas.nicSchema.safeParse("123").success, false);
});
test("candidate validates phone/email and trims supported fields", () => {
  const value = schemas.candidateSchema.parse(candidate);
  assert.equal(value.full_name, "Fictional Candidate"); assert.equal(value.phone, "0771234567"); assert.equal(value.email, null);
  assert.equal(schemas.candidateSchema.safeParse({ ...candidate, phone: "abc" }).success, false);
  assert.equal(schemas.candidateSchema.safeParse({ ...candidate, email: "bad" }).success, false);
});
test("public application shares database field validation and maps only approved columns", () => {
  const input = {
    fullName: " Fictional Candidate ", nic: candidate.nic, dateOfBirth: "1990-01-01", district: " Colombo ",
    address: " Fictional address ", phone: candidate.phone, whatsapp: "077 123 4567", email: "",
    currentOccupation: " Fictional occupation ", yearsOfExperience: "2", highestQualification: "Fictional qualification",
    professionalQualifications: "", relevantSkills: "", hasDrivingLicence: false, overseasExperience: "", privacyConsent: true,
  };
  const mapped = schemas.mapPublicApplicationFields(input);
  assert.equal(mapped.candidate.full_name, "Fictional Candidate");
  assert.equal(mapped.candidate.nic, "901234567V");
  assert.equal(mapped.candidate.phone, "0771234567");
  assert.equal(mapped.candidate.email, null);
  assert.equal(mapped.application.date_of_birth, "1990-01-01");
  assert.equal(mapped.application.district, "Colombo");
  assert.equal(mapped.application.whatsapp, "0771234567");
  assert.equal(mapped.application.driving_licence, false);
  assert.equal(mapped.application.privacy_consent, true);
  assert.equal("job_id" in mapped.application, false);
  assert.equal(schemas.publicApplicationSchema.safeParse({ ...input, dateOfBirth: "2999-01-01" }).success, false);
  assert.equal(schemas.publicApplicationSchema.safeParse({ ...input, whatsapp: "not a phone" }).success, false);
  assert.equal(schemas.publicApplicationSchema.safeParse({ ...input, privacyConsent: false }).success, false);
});
test("registration is independent of jobs and never upserts existing identity", async () => {
  const { client, calls } = mock(); const result = await load("applicants", client).registerCandidate(candidate);
  assert.equal(result.data.id, id); assert.equal(calls[0][1], "applicants");
  assert.equal(calls.find(c => c[0] === "insert")[1].nic, "901234567V");
  assert.equal(calls.some(c => c[0] === "rpc" || c[0] === "update"), false);
});
test("duplicate candidate registration has specific guidance; duplicate applications keep their own error", async () => {
  const { client } = mock({ data: null, error: { code: "23505", message: "private SQL details" } });
  const result = await load("applicants", client).registerCandidate(candidate);
  assert.equal(result.data, null); assert.equal(result.code, "23505");
  assert.equal(result.error, "A candidate with this NIC is already registered.");
  assert.doesNotMatch(result.error, /private SQL/);
  const applicationResult = await load("applicants", client).createApplication(application);
  assert.match(applicationResult.error, /candidate\/vacancy application already exists/);
});
test("NIC lookup and filtered listing use POST RPC arguments", async () => {
  const { client, calls } = mock(); const repo = load("applicants", client);
  await repo.findCandidateByNic(candidate.nic); await repo.listApplications({ search: "Fictional", status: "APPLIED", page: 2 });
  assert.equal(calls[0][0], "rpc"); assert.equal(calls[0][2].candidate_nic, "901234567V");
  assert.equal(calls[1][2].filters.page, 2); assert.equal(calls[1][2].filters.status, "APPLIED");
});
test("candidate optimistic updates filter by current timestamp and detect no matched row", async () => {
  const { client, calls } = mock({ data: null, error: null });
  const result = await load("applicants", client).updateCandidate(id, "timestamp", candidate);
  assert.equal(result.code, "40001"); assert.ok(calls.some(c => c[0] === "eq" && c[1] === "updated_at" && c[2] === "timestamp"));
});
test("application mapping excludes client-supplied status, reference, CV and private extras", async () => {
  const { client, calls } = mock();
  await load("applicants", client).createApplication({ ...application, status: "DEPARTED", reference: "fake", cv_storage_path: "fake", recruiter_notes: "fake" });
  const payload = calls.find(c => c[0] === "insert")[1];
  assert.equal(payload.applicant_id, id); assert.equal(payload.date_of_birth, "1990-01-01");
  for (const field of ["status", "reference", "cv_storage_path", "recruiter_notes"]) assert.equal(field in payload, false);
});
test("false consent, invalid UUID, future date and incomplete application are rejected before database", async () => {
  const { client, calls } = mock(); const repo = load("applicants", client);
  for (const values of [{ privacy_consent: false }, { job_id: "slug" }, { date_of_birth: "2999-01-01" }, { address: "" }]) {
    assert.ok((await repo.createApplication({ ...application, ...values })).error);
  }
  assert.equal(calls.length, 0);
});
test("invalid status does not call database; valid status uses atomic RPC", async () => {
  const { client, calls } = mock(); const repo = load("applicants", client);
  assert.ok((await repo.updateRecruitmentStatus(id, "stamp", "INVALID", "")).error);
  assert.equal(calls.length, 0);
  await repo.updateRecruitmentStatus(id, "stamp", "SHORTLISTED", "Fictional reason");
  assert.equal(calls[0][1], "recruitment_set_status"); assert.equal(calls[0][2].expected_updated_at, "stamp");
});
test("application notes update uses concurrency and excludes status and identity fields", async () => {
  const { client, calls } = mock();
  await load("applicants", client).updateApplication(id, "latest", application, "Fictional private notes");
  const payload = calls.find(c => c[0] === "update")[1];
  assert.equal(payload.recruiter_notes, "Fictional private notes"); assert.equal("job_id" in payload, false);
  assert.equal("status" in payload, false); assert.ok(calls.some(c => c[0] === "eq" && c[2] === "latest"));
});
test("detail reads validate IDs; history is paginated", async () => {
  const { client, calls } = mock(); const repo = load("applicants", client);
  assert.ok((await repo.getApplication("bad")).error); assert.equal(calls.length, 0);
  await repo.getApplication(id); await repo.getStatusHistory(id, 2);
  assert.ok(calls.some(c => c[0] === "range" && c[1] === 50 && c[2] === 74));
});
test("configuration, permission and connectivity failures never produce success", async () => {
  assert.match((await load("applicants", null).listApplicants()).error, /configured/);
  const { client } = mock({ data: null, error: { code: "42501" } });
  assert.match((await load("applicants", client).getRecruitmentStats()).error, /permission/);
  assert.ok((await load("applicants", { rpc() { throw new Error("private"); } }).listApplications()).error);
});
test("CV metadata rejects mismatch/oversize/empty; opaque paths contain no identity", () => {
  assert.equal(schemas.validateCv({ name: "fiction.pdf", type: "application/pdf", size: 100 }), null);
  for (const file of [{ name: "fiction.docx", type: "application/pdf", size: 100 }, { name: "fiction.pdf", type: "application/pdf", size: 5242881 }, { name: "fiction.pdf", type: "application/pdf", size: 0 }]) assert.ok(schemas.validateCv(file));
  assert.match(schemas.createCvStoragePath(id, "pdf"), new RegExp(`^${id}/[a-f0-9-]+\\.pdf$`));
  assert.equal(schemas.cvCollectionEnabled, false);
});
