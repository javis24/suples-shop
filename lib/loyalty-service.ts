import type { PrismaClient, Prisma } from "@/app/generated/prisma/client";
import type { z } from "zod";
import { ApiError } from "@/lib/api";
import { orderTransaction, lockOrder } from "@/lib/order-transaction";
import { loyaltyPhone, loyaltySince, LOYALTY_PURCHASES, LOYALTY_DAYS, loyaltyDiscount, promotionEditable, promotionTotal, type loyaltyApplySchema } from "@/lib/loyalty-policy";

type Reader = Pick<Prisma.TransactionClient, "order">;
export async function loyaltyGroups(db: Reader, now = new Date()) {
  const rows = await db.order.groupBy({ by: ["customerPhone"], where: { paymentStatus: "PAID", status: "DELIVERED", createdAt: { gte: loyaltySince(now), lte: now }, customerPhone: { not: null } }, _count: { _all: true } });
  const groups = new Map<string, { phone: string; purchases: number; aliases: string[] }>();
  for (const row of rows) {
    const phone = loyaltyPhone(row.customerPhone); if (!phone || !row.customerPhone) continue;
    const group = groups.get(phone) || { phone, purchases: 0, aliases: [] };
    group.purchases += row._count._all; group.aliases = [...new Set([...group.aliases, row.customerPhone, phone, ...(phone.length === 12 && phone.startsWith("52") ? [phone.slice(2)] : [])])]; groups.set(phone, group);
  }
  return [...groups.values()];
}
export async function orderLoyalty(db: PrismaClient, id: number) {
  const order = await db.order.findUnique({ where: { id }, include: { items: true, promotion: true } });
  if (!order) throw new ApiError(404, "Pedido no encontrado.");
  const phone = loyaltyPhone(order.customerPhone);
  const group = (await loyaltyGroups(db)).find(row => row.phone === phone);
  // A paid/delivered order can count in the alert, but can never be discounted retroactively.
  const purchases = group?.purchases || 0;
  return { orderId: id, purchases, threshold: LOYALTY_PURCHASES, days: LOYALTY_DAYS, eligible: !!phone && purchases >= LOYALTY_PURCHASES, editable: promotionEditable(order), updatedAt: order.updatedAt, promotion: order.promotion, discount: Number(order.discount), subtotal: Number(order.subtotal), total: Number(order.total), items: order.items.map(item => ({ variantId: item.variantId, productName: item.productName, variantName: item.variantName, quantity: item.quantity, unitPrice: Number(item.unitPrice) })) };
}
export async function changeLoyaltyPromotion(db: PrismaClient, id: number, input: z.infer<typeof loyaltyApplySchema>, actorId: number) {
  return orderTransaction(db, async tx => {
    await lockOrder(tx, id);
    const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true, promotion: true } });
    if (!promotionEditable(order)) throw new ApiError(409, "Solo se puede cambiar el descuento antes de cobrar, enviar o conciliar con Microsip y sin ligas de pago emitidas.");
    if (order.updatedAt.getTime() !== new Date(input.expectedUpdatedAt).getTime()) throw new ApiError(409, "El pedido cambió. Actualiza la promoción y revisa de nuevo.");
    const previous = order.promotion;
    if (input.action === "remove") {
      if (!previous?.active) throw new ApiError(409, "No hay descuento de cliente frecuente para retirar.");
      await tx.orderPromotion.update({ where: { orderId: id }, data: { active: false } });
      await tx.order.update({ where: { id }, data: { discount: 0, total: promotionTotal(order.subtotal, 0, order.shipping) } });
    } else {
      if (!input.verifiedCustomer) throw new ApiError(422, "Verifica que las compras corresponden a este cliente.");
      if (order.couponId || (!previous?.active && Number(order.discount) > 0)) throw new ApiError(409, "El descuento no se acumula con cupones u otras promociones.");
      const phone = loyaltyPhone(order.customerPhone);
      const now = new Date();
      const group = (await loyaltyGroups(tx, now)).find(row => row.phone === phone);
      if (!phone || !group || group.purchases < LOYALTY_PURCHASES) throw new ApiError(409, "El cliente todavía no tiene tres compras pagadas y entregadas en los últimos 90 días.");
      const amount = loyaltyDiscount(order.items, input.variantIds);
      const total = promotionTotal(order.subtotal, amount, order.shipping);
      const data = { active: true, variantIds: [...input.variantIds].sort((a,b)=>a-b), amount, qualifyingPurchases: group.purchases, periodStart: loyaltySince(now), authorizedById: actorId, reason: input.note };
      await tx.orderPromotion.upsert({ where: { orderId: id }, create: { orderId: id, ...data }, update: data });
      await tx.order.update({ where: { id }, data: { discount: amount, total } });
    }
    await tx.orderStatusHistory.create({ data: { orderId: id, from: order.status, to: order.status, userId: actorId, note: ((input.action === "remove" ? "Descuento frecuente retirado" : "$50 por unidad en variantes " + input.variantIds.join(",")) + " · " + input.note).slice(0,255) } });
    return { orderId: id };
  });
}
