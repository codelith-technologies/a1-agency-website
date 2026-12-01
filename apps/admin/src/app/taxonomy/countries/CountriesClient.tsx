"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Pencil } from "lucide-react";
import { PageHeader, Badge } from "@/components/admin/ui";
import { CountryModal } from "@/components/admin/forms/CountryModal";
import type { AdminCountry } from "@a1/database";
import { listAdminCountries, updateAdminCountry } from "@a1/database";
import type { CountryFormValues } from "@/lib/schemas";

interface CountriesClientProps {
  initialCountries: AdminCountry[];
  demoMode: boolean;
}

function toFormValues(country: AdminCountry): CountryFormValues {
  return {
    id: country.id,
    name: country.name,
    shortName: country.short_name ?? "",
    region: country.region,
    flag: country.flag,
    summary: country.summary,
    popularCategories: country.popular_categories.join(", "),
    imageUrl: country.image_path ?? "",
    featured: country.featured,
    active: country.active,
  };
}

export function CountriesClient({ initialCountries, demoMode }: CountriesClientProps) {
  const [countries, setCountries] = useState(initialCountries);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [editingCountry, setEditingCountry] = useState<CountryFormValues | null>(null);

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    listAdminCountries().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.error) {
        setError(result.error);
        setCountries([]);
      } else {
        setError(null);
        setCountries(result.data ?? []);
      }
    }).catch((loadError: unknown) => {
      if (!active) return;
      setLoading(false);
      setCountries([]);
      setError(loadError instanceof Error ? loadError.message : "Could not load countries.");
    });
    return () => { active = false; };
  }, [demoMode]);

  const handleSave = async (values: CountryFormValues) => {
    if (demoMode) return "Configure Supabase to save country changes.";
    if (!values.id) return "Country record is missing its database ID.";
    const result = await updateAdminCountry(values.id, {
      name: values.name.trim(),
      short_name: values.shortName?.trim() || null,
      flag: values.flag.trim(),
      region: values.region.trim(),
      summary: values.summary.trim(),
      popular_categories: values.popularCategories.split(",").map((value) => value.trim()).filter(Boolean),
      image_path: values.imageUrl?.trim() || null,
      featured: values.featured,
      active: values.active,
    });
    if (result.error || !result.data) return result.error ?? "Could not update the country.";
    setCountries((current) => current.map((country) => country.id === result.data?.id ? result.data : country));
    setError(null);
    setSaved(true);
    return null;
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Destination Countries" description="Manage the 15 confirmed destination records and the recruitment fields supported for each destination." />
      {demoMode && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Development demo data — configure Supabase to load and save database records.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">Country changes saved.</p>}

      {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading countries…</p> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {countries.map((country) => (
            <article key={country.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-card">
              <div className="flex min-w-0 items-center gap-3">
                {country.image_path ? <Image src={country.image_path} alt="" width={48} height={40} unoptimized className="h-10 w-12 rounded border border-slate-100 object-cover" /> : <span className="text-2xl">{country.flag}</span>}
                <div className="min-w-0">
                  <p className="truncate font-medium text-navy-800">{country.name}</p>
                  <p className="text-xs text-slate-400">{country.region}</p>
                  <div className="mt-1 flex gap-1">
                    <Badge variant={country.active ? "green" : "slate"}>{country.active ? "Active" : "Inactive"}</Badge>
                    {country.featured && <Badge variant="blue">Featured</Badge>}
                  </div>
                </div>
              </div>
              <button type="button" disabled={demoMode} onClick={() => { setSaved(false); setEditingCountry(toFormValues(country)); }} className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-navy-600 hover:underline disabled:cursor-not-allowed disabled:opacity-40">
                <Pencil className="size-3" /> Edit
              </button>
            </article>
          ))}
          {countries.length === 0 && <p className="col-span-full py-12 text-center text-sm text-slate-500">No country records found.</p>}
        </div>
      )}

      {editingCountry && (
        <CountryModal
          open
          onOpenChange={(open) => { if (!open) setEditingCountry(null); }}
          country={editingCountry}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
