import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Info, Mail, MapPin, Phone, UserRound } from "lucide-react";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import { siteConfig } from "@/config/site";
import { formatJobAge, formatJobSalary, jobClosingState } from "@/lib/job-presentation";
import { formatDate } from "@/lib/utils";
import { readPublishedJobBySlug } from "../../../../lib/public-jobs";
import { getPublicSubmissionState } from "../../../../lib/public-submissions";
import RuntimeApplicationForm from "../../../../components/RuntimeApplicationForm";
import styles from "@/components/jobs/JobDetail.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await readPublishedJobBySlug(slug);
  if (result.kind !== "found") return { robots: { index: false, follow: false } };
  return {
    title: { absolute: `Enquire about ${result.job.title} | ${siteConfig.name}` },
    description: `Send an initial enquiry for the published ${result.job.title} vacancy in ${result.job.countryName}.`,
    alternates: { canonical: `/jobs/${result.job.slug}/apply` },
    robots: { index: false, follow: false },
  };
}

export default async function RuntimeJobApplicationPage({ params }: Props) {
  const { slug } = await params;
  const result = await readPublishedJobBySlug(slug);
  if (result.kind === "not_found") notFound();
  if (result.kind === "error") return <p className="container-padded py-16" role="alert">{result.message}</p>;

  const { job } = result;
  const { closed } = jobClosingState(job.closingDate);
  const state = await getPublicSubmissionState("public_applications");
  const canSubmit = !closed && job.status === "active" && job.vacancies > 0 && state === "enabled";

  return (
    <div className={styles.page}>
      <header className={styles.hero}><div className="container-padded">
        <Breadcrumbs items={[{ label: "Jobs", href: "/jobs" }, { label: job.title, href: `/jobs/${job.slug}` }, { label: "Enquiry" }]} className={styles.breadcrumbs} />
        <div className={styles.heroCopy}><p className={styles.eyebrow}>Your next step</p><h1>{canSubmit ? "Enquire about this opportunity" : "Applications unavailable"}</h1><p className={styles.intro}>{canSubmit ? "Share your details for an initial enquiry. A-One staff will review it before any candidate registration or formal application." : closed ? "This vacancy is no longer accepting enquiries." : "Online applications are currently unavailable. Contact A-One for current recruitment information."}</p></div>
      </div></header>
      <div className={`container-padded ${styles.content}`}>
        <Link href={`/jobs/${job.slug}`} className={styles.backLink}><ArrowLeft size={17} aria-hidden="true" />Back to job details</Link>
        <section className={styles.selectedJob} aria-labelledby="selected-job-heading"><div><p className={styles.eyebrow}>Enquiry for · Published vacancy</p><h2 id="selected-job-heading">{job.title}</h2><p className={styles.location}><MapPin size={17} aria-hidden="true" />{job.city ? `${job.city}, ` : ""}{job.countryName}</p></div><div className={styles.selectedFacts}><p>{formatJobSalary(job)}</p><p><UserRound size={16} aria-hidden="true" />{formatJobAge(job)}</p><small>Ref: {job.reference} · {closed ? "Closed" : "Deadline"} {formatDate(job.closingDate)}</small></div></section>
        {canSubmit
          ? <div className={styles.formLayout}><RuntimeApplicationForm job={job} /><aside className={styles.formAside} aria-label="Application guidance"><div className={styles.guideCard}><p className={styles.eyebrow}>Before you begin</p><h2>Initial enquiry only.</h2><ul className={styles.guideList}><li>Staff will review the information before any candidate record is created.</li><li>Submitting an enquiry does not guarantee employment.</li><li>CV uploads are not available through this form.</li></ul><div className={styles.demoNotice}><Info size={18} aria-hidden="true" /><p>Do not send identity documents or CVs unless A-One provides an approved secure method.</p></div><h3>Need guidance?</h3><p className={styles.prose}>Contact A-One to discuss current opportunities.</p><a href={siteConfig.phoneHref} className={styles.contactLink}><Phone size={16} aria-hidden="true" />{siteConfig.phoneDisplay}</a><a href={`mailto:${siteConfig.email}`} className={styles.contactLink}><Mail size={16} aria-hidden="true" />{siteConfig.email}</a></div></aside></div>
          : <section className={styles.card} aria-labelledby="unavailable-heading"><p className={styles.eyebrow}>Vacancy status</p><h2 id="unavailable-heading">{closed ? "This vacancy has closed." : "Online enquiries are unavailable."}</h2><p className={styles.prose}>{state === "unavailable" ? "The submission service could not be verified. Please contact A-One directly." : "No application details were collected. Contact A-One for current recruitment information."}</p><div className={styles.unavailableActions}><Link href="/jobs" className={styles.primary}>Browse More Jobs <ArrowUpRight size={17} aria-hidden="true" /></Link><Link href="/contact" className={styles.textLink}>Contact A-One</Link></div></section>}
      </div>
    </div>
  );
}
