"use client";

import { useEffect, useState } from "react";
import { hasSupabaseSettings, readSupabasePublishedEvents } from "@a1/database";
import type { RecruitmentEvent } from "@/types/events";
import EventsGallery from "./EventsGallery";

export default function LiveEventsGallery({
  fallbackEvents,
}: {
  fallbackEvents: readonly RecruitmentEvent[];
}) {
  const configured = hasSupabaseSettings();
  const [events, setEvents] = useState<readonly RecruitmentEvent[]>(configured ? [] : fallbackEvents);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(configured);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    readSupabasePublishedEvents().then((result) => {
      if (!active) return;
      setLoading(false);
      if (!result.configured) {
        setEvents(fallbackEvents);
        setError(null);
      } else if (result.error) {
        setEvents([]);
        setError(result.error);
      } else {
        setEvents((result.data ?? []).map((row) => ({
          id: String(row.id),
          slug: String(row.id),
          title: String(row.title),
          summary: String(row.description),
          category: "Agency event",
          ...(row.image_path ? {
            coverImage: {
              src: String(row.image_path),
              alt: "",
            },
          } : {}),
          status: "published",
          isFeatured: false,
          isDemo: false,
          date: String(row.event_date),
          ...(row.location ? { location: String(row.location) } : {}),
        })));
        setError(null);
      }
    }).catch((readError: unknown) => {
      if (!active) return;
      setLoading(false);
      setEvents([]);
      setError(readError instanceof Error ? readError.message : "Could not load published events.");
    });
    return () => { active = false; };
  }, [fallbackEvents, retry]);

  return (
    <>
      {error && <p role="alert" className="container-padded py-4 text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Retry</button></p>}
      {loading ? <p role="status" className="container-padded py-8 text-sm text-slate-500">Loading published events…</p> : <EventsGallery events={events} />}
    </>
  );
}
