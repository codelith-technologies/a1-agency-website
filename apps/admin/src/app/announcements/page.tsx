import type { Metadata } from "next";
import { hasSupabaseSettings } from "@a1/database";
import { AnnouncementsClient } from "./AnnouncementsClient";

export const metadata: Metadata = { title: "Announcements" };

export default function AnnouncementsPage() {
  const demoMode = !hasSupabaseSettings();
  return <AnnouncementsClient initialAnnouncements={[]} demoMode={demoMode} />;
}
