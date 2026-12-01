import type { Metadata } from "next";
import ContactMessagesList from "@/components/admin/enquiries/ContactMessagesList";

export const metadata: Metadata = { title: "Contact Messages" };

export default function ContactMessagesPage() {
  return <ContactMessagesList />;
}
