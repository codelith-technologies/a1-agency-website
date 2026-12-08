import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import {
  hashTrustedClientAddress,
  isTrustedSameOriginRequest,
  jsonResponse,
  readBoundedJson,
} from "./submission-security";
import { createSubmissionClient, readRuntimeFeature } from "./supabase-server";

export type PublicSubmissionFeature =
  | "public_applications"
  | "public_employer_requests"
  | "public_contact_messages";

export type SubmissionState = "enabled" | "disabled" | "unavailable";

export function fingerprintPublicSubmission(
  form: PublicSubmissionFeature,
  payload: unknown,
  consentVersion: string,
): string {
  return createHash("sha256")
    .update(JSON.stringify({ form, payload, consentVersion }))
    .digest("hex");
}

export async function getPublicSubmissionState(feature: PublicSubmissionFeature): Promise<SubmissionState> {
  const retentionDays = Number(process.env.PUBLIC_RETENTION_DAYS);
  const noticeVersion = feature === "public_employer_requests"
    ? process.env.PUBLIC_EMPLOYER_AUTHORIZATION_VERSION?.trim()
    : process.env.PUBLIC_PRIVACY_NOTICE_VERSION?.trim();
  const sharedRequirements = Boolean(
    process.env.PUBLIC_PRIVACY_POLICY_APPROVED === "true"
      && process.env.PUBLIC_RETENTION_ENFORCED === "true"
      && Number.isInteger(retentionDays)
      && retentionDays > 0
      && retentionDays <= 3650
      && process.env.PUBLIC_SITE_ORIGIN?.trim()
      && process.env.PUBLIC_TRUSTED_CLIENT_IP_HEADER?.trim()
      && (process.env.PUBLIC_RATE_LIMIT_SECRET?.trim().length ?? 0) >= 32
      && noticeVersion
      && noticeVersion.length <= 80
      && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
  const featureRequirements = feature !== "public_employer_requests"
    || Boolean(
      process.env.PUBLIC_EMPLOYER_AUTHORIZATION_APPROVED === "true"
        && process.env.PUBLIC_EMPLOYER_AUTHORIZATION_VERSION?.trim(),
    );
  if (!sharedRequirements || !featureRequirements) return "disabled";
  try {
    return await readRuntimeFeature(feature) ? "enabled" : "disabled";
  } catch {
    return "unavailable";
  }
}

export function getSubmissionVersion(feature: PublicSubmissionFeature): string | null {
  const version = feature === "public_employer_requests"
    ? process.env.PUBLIC_EMPLOYER_AUTHORIZATION_VERSION?.trim()
    : process.env.PUBLIC_PRIVACY_NOTICE_VERSION?.trim();
  return version && version.length <= 80 ? version : null;
}

export type PreparedSubmission = {
  body: unknown;
  idempotencyKey: string;
  rateLimitHash: string;
};

export async function preparePublicSubmission(
  request: Request,
  feature: PublicSubmissionFeature,
): Promise<{ value: PreparedSubmission } | { response: Response }> {
  if (!isTrustedSameOriginRequest(request, process.env.PUBLIC_SITE_ORIGIN)) {
    return { response: jsonResponse({ error: "This request could not be accepted." }, 403) };
  }

  const state = await getPublicSubmissionState(feature);
  if (state !== "enabled") {
    return { response: jsonResponse({ error: "Online submissions are temporarily unavailable. Contact A-One directly." }, 503) };
  }

  const rateLimitHash = hashTrustedClientAddress(
    request.headers,
    process.env.PUBLIC_TRUSTED_CLIENT_IP_HEADER,
    process.env.PUBLIC_RATE_LIMIT_SECRET,
  );
  if (!rateLimitHash) {
    return { response: jsonResponse({ error: "Online submissions are temporarily unavailable. Contact A-One directly." }, 503) };
  }

  const body = await readBoundedJson(request);
  if (!body.ok) return { response: jsonResponse({ error: body.message }, body.status) };

  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!z.string().uuid().safeParse(idempotencyKey).success) {
    return { response: jsonResponse({ error: "The request identifier is invalid. Please retry the submission." }, 400) };
  }

  return { value: { body: body.value, idempotencyKey, rateLimitHash } };
}

export async function reservePublicSubmission(
  formKey: "application" | "employer_request" | "contact_message",
  idempotencyKey: string,
  requestFingerprint: string,
  clientHash: string,
): Promise<Response | null> {
  const { data, error } = await createSubmissionClient().rpc("phase34b_prepare_public_submission", {
    p_form_key: formKey,
    p_idempotency_key: idempotencyKey,
    p_request_fingerprint: requestFingerprint,
    p_client_hash: clientHash,
  });
  if (error) return submissionErrorResponse(error);
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return jsonResponse({ error: "Online submissions are temporarily unavailable. Contact A-One directly." }, 503);
  }
  if (data.replayed === true) {
    if (typeof data.response !== "object" || data.response === null || Array.isArray(data.response)) {
      return jsonResponse({ error: "The previous submission could not be confirmed. Contact A-One before retrying." }, 503);
    }
    return jsonResponse(data.response, 201);
  }
  if (data.allowed !== true) {
    return jsonResponse({ error: "Too many submissions were received. Please wait before trying again." }, 429);
  }
  return null;
}

export function submissionErrorResponse(error: unknown): Response {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "unknown";
  console.error("Public submission service failed.", { code });
  if (code === "P0001") {
    return jsonResponse({ error: "Too many submissions were received. Please wait before trying again." }, 429);
  }
  if (code === "22023" || code === "23514") {
    return jsonResponse({ error: "The submission could not be accepted. Review the information and contact A-One if this continues." }, 400);
  }
  return jsonResponse({ error: "The submission could not be completed. Please try again later." }, 503);
}
