"use client";

import { useCallback, useEffect, useState } from "react";
import {
  convertPublicApplicationIntake,
  getPublicApplicationIntake,
  listPublicApplicationIntakes,
  updatePublicApplicationIntakeStatus,
  type PublicApplicationIntakeDetail,
  type PublicApplicationIntakeFilters,
} from "@a1/database";
import { ActionButton, Badge, Input, PageHeader, Select } from "@/components/admin/ui";
import { ReadState, useRecruitmentRead } from "./RecruitmentShared";

const statusOptions = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending review" },
  { value: "reviewed", label: "Reviewed" },
  { value: "rejected", label: "Rejected" },
  { value: "converted", label: "Converted" },
];

function IntakeStatus({ status }: { status: string }) {
  const variant = status === "pending" ? "amber" : status === "reviewed" || status === "converted" ? "green" : "slate";
  return <Badge variant={variant}>{status === "pending" ? "Pending review" : status[0].toUpperCase() + status.slice(1)}</Badge>;
}

export default function PublicApplicationIntakes() {
  const [filters, setFilters] = useState<PublicApplicationIntakeFilters>({ page: 0 });
  const [draft, setDraft] = useState({ search: "", status: "" });
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<PublicApplicationIntakeDetail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => listPublicApplicationIntakes(filters), [filters]);
  const { result, retry } = useRecruitmentRead(load);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    void getPublicApplicationIntake(selectedId).then((response) => {
      if (!active) return;
      if (response.error) setDetailError(response.error);
      else if (!response.data) setDetailError("This enquiry is no longer available.");
      else setDetail(response.data);
    }).catch(() => {
      if (active) setDetailError("The enquiry could not be opened. Please retry.");
    });
    return () => { active = false; };
  }, [selectedId]);

  const applyFilters = (next: PublicApplicationIntakeFilters) => {
    setFilters(next);
    retry();
    closeDetails();
    setStatusError("");
    setNotice("");
  };

  const closeDetails = () => {
    setSelectedId("");
    setDetail(null);
    setDetailError("");
  };

  const openDetails = (id: string) => {
    setDetail(null);
    setDetailError("");
    setSelectedId(id);
  };

  const changeStatus = async (status: "reviewed" | "rejected") => {
    if (!detail || saving) return;
    if (status === "rejected" && !window.confirm("Mark this enquiry as rejected?")) return;
    setSaving(true);
    setStatusError("");
    const result = await updatePublicApplicationIntakeStatus(detail.id, detail.updated_at, status);
    setSaving(false);
    if (result.error) {
      setStatusError(result.error);
      return;
    }
    closeDetails();
    retry();
  };

  const convertIntake = async () => {
    if (!detail || saving) return;
    if (!window.confirm(
      "I confirm that I verified this applicant's identity and NIC against the submitted details. Create or reuse the candidate record without overwriting existing details, then create a formal application for this vacancy?",
    )) return;
    setSaving(true);
    setStatusError("");
    const result = await convertPublicApplicationIntake(detail.id, detail.updated_at, true);
    setSaving(false);
    if (result.error || !result.data) {
      setStatusError(result.error ?? "The enquiry could not be converted.");
      return;
    }
    closeDetails();
    setNotice(`Converted to application ${result.data.reference ?? "successfully"}.`);
    retry();
  };

  return <div className="space-y-5">
    <PageHeader
      title="Public Application Enquiries"
      description="Initial public enquiries require staff review; they are not candidate registrations or formal applications."
    />
    {notice && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
    <form className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4" onSubmit={(event) => {
      event.preventDefault();
      applyFilters({ search: draft.search.trim() || undefined, status: draft.status as PublicApplicationIntakeFilters["status"], page: 0 });
    }}>
      <Input aria-label="Search enquiries" className="max-w-xs" placeholder="Candidate name, exact NIC or job reference" value={draft.search} onChange={(event) => setDraft({ ...draft, search: event.target.value })} />
      <Select aria-label="Enquiry status" className="max-w-xs" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })} options={statusOptions} />
      <ActionButton type="submit">Search</ActionButton>
      <ActionButton variant="secondary" onClick={() => { setDraft({ search: "", status: "" }); applyFilters({ page: 0 }); }}>Clear filters</ActionButton>
    </form>

    {!result || result.error ? <ReadState error={result?.error} retry={retry} loadingMessage="Loading public application enquiries…" /> : <>
      <p role="status">{result.data?.count ?? 0} enquiries</p>
      {statusError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{statusError}</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500"><tr>
          {["Candidate", "Masked NIC", "Vacancy", "Reference", "Status", "Received", "Actions"].map((label) => <th key={label} className="p-3">{label}</th>)}
        </tr></thead><tbody>
          {result.data?.rows.map((row) => <tr key={row.id} className="border-t border-slate-100">
            <td className="p-3">{row.full_name}</td><td className="p-3">{row.masked_nic}</td><td className="p-3">{row.job_title}</td><td className="p-3">{row.job_reference}</td>
            <td className="p-3"><IntakeStatus status={row.status} /></td><td className="p-3">{new Date(row.submitted_at).toLocaleDateString()}</td>
            <td className="p-3"><ActionButton variant="secondary" onClick={() => openDetails(row.id)}>Review details</ActionButton></td>
          </tr>)}
        </tbody></table>
        {!result.data?.rows.length && <p className="p-8 text-center text-slate-500">No matching public application enquiries.</p>}
      </div>
      <div className="flex items-center gap-3"><ActionButton variant="secondary" disabled={!filters.page} onClick={() => applyFilters({ ...filters, page: (filters.page ?? 0) - 1 })}>Previous</ActionButton><span>Page {(filters.page ?? 0) + 1}</span><ActionButton variant="secondary" disabled={((filters.page ?? 0) + 1) * 25 >= (result.data?.count ?? 0)} onClick={() => applyFilters({ ...filters, page: (filters.page ?? 0) + 1 })}>Next</ActionButton></div>
    </>}

    {selectedId && <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-card" aria-labelledby="intake-detail-heading">
      <div className="flex items-start justify-between gap-4"><div><h2 id="intake-detail-heading" className="text-lg font-semibold text-navy-900">Enquiry details</h2><p className="mt-1 text-xs text-slate-500">Opening this record is recorded in the audit log.</p></div><ActionButton variant="secondary" onClick={closeDetails}>Close</ActionButton></div>
      {detailError ? <p role="alert" className="text-sm text-red-700">{detailError}</p> : !detail ? <p role="status">Loading protected enquiry details…</p> : <>
        <div className="flex flex-wrap items-center gap-3"><IntakeStatus status={detail.status} /><span className="text-sm text-slate-600">{detail.job.title} · {detail.job.reference}</span></div>
        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            ["Full name", detail.payload.fullName], ["NIC", detail.payload.nic], ["Date of birth", detail.payload.dateOfBirth],
            ["District", detail.payload.district], ["Address", detail.payload.address], ["Phone", detail.payload.phone],
            ["WhatsApp", detail.payload.whatsapp || "—"], ["Email", detail.payload.email || "—"],
            ["Current occupation", detail.payload.currentOccupation], ["Experience", detail.payload.yearsOfExperience],
            ["Highest qualification", detail.payload.highestQualification], ["Professional qualifications", detail.payload.professionalQualifications || "—"],
            ["Relevant skills", detail.payload.relevantSkills || "—"], ["Driving licence", detail.payload.hasDrivingLicence ? "Yes" : "No"],
            ["Overseas experience", detail.payload.overseasExperience || "—"], ["Privacy notice version", detail.privacy_notice_version],
          ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><dt className="text-xs font-medium text-slate-500">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">{value}</dd></div>)}
        </dl>
        <p className="text-xs text-slate-500">Consent recorded: {detail.privacy_consent ? "Yes" : "No"} · Received {new Date(detail.submitted_at).toLocaleString()}</p>
        {detail.status === "pending" && <div className="flex flex-wrap gap-3"><ActionButton disabled={saving} onClick={() => void changeStatus("reviewed")}>{saving ? "Saving…" : "Mark reviewed"}</ActionButton><ActionButton variant="secondary" disabled={saving} onClick={() => void changeStatus("rejected")}>Reject enquiry</ActionButton></div>}
        {detail.status === "reviewed" && <ActionButton disabled={saving} onClick={() => void convertIntake()}>{saving ? "Converting…" : "Create candidate & application"}</ActionButton>}
        {detail.status === "converted" && <p className="text-sm text-green-800">This enquiry has already been converted into recruitment records.</p>}
      </>}
    </section>}
  </div>;
}
