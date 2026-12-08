import { contactMessageFormSchema, mapPublicContactMessage } from "@a1/database";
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

const requestSchema = contactMessageFormSchema.strict();

export async function POST(request: Request): Promise<Response> {
  try {
    const prepared = await preparePublicSubmission(request, "public_contact_messages");
    if ("response" in prepared) return prepared.response;
    const parsed = requestSchema.safeParse(prepared.value.body);
    if (!parsed.success) return jsonResponse({ error: "Please review the enquiry details and try again." }, 400);

    const noticeVersion = getSubmissionVersion("public_contact_messages");
    if (!noticeVersion) {
      return jsonResponse({ error: "Online enquiries are temporarily unavailable. Contact A-One directly." }, 503);
    }
    const payload = mapPublicContactMessage(parsed.data);
    const requestFingerprint = fingerprintPublicSubmission(
      "public_contact_messages",
      payload,
      noticeVersion,
    );
    const rateLimitResponse = await reservePublicSubmission(
      "contact_message",
      prepared.value.idempotencyKey,
      requestFingerprint,
      prepared.value.rateLimitHash,
    );
    if (rateLimitResponse) return rateLimitResponse;

    const { data, error } = await createSubmissionClient().rpc("phase34b_submit_public_contact", {
      p_payload: payload,
      p_notice_version: noticeVersion,
      p_idempotency_key: prepared.value.idempotencyKey,
      p_request_fingerprint: requestFingerprint,
    });
    if (error) return submissionErrorResponse(error);
    if (typeof data !== "object" || data === null || !("reference" in data) || typeof data.reference !== "string") {
      return jsonResponse({ error: "The enquiry was received, but a confirmation could not be prepared. Contact A-One before retrying." }, 503);
    }
    return jsonResponse({ reference: data.reference, status: "received" }, 201);
  } catch (error) {
    return submissionErrorResponse(error);
  }
}
