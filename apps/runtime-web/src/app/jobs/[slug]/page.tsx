import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JobDetailView from "@/components/jobs/JobDetailView";
import { siteConfig } from "@/config/site";
import { jobClosingState } from "@/lib/job-presentation";
import { readPublishedJobBySlug, readPublishedJobsDirectory } from "../../../lib/public-jobs";
import { getPublicSubmissionState } from "../../../lib/public-submissions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await readPublishedJobBySlug(slug);
  if (result.kind !== "found") return { robots: { index: false, follow: false } };
  const { job } = result;
  const description = `${job.title} in ${job.countryName}. ${job.salaryDisplay}. View vacancy requirements, age criteria and closing date. Ref: ${job.reference}.`;
  return {
    title: { absolute: `${job.title} – ${job.countryName} | ${siteConfig.name}` },
    description,
    openGraph: {
      title: `${job.title} – ${job.countryName}`,
      description,
      url: `${siteConfig.url}/jobs/${job.slug}`,
    },
    alternates: { canonical: `/jobs/${job.slug}` },
    robots: { index: process.env.PUBLIC_JOB_INDEXING_APPROVED === "true", follow: true },
  };
}

export default async function RuntimeJobDetailPage({ params }: Props) {
  const { slug } = await params;
  const result = await readPublishedJobBySlug(slug);
  if (result.kind === "not_found") notFound();
  if (result.kind === "error") {
    return <p className="container-padded py-16" role="alert">{result.message}</p>;
  }

  const { job } = result;
  const directory = await readPublishedJobsDirectory();
  const relatedJobs = directory.jobs
    .filter((item) => item.id !== job.id && !jobClosingState(item.closingDate).closed)
    .sort((a, b) => {
      const rank = (item: typeof job) => item.categorySlug === job.categorySlug ? 0 : item.country === job.country ? 1 : 2;
      return rank(a) - rank(b);
    })
    .slice(0, 3);
  const applicationsEnabled = await getPublicSubmissionState("public_applications") === "enabled";

  return <JobDetailView job={job} relatedJobs={relatedJobs} mode="live" applicationsEnabled={applicationsEnabled} />;
}
