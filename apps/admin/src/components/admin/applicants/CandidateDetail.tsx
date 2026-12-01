"use client";
import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getCandidate } from "@a1/database";
import CandidateForm from "./CandidateForm";
import ApplicationForm from "./ApplicationForm";
import ApplicationsList from "./ApplicationsList";
import { ReadState, useRecruitmentRead } from "./RecruitmentShared";
export default function CandidateDetail() {
  const id = useSearchParams().get("id") || "";
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => getCandidate(id), [id]);
  const { result, retry } = useRecruitmentRead(load);
  if (!result || result.error || !result.data) return <ReadState error={result?.error || (result ? "Candidate not found or access unavailable." : null)} retry={retry} />;
  return <div key={id} className="space-y-8"><CandidateForm candidate={result.data} /><ApplicationsList key={revision} candidate={id} /><ApplicationForm candidateId={id} onSaved={() => setRevision(n => n + 1)} /></div>;
}
