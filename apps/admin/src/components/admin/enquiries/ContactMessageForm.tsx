"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { contactMessageFormSchema, createContactMessage, mapContactMessageForm, type ContactMessageFormInput } from "@a1/database";
import { ActionButton, Field, FormSection, Input, Textarea } from "@/components/admin/ui";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";

const emptyValues: ContactMessageFormInput = { fullName: "", phone: "", email: "", subject: "", message: "" };

export default function ContactMessageForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const { register, handleSubmit, formState: { isDirty, isSubmitting, errors: validationErrors } } = useForm<ContactMessageFormInput>({
    resolver: zodResolver(contactMessageFormSchema),
    defaultValues: emptyValues,
  });
  useUnsavedChangesWarning(isDirty);

  return <form className="space-y-5" noValidate onSubmit={event => { void handleSubmit(async values => {
    if (lock.current) return;
    setError(null);
    const payload = mapContactMessageForm(values);
    lock.current = true;
    try {
      const result = await createContactMessage(payload);
      if (result.error || !result.data) {
        setError(result.error || "Contact message was not saved.");
        return;
      }
      router.push(`/contact-messages/detail?id=${encodeURIComponent(result.data.id)}`);
    } finally {
      lock.current = false;
    }
  })(event); }}>
    <FormSection title="Record an internally received message" description="Only record contact details received through an approved internal channel.">
      <Field id="fullName" label="Full name" required error={validationErrors.fullName?.message}><Input id="fullName" autoComplete="name" {...register("fullName")} /></Field>
      <Field id="phone" label="Phone" required error={validationErrors.phone?.message}><Input id="phone" type="tel" autoComplete="tel" {...register("phone")} /></Field>
      <Field id="email" label="Email" required error={validationErrors.email?.message}><Input id="email" type="email" autoComplete="email" {...register("email")} /></Field>
      <Field id="subject" label="Subject" required error={validationErrors.subject?.message}><Input id="subject" {...register("subject")} /></Field>
      <Field id="message" label="Message" required error={validationErrors.message?.message} fullWidth><Textarea id="message" rows={6} {...register("message")} /></Field>
    </FormSection>
    <p className="text-sm text-slate-500">This creates an internal message record. The public contact form remains a non-persistent demonstration.</p>
    {Object.keys(validationErrors).length > 0 && <p role="alert" className="text-red-700">Review the highlighted fields before saving.</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex gap-3"><ActionButton type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Save message"}</ActionButton><ActionButton href="/contact-messages" variant="secondary">Back to messages</ActionButton></div>
  </form>;
}
