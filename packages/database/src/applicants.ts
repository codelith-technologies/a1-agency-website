import { z } from "zod";
import { createSupabaseBrowserClient } from "./client";
import { candidateSchema, createApplicationSchema, applicationFieldsSchema, applicationStatusSchema, nicSchema, type CandidateInput, type ApplicationInput, type ApplicationFields, type ApplicationStatus } from "./recruitment-schemas";

export type Candidate = { id: string; full_name: string; nic: string; phone: string; email: string | null; created_at: string; updated_at: string };
export type Application = ApplicationInput & { id: string; reference: string; status: ApplicationStatus; submitted_at: string; updated_at: string; recruiter_notes: string | null; cv_storage_path: string | null; candidate: Candidate; job: { title: string; country: { name: string } | null } };
export type RecruitmentRow = { id: string; full_name: string; masked_nic: string; reference?: string; title?: string; country?: string; district?: string; status?: ApplicationStatus; submitted_at?: string };
export type RecruitmentPage = { rows: RecruitmentRow[]; count: number };
export type RecruitmentFilters = { candidates?: boolean; search?: string; status?: string; job?: string; country?: string; candidate?: string; page?: number };
export type EligibleJob = { id: string; title: string; country: string };
export type StatusHistory = { id: string; from_status: ApplicationStatus | null; to_status: ApplicationStatus; changed_by: string; note: string | null; created_at: string };
export type RecruitmentStats = { candidates: number; applications: number; applied: number; shortlisted: number; selected: number; departed: number };
export type RecruitmentResult<T> = { data: T | null; error: string | null; code?: string };
type Client = NonNullable<ReturnType<typeof createSupabaseBrowserClient>>;
const columns = "*,candidate:applicants(*),job:jobs(title,country:countries(name))";
function safeError(error: { code?: string }): string {
  if (error.code === "23505") return "This NIC or candidate/vacancy application already exists. Open the existing record.";
  if (error.code === "40001") return "This record changed in another session. Reload before saving again.";
  if (error.code === "42501") return "You do not have permission to access recruitment records.";
  if (error.code === "23503") return "The selected candidate or vacancy no longer exists.";
  if (error.code === "23514" || error.code === "22023") return "Check the required fields, consent and vacancy eligibility. Draft, closed, future or expired vacancies cannot accept applications.";
  return "Recruitment data could not be loaded or saved. Retry; if the problem continues, contact your administrator.";
}
async function run<T>(operation: (client: Client) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<RecruitmentResult<T>> {
  try {
    const client = createSupabaseBrowserClient();
    if (!client) return { data: null, error: "Supabase is not configured." };
    const result = await operation(client);
    return result.error ? { data: null, error: safeError(result.error), code: result.error.code } : { data: result.data as T, error: null };
  } catch { return { data: null, error: "Recruitment services are unavailable. Check configuration and connectivity, then retry." }; }
}
const invalid = <T>(): RecruitmentResult<T> => ({ data: null, error: "Check the required fields and record identifiers." });
export const listApplications = (filters: RecruitmentFilters = {}) => run<RecruitmentPage>(c => c.rpc("recruitment_list", { filters: { ...filters, candidates: false } }));
export const listApplicants = (filters: RecruitmentFilters = {}) => run<RecruitmentPage>(c => c.rpc("recruitment_list", { filters: { ...filters, candidates: true } }));
export function findCandidateByNic(nic: string) {
  const parsed = nicSchema.safeParse(nic);
  return parsed.success ? run<Candidate | null>(c => c.rpc("recruitment_find_nic", { candidate_nic: parsed.data })) : Promise.resolve(invalid<Candidate>());
}
export function getCandidate(id: string) {
  return z.string().uuid().safeParse(id).success ? run<Candidate>(c => c.from("applicants").select("*").eq("id", id).maybeSingle()) : Promise.resolve(invalid<Candidate>());
}
export function getApplication(id: string) {
  return z.string().uuid().safeParse(id).success ? run<Application>(c => c.from("job_applications").select(columns).eq("id", id).maybeSingle()) : Promise.resolve(invalid<Application>());
}
export async function registerCandidate(input: CandidateInput) {
  const parsed = candidateSchema.safeParse(input);
  if (!parsed.success) return invalid<Candidate>();
  const result = await run<Candidate>(c => c.from("applicants").insert(parsed.data).select("*").single());
  return result.code === "23505" ? { ...result, error: "A candidate with this NIC is already registered." } : result;
}
export async function updateCandidate(id: string, updatedAt: string, input: CandidateInput) {
  const parsed = candidateSchema.safeParse(input);
  if (!parsed.success || !z.string().uuid().safeParse(id).success) return invalid<Candidate>();
  const result = await run<Candidate>(c => c.from("applicants").update(parsed.data).eq("id", id).eq("updated_at", updatedAt).select("*").maybeSingle());
  return !result.error && !result.data ? { data: null, error: safeError({ code: "40001" }), code: "40001" } : result;
}
export function createApplication(input: ApplicationInput) {
  const parsed = createApplicationSchema.safeParse(input);
  return parsed.success ? run<Application>(c => c.from("job_applications").insert(parsed.data).select(columns).single()) : Promise.resolve(invalid<Application>());
}
export async function updateApplication(id: string, updatedAt: string, input: ApplicationFields, notes: string) {
  const parsed = applicationFieldsSchema.safeParse(input);
  if (!parsed.success || notes.length > 10000 || !z.string().uuid().safeParse(id).success) return invalid<Application>();
  const result = await run<Application>(c => c.from("job_applications").update({ ...parsed.data, recruiter_notes: notes }).eq("id", id).eq("updated_at", updatedAt).select(columns).maybeSingle());
  return !result.error && !result.data ? { data: null, error: safeError({ code: "40001" }), code: "40001" } : result;
}
export function updateRecruitmentStatus(id: string, updatedAt: string, status: ApplicationStatus, note: string) {
  if (!z.string().uuid().safeParse(id).success || !applicationStatusSchema.safeParse(status).success || note.length > 4000) return Promise.resolve(invalid<{ updated_at: string; status: ApplicationStatus }>());
  return run<{ updated_at: string; status: ApplicationStatus }>(c => c.rpc("recruitment_set_status", { application_id: id, expected_updated_at: updatedAt, new_status: status, reason: note }));
}
export const getStatusHistory = (id: string, page = 0) => run<StatusHistory[]>(c => c.from("application_status_history").select("id,from_status,to_status,changed_by,note,created_at").eq("application_id", id).order("created_at", { ascending: false }).order("id").range(page * 25, page * 25 + 24));
export const getEligibleJobs = () => run<EligibleJob[]>(c => c.rpc("recruitment_eligible_jobs"));
export const getRecruitmentStats = () => run<RecruitmentStats>(c => c.rpc("recruitment_stats"));
