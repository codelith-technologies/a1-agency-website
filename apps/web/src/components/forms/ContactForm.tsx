"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { contactMessageFormSchema, type ContactMessageFormInput } from "@a1/database";
import { CheckCircle, Loader2 } from "lucide-react";
import styles from "./ContactForm.module.css";

type FormData = ContactMessageFormInput;

export default function ContactForm({ mode = "demo", submitEnquiry }: {
  mode?: "demo" | "live";
  submitEnquiry?: (data: FormData, idempotencyKey?: string) => Promise<string | void>;
}) {
  const isDemo = mode === "demo";
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submissionReference, setSubmissionReference] = useState("");
  const [idempotency, setIdempotency] = useState<{ payload: string; key: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(contactMessageFormSchema),
  });

  const onSubmit = async (data: FormData) => {
    setSubmitError("");
    try {
      if (isDemo) await new Promise((r) => setTimeout(r, 1200));
      else if (submitEnquiry) {
        const payload = JSON.stringify(data);
        const request = idempotency?.payload === payload ? idempotency : { payload, key: crypto.randomUUID() };
        setIdempotency(request);
        const reference = await submitEnquiry(data, request.key);
        if (reference) setSubmissionReference(reference);
      }
      else throw new Error("Online contact submissions are unavailable. Contact A-One directly.");
      setIdempotency(null);
      setSubmitted(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "The enquiry could not be submitted. Please try again later.");
    }
  };

  if (submitted) {
    return (
      <div className={styles.success} role="status">
        <div className="w-14 h-14 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle size={28} className="text-teal-600" />
        </div>
        <h3 className="text-xl font-bold text-[#0f1f3d] mb-2">{isDemo ? "Demo Form Validated" : "Enquiry received"}</h3>
        <p className="text-sm text-slate-600 mb-6">
          {isDemo ? "Your message passed validation. This frontend demo did not transmit or store the data." : "Your enquiry was received by A-One for review. We will follow up using the contact details you provided."}
        </p>
        {!isDemo && submissionReference && <p className="text-sm text-slate-600 mb-6">Enquiry reference: <strong>{submissionReference}</strong></p>}
        {isDemo && <button onClick={() => setSubmitted(false)} className={styles.submit}>Try Another Enquiry</button>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className={`${styles.form} space-y-4`} aria-label="Contact enquiry" aria-busy={isSubmitting}>
      {isDemo && <div className={styles.note}>
        <p><strong>Try the enquiry experience.</strong> Use test details. This demo checks your entries in your browser; nothing is sent or saved.</p>
      </div>}
      <div>
        <label htmlFor="fullName" className="form-label">
          Full Name <span className="text-red-500">*</span>
        </label>
        <input id="fullName" aria-required="true" aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? "fullName-error" : undefined} autoComplete="name" {...register("fullName")} className="form-input" placeholder="Your name" />
        {errors.fullName && <p id="fullName-error" className="form-error" role="alert">{errors.fullName.message}</p>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="phone" className="form-label">
            Phone Number <span className="text-red-500">*</span>
          </label>
          <input id="phone" aria-required="true" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "phone-error" : undefined} type="tel" autoComplete="tel" {...register("phone")} className="form-input" placeholder="+94 7X XXX XXXX" />
          {errors.phone && <p id="phone-error" className="form-error" role="alert">{errors.phone.message}</p>}
        </div>

        <div>
          <label htmlFor="email" className="form-label">
            Email Address <span className="text-red-500">*</span>
          </label>
          <input id="email" aria-required="true" aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} type="email" autoComplete="email" {...register("email")} className="form-input" placeholder="your@email.com" />
          {errors.email && <p id="email-error" className="form-error" role="alert">{errors.email.message}</p>}
        </div>
      </div>

      <div>
        <label htmlFor="subject" className="form-label">
          Subject <span className="text-red-500">*</span>
        </label>
        <input id="subject" aria-required="true" aria-invalid={!!errors.subject} aria-describedby={errors.subject ? "subject-error" : undefined} {...register("subject")} className="form-input" placeholder="Inquiry subject" />
        {errors.subject && <p id="subject-error" className="form-error" role="alert">{errors.subject.message}</p>}
      </div>

      <div>
        <label htmlFor="message" className="form-label">
          Message <span className="text-red-500">*</span>
        </label>
        <textarea id="message" aria-required="true" aria-invalid={!!errors.message} aria-describedby={errors.message ? "message-error" : undefined} {...register("message")} className="form-input resize-none" rows={4} placeholder="How can we assist you?" />
        {errors.message && <p id="message-error" className="form-error" role="alert">{errors.message.message}</p>}
      </div>

      {submitError && <p className="form-error" role="alert">{submitError}</p>}
      <button
        type="submit"
        disabled={isSubmitting}
        className={styles.submit}
      >
        {isSubmitting ? (
          <>
            <Loader2 size={16} className={styles.spinner} aria-hidden="true" /> {isDemo ? "Validating enquiry..." : "Sending enquiry..."}
          </>
        ) : (
          isDemo ? "Validate demo enquiry" : "Send enquiry"
        )}
      </button>
      <p className={styles.footnote} role="status">{isDemo ? "Demo only. No enquiry is sent to the agency." : "Your enquiry will be handled by A-One staff."}</p>
    </form>
  );
}
