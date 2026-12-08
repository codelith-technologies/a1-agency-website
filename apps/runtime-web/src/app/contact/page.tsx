import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Mail, MapPin, Phone } from "lucide-react";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import { siteConfig } from "@/config/site";
import RuntimeContactForm from "../../components/RuntimeContactForm";
import { getPublicSubmissionState } from "../../lib/public-submissions";
import styles from "@/app/contact/Contact.module.css";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: `Contact Us | ${siteConfig.shortName}`,
  description: "Contact A-One Foreign Employment Agency in Kandy for recruitment guidance and employer enquiries.",
  alternates: { canonical: "/contact" },
  robots: { index: false, follow: false },
};

export default async function RuntimeContactPage() {
  const submissionState = await getPublicSubmissionState("public_contact_messages");
  return (
    <div className={styles.page}>
      <header className={styles.hero}><div className="container-padded">
        <Breadcrumbs items={[{ label: "Contact Us" }]} className={styles.breadcrumbs} />
        <div className={styles.heroCopy}><p className={styles.eyebrow}>Contact A-One</p><h1>Your next step starts<br />with <span>a conversation.</span></h1><p>Connect with our recruitment team in Kandy about overseas opportunities or employer requirements.</p></div>
      </div></header>
      <section className={`container-padded ${styles.section}`} aria-labelledby="contact-heading">
        <div className={styles.intro}><div><p className={styles.eyebrow}>Let’s connect</p><h2 id="contact-heading">We’re here to help you<br />move forward.</h2></div><p>Use the contact details below, or send an enquiry if the online submission service is available.</p></div>
        <div className={styles.contactGrid}>
          <a className={styles.contactCard} href={siteConfig.phoneHref}><Phone size={23} aria-hidden="true" /><p>Speak with our team</p><h3>Give us a call</h3><span>{siteConfig.phoneDisplay} <ArrowUpRight size={18} aria-hidden="true" /></span></a>
          <a className={styles.contactCard} href={`mailto:${siteConfig.email}`}><Mail size={23} aria-hidden="true" /><p>General enquiries</p><h3>Write to A-One</h3><span>{siteConfig.email} <ArrowUpRight size={18} aria-hidden="true" /></span></a>
        </div>
        <div className={styles.enquiryGrid}>
          <div className={styles.formPanel}><p className={styles.eyebrow}>Your enquiry</p><h2>How can we help?</h2>
            {submissionState === "enabled"
              ? <RuntimeContactForm />
              : <p className={styles.formIntro} role="status">{submissionState === "unavailable" ? "The online enquiry service could not be verified. Please call or email A-One directly." : "Online enquiries are temporarily unavailable. Please call or email A-One directly."}</p>}
          </div>
          <aside className={styles.guide} aria-labelledby="guidance-heading"><p className={styles.eyebrow}>A little guidance</p><h2 id="guidance-heading">Find the right<br />starting point.</h2>
            <div><span>01 / For job seekers</span><h3>Explore your opportunities.</h3><p>Browse roles by destination and career field, then review the requirements for a position that interests you.</p><Link href="/jobs">Browse opportunities <ArrowUpRight size={17} aria-hidden="true" /></Link></div>
            <div><span>02 / For employers</span><h3>Build your team with A-One.</h3><p>Explore recruitment services and share your workforce requirements.</p><Link href="/employers/request-manpower">Request manpower <ArrowUpRight size={17} aria-hidden="true" /></Link></div>
          </aside>
        </div>
      </section>
      <section id="office" className={styles.office} aria-labelledby="office-heading"><div className={`container-padded ${styles.officeGrid}`}>
        <div><p className={styles.eyebrow}>Visit our office</p><h2 id="office-heading">A conversation.<br />A clearer direction.</h2><p className={styles.officeIntro}>Meet our team in Kandy. Call ahead to plan your visit.</p><div className={styles.address}><MapPin size={22} aria-hidden="true" /><address>{siteConfig.address.street}<br />{siteConfig.address.city}, {siteConfig.address.country}</address></div><a href={siteConfig.phoneHref} className={styles.primary}>Call A-One <ArrowUpRight size={18} aria-hidden="true" /></a></div>
      </div></section>
    </div>
  );
}
