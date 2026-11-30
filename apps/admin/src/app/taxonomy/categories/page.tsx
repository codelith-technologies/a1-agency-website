import type { Metadata } from "next";
import { jobCategories } from "@/data";
import { CategoriesClient } from "./CategoriesClient";
import { hasSupabaseSettings, type AdminJobCategory } from "@a1/database";

export const metadata: Metadata = { title: "Job Categories" };

export default function CategoriesPage() {
  const demoMode = !hasSupabaseSettings();
  const demoCategories: AdminJobCategory[] = demoMode ? jobCategories.map((category) => ({
    id: category.id,
    slug: category.slug,
    name: category.name,
    icon: category.icon,
    description: category.description,
    agency_confirmed: category.agencyConfirmed,
    is_published: category.agencyConfirmed,
  })) : [];
  return <CategoriesClient initialCategories={demoCategories} demoMode={demoMode} />;
}
