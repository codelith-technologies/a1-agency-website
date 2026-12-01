import { z } from "zod";

export const employerRequestStatuses = ["pending", "reviewed", "in_progress", "closed"] as const;
export const employerRequestStatusSchema = z.enum(employerRequestStatuses);

const optionalText = (max: number) => z.string().trim().max(max);
const requestFields = {
  companyName: z.string().trim().min(2, "Company name is required").max(200),
  country: z.string().trim().min(1, "Please select country").max(100),
  website: z.string().trim().max(2048).refine(value => !value || z.url().safeParse(value).success, "Enter a valid website URL"),
  contactPerson: z.string().trim().min(2, "Contact person name is required").max(200),
  position: z.string().trim().min(2, "Designation / position is required").max(200),
  email: z.string().trim().email("Valid corporate email required").max(254),
  phone: z.string().trim().min(7, "Valid phone / WhatsApp number required").max(50),
  industry: z.string().trim().min(1, "Please select industry").max(100),
  jobTitleRequired: z.string().trim().min(2, "Job title / role required").max(200),
  numberOfWorkers: z.number().int().min(1, "At least 1 worker required").max(100000),
  requiredExperience: z.string().trim().min(1, "Select required experience").max(200),
  qualifications: optionalText(5000),
  salary: optionalText(1000),
  benefits: optionalText(5000),
  expectedJoiningDate: z.string().refine(value => !value || z.string().date().safeParse(value).success, "Enter a valid joining date"),
  additionalRequirements: optionalText(10000),
};

export const employerRequestFormSchema = z.object(requestFields);
export const publicEmployerRequestSchema = employerRequestFormSchema.extend({
  privacyConsent: z.literal(true, { error: "You must agree to proceed." }),
});

export const employerRequestPayloadSchema = z.object({
  company_name: z.string().trim().min(2).max(200),
  country: z.string().trim().min(1).max(100),
  website: z.string().url().max(2048).nullable(),
  contact_person: z.string().trim().min(2).max(200),
  position: z.string().trim().min(2).max(200),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(7).max(50),
  industry: z.string().trim().min(1).max(100),
  job_title_required: z.string().trim().min(2).max(200),
  number_of_workers: z.number().int().min(1).max(100000),
  required_experience: z.string().trim().min(1).max(200),
  qualifications: z.string().trim().max(5000).nullable(),
  salary: z.string().trim().max(1000).nullable(),
  benefits: z.string().trim().max(5000).nullable(),
  expected_joining_date: z.string().date().nullable(),
  additional_requirements: z.string().trim().max(10000).nullable(),
}).strict();

export const contactMessageFormSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(200),
  phone: z.string().trim().min(7, "Valid phone number is required").max(50),
  email: z.string().trim().email("Valid email address is required").max(254),
  subject: z.string().trim().min(2, "Subject is required").max(300),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(10000),
});

export const contactMessagePayloadSchema = z.object({
  full_name: z.string().trim().min(2).max(200),
  phone: z.string().trim().min(7).max(50),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(2).max(300),
  message: z.string().trim().min(10).max(10000),
}).strict();

export const employerRequestFiltersSchema = z.object({
  search: z.string().trim().max(200).optional(),
  country: z.string().trim().max(100).optional(),
  status: z.union([employerRequestStatusSchema, z.literal("")]).optional(),
  page: z.number().int().min(0).max(10000).optional(),
});

export const contactMessageFiltersSchema = z.object({
  search: z.string().trim().max(200).optional(),
  read: z.enum(["read", "unread", ""]).optional(),
  page: z.number().int().min(0).max(10000).optional(),
});

export function mapEmployerRequestForm(input: z.input<typeof employerRequestFormSchema>) {
  const value = employerRequestFormSchema.parse(input);
  const nullable = (text: string) => text || null;
  return employerRequestPayloadSchema.parse({
    company_name: value.companyName,
    country: value.country,
    website: nullable(value.website),
    contact_person: value.contactPerson,
    position: value.position,
    email: value.email,
    phone: value.phone,
    industry: value.industry,
    job_title_required: value.jobTitleRequired,
    number_of_workers: value.numberOfWorkers,
    required_experience: value.requiredExperience,
    qualifications: nullable(value.qualifications),
    salary: nullable(value.salary),
    benefits: nullable(value.benefits),
    expected_joining_date: nullable(value.expectedJoiningDate),
    additional_requirements: nullable(value.additionalRequirements),
  });
}

export function mapPublicEmployerRequest(input: z.input<typeof publicEmployerRequestSchema>) {
  const value = publicEmployerRequestSchema.parse(input);
  return mapEmployerRequestForm(value);
}

export function mapContactMessageForm(input: z.input<typeof contactMessageFormSchema>) {
  const value = contactMessageFormSchema.parse(input);
  return contactMessagePayloadSchema.parse({
    full_name: value.fullName,
    phone: value.phone,
    email: value.email,
    subject: value.subject,
    message: value.message,
  });
}

export function mapPublicContactMessage(input: z.input<typeof contactMessageFormSchema>) {
  return mapContactMessageForm(input);
}

export type EmployerRequestFormInput = z.input<typeof employerRequestFormSchema>;
export type PublicEmployerRequestInput = z.input<typeof publicEmployerRequestSchema>;
export type EmployerRequestPayload = z.output<typeof employerRequestPayloadSchema>;
export type EmployerRequestStatus = z.infer<typeof employerRequestStatusSchema>;
export type EmployerRequestFilters = z.input<typeof employerRequestFiltersSchema>;
export type ContactMessageFormInput = z.input<typeof contactMessageFormSchema>;
export type ContactMessagePayload = z.output<typeof contactMessagePayloadSchema>;
export type ContactMessageFilters = z.input<typeof contactMessageFiltersSchema>;
