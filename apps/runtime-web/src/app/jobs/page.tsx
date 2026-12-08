import type { Metadata } from "next";
import JobsPageClient from "@/components/jobs/JobsPageClient";
import { siteConfig } from "@/config/site";
import { readPublishedJobsDirectory } from "../../lib/public-jobs";

export const runtime = "nodejs";

export const metadata: Metadata = {
  title: { absolute: `Overseas Jobs | ${siteConfig.name}` },
  description: "Explore currently published overseas job opportunities from A-One Foreign Employment Agency.",
  alternates: { canonical: "/jobs" },
  robots: { index: process.env.PUBLIC_JOB_INDEXING_APPROVED === "true", follow: true },
};

export default async function RuntimeJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(resolvedSearchParams)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
  }
  const result = await readPublishedJobsDirectory();
  return (
    <JobsPageClient
      jobs={result.jobs}
      countries={result.countries}
      jobCategories={result.jobCategories}
      mode="live"
      error={result.error}
      initialSearchParams={params.toString()}
    />
  );
}
