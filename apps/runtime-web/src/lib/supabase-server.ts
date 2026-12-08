import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type RuntimeFeature =
  | "job_publication"
  | "public_applications"
  | "public_employer_requests"
  | "public_contact_messages"
  | "public_cv_uploads";

let publicClient: SupabaseClient | null = null;
let serviceRoleClient: SupabaseClient | null = null;

export function createPublicReader(): SupabaseClient {
  const runtimeEnvironment = process.env;
  const url = runtimeEnvironment["NEXT_PUBLIC_SUPABASE_URL"]?.trim();
  const key = runtimeEnvironment["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]?.trim();
  if (!url || !key) throw new Error("Public Supabase configuration is unavailable.");
  if (!publicClient) {
    publicClient = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
  }
  return publicClient;
}

export function createSubmissionClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Submission services are not configured.");
  if (!serviceRoleClient) {
    serviceRoleClient = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
  }
  return serviceRoleClient;
}

export async function readRuntimeFeature(feature: RuntimeFeature): Promise<boolean> {
  const { data, error } = await createSubmissionClient()
    .from("runtime_feature_flags")
    .select("enabled")
    .eq("feature_key", feature)
    .maybeSingle();
  if (error || !data) throw new Error("Runtime feature controls are unavailable.");
  return data.enabled === true;
}
