import type { Metadata } from "next";
import { countries } from "@/data";
import { CountriesClient } from "./CountriesClient";
import { hasSupabaseSettings, type AdminCountry } from "@a1/database";

export const metadata: Metadata = { title: "Destination Countries" };

export default function CountriesPage() {
  const demoMode = !hasSupabaseSettings();
  const demoCountries: AdminCountry[] = demoMode ? countries.map((country) => ({
    id: country.id,
    slug: country.slug,
    name: country.name,
    short_name: country.shortName ?? null,
    flag: country.flag,
    region: country.region,
    summary: country.summary,
    popular_categories: country.popularCategories,
    image_path: country.image ?? null,
    featured: country.featured,
    active: country.active,
  })) : [];
  return <CountriesClient initialCountries={demoCountries} demoMode={demoMode} />;
}
