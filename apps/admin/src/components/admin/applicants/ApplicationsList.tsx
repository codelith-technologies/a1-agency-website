"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { applicationStatuses, listApplications, listApplicants, type RecruitmentFilters } from "@a1/database";
import { PageHeader, ActionButton, Input, Select } from "@/components/admin/ui";
import { ReadState, StatusBadge, statusLabel, useRecruitmentRead } from "./RecruitmentShared";
export default function ApplicationsList({ candidate }: { candidate?: string }) {
  const [filters, setFilters] = useState<RecruitmentFilters>({ candidate, candidates: !candidate, page: 0 });
  const [draft, setDraft] = useState({ search: "", status: "", job: "", country: "" });
  const load = useCallback(() => filters.candidates ? listApplicants(filters) : listApplications(filters), [filters]);
  const { result, retry } = useRecruitmentRead(load);
  const apply = (next: RecruitmentFilters) => { setFilters(next); retry(); };
  const switchMode = (candidates: boolean) => {
    if (candidates === filters.candidates) return;
    setDraft(current => ({ search: current.search, status: "", job: "", country: "" }));
    apply({ candidate, candidates, search: draft.search, page: 0 });
  };
  return <div className="space-y-5">
    <PageHeader title={candidate ? "Linked applications" : "Candidates and applications"} action={!candidate && <ActionButton href="/applicants/new">Register candidate</ActionButton>} />
    {!candidate && <div className="flex gap-3"><ActionButton variant={!filters.candidates ? "primary" : "secondary"} onClick={() => switchMode(false)}>Applications</ActionButton><ActionButton variant={filters.candidates ? "primary" : "secondary"} onClick={() => switchMode(true)}>All candidates</ActionButton></div>}
    <form className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4" onSubmit={event => { event.preventDefault(); apply({ ...filters, ...draft, page: 0 }); }}>
      <Input aria-label="Search records" className="max-w-xs" placeholder="Name, reference or exact NIC" value={draft.search} onChange={e => setDraft({ ...draft, search: e.target.value })} />
      {!filters.candidates && <><Select aria-label="Application status" className="max-w-xs" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })} options={[{ value: "", label: "All statuses" }, ...applicationStatuses.map(value => ({ value, label: statusLabel(value) }))]} />
        <Input aria-label="Job vacancy" className="max-w-xs" placeholder="Filter vacancy title" value={draft.job} onChange={e => setDraft({ ...draft, job: e.target.value })} />
        <Input aria-label="Destination country" className="max-w-xs" placeholder="Filter destination country" value={draft.country} onChange={e => setDraft({ ...draft, country: e.target.value })} /></>}
      <ActionButton type="submit">Search</ActionButton><ActionButton variant="secondary" onClick={() => { setDraft({ search: "", status: "", job: "", country: "" }); apply({ candidate, candidates: filters.candidates, page: 0 }); }}>Clear filters</ActionButton>
    </form>
    {!result || result.error ? <ReadState error={result?.error} retry={retry} /> : <>
      <p role="status">{result.data?.count ?? 0} results</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500"><tr>
        {(filters.candidates ? ["Candidate", "Masked NIC", "Actions"] : ["Reference", "Candidate", "Masked NIC", "Vacancy", "Destination", "District", "Status", "Submitted", "Actions"]).map(label => <th key={label} className="p-3">{label}</th>)}
      </tr></thead><tbody>{result.data?.rows.map(row => <tr key={row.id} className="border-t border-slate-100">
        {!filters.candidates && <td className="p-3 break-all">{row.reference}</td>}<td className="p-3">{row.full_name}</td><td className="p-3">{row.masked_nic}</td>
        {!filters.candidates && <><td className="p-3">{row.title}</td><td className="p-3">{row.country || "—"}</td><td className="p-3">{row.district}</td><td className="p-3">{row.status && <StatusBadge status={row.status} />}</td><td className="p-3">{row.submitted_at && new Date(row.submitted_at).toLocaleDateString()}</td></>}
        <td className="p-3"><Link className="font-medium text-navy-700 underline" href={`/applicants/${filters.candidates ? "candidate" : "detail"}?id=${row.id}`}>View</Link></td>
      </tr>)}</tbody></table>{!result.data?.rows.length && <p className="p-8 text-center text-slate-500">No matching {filters.candidates ? "candidates" : "applications"}.</p>}</div>
      <div className="flex items-center gap-3"><ActionButton variant="secondary" disabled={!filters.page} onClick={() => apply({ ...filters, page: (filters.page ?? 0) - 1 })}>Previous</ActionButton><span>Page {(filters.page ?? 0) + 1}</span><ActionButton variant="secondary" disabled={((filters.page ?? 0) + 1) * 25 >= (result.data?.count ?? 0)} onClick={() => apply({ ...filters, page: (filters.page ?? 0) + 1 })}>Next</ActionButton></div>
    </>}
  </div>;
}
