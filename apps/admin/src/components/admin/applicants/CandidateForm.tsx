"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { candidateSchema, registerCandidate, updateCandidate, findCandidateByNic, type Candidate, type CandidateInput } from "@a1/database";
import { FormSection, Field, Input, ActionButton } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";
export default function CandidateForm({ candidate }: { candidate?: Candidate }) {
  const router = useRouter();
  const [saved, setSaved] = useState(candidate);
  const [existing, setExisting] = useState<Candidate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const lock = useRef(false);
  const { register, handleSubmit, reset, getValues, formState: { isDirty, isSubmitting } } = useForm<CandidateInput>({ defaultValues: candidate ? { ...candidate, email: candidate.email ?? "" } : { full_name: "", nic: "", phone: "", email: "" } });
  useUnsavedChangesWarning(isDirty);
  async function lookup() {
    if (lock.current) return;
    lock.current = true;
    try {
      const result = await findCandidateByNic(getValues("nic"));
      setExisting(result.data); setError(result.error || (!result.data ? "No matching candidate found. You may register a new candidate." : null));
    } finally { lock.current = false; }
  }
  return <form className="space-y-5" onSubmit={event => { void handleSubmit(async values => {
    if (lock.current) return;
    setError(null); setSuccess(false);
    const parsed = candidateSchema.safeParse(values);
    if (!parsed.success) { setError(parsed.error.issues.map(i => `${i.path.join(" ")}: ${i.message}`).join(" ")); return; }
    if (saved && !window.confirm("Save these identity/contact corrections to the existing candidate? Confirm the details have been verified with the candidate.")) return;
    lock.current = true;
    try {
      const result = saved ? await updateCandidate(saved.id, saved.updated_at, values) : await registerCandidate(values);
      if (result.error || !result.data) {
        setError(result.error || "Candidate was not saved.");
        if (result.code === "23505") { const found = await findCandidateByNic(values.nic); setExisting(found.data); }
        return;
      }
      setSaved(result.data); setExisting(null); reset({ ...result.data, email: result.data.email ?? "" }); setSuccess(true);
      if (!saved) router.push(`/applicants/candidate?id=${encodeURIComponent(result.data.id)}`);
    } finally { lock.current = false; }
  })(event); }}>
    <FormSection title={saved ? "Candidate identity and contact details" : "Register candidate"} description="Registration is independent of vacancies. Use fictional details in this development environment.">
      {([['full_name','Full name'],['nic','NIC'],['phone','Phone number'],['email','Email (optional)']] as const).map(([name,label]) => <Field key={name} id={name} label={label} required={name !== "email"}>
        <Input id={name} type={name === "email" ? "email" : name === "phone" ? "tel" : "text"} {...register(name)} />
      </Field>)}
    </FormSection>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {existing && <p role="status">This candidate already exists. <Link className="underline text-navy-700" href={`/applicants/candidate?id=${existing.id}`}>Inspect existing candidate and create another application</Link>. Existing details have not been changed.</p>}
    {success && saved && <p role="status" className="text-teal-700">Candidate saved. <Link className="underline" href={`/applicants/candidate?id=${saved.id}`}>View candidate and applications</Link></p>}
    <div className="flex gap-3"><ActionButton type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save candidate"}</ActionButton>
      {!saved && <ActionButton onClick={() => void lookup()} disabled={isSubmitting} variant="secondary">Find existing NIC</ActionButton>}
      <ActionButton href="/applicants" variant="secondary">Back to applicants</ActionButton></div>
  </form>;
}
