import type { z } from "zod";
import { ZodError } from "zod";
import { ApiError } from "@/lib/api";

export const engagementHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function engagementBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let origin: URL | null = null;
  try { origin = new URL(request.headers.get("origin") || ""); } catch { /* rejected below */ }
  const host = request.headers.get("host") || new URL(request.url).host;
  if (!origin || !["http:", "https:"].includes(origin.protocol) || origin.host !== host) throw new ApiError(403, "Solicitud no permitida.");
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ApiError(415, "Envía datos JSON.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Faltan los datos.");
  const decoder = new TextDecoder();
  let size = 0, raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 10000) { await reader.cancel(); throw new ApiError(413, "Los datos son demasiado grandes."); }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } finally { reader.releaseLock(); }
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new ApiError(400, "Los datos no son válidos."); }
  return schema.parse(value);
}

export function engagementError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const status = error instanceof ApiError ? error.status : error instanceof ZodError ? 422 : code === "P2002" ? 409 : 503;
  const message = error instanceof ApiError ? error.message : error instanceof ZodError ? "Revisa los campos. Usa entre 1 y 5 estrellas y no incluyas teléfonos, correos ni enlaces." : code === "P2002" ? "La reseña ya fue registrada." : "El módulo no está disponible por el momento. Intenta más tarde.";
  // Never log request bodies, invitation tokens, customer data or connection errors.
  return Response.json({ success: false, error: { message } }, { status, headers: engagementHeaders });
}

export function reviewsEnabled() { return process.env.PRODUCT_REVIEWS_ENABLED === "true"; }
export function requireReviews() { if (!reviewsEnabled()) throw new ApiError(503, "Las valoraciones aún no están habilitadas."); }
