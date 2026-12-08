import type { Metadata } from "next";
import PublicApplicationIntakes from "@/components/admin/applicants/PublicApplicationIntakes";

export const metadata: Metadata = { title: "Public Application Enquiries" };

export default function PublicApplicationIntakesPage() {
  return <PublicApplicationIntakes />;
}
