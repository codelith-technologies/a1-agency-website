import { PageHeader } from "@/components/admin/ui";

export function TeamClient() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Members"
        description="Team profile management is not connected to Supabase."
      />
      <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        No team profiles are managed here. Confirm team details independently before publishing them on the public website.
      </p>

      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-card">
        <p className="text-sm font-medium text-slate-700">No verified team profiles are connected.</p>
        <p className="mt-1 text-xs text-slate-500">
          The public About page may contain separate content that should be reviewed before release.
        </p>
      </div>
    </div>
  );
}
