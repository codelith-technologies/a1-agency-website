"use client";
import { useEffect, useState } from "react";
import { Badge, ActionButton } from "@/components/admin/ui";
import type { ApplicationStatus, RecruitmentResult } from "@a1/database";
export const statusLabel = (status: string) => status.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const variant = status === "REJECTED" ? "red" : ["SELECTED", "DEPARTED", "READY_FOR_DEPARTURE"].includes(status) ? "green" : status === "APPLIED" ? "blue" : status === "WITHDRAWN" || status === "REVIEWED" ? "slate" : "amber";
  return <Badge variant={variant}>{statusLabel(status)}</Badge>;
}
export function useRecruitmentRead<T>(load: () => Promise<RecruitmentResult<T>>) {
  const [read, setRead] = useState<{ load: typeof load; value: RecruitmentResult<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void load().then(value => { if (active) setRead({ load, value }); }).catch(() => {
      if (active) setRead({ load, value: { data: null, error: "Recruitment services are unavailable. Please retry." } });
    });
    return () => { active = false; };
  }, [load, attempt]);
  return { result: read?.load === load ? read.value : null, retry: () => { setRead(null); setAttempt(n => n + 1); } };
}
export function ReadState({ error, retry, loadingMessage = "Loading recruitment records…" }: { error?: string | null; retry: () => void; loadingMessage?: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-6" role={error ? "alert" : "status"}>
    {error || loadingMessage} {error && <ActionButton onClick={retry}>Retry</ActionButton>}
  </div>;
}
