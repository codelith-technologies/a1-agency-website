"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { Field, Input, Textarea, ActionButton } from "@/components/admin/ui";
import { categorySchema, type CategoryFormValues } from "@/lib/schemas";

interface CategoryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryFormValues | null;
  onSave: (category: CategoryFormValues) => Promise<string | null>;
}

const emptyCategory: CategoryFormValues = {
  name: "",
  description: "",
  slug: "",
  icon: "Briefcase",
  agencyConfirmed: false,
  isPublished: false,
};

export function CategoryModal({ open, onOpenChange, category, onSave }: CategoryModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: emptyCategory,
  });

  useEffect(() => {
    if (open) {
      reset(category ?? emptyCategory);
    }
  }, [category, open, reset]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setServerError(null);
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data: CategoryFormValues) => {
    setServerError(null);
    try {
      const payload = {
        ...data,
        id: category?.id,
        slug: data.slug?.trim() || data.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        agencyConfirmed: category?.agencyConfirmed ?? false,
      };
      const error = await onSave(payload);
      if (error) {
        setServerError(error);
        return;
      }
      handleOpenChange(false);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not save the category.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={category ? `Edit Category: ${category.name}` : "Add Job Category"}
      description="Manage category details and publication. Existing jobs keep their category reference."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{serverError}</p>}

        <Field id="name" label="Category Name" required error={errors.name?.message}>
          <Input id="name" {...register("name")} />
        </Field>
        <Field id="description" label="Description" required error={errors.description?.message}>
          <Textarea id="description" rows={4} {...register("description")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="slug" label="Slug" hint="Stable URL identifier; avoid changing after publication." error={errors.slug?.message}>
            <Input id="slug" {...register("slug")} />
          </Field>
          <Field id="icon" label="Icon Key" hint="Lucide icon identifier." error={errors.icon?.message}>
            <Input id="icon" {...register("icon")} />
          </Field>
        </div>
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          {category?.agencyConfirmed
            ? "Agency-confirmed recruitment field. Confirmation cannot be changed here."
            : "Additional category. New categories are not marked as agency-confirmed."}
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input type="checkbox" className="size-4 rounded border-slate-300" {...register("isPublished")} />
          Published on the public website
        </label>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <ActionButton variant="secondary" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>Cancel</ActionButton>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700 disabled:opacity-50">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {category ? "Save Changes" : "Create Category"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
