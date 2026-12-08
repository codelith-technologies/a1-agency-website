import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, MapPin, Users, UserRound } from "lucide-react";
import type { Job } from "@/types";
import { formatJobAge, jobClosingState } from "@/lib/job-presentation";
import styles from "./Jobs.module.css";

/** Shared job card. Static country HTML shows a deadline until its clock hydrates. */
export default function DirectoryJobCard({ job, now, isDemo = true }: { job: Job; now?: Date; isDemo?: boolean }) {
  const { closed, closingSoon } = now ? jobClosingState(job.closingDate, now) : { closed: false, closingSoon: false };
  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(job.closingDate));
  return (
    <article className={styles.card} aria-labelledby={`directory-job-${job.id}`}>
      <div className={styles.cardVisual}>
        {job.image ? <Image src={job.image} alt={`Illustrative ${job.title.toLowerCase()} image; not the actual employer or worksite.`} fill sizes="(min-width: 1280px) 424px, (min-width: 1024px) 35vw, (min-width: 640px) 50vw, 100vw" /> : <div className={styles.fallback}><BriefcaseBusiness size={40} strokeWidth={1.2} aria-hidden="true" /><span>{job.categoryName}</span><small>Illustrative career field</small></div>}
        <div className={styles.badges}><span>{isDemo ? "Sample vacancy" : "Published vacancy"}</span>{job.featured && <span className={styles.featured}>Featured</span>}</div>
      </div>
      <div className={styles.cardBody}>
        <p className={styles.cardCategory}>{job.categoryName}</p>
        <h3 id={`directory-job-${job.id}`}><Link href={`/jobs/${job.slug}`}>{job.title}</Link></h3>
        <p className={styles.location}><MapPin size={15} aria-hidden="true" />{job.city ? `${job.city}, ` : ""}{job.countryName}</p>
        <dl className={styles.salary}><dt>{isDemo ? "Monthly salary · sample LKR terms" : "Monthly salary · LKR"}</dt><dd>{job.salaryDisplay}</dd></dl>
        <div className={styles.cardDetails}><p><Users size={16} aria-hidden="true" />{job.vacancies} vacancies</p><p><UserRound size={16} aria-hidden="true" />{formatJobAge(job)}</p><p className={styles.closing}><CalendarDays size={16} aria-hidden="true" /><span>{now ? closed ? "Closed" : "Closes" : "Deadline"} <time dateTime={job.closingDate}>{date}</time>{closingSoon && " · Closing soon"}</span></p></div>
        <Link href={`/jobs/${job.slug}`} className={styles.cardLink} aria-label={`View Job: ${job.title} in ${job.countryName}`}>View Job <ArrowUpRight size={19} aria-hidden="true" /></Link>
      </div>
    </article>
  );
}
