"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { Field, Input, Textarea, Select, ActionButton } from "@/components/admin/ui";
import { eventSchema, type EventFormValues } from "@/lib/schemas";

interface EventModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: EventFormValues | null;
  onSave: (event: EventFormValues) => Promise<string | null>;
}

const emptyEvent: EventFormValues = {
  topic: "",
  description: "",
  imageUrl: "",
  date: "",
  location: "",
  status: "draft",
};

export function EventModal({ open, onOpenChange, event, onSave }: EventModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: emptyEvent,
  });

  useEffect(() => {
    if (open) {
      reset(event ?? emptyEvent);
    }
  }, [event, open, reset]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setServerError(null);
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data: EventFormValues) => {
    setServerError(null);
    try {
      const error = await onSave({ ...data, id: event?.id });
      if (error) {
        setServerError(error);
        return;
      }
      handleOpenChange(false);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not save the event.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={event ? "Edit Event" : "Create Event"}
      description="Use only confirmed event information and existing approved image references."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{serverError}</p>}

        <Field id="topic" label="Event Title" required error={errors.topic?.message}>
          <Input id="topic" {...register("topic")} />
        </Field>
        <Field id="description" label="Description" required error={errors.description?.message}>
          <Textarea id="description" rows={4} {...register("description")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="date" label="Event Date" required error={errors.date?.message}>
            <Input id="date" type="date" {...register("date")} />
          </Field>
          <Field id="location" label="Location">
            <Input id="location" {...register("location")} />
          </Field>
        </div>
        <Field id="imageUrl" label="Approved Image Reference" hint="Use an existing approved local or public image path; uploads are not supported here.">
          <Input id="imageUrl" {...register("imageUrl")} />
        </Field>
        <Field id="status" label="Status" required error={errors.status?.message}>
          <Select id="status" {...register("status")} options={[
            { value: "draft", label: "Draft" },
            { value: "published", label: "Published" },
            { value: "archived", label: "Archived" },
          ]} />
        </Field>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <ActionButton variant="secondary" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>Cancel</ActionButton>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700 disabled:opacity-50">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {event ? "Save Event" : "Create Event"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
