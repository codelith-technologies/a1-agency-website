import { Suspense } from "react";
import ApplicationDetail from "@/components/admin/applicants/ApplicationDetail";
export default function Page() { return <Suspense fallback={<p>Loading application…</p>}><ApplicationDetail /></Suspense>; }
