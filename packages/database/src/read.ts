import { createSupabaseBrowserClient } from "./client";

export type SupabaseReadResult<T> =
  | { configured: false; data: T[]; error: null }
  | { configured: true; data: T[]; error: null }
  | { configured: true; data: null; error: string };

export type SupabaseSingleReadResult<T> =
  | { configured: false; data: null; error: null }
  | { configured: true; data: T | null; error: null }
  | { configured: true; data: null; error: string };

const PUBLIC_READ_ERROR = "Supabase data is temporarily unavailable.";
const publicJobColumns = `
  id,reference,slug,title,country_id,category_id,employer_name,city,
  salary_min,salary_max,currency,minimum_age,maximum_age,vacancy_count,
  employment_type,experience_level,experience_requirements,description,
  responsibilities,qualifications,benefits,accommodation,food,transportation,
  medical,insurance,working_hours,contract_duration,interview_information,
  other_conditions,closing_date,published_at,featured,image_path,tags,status,
  created_at,updated_at,
  country:countries(slug,name,flag),
  category:job_categories(slug,name)
`;

export async function readSupabaseCountries() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  }

  const { data, error } = await supabase
    .from("countries")
    .select("id,slug,name,short_name,flag,region,summary,popular_categories,image_path,featured,active")
    .eq("active", true)
    .order("name");

  return error
    ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
    : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
}

export async function readSupabaseJobCategories() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  }

  const { data, error } = await supabase
    .from("job_categories")
    .select("id,slug,name,icon,description,agency_confirmed")
    .eq("is_published", true)
    .order("name");

  return error
    ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
    : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
}

export async function readSupabasePublishedJobs() {
  try {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
    }

    const { data, error } = await supabase
      .from("jobs")
      .select(publicJobColumns)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false });

    return error
      ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
      : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  } catch {
    return { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>;
  }
}

export async function readSupabasePublishedJobBySlug(
  slug: string,
): Promise<SupabaseSingleReadResult<Record<string, unknown>>> {
  try {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return { configured: false, data: null, error: null };

    const { data, error } = await supabase
      .from("jobs")
      .select(publicJobColumns)
      .eq("slug", slug)
      .eq("status", "published")
      .lte("published_at", new Date().toISOString())
      .maybeSingle();

    if (error) return { configured: true, data: null, error: PUBLIC_READ_ERROR };
    return { configured: true, data: data as Record<string, unknown> | null, error: null };
  } catch {
    return { configured: true, data: null, error: PUBLIC_READ_ERROR };
  }
}

export async function readSupabasePublishedFaqs() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  }

  const { data, error } = await supabase
    .from("faqs")
    .select("id,question,answer,category,display_order")
    .eq("status", "published")
    .order("display_order");

  return error
    ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
    : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
}

export async function readSupabasePublishedEvents() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  }

  const { data, error } = await supabase
    .from("events")
    .select("id,title,description,event_date,location,image_path,status")
    .eq("status", "published")
    .order("event_date", { ascending: false });

  return error
    ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
    : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
}

export async function readSupabasePublishedAnnouncements() {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, data: [], error: null } as SupabaseReadResult<Record<string, unknown>>;
  }

  const { data, error } = await supabase
    .from("announcements")
    .select("id,title,body,published_at,status")
    .eq("status", "published")
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false });

  return error
    ? { configured: true, data: null, error: PUBLIC_READ_ERROR } as SupabaseReadResult<Record<string, unknown>>
    : { configured: true, data: data ?? [], error: null } as SupabaseReadResult<Record<string, unknown>>;
}
