"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { PageHeader, ActionButton, Badge } from "@/components/admin/ui";
import { AnnouncementModal } from "@/components/admin/forms/AnnouncementModal";
import type { AdminAnnouncement } from "@a1/database";
import { listAdminAnnouncements, saveAdminAnnouncement } from "@a1/database";
import type { AnnouncementFormValues } from "@/lib/schemas";

interface AnnouncementsClientProps {
  initialAnnouncements: AdminAnnouncement[];
  demoMode: boolean;
}

function toFormValues(announcement: AdminAnnouncement): AnnouncementFormValues {
  return {
    id: announcement.id,
    title: announcement.title,
    content: announcement.body,
    publishedAt: announcement.published_at?.slice(0, 10) ?? "",
    status: announcement.status,
  };
}

export function AnnouncementsClient({ initialAnnouncements, demoMode }: AnnouncementsClientProps) {
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<AnnouncementFormValues | null>(null);

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    listAdminAnnouncements().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.error) {
        setError(result.error);
        setAnnouncements([]);
      } else {
        setError(null);
        setAnnouncements(result.data ?? []);
      }
    }).catch((loadError: unknown) => {
      if (!active) return;
      setLoading(false);
      setAnnouncements([]);
      setError(loadError instanceof Error ? loadError.message : "Could not load announcements.");
    });
    return () => { active = false; };
  }, [demoMode]);

  const handleSave = async (values: AnnouncementFormValues) => {
    if (demoMode) return "Configure Supabase to save announcement changes.";
    const publishedAt = values.status === "published"
      ? values.publishedAt ? new Date(`${values.publishedAt}T00:00:00.000Z`).toISOString() : new Date().toISOString()
      : null;
    const result = await saveAdminAnnouncement(values.id, {
      title: values.title.trim(),
      body: values.content.trim(),
      published_at: publishedAt,
      status: values.status,
    });
    if (result.error || !result.data) return result.error ?? "Could not save the announcement.";
    setAnnouncements((current) => {
      const exists = current.some((item) => item.id === result.data?.id);
      return exists
        ? current.map((item) => item.id === result.data?.id ? result.data! : item)
        : [result.data!, ...current];
    });
    setError(null);
    setSaved(true);
    return null;
  };

  const openNewAnnouncement = () => {
    setSaved(false);
    setEditingAnnouncement(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Manage announcements using the current database fields: title, body, publication date, and status."
        action={<ActionButton onClick={openNewAnnouncement} disabled={demoMode}><Plus className="size-4" /> New Announcement</ActionButton>}
      />
      {demoMode && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Supabase is not configured. No sample announcements are shown or saved.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">Announcement changes saved.</p>}

      {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading announcements…</p> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Title</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Message</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Publication Date</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Status</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Actions</th>
              </tr></thead>
              <tbody>
                {announcements.map((announcement) => (
                  <tr key={announcement.id} className="border-b border-slate-50">
                    <td className="px-4 py-3 font-medium text-navy-800">{announcement.title}</td>
                    <td className="max-w-md truncate px-4 py-3 text-xs text-slate-500">{announcement.body}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{announcement.published_at?.slice(0, 10) ?? "Not scheduled"}</td>
                    <td className="px-4 py-3 text-center"><Badge variant={announcement.status === "published" ? "green" : "slate"}>{announcement.status}</Badge></td>
                    <td className="px-4 py-3 text-center"><button type="button" disabled={demoMode} onClick={() => { setSaved(false); setEditingAnnouncement(toFormValues(announcement)); setModalOpen(true); }} className="text-xs font-semibold text-navy-600 hover:underline disabled:opacity-40">Edit</button></td>
                  </tr>
                ))}
                {announcements.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-sm text-slate-500">No announcement records found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AnnouncementModal open={modalOpen} onOpenChange={setModalOpen} announcement={editingAnnouncement} onSave={handleSave} />
    </div>
  );
}
