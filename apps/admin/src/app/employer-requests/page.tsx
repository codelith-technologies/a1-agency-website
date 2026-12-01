import type { Metadata } from "next";
import EmployerRequestsList from "@/components/admin/enquiries/EmployerRequestsList";

export const metadata: Metadata = { title: "Employer Requests" };

export default function EmployerRequestsPage() {
  return <EmployerRequestsList />;
}
