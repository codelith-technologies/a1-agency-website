import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import ContactMessageForm from "@/components/admin/enquiries/ContactMessageForm";

export const metadata: Metadata = { title: "New Contact Message" };

export default function NewContactMessagePage() {
  return <div className="space-y-6"><PageHeader title="New Internal Contact Message" /><ContactMessageForm /></div>;
}
