import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import EmployerRequestDetail from "@/components/admin/enquiries/EmployerRequestDetail";

export const metadata: Metadata = { title: "Employer Request" };

export default function EmployerRequestDetailPage() {
  return <div className="space-y-6"><PageHeader title="Employer Request" /><Suspense fallback={<p role="status">Loading employer request…</p>}><EmployerRequestDetail /></Suspense></div>;
}
