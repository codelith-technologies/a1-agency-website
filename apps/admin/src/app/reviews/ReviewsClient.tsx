import { CheckCircle2, XCircle, Star } from "lucide-react";
import { PageHeader, Badge } from "@/components/admin/ui";
import type { RecruitmentExperience } from "@/types";

interface ReviewsClientProps {
  initialReviews: RecruitmentExperience[];
}

export function ReviewsClient({ initialReviews }: ReviewsClientProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews & Testimonials"
        description="Illustrative preview only; review management is not connected to Supabase."
      />
      <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        These are development examples, not confirmed customer testimonials. They are read-only and are not published as verified reviews.
      </p>

      <div className="rounded-xl border border-slate-200 bg-white shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Type</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Name / Company</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Rating</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Role / Country</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Review Text</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Verified</th>
              </tr>
            </thead>
            <tbody>
              {initialReviews.map((r) => (
                <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50 transition">
                  <td className="px-4 py-3">
                    <Badge variant={r.type === "candidate" ? "blue" : "amber"}>
                      {r.type}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-medium text-navy-800">
                    {r.type === "candidate" ? r.name : r.company}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 text-amber-500">
                      {r.type === "candidate" && r.rating ? (
                        <>
                          <Star className="size-3.5 fill-amber-400 text-amber-400" />
                          <span className="text-xs font-semibold text-slate-700">{r.rating}.0</span>
                        </>
                      ) : <span className="text-xs text-slate-500">Not provided</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">
                    {r.type === "candidate"
                      ? `${r.role ?? "—"} · ${r.destination ?? ""}`
                      : `${r.contactRole ?? "—"} · ${r.country ?? "—"}`}
                  </td>
                  <td className="px-4 py-3 text-slate-600 max-w-xs truncate text-xs">
                    {r.review}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {r.verified ? (
                      <CheckCircle2 aria-label="Verified" className="mx-auto size-4 text-teal-500" />
                    ) : (
                      <XCircle aria-label="Not verified" className="mx-auto size-4 text-slate-300" />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
