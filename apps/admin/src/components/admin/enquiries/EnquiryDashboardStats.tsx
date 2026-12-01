"use client";

import { Building2, MessageSquare } from "lucide-react";
import { getEnquiryStats } from "@a1/database";
import { StatCard } from "@/components/admin/ui";
import { EnquiryReadState, useEnquiryRead } from "./EnquiryShared";

export default function EnquiryDashboardStats() {
  const { result, retry } = useEnquiryRead(getEnquiryStats);
  if (!result || result.error || !result.data) return <EnquiryReadState error={result?.error || (result ? "The enquiry service returned no statistics." : null)} retry={retry} />;
  return <>
    <StatCard label="Employer Requests" value={result.data.employer_requests} icon={Building2} iconColor="text-amber-600" />
    <StatCard label="Unread Messages" value={result.data.unread_contact_messages} icon={MessageSquare} iconColor="text-rose-600" />
  </>;
}
