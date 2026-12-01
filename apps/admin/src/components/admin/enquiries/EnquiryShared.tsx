"use client";

import { Badge } from "@/components/admin/ui";
import { ReadState, useRecruitmentRead } from "@/components/admin/applicants/RecruitmentShared";
import type { EmployerRequestStatus } from "@a1/database";

export const useEnquiryRead = useRecruitmentRead;
export function EnquiryReadState({ error, retry }: { error?: string | null; retry: () => void }) {
  return <ReadState error={error} retry={retry} loadingMessage="Loading enquiry records…" />;
}

export function EmployerStatusBadge({ status }: { status: EmployerRequestStatus }) {
  const variant = status === "closed" ? "slate" : status === "in_progress" ? "green" : status === "reviewed" ? "blue" : "amber";
  return <Badge variant={variant}>{status.replace("_", " ").replace(/\b\w/g, value => value.toUpperCase())}</Badge>;
}

export function formatEnquiryDate(value: string) {
  return new Date(value).toLocaleString();
}
