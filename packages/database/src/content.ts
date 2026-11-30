import { createSupabaseBrowserClient } from "./client";

export type AdminCountry = {
  id: string;
  slug: string;
  name: string;
  short_name: string | null;
  flag: string;
  region: string;
  summary: string;
  popular_categories: string[];
  image_path: string | null;
  featured: boolean;
  active: boolean;
};

export type AdminJobCategory = {
  id: string;
  slug: string;
  name: string;
  icon: string;
  description: string;
  agency_confirmed: boolean;
  is_published: boolean;
};

export type AdminFAQ = {
  id: string;
  question: string;
  answer: string;
  category: string;
  display_order: number;
  status: "draft" | "published" | "archived";
};

export type AdminEvent = {
  id: string;
  title: string;
  description: string;
  event_date: string;
  location: string | null;
  image_path: string | null;
  status: "draft" | "published" | "archived";
};

export type AdminAnnouncement = {
  id: string;
  title: string;
  body: string;
  published_at: string | null;
  status: "draft" | "published" | "archived";
};

type DatabaseError = { code?: string; message?: string } | null;
type Result<T> = { data: T | null; error: string | null };

function databaseError(error: DatabaseError, fallback: string): string {
  return error?.message ? `${fallback} ${error.message}` : fallback;
}

const countryColumns =
  "id,slug,name,short_name,flag,region,summary,popular_categories,image_path,featured,active";
const categoryColumns =
  "id,slug,name,icon,description,agency_confirmed,is_published";
const faqColumns = "id,question,answer,category,display_order,status";
const eventColumns = "id,title,description,event_date,location,image_path,status";
const announcementColumns = "id,title,body,published_at,status";

export async function listAdminCountries(): Promise<Result<AdminCountry[]>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("countries")
    .select(countryColumns)
    .order("name");
  return error
    ? { data: null, error: databaseError(error, "Could not load countries.") }
    : { data: (data ?? []) as AdminCountry[], error: null };
}

export async function updateAdminCountry(
  id: string,
  payload: Omit<AdminCountry, "id" | "slug">,
): Promise<Result<AdminCountry>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("countries")
    .update(payload)
    .eq("id", id)
    .select(countryColumns)
    .maybeSingle();
  if (error) return { data: null, error: databaseError(error, "Could not update the country.") };
  if (!data) return { data: null, error: "This country no longer exists. Reload and try again." };
  return { data: data as AdminCountry, error: null };
}

export async function listAdminJobCategories(): Promise<Result<AdminJobCategory[]>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("job_categories")
    .select(categoryColumns)
    .order("name");
  return error
    ? { data: null, error: databaseError(error, "Could not load job categories.") }
    : { data: (data ?? []) as AdminJobCategory[], error: null };
}

export type JobCategoryPayload = Pick<
  AdminJobCategory,
  "slug" | "name" | "icon" | "description" | "is_published"
>;

export async function saveAdminJobCategory(
  id: string | undefined,
  payload: JobCategoryPayload,
): Promise<Result<AdminJobCategory>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const query = id
    ? client.from("job_categories").update(payload).eq("id", id)
    : client.from("job_categories").insert({ ...payload, agency_confirmed: false });
  const { data, error } = await query.select(categoryColumns).maybeSingle();
  if (error) return { data: null, error: databaseError(error, "Could not save the category.") };
  if (!data) return { data: null, error: "This category was not saved. Reload and try again." };
  return { data: data as AdminJobCategory, error: null };
}

