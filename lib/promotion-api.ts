import { ZodError } from "zod";
import { ApiError } from "@/lib/api";
import { engagementHeaders } from "@/lib/engagement-api";
export function promotionError(error: unknown) {
  const status = error instanceof ApiError ? error.status : error instanceof ZodError ? 422 : 503;
  const message = error instanceof ApiError ? error.message : error instanceof ZodError ? "Revisa la selección, la confirmación del cliente y la nota." : "No fue posible consultar promociones. Revisa la migración o intenta más tarde.";
  return Response.json({ error: { message } }, { status, headers: engagementHeaders });
}
