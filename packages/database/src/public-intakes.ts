import { z } from "zod";
import { createSupabaseBrowserClient } from "./client";
import type { RecruitmentResult } from "./applicants";

const rowSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "reviewed", "rejected", "converted"]),
  submitted_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  job_title: z.string(),
  job_reference: z.string(),
  full_name: z.string(),
  masked_nic: z.string(),
});

const pageSchema = z.object({
  rows: z.array(rowSchema),
  count: z.number().int().nonnegative(),
});

const detailSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "reviewed", "rejected", "converted"]),
  submitted_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  privacy_consent: z.literal(true),
  privacy_notice_version: z.string(),
  payload: z.object({
    fullName: z.string(),
    nic: z.string(),
    dateOfBirth: z.string(),
    district: z.string(),
    address: z.string(),
    phone: z.string(),
    whatsapp: z.string(),
    email: z.string().nullable(),
    currentOccupation: z.string(),
    yearsOfExperience: z.string(),
    highestQualification: z.string(),
    professionalQualifications: z.string(),
    relevantSkills: z.string(),
    hasDrivingLicence: z.boolean(),
    overseasExperience: z.string(),
  }),
  job: z.object({
    id: z.string().uuid(),
    title: z.string(),
    reference: z.string(),
    slug: z.string(),
  }),
});

export type PublicApplicationIntakeStatus = z.infer<typeof rowSchema>["status"];
export type PublicApplicationIntakeRow = z.infer<typeof rowSchema>;
export type PublicApplicationIntakeDetail = z.infer<typeof detailSchema>;
export type PublicApplicationIntakeFilters = {
  search?: string;
  status?: PublicApplicationIntakeStatus | "";
  page?: number;
};

function failure<T>(message: string): RecruitmentResult<T> {
  return { data: null, error: message };
}

async function run<T>(
  operation: (client: NonNullable<ReturnType<typeof createSupabaseBrowserClient>>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>,
  parse: (value: unknown) => T,
): Promise<RecruitmentResult<T>> {
  try {
    const client = createSupabaseBrowserClient();
    if (!client) return failure("Supabase is not configured.");
    const result = await operation(client);
    if (result.error) {
      if (result.error.code === "42501") return failure("You do not have permission to access public application enquiries.");
      return failure("Public application enquiries could not be loaded or saved. Retry; if the problem continues, contact your administrator.");
    }
    return { data: parse(result.data), error: null };
  } catch {
    return failure("Public application enquiry services are unavailable. Check connectivity and retry.");
  }
}

export function listPublicApplicationIntakes(filters: PublicApplicationIntakeFilters = {}) {
  return run(
    (client) => client.rpc("recruitment_list_public_application_intakes", { filters }),
    (value) => pageSchema.parse(value),
  );
}

export function getPublicApplicationIntake(id: string) {
  if (!z.string().uuid().safeParse(id).success) return Promise.resolve(failure<PublicApplicationIntakeDetail>("The enquiry identifier is invalid."));
  return run(
    (client) => client.rpc("recruitment_get_public_application_intake", { intake_id: id }),
    (value) => value === null ? null : detailSchema.parse(value),
  );
}

export function updatePublicApplicationIntakeStatus(
  id: string,
  updatedAt: string,
  status: Exclude<PublicApplicationIntakeStatus, "pending" | "converted">,
) {
  if (!z.string().uuid().safeParse(id).success || !z.string().datetime({ offset: true }).safeParse(updatedAt).success) {
    return Promise.resolve(failure<{ id: string; status: Exclude<PublicApplicationIntakeStatus, "pending" | "converted">; updated_at: string }>("The enquiry identifier or version is invalid."));
  }
  return run(
    (client) => client.rpc("recruitment_set_public_application_intake_status", {
      intake_id: id,
      expected_updated_at: updatedAt,
      new_status: status,
    }),
    (value) => z.object({
      id: z.string().uuid(),
      status: z.enum(["reviewed", "rejected"]),
      updated_at: z.string().datetime({ offset: true }),
    }).parse(value),
  );
}

export function convertPublicApplicationIntake(
  id: string,
  updatedAt: string,
  identityConfirmed: boolean,
) {
  if (!z.string().uuid().safeParse(id).success || !z.string().datetime({ offset: true }).safeParse(updatedAt).success) {
    return Promise.resolve(failure<{
      intake_id: string;
      applicant_id: string;
      application_id: string;
      reference: string;
      status: "converted";
      already_converted: boolean;
    }>("The enquiry identifier or version is invalid."));
  }
  return run(
    (client) => client.rpc("recruitment_convert_public_application_intake", {
      intake_id: id,
      expected_updated_at: updatedAt,
      p_identity_confirmed: identityConfirmed,
    }),
    (value) => z.object({
      intake_id: z.string().uuid(),
      applicant_id: z.string().uuid(),
      application_id: z.string().uuid(),
      reference: z.string().optional(),
      status: z.literal("converted"),
      already_converted: z.boolean(),
    }).parse(value),
  );
}
