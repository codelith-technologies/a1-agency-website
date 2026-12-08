import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JobDetailView from "@/components/jobs/JobDetailView";
import { jobs } from "@/data";
import { formatJobAge, formatJobSalary, jobClosingState } from "@/lib/job-presentation";
import { siteConfig } from "@/config/site";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return jobs.map((job) => ({ slug: job.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const job = jobs.find((item) => item.slug === slug);
  if (!job) return {};
  const description = `Sample ${job.title} vacancy in ${job.countryName}. ${formatJobSalary(job)}. ${formatJobAge(job)}. Review demonstration role details and requirements. Ref: ${job.reference}.`;
  return {
    title: { absolute: `${job.title} – ${job.countryName} | ${siteConfig.name}` },
    description,
    openGraph: { title: `${job.title} – ${job.countryName}`, description, url: `${siteConfig.url}/jobs/${job.slug}` },
    alternates: { canonical: `/jobs/${job.slug}` },
    robots: { index: false, follow: false },
  };
}

export default async function JobDetailPage({ params }: Props) {
  const { slug } = await params;
  const job = jobs.find((item) => item.slug === slug);
  if (!job) notFound();

  const now = new Date();
  const relatedJobs = jobs
    .filter((item) => item.id !== job.id && item.status === "active" && !jobClosingState(item.closingDate, now).closed)
    .sort((a, b) => {
      const rank = (item: typeof job) => item.categorySlug === job.categorySlug ? 0 : item.country === job.country ? 1 : 2;
      return rank(a) - rank(b);
    })
    .slice(0, 3);

  return <JobDetailView job={job} relatedJobs={relatedJobs} mode="demo" applicationsEnabled />;
}
