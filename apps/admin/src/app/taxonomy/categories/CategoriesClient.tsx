"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageHeader, ActionButton, Badge } from "@/components/admin/ui";
import { CategoryModal } from "@/components/admin/forms/CategoryModal";
import type { AdminJobCategory } from "@a1/database";
import { deleteAdminJobCategory, listAdminJobCategories, saveAdminJobCategory } from "@a1/database";
import type { CategoryFormValues } from "@/lib/schemas";

interface CategoriesClientProps {
  initialCategories: AdminJobCategory[];
  demoMode: boolean;
}

function toFormValues(category: AdminJobCategory): CategoryFormValues {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    icon: category.icon,
    description: category.description,
    agencyConfirmed: category.agency_confirmed,
    isPublished: category.is_published,
  };
}

export function CategoriesClient({ initialCategories, demoMode }: CategoriesClientProps) {
  const [categories, setCategories] = useState(initialCategories);
  const [loading, setLoading] = useState(!demoMode);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryFormValues | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    listAdminJobCategories().then((result) => {
      if (!active) return;
      setLoading(false);
      if (result.error) {
        setError(result.error);
        setCategories([]);
      } else {
        setError(null);
        setCategories(result.data ?? []);
      }
    }).catch((loadError: unknown) => {
      if (!active) return;
      setLoading(false);
      setCategories([]);
      setError(loadError instanceof Error ? loadError.message : "Could not load job categories.");
    });
    return () => { active = false; };
  }, [demoMode]);

  const handleSave = async (values: CategoryFormValues) => {
    if (demoMode) return "Configure Supabase to save category changes.";
    const result = await saveAdminJobCategory(values.id, {
      slug: values.slug?.trim() || "",
      name: values.name.trim(),
      icon: values.icon?.trim() || "Briefcase",
      description: values.description.trim(),
      is_published: values.isPublished,
    });
    if (result.error || !result.data) return result.error ?? "Could not save the category.";
    setCategories((current) => {
      const exists = current.some((category) => category.id === result.data?.id);
      return exists
        ? current.map((category) => category.id === result.data?.id ? result.data! : category)
        : [...current, result.data!].sort((a, b) => a.name.localeCompare(b.name));
    });
    setError(null);
    setSuccessMessage("Category changes saved.");
    return null;
  };

  const handleDelete = async (category: AdminJobCategory) => {
    if (demoMode || category.agency_confirmed || deletingId) return;
    if (!window.confirm(`Delete the additional category "${category.name}"?`)) return;

    setSuccessMessage(null);
    setError(null);
    setDeletingId(category.id);
    try {
      const result = await deleteAdminJobCategory(category.id);
      if (result.error || !result.data) {
        setError(result.error ?? "Could not delete the category.");
        return;
      }
      setCategories((current) => current.filter((item) => item.id !== result.data?.id));
      setSuccessMessage("Category deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete the category.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleAdd = () => {
    setSuccessMessage(null);
    setEditingCategory(null);
    setModalOpen(true);
  };

  const handleEdit = (category: AdminJobCategory) => {
    setSuccessMessage(null);
    setEditingCategory(toFormValues(category));
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job Categories"
        description="Manage categories used by jobs. Agency-confirmed recruitment fields remain distinct from additional categories."
        action={<ActionButton onClick={handleAdd} disabled={demoMode}><Plus className="size-4" /> Add Category</ActionButton>}
      />
      {demoMode && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Development demo data — configure Supabase to load and save database records.</p>}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {successMessage && <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">{successMessage}</p>}

      {loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Loading categories…</p> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Name</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Slug</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Icon</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500">Description</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Agency Confirmed</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Status</th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-500">Actions</th>
              </tr></thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id} className="border-b border-slate-50">
                    <td className="px-4 py-3 font-medium text-navy-800">{category.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{category.slug}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{category.icon}</td>
                    <td className="max-w-xs truncate px-4 py-3 text-slate-600">{category.description}</td>
                    <td className="px-4 py-3 text-center"><Badge variant={category.agency_confirmed ? "green" : "slate"}>{category.agency_confirmed ? "Confirmed" : "Additional"}</Badge></td>
                    <td className="px-4 py-3 text-center"><Badge variant={category.is_published ? "green" : "slate"}>{category.is_published ? "Published" : "Unpublished"}</Badge></td>
                    <td className="px-4 py-3 text-center">
                      <div className="inline-flex items-center gap-3">
                        <button type="button" disabled={demoMode} onClick={() => handleEdit(category)} className="text-xs font-semibold text-navy-600 hover:underline disabled:opacity-40">Edit</button>
                        {!category.agency_confirmed && (
                          <button
                            type="button"
                            disabled={demoMode || deletingId !== null}
                            onClick={() => handleDelete(category)}
                            aria-label={`Delete ${category.name}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline disabled:opacity-40"
                          >
                            <Trash2 className="size-3" />
                            {deletingId === category.id ? "Deleting…" : "Delete"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {categories.length === 0 && <tr><td colSpan={7} className="py-12 text-center text-sm text-slate-500">No category records found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CategoryModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        category={editingCategory}
        onSave={handleSave}
      />
    </div>
  );
}
