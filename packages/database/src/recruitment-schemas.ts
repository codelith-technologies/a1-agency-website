import { z } from "zod";

export const applicationStatuses = ["APPLIED", "REVIEWED", "SHORTLISTED", "INTERVIEW_SCHEDULED", "INTERVIEWED", "SELECTED", "DOCUMENT_PROCESSING", "MEDICAL", "VISA_PROCESSING", "READY_FOR_DEPARTURE", "DEPARTED", "REJECTED", "WITHDRAWN"] as const;
export type ApplicationStatus = typeof applicationStatuses[number];
export const applicationStatusSchema = z.enum(applicationStatuses);
export const normalizeNic = (value: string) => value.trim().toUpperCase();
export const nicSchema = z.string().transform(normalizeNic).pipe(z.string().regex(/^(?:\d{9}[VX]|\d{12})$/, "Enter a valid old or new format Sri Lankan NIC."));
export const phoneSchema = z.string().transform(v => v.trim().replace(/[ ()-]/g, "")).pipe(z.string().regex(/^(?:0\d{9}|\+[1-9]\d{7,14})$/, "Enter a local 10-digit or international phone number."));
export const emailSchema = z.union([z.literal(""), z.string().trim().email().max(254)]).transform(v => v || null);
export const candidateSchema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(200), nic: nicSchema,
  phone: phoneSchema, email: emailSchema,
});
const text = z.string().trim().max(4000);
export const applicationFieldsSchema = z.object({
  date_of_birth: z.string().min(1, "Date of birth is required").pipe(z.string().date()).refine(v => v <= new Date().toISOString().slice(0, 10), "Date of birth cannot be in the future."),
  district: text.min(2, "Please select your district"), address: text.min(5, "Address is required"), whatsapp: z.union([z.literal(""), phoneSchema]),
  current_occupation: text.min(1, "Current occupation is required"), years_of_experience: text.min(1, "Please select experience level"), highest_qualification: text.min(1, "Qualification is required"),
  professional_qualifications: text, relevant_skills: text, driving_licence: z.boolean(), overseas_experience: text,
});
export const createApplicationSchema = applicationFieldsSchema.extend({
  applicant_id: z.string().uuid(), job_id: z.string().uuid(),
  privacy_consent: z.boolean().refine(v => v === true, "Confirm the candidate's genuine consent before creating an application."),
});
export const publicApplicationSchema = z.object({
  fullName: candidateSchema.shape.full_name,
  nic: candidateSchema.shape.nic,
  dateOfBirth: applicationFieldsSchema.shape.date_of_birth,
  district: applicationFieldsSchema.shape.district,
  address: applicationFieldsSchema.shape.address,
  phone: candidateSchema.shape.phone,
  whatsapp: z.union([z.literal(""), phoneSchema]),
  email: candidateSchema.shape.email,
  currentOccupation: applicationFieldsSchema.shape.current_occupation,
  yearsOfExperience: applicationFieldsSchema.shape.years_of_experience,
  highestQualification: applicationFieldsSchema.shape.highest_qualification,
  professionalQualifications: applicationFieldsSchema.shape.professional_qualifications,
  relevantSkills: applicationFieldsSchema.shape.relevant_skills,
  hasDrivingLicence: z.boolean().optional(),
  overseasExperience: applicationFieldsSchema.shape.overseas_experience,
  privacyConsent: z.boolean().refine(v => v === true, "You must agree to proceed."),
});
export type CandidateInput = z.input<typeof candidateSchema>;
export type ApplicationInput = z.infer<typeof createApplicationSchema>;
export type ApplicationFields = z.infer<typeof applicationFieldsSchema>;
export type PublicApplicationFormInput = z.input<typeof publicApplicationSchema>;
export type PublicApplicationData = z.output<typeof publicApplicationSchema>;

export function mapPublicApplicationFields(input: PublicApplicationFormInput) {
  const value = publicApplicationSchema.parse(input);
  return {
    candidate: {
      full_name: value.fullName,
      nic: value.nic,
      phone: value.phone,
      email: value.email,
    },
    application: {
      date_of_birth: value.dateOfBirth,
      district: value.district,
      address: value.address,
      whatsapp: value.whatsapp || null,
      current_occupation: value.currentOccupation,
      years_of_experience: value.yearsOfExperience,
      highest_qualification: value.highestQualification,
      professional_qualifications: value.professionalQualifications,
      relevant_skills: value.relevantSkills,
      driving_licence: value.hasDrivingLicence ?? false,
      overseas_experience: value.overseasExperience,
      privacy_consent: value.privacyConsent,
    },
  };
}

/** Metadata validation only; never substitutes for server content inspection. */
export function validateCv(file: { name: string; type: string; size: number }): string | null {
  const types: Record<string, string> = { pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  if (!file.size || file.size > 5 * 1024 * 1024) return "CV must be between 1 byte and 5 MB.";
  if (types[file.name.split(".").pop()?.toLowerCase() ?? ""] !== file.type) return "Use a PDF, DOC or DOCX file with a matching file type.";
  return null;
}
export function createCvStoragePath(applicationId: string, extension: "pdf" | "doc" | "docx"): string {
  z.string().uuid().parse(applicationId);
  return `${applicationId}/${crypto.randomUUID()}.${extension}`;
}
export const cvCollectionEnabled = false;
/** Future server integration must verify staff, association, malware scan and retention. */
export interface RecruitmentDocumentService {
  signedDownload(applicationId: string): Promise<{ url: string; expiresIn: number }>;
}
