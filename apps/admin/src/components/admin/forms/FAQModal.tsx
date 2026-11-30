"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { Field, Input, Textarea, Select, ActionButton } from "@/components/admin/ui";
import { faqSchema, type FAQFormValues } from "@/lib/schemas";

interface FAQModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  faq: FAQFormValues | null;
  onSave: (faq: FAQFormValues) => Promise<string | null>;
}

const emptyFAQ: FAQFormValues = {
  question: "",
  answer: "",
  category: "",
  order: 0,
  status: "draft",
};

export function FAQModal({ open, onOpenChange, faq, onSave }: FAQModalProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FAQFormValues>({
    resolver: zodResolver(faqSchema),
    defaultValues: emptyFAQ,
  });

  useEffect(() => {
    if (open) {
      reset(faq ?? emptyFAQ);
    }
  }, [faq, open, reset]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setServerError(null);
    onOpenChange(nextOpen);
  };

  const onSubmit = async (data: FAQFormValues) => {
    setServerError(null);
    try {
      const error = await onSave({ ...data, id: faq?.id });
      if (error) {
        setServerError(error);
        return;
      }
      handleOpenChange(false);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not save the FAQ.");
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={faq ? "Edit Frequently Asked Question" : "Add FAQ"}
      description="Only publish answers that have been checked and approved for public use."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{serverError}</p>}

        <Field id="category" label="Category" required error={errors.category?.message}>
          <Input id="category" {...register("category")} />
        </Field>
        <Field id="question" label="Question" required error={errors.question?.message}>
          <Input id="question" {...register("question")} />
        </Field>
        <Field id="answer" label="Answer" required error={errors.answer?.message}>
          <Textarea id="answer" rows={5} {...register("answer")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="order" label="Display Order" required error={errors.order?.message}>
            <Input id="order" type="number" min="0" {...register("order", { valueAsNumber: true })} />
          </Field>
          <Field id="status" label="Status" required error={errors.status?.message}>
            <Select id="status" {...register("status")} options={[
              { value: "draft", label: "Draft" },
              { value: "published", label: "Published" },
              { value: "archived", label: "Archived" },
            ]} />
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <ActionButton variant="secondary" onClick={() => handleOpenChange(false)} disabled={isSubmitting}>Cancel</ActionButton>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700 disabled:opacity-50">
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {faq ? "Save FAQ" : "Create FAQ"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
