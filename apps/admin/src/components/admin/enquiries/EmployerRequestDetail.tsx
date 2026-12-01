"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getEmployerRequest, employerRequestStatuses, updateEmployerRequestStatus, type EmployerRequest, type EmployerRequestStatus } from "@a1/database";
import { ActionButton, FormSection, Select } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";
import { EnquiryReadState, EmployerStatusBadge, formatEnquiryDate, useEnquiryRead } from "./EnquiryShared";
import EmployerRequestForm from "./EmployerRequestForm";

function EmployerStatusControls({ request, onSaved }: { request: EmployerRequest; onSaved: (value: EmployerRequest) => void }) {
  const [statusChoice, setStatusChoice] = useState<EmployerRequestStatus | null>(null);
  const status = statusChoice ?? request.status;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useUnsavedChangesWarning(statusChoice !== null && status !== request.status);

  return <FormSection title="Request status" columns={1}>
    <div><p className="mb-2 text-sm text-slate-500">Current status</p><EmployerStatusBadge status={request.status} /></div>
    <Select aria-label="New employer request status" value={status} onChange={event => setStatusChoice(event.target.value as EmployerRequestStatus)} options={employerRequestStatuses.map(value => ({ value, label: value.replace("_", " ").replace(/\b\w/g, char => char.toUpperCase()) }))} />
    <ActionButton disabled={busy || status === request.status} onClick={async () => {
      if (!window.confirm(`Change request status to ${status.replace("_", " ")}? This change will be recorded in the audit log.`)) return;
      setBusy(true);
      setError(null);
      try {
        const result = await updateEmployerRequestStatus(request.id, request.updated_at, status);
        if (result.error || !result.data) { setError(result.error || "Status was not saved."); return; }
        setStatusChoice(null);
        onSaved(result.data);
      } finally {
        setBusy(false);
      }
    }}>{busy ? "Saving status…" : "Save status"}</ActionButton>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </FormSection>;
}

function LoadedEmployerRequest({ initial }: { initial: EmployerRequest }) {
  const [request, setRequest] = useState(initial);
  return <div className="space-y-6">
    <FormSection title="Submission details" columns={1}>
      <p>Submitted: {formatEnquiryDate(request.submitted_at)}</p>
      <p>Contact: {request.contact_person} · {request.position}</p>
      <p>Email: {request.email} · Phone: {request.phone}</p>
    </FormSection>
    <EmployerRequestForm request={request} onSaved={setRequest} />
    <EmployerStatusControls request={request} onSaved={setRequest} />
    <ActionButton href="/employer-requests" variant="secondary">Back to requests</ActionButton>
  </div>;
}

export default function EmployerRequestDetail() {
  const id = useSearchParams().get("id") || "";
  const load = useCallback(() => getEmployerRequest(id), [id]);
  const { result, retry } = useEnquiryRead(load);
  if (!result || result.error || !result.data) return <EnquiryReadState error={result?.error || (result ? "Employer request not found or access unavailable." : null)} retry={retry} />;
  return <LoadedEmployerRequest key={id} initial={result.data} />;
}
