import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import ContactMessageDetail from "@/components/admin/enquiries/ContactMessageDetail";

export const metadata: Metadata = { title: "Contact Message" };

export default function ContactMessageDetailPage() {
  return <div className="space-y-6"><PageHeader title="Contact Message" /><Suspense fallback={<p role="status">Loading contact message…</p>}><ContactMessageDetail /></Suspense></div>;
}
