"use client";

import ContactForm from "@/components/forms/ContactForm";
import type { ContactMessageFormInput } from "@a1/database";
import { postPublicSubmission } from "../lib/client-submissions";

export default function RuntimeContactForm() {
  return (
    <ContactForm
      mode="live"
      submitEnquiry={async (data: ContactMessageFormInput, idempotencyKey?: string) => {
        if (!idempotencyKey) throw new Error("The submission could not be prepared. Please retry.");
        const result = await postPublicSubmission("/api/public/contact", data, idempotencyKey);
        return result.reference;
      }}
    />
  );
}
