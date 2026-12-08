import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ClipboardList, Mail, Phone } from "lucide-react";
import { Breadcrumbs } from "@a1/ui";
import RuntimeEmployerRequestForm from "../../../components/RuntimeEmployerRequestForm";
import { getPublicSubmissionState } from "../../../lib/public-submissions";
import { siteConfig } from "@/config/site";
import styles from "@/app/employers/request-manpower/RequestManpower.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: { absolute: `Request Manpower | ${siteConfig.name}` },
  description: "Share workforce requirements with A-One for review and recruitment support.",
  alternates: { canonical: "/employers/request-manpower" },
  robots: { index: false, follow: false },
};

export default async function RuntimeRequestManpowerPage() {
  const submissionState = await getPublicSubmissionState("public_employer_requests");
  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="request-heading"><div className="container-padded">
        <Breadcrumbs items={[{ label: "For Employers", href: "/employers" }, { label: "Request Manpower" }]} className={styles.breadcrumbs} />
        <div className={styles.heroCopy}><p className={styles.eyebrow}>Manpower request</p><h1 id="request-heading">Tell us the workforce <span>your company needs.</span></h1><p>Share your requirements for A-One staff to review and discuss with your company.</p></div>
      </div></section>
      <section className={styles.requestSection} aria-labelledby="form-heading"><div className="container-padded">
        <div className={styles.intro}><div><p className={styles.eyebrow}>Start with your requirements</p><h2 id="form-heading">Your manpower enquiry.</h2></div><p>Share the company, role and employment information you know.</p></div>
        <div className={styles.requestGrid}>
          {submissionState === "enabled"
            ? <RuntimeEmployerRequestForm />
            : <p className={styles.railNote} role="status">{submissionState === "unavailable" ? "The online request service could not be verified. Please contact A-One directly." : "Online manpower requests are temporarily unavailable. Please contact A-One directly."}</p>}
          <aside className={styles.rail} aria-labelledby="guidance-heading"><div className={styles.guide}>
            <ClipboardList size={28} aria-hidden="true" /><p className={styles.railEyebrow}>Before you begin</p><h3 id="guidance-heading">A clear brief starts <br />a useful conversation.</h3><p>Have these details to hand as you complete your request.</p><ul><li>Your company and contact person</li><li>Roles, worker numbers and experience</li><li>Salary, benefits and working conditions</li><li>Preferred timing and additional needs</li></ul>
          </div><div className={styles.railHelp}><h3>Need help completing your request?</h3><p>Talk through your workforce requirements with our team.</p><Link href="/contact">Contact A-One <ArrowUpRight size={17} aria-hidden="true" /></Link></div></aside>
        </div>
      </div></section>
      <section className={styles.assistance} aria-labelledby="assistance-heading"><div className={`container-padded ${styles.assistanceGrid}`}>
        <div><p className={styles.eyebrow}>A conversation with A-One</p><h2 id="assistance-heading">Let’s talk about <br />your recruitment needs.</h2><p>Contact our team using the agency details below.</p><Link href="/contact" className={styles.contactLink}>Contact A-One <ArrowUpRight size={18} aria-hidden="true" /></Link></div>
        <div className={styles.contactDetails}><div><Phone size={20} aria-hidden="true" /><div><h3>Call our team</h3><a href={siteConfig.phoneHref}>{siteConfig.phoneDisplay}</a></div></div><div><Mail size={20} aria-hidden="true" /><div><h3>Email your enquiry</h3><a href={`mailto:${siteConfig.emailEmployers}`}>{siteConfig.emailEmployers}</a></div></div></div>
      </div></section>
    </div>
  );
}
