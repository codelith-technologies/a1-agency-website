"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Plus, Calendar, MapPin, Image as ImageIcon } from "lucide-react";
import { PageHeader, ActionButton, Badge } from "@/components/admin/ui";
import { EventModal } from "@/components/admin/forms/EventModal";
import type { AdminEvent } from "@a1/database";
import { listAdminEvents, saveAdminEvent } from "@a1/database";
import type { EventFormValues } from "@/lib/schemas";

interface EventsClientProps {
  initialEvents: AdminEvent[];
  demoMode: boolean;
}

function toFormValues(event: AdminEvent): EventFormValues {
  return {
    id: event.id,
    topic: event.title,
    description: event.description,
    imageUrl: event.image_path ?? "",
    date: event.event_date.slice(0, 10),
    location: event.location ?? "",
    status: event.status,
  };
}

export function EventsClient({ initialEvents, demoMode }: EventsClientProps) {
  const [events, setEvents] = useState(initialEvents);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventFormValues | null>(null);

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    listAdminEvents().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.error) {
        setError(result.error);
        setEvents([]);
      } else {
        setError(null);
        setEvents(result.data ?? []);
      }
    }).catch((loadError: unknown) => {
      if (!active) return;
      setLoading(false);
      setEvents([]);
      setError(loadError instanceof Error ? loadError.message : "Could not load events.");
    });
    return () => { active = false; };
  }, [demoMode]);

  const handleSave = async (values: EventFormValues) => {
    if (demoMode) return "Configure Supabase to save event changes.";
    const result = await saveAdminEvent(values.id, {
      title: values.topic.trim(),
      description: values.description.trim(),
      event_date: values.date,
      location: values.location?.trim() || null,
      image_path: values.imageUrl?.trim() || null,
      status: values.status,
    });
    if (result.error || !result.data) return result.error ?? "Could not save the event.";
    setEvents((current) => {
      const exists = current.some((event) => event.id === result.data?.id);
      return exists
        ? current.map((event) => event.id === result.data?.id ? result.data! : event)
        : [result.data!, ...current];
    });
    setError(null);
    setSaved(true);
    return null;
  };

  const openNewEvent = () => {
    setSaved(false);
    setEditingEvent(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Events Management"
        description="Manage confirmed agency events. Draft, publish, and archive existing-schema records."
        action={<ActionButton onClick={openNewEvent} disabled={demoMode}><Plus className="size-4" /> New Event</ActionButton>}
      />
      {demoMode && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Supabase is not configured. No sample events are shown or saved.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">Event changes saved.</p>}

      {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading events…</p> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <article key={event.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
              {event.image_path ? <Image src={event.image_path} alt="" width={640} height={360} unoptimized className="aspect-video w-full bg-slate-100 object-cover" /> : <div className="flex aspect-video w-full items-center justify-center bg-slate-100 text-slate-400"><ImageIcon className="size-8" /></div>}
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="line-clamp-2 font-semibold text-navy-900">{event.title}</h2>
                  <Badge variant={event.status === "published" ? "green" : "slate"}>{event.status}</Badge>
                </div>
                <p className="mt-2 line-clamp-3 text-xs text-slate-500">{event.description}</p>
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1"><Calendar className="size-3.5 text-navy-600" />{event.event_date}</span>
                  {event.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5 text-navy-600" />{event.location}</span>}
                </div>
                <button type="button" disabled={demoMode} onClick={() => { setSaved(false); setEditingEvent(toFormValues(event)); setModalOpen(true); }} className="mt-3 self-start text-xs font-semibold text-navy-600 hover:underline disabled:opacity-40">Edit</button>
              </div>
            </article>
          ))}
          {events.length === 0 && <div className="col-span-full rounded-xl border-2 border-dashed border-slate-300 p-12 text-center text-sm text-slate-500">No event records found.</div>}
        </div>
      )}

      <EventModal open={modalOpen} onOpenChange={setModalOpen} event={editingEvent} onSave={handleSave} />
    </div>
  );
}
