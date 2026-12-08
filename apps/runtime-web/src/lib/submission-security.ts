import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export type JsonBodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413 | 415; message: string };

export async function readBoundedJson(request: Request, maxBytes = 32 * 1024): Promise<JsonBodyResult> {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return { ok: false, status: 415, message: "A JSON request body is required." };
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false, status: 413, message: "The request is too large." };
  }
  if (!request.body) return { ok: false, status: 400, message: "A request body is required." };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413, message: "The request is too large." };
    }
    chunks.push(value);
  }

  try {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400, message: "The request body is not valid JSON." };
  }
}

export function isTrustedSameOriginRequest(request: Request, expectedOrigin: string | undefined): boolean {
  if (!expectedOrigin) return false;
  let configuredOrigin: string;
  try {
    configuredOrigin = new URL(expectedOrigin).origin;
  } catch {
    return false;
  }
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    if (new URL(origin).origin !== configuredOrigin) return false;
  } catch {
    return false;
  }
  return request.headers.get("sec-fetch-site") !== "cross-site";
}

export function hashTrustedClientAddress(
  headers: Headers,
  headerName: string | undefined,
  secret: string | undefined,
): string | null {
  const normalizedHeader = headerName?.trim().toLowerCase();
  const key = secret?.trim();
  if (!normalizedHeader || !/^[a-z0-9-]+$/.test(normalizedHeader) || !key || key.length < 32) return null;
  const address = headers.get(normalizedHeader)?.trim();
  if (!address || isIP(address) === 0) return null;
  return createHmac("sha256", key).update(address).digest("hex");
}

export function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
