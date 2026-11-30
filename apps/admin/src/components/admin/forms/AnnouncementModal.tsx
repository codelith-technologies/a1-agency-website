"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { Field, Input, Textarea, Select, ActionButton } from "@/components/admin/ui";
import { announcementSchema, type AnnouncementFormValues } from "@/lib/schemas";

interface AnnouncementModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  announcement: AnnouncementFormValues | null;
  onSave: (announcement: AnnouncementFormValues) => Promise<string | null>;
}

const emptyAnnouncement: AnnouncementFormValues = {
  title: "",
  content: "",
  publishedAt: "",
  status: "draft",
};

export function AnnouncementModal({ open, onOpenChange, announcement, onSave }: AnnouncementModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementSchema),
    defaultValues: emptyAnnouncement,
  });

  useEffect(() => {
    if (open) {
      reset(announcement ?? emptyAnnouncement);
    }
  }, [announcement, open, reset]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setServerError(null);
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data: AnnouncementFormValues) => {
    setServerError(null);
    try {
      const error = await onSave({ ...data, id: announcement?.id });
      if (error) {
        setServerError(error);
        return;
      }
      handleOpenChange(false);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not save the announcement.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={announcement ? "Edit Announcement" : "Create Announcement"}
      description="Only approved announcement content is made public when its status is Published."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{serverError}</p>}

        <Field id="title" label="Title" required error={errors.title?.message}>
          <Input id="title" {...register("title")} />
        </Field>
        <Field id="content" label="Announcement" required error={errors.content?.message}>
          <Textarea id="content" rows={5} {...register("content")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="status" label="Status" required error={errors.status?.message}>
            <Select id="status" {...register("status")} options={[
              { value: "draft", label: "Draft" },
              { value: "published", label: "Published" },
              { value: "archived", label: "Archived" },
            ]} />
          </Field>
          <Field id="publishedAt" label="Publication Date (optional)" hint="If published without a date, it publishes immediately.">
            <Input id="publishedAt" type="date" {...register("publishedAt")} />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <ActionButton variant="secondary" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>Cancel</ActionButton>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700 disabled:opacity-50">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {announcement ? "Save Announcement" : "Create Announcement"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
