"use client";
import { Users } from "lucide-react";
import { getRecruitmentStats } from "@a1/database";
import { StatCard } from "@/components/admin/ui";
import { ReadState, useRecruitmentRead } from "./RecruitmentShared";
export default function RecruitmentStats() {
  const { result, retry } = useRecruitmentRead(getRecruitmentStats);
  if (!result || result.error || !result.data) return <ReadState error={result?.error} retry={retry} />;
  return <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">{([
    ["candidates", "Registered candidates"], ["applications", "Total applications"], ["applied", "New applications"],
    ["shortlisted", "Shortlisted applications"], ["selected", "Selected applications"], ["departed", "Departed applications"],
  ] as const).map(([key,label]) => <StatCard key={key} label={label} value={result.data![key]} icon={Users} />)}</div>;
}
