import { Suspense } from "react";
import CandidateDetail from "@/components/admin/applicants/CandidateDetail";
export default function Page() { return <Suspense fallback={<p>Loading candidate…</p>}><CandidateDetail /></Suspense>; }
