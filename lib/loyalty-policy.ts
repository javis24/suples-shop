import { z } from "zod";
import { ApiError } from "@/lib/api";

export const LOYALTY_PURCHASES = 3;
export const LOYALTY_DAYS = 90;
export const LOYALTY_UNIT_CENTS = 5000;
export function loyaltyPhone(value: string | null) {
  const digits = (value || "").replace(/\D/g, "");
  const phone = digits.length === 10 ? "52" + digits : digits;
  return /^[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
export function loyaltySince(now = new Date()) { return new Date(now.getTime() - LOYALTY_DAYS * 86400000); }
export function promotionEditable(order: { status: string; paymentStatus: string; paymentMethod: string; microsipIncludedAt: Date | null; paymentPreferenceId: string | null; paymentReference: string | null }) {
  return ["PENDING", "CONFIRMED", "PREPARING"].includes(order.status) && ["PENDING", "FAILED"].includes(order.paymentStatus) && !order.microsipIncludedAt && order.paymentMethod !== "ONLINE" && !order.paymentPreferenceId && !order.paymentReference;
}
export const loyaltyApplySchema = z.object({
  action: z.enum(["apply", "remove"]),
  variantIds: z.array(z.number().int().positive()).max(50).refine(ids => new Set(ids).size === ids.length).default([]),
  expectedUpdatedAt: z.string().datetime(),
  verifiedCustomer: z.boolean().default(false),
  note: z.string().trim().min(3).max(180),
}).strict();
type Line = { variantId: number | null; quantity: number; unitPrice: unknown; lineTotal: unknown };
export function loyaltyDiscount(lines: Line[], ids: number[]) {
  if (!ids.length) throw new ApiError(422, "Selecciona al menos un producto guardado en el pedido.");
  const selected = new Set(ids);
  if (new Set(lines.filter(line => selected.has(line.variantId ?? -1)).map(line => line.variantId)).size !== selected.size) throw new ApiError(409, "La selección no coincide con los productos guardados del pedido.");
  let cents = 0;
  for (const line of lines) if (selected.has(line.variantId ?? -1)) {
    const price = Math.round(Number(line.unitPrice) * 100);
    if (!Number.isSafeInteger(price) || price < LOYALTY_UNIT_CENTS || !Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new ApiError(422, "El descuento de $50 no puede superar el precio por unidad.");
    cents += LOYALTY_UNIT_CENTS * line.quantity;
  }
  if (!Number.isSafeInteger(cents)) throw new ApiError(422, "Importe inválido.");
  return cents / 100;
}
export function promotionTotal(subtotal: unknown, discount: number, shipping: unknown) {
  const before = Math.round(Number(subtotal) * 100), off = Math.round(discount * 100), delivery = Math.round(Number(shipping) * 100);
  if (![before, off, delivery].every(Number.isSafeInteger) || off < 0 || off > before || delivery < 0 || before - off + delivery > 999999999999) throw new ApiError(422, "Revisa los importes del pedido.");
  return (before - off + delivery) / 100;
}
