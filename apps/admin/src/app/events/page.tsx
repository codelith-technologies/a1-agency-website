import type { Metadata } from "next";
import { hasSupabaseSettings } from "@a1/database";
import { EventsClient } from "./EventsClient";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  const demoMode = !hasSupabaseSettings();
  return <EventsClient initialEvents={[]} demoMode={demoMode} />;
}
