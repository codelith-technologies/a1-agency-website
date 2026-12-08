"use client";

import ApplicationForm from "@/components/forms/ApplicationForm";
import type { Job } from "@/types";
import { postPublicSubmission } from "../lib/client-submissions";
import type { PublicApplicationData } from "@a1/database";

export default function RuntimeApplicationForm({ job }: { job: Job }) {
  return (
    <ApplicationForm
      job={job}
      mode="live"
      submitApplication={async (data: PublicApplicationData, idempotencyKey?: string) => {
        if (!idempotencyKey) throw new Error("The submission could not be prepared. Please retry.");
        const result = await postPublicSubmission(
          "/api/public/applications",
          { jobSlug: job.slug, ...data },
          idempotencyKey,
        );
        return result.reference;
      }}
    />
  );
}
