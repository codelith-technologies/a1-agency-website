"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { Field, Input, Textarea, ActionButton } from "@/components/admin/ui";
import { countrySchema, type CountryFormValues } from "@/lib/schemas";

interface CountryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  country: CountryFormValues;
  onSave: (country: CountryFormValues) => Promise<string | null>;
}

export function CountryModal({ open, onOpenChange, country, onSave }: CountryModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CountryFormValues>({
    resolver: zodResolver(countrySchema),
    defaultValues: country,
  });

  useEffect(() => {
    if (open) {
      reset(country);
    }
  }, [country, open, reset]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setServerError(null);
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data: CountryFormValues) => {
    setServerError(null);
    try {
      const error = await onSave(data);
      if (error) {
        setServerError(error);
        return;
      }
      handleOpenChange(false);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not update the country.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={`Edit Country: ${country.name}`}
      description="Update the confirmed destination’s recruitment information and public status."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{serverError}</p>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="name" label="Country Name" required error={errors.name?.message}>
            <Input id="name" {...register("name")} />
          </Field>
          <Field id="shortName" label="Short Name" error={errors.shortName?.message}>
            <Input id="shortName" {...register("shortName")} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="region" label="Region" required error={errors.region?.message}>
            <Input id="region" {...register("region")} />
          </Field>
          <Field id="flag" label="Flag / Country Code" required error={errors.flag?.message}>
            <Input id="flag" {...register("flag")} />
          </Field>
        </div>
        <Field id="summary" label="Public Summary" required error={errors.summary?.message}>
          <Textarea id="summary" rows={3} {...register("summary")} />
        </Field>
        <Field id="popularCategories" label="Supported Recruitment Fields" hint="Comma-separated existing field names. Do not add unconfirmed fields.">
          <Input id="popularCategories" {...register("popularCategories")} />
        </Field>
        <Field id="imageUrl" label="Approved Image Reference" hint="Use an existing approved local or public image path; uploads are not supported here.">
          <Input id="imageUrl" {...register("imageUrl")} />
        </Field>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" className="size-4 rounded border-slate-300" {...register("featured")} />
            Featured destination
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" className="size-4 rounded border-slate-300" {...register("active")} />
            Active for candidate applications and public display
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <ActionButton variant="secondary" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>Cancel</ActionButton>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700 disabled:opacity-50">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            Save Country
          </button>
        </div>
      </form>
    </Modal>
  );
}
