import type { Metadata } from "next";
import { Image as ImageIcon, Video, Upload } from "lucide-react";
import { PageHeader, ActionButton } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Media Gallery" };

export default function MediaPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Media Gallery"
        description="Demonstration only; media storage and management are not connected."
        action={
          <ActionButton href="/media/upload" variant="secondary">
            <Upload className="size-4" /> Upload status
          </ActionButton>
        }
      />
      <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Media counts, filters, and uploads are not backed by Supabase. No files have been uploaded or published through this module.
      </p>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: "Total Photos", value: "Not connected", icon: ImageIcon },
          { label: "Total Videos", value: "Not connected", icon: Video },
          { label: "Published", value: "Not connected", icon: null },
          { label: "Featured", value: "Not connected", icon: null },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-card text-center">
            <p className="text-2xl font-bold text-navy-900">{s.value}</p>
            <p className="mt-1 text-xs text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card">
        <select aria-label="Media type filter (not connected)" disabled className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none text-slate-700 disabled:opacity-60">
          <option value="">All Types</option>
          <option value="photo">Photo</option>
          <option value="video">Video</option>
        </select>
        <select aria-label="Media category filter (not connected)" disabled className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none text-slate-700 disabled:opacity-60">
          <option value="">All Categories</option>
          <option value="deployment">Deployment</option>
          <option value="event">Event</option>
          <option value="office">Office</option>
          <option value="interview">Interview</option>
          <option value="other">Other</option>
        </select>
        <select aria-label="Media status filter (not connected)" disabled className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none text-slate-700 disabled:opacity-60">
          <option value="">All Status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
      </div>

      {/* Empty state grid */}
      <div className="rounded-xl border-2 border-dashed border-slate-300 p-16 text-center">
        <Upload className="mx-auto mb-3 size-10 text-slate-300" />
        <p className="text-sm font-medium text-slate-500">No connected media records are available.</p>
        <p className="mt-1 text-xs text-slate-400">Uploads remain unavailable until Supabase Storage is integrated.</p>
      </div>
    </div>
  );
}