export async function deleteAdminJobCategory(
  id: string,
): Promise<Result<{ id: string }>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };

  const { data: category, error: categoryError } = await client
    .from("job_categories")
    .select("id,agency_confirmed")
    .eq("id", id)
    .maybeSingle();
  if (categoryError) {
    return { data: null, error: databaseError(categoryError, "Could not verify the category.") };
  }
  if (!category) return { data: null, error: "This category no longer exists. Reload the page." };
  if (category.agency_confirmed) {
    return { data: null, error: "Agency-confirmed recruitment fields cannot be deleted." };
  }

  const { data: linkedJob, error: jobsError } = await client
    .from("jobs")
    .select("id")
    .eq("category_id", id)
    .limit(1)
    .maybeSingle();
  if (jobsError) return { data: null, error: databaseError(jobsError, "Could not check category usage.") };
  if (linkedJob) return { data: null, error: "This category is used by jobs and cannot be deleted." };

  const { data, error } = await client
    .from("job_categories")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23503") {
      return { data: null, error: "This category is used by jobs and cannot be deleted." };
    }
    return { data: null, error: databaseError(error, "Could not delete the category.") };
  }
  if (!data) return { data: null, error: "This category no longer exists. Reload the page." };
  return { data: data as { id: string }, error: null };
}

export type FAQPayload = Pick<
  AdminFAQ,
  "question" | "answer" | "category" | "display_order" | "status"
>;

export async function listAdminFAQs(): Promise<Result<AdminFAQ[]>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("faqs")
    .select(faqColumns)
    .order("display_order")
    .order("created_at");
  return error
    ? { data: null, error: databaseError(error, "Could not load FAQs.") }
    : { data: (data ?? []) as AdminFAQ[], error: null };
}

export async function saveAdminFAQ(
  id: string | undefined,
  payload: FAQPayload,
): Promise<Result<AdminFAQ>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const query = id
    ? client.from("faqs").update(payload).eq("id", id)
    : client.from("faqs").insert(payload);
  const { data, error } = await query.select(faqColumns).maybeSingle();
  if (error) return { data: null, error: databaseError(error, "Could not save the FAQ.") };
  if (!data) return { data: null, error: "This FAQ was not saved. Reload and try again." };
  return { data: data as AdminFAQ, error: null };
}

export type EventPayload = Pick<
  AdminEvent,
  "title" | "description" | "event_date" | "location" | "image_path" | "status"
>;

export async function listAdminEvents(): Promise<Result<AdminEvent[]>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("events")
    .select(eventColumns)
    .order("event_date", { ascending: false });
  return error
    ? { data: null, error: databaseError(error, "Could not load events.") }
    : { data: (data ?? []) as AdminEvent[], error: null };
}

export async function saveAdminEvent(
  id: string | undefined,
  payload: EventPayload,
): Promise<Result<AdminEvent>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const query = id
    ? client.from("events").update(payload).eq("id", id)
    : client.from("events").insert(payload);
  const { data, error } = await query.select(eventColumns).maybeSingle();
  if (error) return { data: null, error: databaseError(error, "Could not save the event.") };
  if (!data) return { data: null, error: "This event was not saved. Reload and try again." };
  return { data: data as AdminEvent, error: null };
}

export type AnnouncementPayload = Pick<
  AdminAnnouncement,
  "title" | "body" | "published_at" | "status"
>;

export async function listAdminAnnouncements(): Promise<Result<AdminAnnouncement[]>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const { data, error } = await client
    .from("announcements")
    .select(announcementColumns)
    .order("created_at", { ascending: false });
  return error
    ? { data: null, error: databaseError(error, "Could not load announcements.") }
    : { data: (data ?? []) as AdminAnnouncement[], error: null };
}

export async function saveAdminAnnouncement(
  id: string | undefined,
  payload: AnnouncementPayload,
): Promise<Result<AdminAnnouncement>> {
  const client = createSupabaseBrowserClient();
  if (!client) return { data: null, error: "Supabase is not configured." };
  const query = id
    ? client.from("announcements").update(payload).eq("id", id)
    : client.from("announcements").insert(payload);
  const { data, error } = await query.select(announcementColumns).maybeSingle();
  if (error) return { data: null, error: databaseError(error, "Could not save the announcement.") };
  if (!data) return { data: null, error: "This announcement was not saved. Reload and try again." };
  return { data: data as AdminAnnouncement, error: null };
}
