"use client";

type SubmissionResponse = {
  reference: string;
  status: string;
};

export async function postPublicSubmission(
  path: string,
  payload: unknown,
  idempotencyKey: string,
): Promise<SubmissionResponse> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const message = typeof result === "object" && result !== null
      && "error" in result && typeof result.error === "string"
      ? result.error
      : "The submission could not be completed. Please try again later.";
    throw new Error(message);
  }
  if (
    typeof result !== "object" || result === null
    || !("reference" in result) || typeof result.reference !== "string"
    || !("status" in result) || typeof result.status !== "string"
  ) {
    throw new Error("The submission response was invalid. Please contact A-One before retrying.");
  }
  return result as SubmissionResponse;
}
