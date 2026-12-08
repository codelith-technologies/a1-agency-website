import { z } from "zod";
import { publicApplicationSchema } from "@a1/database";
import {
  getSubmissionVersion,
  fingerprintPublicSubmission,
  preparePublicSubmission,
  reservePublicSubmission,
  submissionErrorResponse,
} from "../../../../lib/public-submissions";
import { createSubmissionClient } from "../../../../lib/supabase-server";
import { jsonResponse } from "../../../../lib/submission-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  jobSlug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  ...publicApplicationSchema.shape,
}).strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const prepared = await preparePublicSubmission(request, "public_applications");
    if ("response" in prepared) return prepared.response;
    const parsed = requestSchema.safeParse(prepared.value.body);
    if (!parsed.success) {
      return jsonResponse({ error: "Please review the application details and try again." }, 400);
    }

    const noticeVersion = getSubmissionVersion("public_applications");
    if (!noticeVersion) {
      return jsonResponse({ error: "Online applications are temporarily unavailable. Contact A-One directly." }, 503);
    }
    const { jobSlug, ...application } = parsed.data;
    const payload = {
      ...application,
      hasDrivingLicence: application.hasDrivingLicence ?? false,
      privacyConsent: application.privacyConsent,
    };
    const requestFingerprint = fingerprintPublicSubmission(
      "public_applications",
      { jobSlug, payload },
      noticeVersion,
    );
    const rateLimitResponse = await reservePublicSubmission(
      "application",
      prepared.value.idempotencyKey,
      requestFingerprint,
      prepared.value.rateLimitHash,
    );
    if (rateLimitResponse) return rateLimitResponse;

    const { data, error } = await createSubmissionClient().rpc("phase34b_submit_public_application", {
      p_job_slug: jobSlug,
      p_payload: payload,
      p_privacy_notice_version: noticeVersion,
      p_idempotency_key: prepared.value.idempotencyKey,
      p_request_fingerprint: requestFingerprint,
    });
    if (error) return submissionErrorResponse(error);
    if (typeof data !== "object" || data === null || !("reference" in data) || typeof data.reference !== "string") {
      return jsonResponse({ error: "The application was received, but a confirmation could not be prepared. Contact A-One before retrying." }, 503);
    }

    return jsonResponse({
      reference: data.reference,
      status: "received_for_review",
    }, 201);
  } catch (error) {
    return submissionErrorResponse(error);
  }
}
