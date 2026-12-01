"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { applicationStatuses, getApplication, getStatusHistory, updateRecruitmentStatus, type Application, type ApplicationStatus } from "@a1/database";
import { ActionButton, FormSection, Select, Textarea } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";
import ApplicationForm from "./ApplicationForm";
import { ReadState, StatusBadge, statusLabel, useRecruitmentRead } from "./RecruitmentShared";
function StatusControls({ application, onSaved }: { application: Application; onSaved: (value: Application) => void }) {
  const [status, setStatus] = useState<ApplicationStatus>(application.status);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [page, setPage] = useState(0);
  const load = useCallback(() => getStatusHistory(application.id, page), [application.id, page]);
  const { result, retry } = useRecruitmentRead(load);
  useUnsavedChangesWarning(status !== application.status || !!note);
  return <FormSection title="Recruitment status and history" columns={1}>
    <StatusBadge status={application.status} />
    <Select aria-label="New recruitment status" value={status} onChange={e => setStatus(e.target.value as ApplicationStatus)} options={applicationStatuses.map(value => ({ value, label: statusLabel(value) }))} />
    <Textarea aria-label="Reason for status change (optional)" placeholder="Reason for status change (optional)" value={note} maxLength={4000} onChange={e => setNote(e.target.value)} />
    <ActionButton disabled={busy || status === application.status} onClick={async () => {
      if (lock.current || !window.confirm(`Change recruitment status from ${statusLabel(application.status)} to ${statusLabel(status)}? This will be recorded in history.`)) return;
      lock.current = true; setBusy(true); setError(null);
      try {
        const result = await updateRecruitmentStatus(application.id, application.updated_at, status, note);
        if (result.error || !result.data) { setError(result.error || "Status was not saved."); return; }
        setNote(""); onSaved({ ...application, ...result.data }); retry();
      } finally { lock.current = false; setBusy(false); }
    }}>{busy ? "Saving status…" : "Confirm status change"}</ActionButton>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!result || result.error ? <ReadState error={result?.error} retry={retry} /> : <><ul className="space-y-3">{result.data?.map(item => <li key={item.id} className="border-b border-slate-100 pb-3 text-sm"><strong>{item.from_status ? statusLabel(item.from_status) : "Created"} → {statusLabel(item.to_status)}</strong><p>{new Date(item.created_at).toLocaleString()} · Staff ID: {item.changed_by || "Former staff"}</p>{item.note && <p className="whitespace-pre-wrap">{item.note}</p>}</li>)}</ul>{!result.data?.length && <p>No history on this page.</p>}<div className="flex gap-3"><ActionButton disabled={!page} onClick={() => { setPage(p => p - 1); retry(); }}>Previous history</ActionButton><ActionButton disabled={(result.data?.length ?? 0) < 25} onClick={() => { setPage(p => p + 1); retry(); }}>More history</ActionButton></div></>}
  </FormSection>;
}
function LoadedApplication({ initial }: { initial: Application }) {
  const [application, setApplication] = useState(initial);
  return <div className="space-y-6"><FormSection title="Application details" columns={1}>
    <h1 className="text-xl font-bold text-navy-900">{application.candidate.full_name}</h1><p>{application.reference}</p>
    <p>{application.job.title} · {application.job.country?.name || "Destination unavailable"}</p>
    <p>Submitted: {new Date(application.submitted_at).toLocaleString()}</p><p>NIC: {application.candidate.nic}</p><p>Phone: {application.candidate.phone} · Email: {application.candidate.email || "Not provided"}</p>
    <p>Privacy consent recorded: {application.privacy_consent ? "Yes" : "No"}</p><Link className="underline" href={`/applicants/candidate?id=${application.applicant_id}`}>View and edit candidate</Link>
  </FormSection>
    <ApplicationForm candidateId={application.applicant_id} application={application} onSaved={setApplication} />
    <StatusControls application={application} onSaved={setApplication} />
    <ActionButton href="/applicants" variant="secondary">Back to applicants</ActionButton>
  </div>;
}
export default function ApplicationDetail() {
  const id = useSearchParams().get("id") || "";
  const load = useCallback(() => getApplication(id), [id]);
  const { result, retry } = useRecruitmentRead(load);
  if (!result || result.error || !result.data) return <ReadState error={result?.error || (result ? "Application not found or access unavailable." : null)} retry={retry} />;
  return <LoadedApplication key={id} initial={result.data} />;
}
