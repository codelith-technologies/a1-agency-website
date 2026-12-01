import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import EmployerRequestForm from "@/components/admin/enquiries/EmployerRequestForm";

export const metadata: Metadata = { title: "New Employer Request" };

export default function NewEmployerRequestPage() {
  return <div className="space-y-6"><PageHeader title="New Employer Request" /><EmployerRequestForm /></div>;
}
