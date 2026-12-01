import type { Metadata } from "next";
import ApplicationsList from "@/components/admin/applicants/ApplicationsList";
export const metadata: Metadata = { title: "Applicants" };
export default function ApplicantsPage() { return <ApplicationsList />; }
