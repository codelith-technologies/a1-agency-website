"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { listEmployerRequests, employerRequestStatuses, type EmployerRequestFilters } from "@a1/database";
import { ActionButton, Input, PageHeader, Select } from "@/components/admin/ui";
import { EmployerStatusBadge, EnquiryReadState, formatEnquiryDate, useEnquiryRead } from "./EnquiryShared";

export default function EmployerRequestsList() {
  const [filters, setFilters] = useState<EmployerRequestFilters>({ page: 0 });
  const [draft, setDraft] = useState<{ search: string; country: string; status: EmployerRequestFilters["status"] }>({ search: "", country: "", status: "" });
  const load = useCallback(() => listEmployerRequests(filters), [filters]);
  const { result, retry } = useEnquiryRead(load);
  const apply = (next: EmployerRequestFilters) => { setFilters(next); retry(); };

  return <div className="space-y-6">
    <PageHeader title="Employer / Agent Requests" description="Review and manage inbound manpower requests." action={<ActionButton href="/employer-requests/new">Add request</ActionButton>} />
    <form className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card" onSubmit={event => { event.preventDefault(); apply({ ...draft, page: 0 }); }}>
      <Input aria-label="Search employer requests" className="max-w-xs" placeholder="Search company or role…" value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} />
      <Input aria-label="Filter by country" className="max-w-xs" placeholder="Country" value={draft.country} onChange={event => setDraft({ ...draft, country: event.target.value })} />
      <Select aria-label="Filter by request status" className="max-w-xs" value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as EmployerRequestFilters["status"] })} options={[{ value: "", label: "All statuses" }, ...employerRequestStatuses.map(status => ({ value: status, label: status.replace("_", " ").replace(/\b\w/g, value => value.toUpperCase()) }))]} />
      <ActionButton type="submit">Search</ActionButton>
      <ActionButton variant="secondary" onClick={() => { setDraft({ search: "", country: "", status: "" }); apply({ page: 0 }); }}>Clear filters</ActionButton>
    </form>
    {!result || result.error || !result.data ? <EnquiryReadState error={result?.error || (result ? "The enquiry service returned no request data." : null)} retry={retry} /> : <>
      <p role="status">{result.data.count} requests</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500"><tr>
          {["Company", "Country", "Industry", "Role required", "Workers", "Status", "Submitted", "Actions"].map(label => <th key={label} className="p-3">{label}</th>)}
        </tr></thead><tbody>
          {result.data.rows.map(row => <tr key={row.id} className="border-t border-slate-100">
            <td className="p-3 font-medium">{row.company_name}</td><td className="p-3">{row.country}</td><td className="p-3">{row.industry}</td><td className="p-3">{row.job_title_required}</td><td className="p-3">{row.number_of_workers}</td>
            <td className="p-3"><EmployerStatusBadge status={row.status} /></td><td className="p-3">{formatEnquiryDate(row.submitted_at)}</td>
            <td className="p-3"><Link className="font-medium text-navy-700 underline" href={`/employer-requests/detail?id=${encodeURIComponent(row.id)}`}>View</Link></td>
          </tr>)}
        </tbody></table>
        {!result.data.rows.length && <p className="p-8 text-center text-slate-500">No matching employer requests.</p>}
      </div>
      <div className="flex items-center gap-3"><ActionButton variant="secondary" disabled={!filters.page} onClick={() => apply({ ...filters, page: (filters.page ?? 0) - 1 })}>Previous</ActionButton><span>Page {(filters.page ?? 0) + 1}</span><ActionButton variant="secondary" disabled={((filters.page ?? 0) + 1) * 25 >= result.data.count} onClick={() => apply({ ...filters, page: (filters.page ?? 0) + 1 })}>Next</ActionButton></div>
    </>}
  </div>;
}
