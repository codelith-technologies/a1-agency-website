"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { listContactMessages, type ContactMessageFilters } from "@a1/database";
import { ActionButton, Input, PageHeader, Select } from "@/components/admin/ui";
import { EnquiryReadState, formatEnquiryDate, useEnquiryRead } from "./EnquiryShared";

export default function ContactMessagesList() {
  const [filters, setFilters] = useState<ContactMessageFilters>({ page: 0 });
  const [draft, setDraft] = useState<{ search: string; read: ContactMessageFilters["read"] }>({ search: "", read: "" });
  const load = useCallback(() => listContactMessages(filters), [filters]);
  const { result, retry } = useEnquiryRead(load);
  const apply = (next: ContactMessageFilters) => { setFilters(next); retry(); };

  return <div className="space-y-6">
    <PageHeader title="Contact Messages" description="Review and manage messages recorded by staff." action={<ActionButton href="/contact-messages/new">Add internal message</ActionButton>} />
    <form className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card" onSubmit={event => { event.preventDefault(); apply({ ...draft, page: 0 }); }}>
      <Input aria-label="Search contact messages" className="max-w-xs" placeholder="Search name, email or subject…" value={draft.search} onChange={event => setDraft({ ...draft, search: event.target.value })} />
      <Select aria-label="Filter by read status" className="max-w-xs" value={draft.read} onChange={event => setDraft({ ...draft, read: event.target.value as ContactMessageFilters["read"] })} options={[{ value: "", label: "All messages" }, { value: "unread", label: "Unread" }, { value: "read", label: "Read" }]} />
      <ActionButton type="submit">Search</ActionButton>
      <ActionButton variant="secondary" onClick={() => { setDraft({ search: "", read: "" }); apply({ page: 0 }); }}>Clear filters</ActionButton>
    </form>
    {!result || result.error || !result.data ? <EnquiryReadState error={result?.error || (result ? "The enquiry service returned no message data." : null)} retry={retry} /> : <>
      <p role="status">{result.data.count} messages</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
        <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-slate-500"><tr>
          {["Status", "From", "Phone", "Subject", "Message preview", "Received", "Actions"].map(label => <th key={label} className="p-3">{label}</th>)}
        </tr></thead><tbody>
          {result.data.rows.map(row => <tr key={row.id} className="border-t border-slate-100">
            <td className="p-3">{row.read ? "Read" : <span className="font-semibold text-amber-700">Unread</span>}</td><td className="p-3">{row.full_name}</td><td className="p-3">{row.phone}</td><td className="p-3">{row.subject}</td><td className="max-w-xs truncate p-3">{row.message_preview}</td><td className="p-3">{formatEnquiryDate(row.submitted_at)}</td>
            <td className="p-3"><Link className="font-medium text-navy-700 underline" href={`/contact-messages/detail?id=${encodeURIComponent(row.id)}`}>View</Link></td>
          </tr>)}
        </tbody></table>
        {!result.data.rows.length && <p className="p-8 text-center text-slate-500">No matching contact messages.</p>}
      </div>
      <div className="flex items-center gap-3"><ActionButton variant="secondary" disabled={!filters.page} onClick={() => apply({ ...filters, page: (filters.page ?? 0) - 1 })}>Previous</ActionButton><span>Page {(filters.page ?? 0) + 1}</span><ActionButton variant="secondary" disabled={((filters.page ?? 0) + 1) * 25 >= result.data.count} onClick={() => apply({ ...filters, page: (filters.page ?? 0) + 1 })}>Next</ActionButton></div>
    </>}
  </div>;
}
