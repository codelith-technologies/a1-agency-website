"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getContactMessage, updateContactMessageRead, type ContactMessage } from "@a1/database";
import { ActionButton, FormSection } from "@/components/admin/ui";
import { EnquiryReadState, formatEnquiryDate, useEnquiryRead } from "./EnquiryShared";

function LoadedContactMessage({ initial }: { initial: ContactMessage }) {
  const [message, setMessage] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return <div className="space-y-6">
    <FormSection title="Contact message" columns={1}>
      <p><strong>From:</strong> {message.full_name}</p>
      <p><strong>Email:</strong> <a className="underline" href={`mailto:${message.email}`}>{message.email}</a></p>
      <p><strong>Phone:</strong> <a className="underline" href={`tel:${message.phone}`}>{message.phone}</a></p>
      <p><strong>Subject:</strong> {message.subject}</p>
      <p><strong>Received:</strong> {formatEnquiryDate(message.submitted_at)}</p>
      <p><strong>Status:</strong> {message.read ? "Read" : "Unread"}</p>
      <div><strong>Message</strong><p className="mt-2 whitespace-pre-wrap">{message.message}</p></div>
    </FormSection>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex gap-3">
      <ActionButton disabled={busy} onClick={async () => {
        setBusy(true);
        setError(null);
        try {
          const result = await updateContactMessageRead(message.id, !message.read);
          if (result.error || !result.data) { setError(result.error || "Read status was not saved."); return; }
          setMessage(result.data);
        } finally {
          setBusy(false);
        }
      }}>{busy ? "Saving…" : message.read ? "Mark as unread" : "Mark as read"}</ActionButton>
      <ActionButton href="/contact-messages" variant="secondary">Back to messages</ActionButton>
    </div>
  </div>;
}

export default function ContactMessageDetail() {
  const id = useSearchParams().get("id") || "";
  const load = useCallback(() => getContactMessage(id), [id]);
  const { result, retry } = useEnquiryRead(load);
  if (!result || result.error || !result.data) return <EnquiryReadState error={result?.error || (result ? "Contact message not found or access unavailable." : null)} retry={retry} />;
  return <LoadedContactMessage key={id} initial={result.data} />;
}
