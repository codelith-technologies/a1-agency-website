"use client";

import EmployerRequestForm from "@/components/forms/EmployerRequestForm";
import type { PublicEmployerRequestInput } from "@a1/database";
import { postPublicSubmission } from "../lib/client-submissions";

export default function RuntimeEmployerRequestForm() {
  return (
    <EmployerRequestForm
      mode="live"
      submitRequest={async (data: PublicEmployerRequestInput, idempotencyKey?: string) => {
        if (!idempotencyKey) throw new Error("The submission could not be prepared. Please retry.");
        const result = await postPublicSubmission("/api/public/employer-requests", data, idempotencyKey);
        return result.reference;
      }}
    />
  );
}
