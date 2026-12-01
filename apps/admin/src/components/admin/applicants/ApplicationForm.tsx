"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { createApplication, updateApplication, createApplicationSchema, applicationFieldsSchema, getEligibleJobs, type Application, type ApplicationInput } from "@a1/database";
import { FormSection, Field, Input, Textarea, Select, ActionButton } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";
import { ReadState, useRecruitmentRead } from "./RecruitmentShared";

export const applicationTextFields = [
  ["date_of_birth", "Date of birth"], ["district", "District"], ["address", "Address"], ["whatsapp", "WhatsApp (optional)"],
  ["current_occupation", "Current occupation"], ["years_of_experience", "Years of experience"], ["highest_qualification", "Highest qualification"],
  ["professional_qualifications", "Professional qualifications (optional)"], ["relevant_skills", "Relevant skills (optional)"], ["overseas_experience", "Overseas experience (optional)"],
] as const;
export default function ApplicationForm({ candidateId, application, onSaved }: { candidateId: string; application?: Application; onSaved?: (value: Application) => void }) {
  const { result: jobs, retry } = useRecruitmentRead(getEligibleJobs);
  const [saved, setSaved] = useState(application);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const lock = useRef(false);
  const defaults = { applicant_id: candidateId, job_id: "", date_of_birth: "", district: "", address: "", whatsapp: "", current_occupation: "", years_of_experience: "", highest_qualification: "", professional_qualifications: "", relevant_skills: "", driving_licence: false, overseas_experience: "", privacy_consent: false, recruiter_notes: "" };
  const valuesFor = (value: Application) => Object.fromEntries(Object.entries({ ...defaults, ...value }).map(([key, value]) => [key, value ?? defaults[key as keyof typeof defaults]])) as ApplicationInput & { recruiter_notes: string };
  const { register, handleSubmit, reset, formState: { isDirty, isSubmitting } } = useForm<ApplicationInput & { recruiter_notes: string }>({ defaultValues: application ? valuesFor(application) : defaults });
  useUnsavedChangesWarning(isDirty);
  return <form className="space-y-5" onSubmit={event => { void handleSubmit(async values => {
    if (lock.current) return;
    setError(null); setSuccess(false);
    const parsed = (saved ? applicationFieldsSchema : createApplicationSchema).safeParse(values);
    if (!parsed.success) { setError(parsed.error.issues.map(i => `${i.path.join(" ")}: ${i.message}`).join(" ")); return; }
    lock.current = true;
    try {
      const result = saved ? await updateApplication(saved.id, application?.updated_at ?? saved.updated_at, values, values.recruiter_notes) : await createApplication(values);
      if (result.error || !result.data) { setError(result.error || "Application was not saved."); return; }
      setSaved(result.data); reset(valuesFor(result.data)); setSuccess(true); onSaved?.(result.data);
    } finally { lock.current = false; }
  })(event); }}>
    {!saved && <FormSection title="Create application" columns={1}>
      {!jobs || jobs.error ? <ReadState error={jobs?.error} retry={retry} /> : jobs.data?.length ? <Field id="job_id" label="Eligible vacancy" required><Select id="job_id" placeholder="Select a vacancy" options={jobs.data.map(j => ({ value: j.id, label: `${j.title} — ${j.country || "Destination unavailable"}` }))} {...register("job_id")} /></Field> : <p>No eligible published vacancies are available. Candidate registration is still saved independently. Applications cannot be created for draft, closed or expired vacancies.</p>}
    </FormSection>}
    <FormSection title="Application and professional information">
      {applicationTextFields.map(([name,label]) => <Field key={name} id={name} label={label} required={!label.includes("optional")}>
        {name === "date_of_birth" ? <Input id={name} type="date" {...register(name)} /> : <Textarea id={name} rows={2} {...register(name)} />}
      </Field>)}
      <label className="flex gap-2 text-sm"><input type="checkbox" {...register("driving_licence")} />Has a valid driving licence</label>
    </FormSection>
    {saved ? <FormSection title="Internal recruiter notes" columns={1}><Textarea aria-label="Recruiter notes" rows={5} maxLength={10000} {...register("recruiter_notes")} /></FormSection> : <FormSection title="Privacy consent" columns={1}><label className="flex gap-3 text-sm"><input type="checkbox" {...register("privacy_consent")} />I confirm that the candidate genuinely consented to this application and the use of their information for recruitment. This confirmation must be based on consent actually obtained.</label></FormSection>}
    <p className="text-sm text-slate-500">CV collection and downloads are unavailable pending server validation, malware screening and retention controls. {saved?.cv_storage_path ? "A document association exists; access is disabled." : "No CV collected."}</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {success && saved && <p role="status" className="text-teal-700">Application saved. <Link className="underline" href={`/applicants/detail?id=${saved.id}`}>View application</Link></p>}
    <ActionButton type="submit" disabled={isSubmitting || (!saved && !jobs?.data?.length)}>{isSubmitting ? "Saving…" : saved ? "Save application and notes" : "Create application"}</ActionButton>
  </form>;
}
