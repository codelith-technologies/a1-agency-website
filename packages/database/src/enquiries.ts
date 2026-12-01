import { z } from "zod";
import { createSupabaseBrowserClient } from "./client";
import {
  contactMessageFiltersSchema,
  contactMessagePayloadSchema,
  employerRequestFiltersSchema,
  employerRequestPayloadSchema,
  employerRequestStatusSchema,
  type ContactMessageFilters,
  type ContactMessagePayload,
  type EmployerRequestFilters,
  type EmployerRequestPayload,
  type EmployerRequestStatus,
} from "./enquiry-schemas";

export type EmployerRequest = EmployerRequestPayload & {
  id: string;
  status: EmployerRequestStatus;
  submitted_at: string;
  updated_at: string;
};
export type EmployerRequestListRow = Pick<EmployerRequest, "id" | "company_name" | "country" | "industry" | "job_title_required" | "number_of_workers" | "status" | "submitted_at" | "updated_at">;
export type ContactMessage = ContactMessagePayload & {
  id: string;
  read: boolean;
  submitted_at: string;
};
export type ContactMessageListRow = Pick<ContactMessage, "id" | "full_name" | "phone" | "subject" | "read" | "submitted_at"> & {
  message_preview: string;
};
export type EnquiryPage<T> = { rows: T[]; count: number };
export type EnquiryStats = {
  employer_requests: number;
  pending_employer_requests: number;
  in_progress_employer_requests: number;
  contact_messages: number;
  unread_contact_messages: number;
};
export type EnquiryResult<T> = { data: T | null; error: string | null; code?: string };

type Client = NonNullable<ReturnType<typeof createSupabaseBrowserClient>>;
type DbError = { code?: string } | null;
const employerColumns = "id,company_name,country,website,contact_person,position,email,phone,industry,job_title_required,number_of_workers,required_experience,qualifications,salary,benefits,expected_joining_date,additional_requirements,status,submitted_at,updated_at";
const contactColumns = "id,full_name,phone,email,subject,message,read,submitted_at";

function safeError(error: DbError, fallback: string): string {
  if (error?.code === "42501") return "You do not have permission to access these enquiries.";
  if (error?.code === "40001") return "This request changed in another session. Reload and try again.";
  if (error?.code === "23514" || error?.code === "22023") return "Check the request fields and selected status.";
  if (error?.code === "23503") return "A referenced record is no longer available.";
  return fallback;
}

async function run<T>(
  operation: (client: Client) => PromiseLike<{ data: unknown; error: DbError }>,
  fallback: string,
): Promise<EnquiryResult<T>> {
  try {
    const client = createSupabaseBrowserClient();
    if (!client) return { data: null, error: "Supabase is not configured." };
    const result = await operation(client);
    return result.error
      ? { data: null, error: safeError(result.error, fallback), code: result.error.code }
      : { data: result.data as T, error: null };
  } catch {
    return { data: null, error: "Enquiry services are unavailable. Check connectivity and retry." };
  }
}

function invalid<T>(): EnquiryResult<T> {
  return { data: null, error: "Check the enquiry fields and filters." };
}

function validId(id: string): boolean {
  return z.string().uuid().safeParse(id).success;
}

export function listEmployerRequests(filters: EmployerRequestFilters = {}) {
  const parsed = employerRequestFiltersSchema.safeParse(filters);
  return parsed.success
    ? run<EnquiryPage<EmployerRequestListRow>>(client => client.rpc("enquiry_list_employer_requests", { filters: parsed.data }), "Could not load employer requests.")
    : Promise.resolve(invalid<EnquiryPage<EmployerRequestListRow>>());
}

export function createEmployerRequest(input: EmployerRequestPayload) {
  const parsed = employerRequestPayloadSchema.safeParse(input);
  return parsed.success
    ? run<EmployerRequest>(client => client.from("employer_requests").insert(parsed.data).select(employerColumns).single(), "Could not create the employer request.")
    : Promise.resolve(invalid<EmployerRequest>());
}

export function getEmployerRequest(id: string) {
  return validId(id)
    ? run<EmployerRequest>(client => client.from("employer_requests").select(employerColumns).eq("id", id).maybeSingle(), "Could not load the employer request.")
    : Promise.resolve(invalid<EmployerRequest>());
}

export async function updateEmployerRequest(id: string, updatedAt: string, input: EmployerRequestPayload) {
  const parsed = employerRequestPayloadSchema.safeParse(input);
  if (!parsed.success || !validId(id) || !updatedAt) return invalid<EmployerRequest>();
  const result = await run<EmployerRequest>(client => client.from("employer_requests").update(parsed.data).eq("id", id).eq("updated_at", updatedAt).select(employerColumns).maybeSingle(), "Could not update the employer request.");
  return !result.error && !result.data
    ? { data: null, error: safeError({ code: "40001" }, "This request changed in another session. Reload and try again."), code: "40001" }
    : result;
}

export async function updateEmployerRequestStatus(id: string, updatedAt: string, status: EmployerRequestStatus) {
  if (!validId(id) || !updatedAt || !employerRequestStatusSchema.safeParse(status).success) return invalid<EmployerRequest>();
  const result = await run<EmployerRequest>(client => client.from("employer_requests").update({ status }).eq("id", id).eq("updated_at", updatedAt).select(employerColumns).maybeSingle(), "Could not update the employer request status.");
  return !result.error && !result.data
    ? { data: null, error: safeError({ code: "40001" }, "This request changed in another session. Reload and try again."), code: "40001" }
    : result;
}

export function listContactMessages(filters: ContactMessageFilters = {}) {
  const parsed = contactMessageFiltersSchema.safeParse(filters);
  return parsed.success
    ? run<EnquiryPage<ContactMessageListRow>>(client => client.rpc("enquiry_list_contact_messages", { filters: parsed.data }), "Could not load contact messages.")
    : Promise.resolve(invalid<EnquiryPage<ContactMessageListRow>>());
}

export function createContactMessage(input: ContactMessagePayload) {
  const parsed = contactMessagePayloadSchema.safeParse(input);
  return parsed.success
    ? run<ContactMessage>(client => client.from("contact_messages").insert(parsed.data).select(contactColumns).single(), "Could not create the contact message.")
    : Promise.resolve(invalid<ContactMessage>());
}

export function getContactMessage(id: string) {
  return validId(id)
    ? run<ContactMessage>(client => client.from("contact_messages").select(contactColumns).eq("id", id).maybeSingle(), "Could not load the contact message.")
    : Promise.resolve(invalid<ContactMessage>());
}

export async function updateContactMessageRead(id: string, read: boolean) {
  if (!validId(id) || typeof read !== "boolean") return invalid<ContactMessage>();
  const result = await run<ContactMessage>(client => client.from("contact_messages").update({ read }).eq("id", id).select(contactColumns).maybeSingle(), "Could not update the contact message.");
  return !result.error && !result.data
    ? { data: null, error: "This contact message no longer exists.", code: undefined }
    : result;
}

export function getEnquiryStats() {
  return run<EnquiryStats>(client => client.rpc("enquiry_stats"), "Could not load enquiry statistics.");
}
