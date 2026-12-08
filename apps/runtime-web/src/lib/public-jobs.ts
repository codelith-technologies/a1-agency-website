import "server-only";

import { cache } from "react";
import { z } from "zod";
import type { Job } from "@/types";
import { createPublicReader } from "./supabase-server";

const relationSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  flag: z.string().optional(),
  active: z.boolean().optional(),
  is_published: z.boolean().optional(),
});

const numericSchema = z.union([
  z.number().finite(),
  z.string().regex(/^-?\d+(?:\.\d+)?$/).transform(Number),
]).nullable();

const publishedJobRowSchema = z.object({
  id: z.string().uuid(),
  reference: z.string().min(1),
  slug: z.string().min(1),
  title: z.string().min(1),
  city: z.string().nullable(),
  employer_name: z.string().min(1),
  salary_min: numericSchema,
  salary_max: numericSchema,
  currency: z.literal("LKR"),
  minimum_age: z.number().int().nullable(),
  maximum_age: z.number().int().nullable(),
  vacancy_count: z.number().int().positive(),
  employment_type: z.enum(["full-time", "contract", "temporary"]),
  experience_level: z.enum(["no-experience", "entry", "mid", "senior"]),
  experience_requirements: z.string().nullable(),
  description: z.string(),
  responsibilities: z.array(z.string()),
  qualifications: z.array(z.string()),
  benefits: z.array(z.string()),
  accommodation: z.string().nullable(),
  food: z.string().nullable(),
  transportation: z.string().nullable(),
  medical: z.string().nullable(),
  insurance: z.string().nullable(),
  working_hours: z.string().nullable(),
  contract_duration: z.string().nullable(),
  interview_information: z.string().nullable(),
  other_conditions: z.string().nullable(),
  closing_date: z.string().date(),
  published_at: z.string().datetime({ offset: true }),
  featured: z.boolean(),
  image_path: z.string().nullable(),
  tags: z.array(z.string()),
  status: z.literal("published"),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  country: relationSchema,
  category: relationSchema,
});

const publicJobColumns = `
  id,reference,slug,title,city,employer_name,salary_min,salary_max,currency,
  minimum_age,maximum_age,vacancy_count,employment_type,experience_level,
  experience_requirements,description,responsibilities,qualifications,benefits,
  accommodation,food,transportation,medical,insurance,working_hours,
  contract_duration,interview_information,other_conditions,closing_date,
  published_at,featured,image_path,tags,status,created_at,updated_at,
  country:countries!inner(slug,name,flag,active),
  category:job_categories!inner(slug,name,is_published)
`;

export type DirectoryCountry = { slug: string; name: string; shortName?: string };
export type DirectoryCategory = { slug: string; name: string };
export type JobDirectoryResult = {
  jobs: Job[];
  countries: DirectoryCountry[];
  jobCategories: DirectoryCategory[];
  error: string | null;
};
export type PublishedJobResult =
  | { kind: "found"; job: Job }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

function formatLkr(value: number): string {
  return `LKR ${value.toLocaleString("en-US")}`;
}

function safePublicImage(path: string | null): string | undefined {
  if (!path) return undefined;
  if (path.startsWith("/") && !path.startsWith("//")) return path;
  try {
    const url = new URL(path);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    if (url.hostname === "images.unsplash.com" || url.hostname === "flagsapi.com") return url.toString();
  } catch {
    return undefined;
  }
  return undefined;
}

function mapPublishedJob(row: z.infer<typeof publishedJobRowSchema>): Job {
  const salaryMin = row.salary_min ?? undefined;
  const salaryMax = row.salary_max ?? undefined;
  const salaryDisplay = salaryMin === undefined
    ? "Salary to be confirmed"
    : salaryMax === undefined
      ? `${formatLkr(salaryMin)} / month`
      : `${formatLkr(salaryMin)} - ${formatLkr(salaryMax)} / month`;

  return {
    id: row.id,
    reference: row.reference,
    slug: row.slug,
    title: row.title,
    country: row.country.slug,
    countryName: row.country.name,
    countryFlag: row.country.flag ?? "",
    city: row.city ?? undefined,
    employer: row.employer_name,
    categorySlug: row.category.slug,
    categoryName: row.category.name,
    salaryMin,
    salaryMax,
    currency: row.currency,
    salaryDisplay,
    ageMin: row.minimum_age ?? undefined,
    ageMax: row.maximum_age ?? undefined,
    vacancies: row.vacancy_count,
    description: row.description,
    responsibilities: row.responsibilities,
    requirements: row.experience_requirements ? [row.experience_requirements] : [],
    qualifications: row.qualifications,
    experience: row.experience_level,
    experienceDisplay: row.experience_level,
    benefits: row.benefits,
    accommodation: row.accommodation ?? "",
    food: row.food ?? "",
    transportation: row.transportation ?? "",
    medical: row.medical ?? "",
    insurance: row.insurance ?? "",
    workingHours: row.working_hours ?? "",
    contractPeriod: row.contract_duration ?? "",
    interviewInfo: row.interview_information ?? undefined,
    otherConditions: row.other_conditions ?? undefined,
    closingDate: row.closing_date,
    publishedDate: row.published_at,
    featured: row.featured,
    isNew: false,
    status: "active",
    employmentType: row.employment_type,
    image: safePublicImage(row.image_path),
    tags: row.tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseJobs(data: unknown): Job[] {
  return z.array(publishedJobRowSchema).parse(data).map(mapPublishedJob);
}

export async function readPublishedJobsDirectory(): Promise<JobDirectoryResult> {
  try {
    const supabase = createPublicReader();
    const publishedAfter = new Date().toISOString();
    const [jobResult, countryResult, categoryResult] = await Promise.all([
      supabase.from("jobs").select(publicJobColumns)
        .eq("status", "published").lte("published_at", publishedAfter)
        .not("closing_date", "is", null)
        .eq("country.active", true).eq("category.is_published", true)
        .order("published_at", { ascending: false }).limit(100),
      supabase.from("countries").select("slug,name,short_name")
        .eq("active", true).order("name"),
      supabase.from("job_categories").select("slug,name")
        .eq("is_published", true).order("name"),
    ]);
    if (jobResult.error || countryResult.error || categoryResult.error) {
      return { jobs: [], countries: [], jobCategories: [], error: "Published job information is temporarily unavailable." };
    }

    const countries = z.array(z.object({
      slug: z.string().min(1),
      name: z.string().min(1),
      short_name: z.string().nullable(),
    })).parse(countryResult.data ?? []).map(({ slug, name, short_name }) => ({
      slug, name, shortName: short_name ?? undefined,
    }));
    const jobCategories = z.array(z.object({
      slug: z.string().min(1),
      name: z.string().min(1),
    })).parse(categoryResult.data ?? []);
    return { jobs: parseJobs(jobResult.data ?? []), countries, jobCategories, error: null };
  } catch {
    return {
      jobs: [],
      countries: [],
      jobCategories: [],
      error: "Published job information is temporarily unavailable.",
    };
  }
}

export const readPublishedJobBySlug = cache(async (slug: string): Promise<PublishedJobResult> => {
  try {
    const { data, error } = await createPublicReader()
      .from("jobs")
      .select(publicJobColumns)
      .eq("slug", slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .not("closing_date", "is", null)
      .eq("country.active", true)
      .eq("category.is_published", true)
      .maybeSingle();
    if (error) return { kind: "error", message: "Published job information is temporarily unavailable." };
    if (!data) return { kind: "not_found" };
    return { kind: "found", job: parseJobs([data])[0] };
  } catch {
    return { kind: "error", message: "Published job information is temporarily unavailable." };
  }
});
