import { z } from "zod";

export const FAVORITES_KEY = "suples-favorites-v1";
export const COMPARE_KEY = "suples-compare-v1";
export const FAVORITES_LIMIT = 100;
export const COMPARE_LIMIT = 3;

export function savedProductIds(raw: string | null, limit: number): number[] {
  try {
    const value: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((id): id is number => Number.isSafeInteger(id) && id > 0))].slice(0, limit);
  } catch { return []; }
}

export function toggleProductId(ids: number[], id: number, limit: number) {
  if (!Number.isSafeInteger(id) || id < 1) return ids;
  if (ids.includes(id)) return ids.filter(value => value !== id);
  if (ids.length >= limit) return ids;
  return [...ids, id];
}

export function queryProductIds(value: string | null): number[] {
  if (!value || !/^\d+(,\d+)*$/.test(value) || value.length > 1200) throw new Error("Selecciona productos válidos.");
  const ids = [...new Set(value.split(",").map(Number))];
  if (ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error("Selecciona hasta 100 productos válidos.");
  return ids;
}

export type SelectionVariant = { id: number; sku: string; flavor: string | null; presentation: string | null; unit: string; price: number; stock: number };
export type SelectionProduct = { id: number; name: string; slug: string; category: { name: string }; brand: { name: string } | null; images: { url: string; alt: string | null }[]; variants: SelectionVariant[] };
export type RatingSummary = { productId: number; count: number; average: number | null };

const privateText = /@|https?:\/\/|(?:\d[\s()+.-]*){9,}/i;
export const productReviewSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  productId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  displayName: z.string().trim().min(2).max(60).refine(text => !privateText.test(text)),
  comment: z.string().trim().min(10).max(1500).refine(text => !privateText.test(text), "No incluyas teléfonos, correos ni enlaces."),
  publishConsent: z.literal(true),
  website: z.literal("").optional(),
}).strict();
export const reviewAccessSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export const invitationSchema = z.object({ orderNumber: z.string().trim().min(3).max(40), action: z.enum(["create", "revoke"]) }).strict();
export const moderationSchema = z.object({ status: z.enum(["APPROVED", "REJECTED", "PENDING"]), note: z.string().trim().max(500).optional() }).strict();

export function reviewEligible(order: { status: string; paymentStatus: string }) {
  return order.status === "DELIVERED" && order.paymentStatus === "PAID";
}

export function reviewPermission(invitation: { revokedAt: Date | null; expiresAt: Date; order: { status: string; paymentStatus: string } } | null, now = Date.now()) {
  return Boolean(invitation && !invitation.revokedAt && invitation.expiresAt.getTime() > now && reviewEligible(invitation.order));
}
