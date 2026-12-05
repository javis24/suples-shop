import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { ApiError } from "@/lib/api";
import { lockOrder } from "@/lib/order-transaction";
import { reviewEligible, reviewPermission, type productReviewSchema } from "@/lib/product-engagement";
import type { z } from "zod";

export function reviewTokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }

export const publicReviewWhere = {
  status: "APPROVED" as const,
  product: { status: "ACTIVE" as const },
  invitation: { order: { status: "DELIVERED" as const, paymentStatus: "PAID" as const } },
};

export async function issueReviewInvitation(db: PrismaClient, orderNumber: string, actorId: number, action: "create" | "revoke") {
  const order = await db.order.findUnique({ where: { orderNumber }, select: { id: true } });
  if (!order) throw new ApiError(404, "No se encontró ese folio de pedido.");
  return db.$transaction(async tx => {
    await lockOrder(tx, order.id);
    const current = await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true, paymentStatus: true } });
    if (action === "revoke") {
      await tx.reviewInvitation.updateMany({ where: { orderId: order.id }, data: { revokedAt: new Date() } });
      return { path: null, expiresAt: null };
    }
    if (!reviewEligible(current)) throw new ApiError(409, "Solo puedes invitar a valorar un pedido pagado y entregado.");
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const data = { tokenHash: reviewTokenHash(token), expiresAt, revokedAt: null, issuedById: actorId };
    await tx.reviewInvitation.upsert({ where: { orderId: order.id }, create: { orderId: order.id, ...data }, update: data });
    // Token is returned only here. Only its digest is stored in the database.
    return { path: `/valorar#${token}`, expiresAt };
  }, { maxWait: 10000, timeout: 15000 });
}

export async function reviewAccess(db: PrismaClient, token: string) {
  const invitation = await db.reviewInvitation.findUnique({
    where: { tokenHash: reviewTokenHash(token) },
    include: {
      order: { select: { status: true, paymentStatus: true, items: { select: { variant: { select: { product: { select: { id: true, name: true, slug: true, status: true } } } } } } } },
      reviews: { select: { productId: true, status: true } },
    },
  });
  if (!reviewPermission(invitation)) throw new ApiError(404, "El enlace no está disponible o venció. Solicita uno nuevo a la tienda.");
  const products = [...new Map(invitation!.order.items.flatMap(item => {
    const product = item.variant?.product;
    return product?.status === "ACTIVE" ? [[product.id, { id: product.id, name: product.name, slug: product.slug }] as const] : [];
  })).values()];
  return { products, submitted: invitation!.reviews, expiresAt: invitation!.expiresAt };
}

export async function submitProductReview(db: PrismaClient, input: z.infer<typeof productReviewSchema>) {
  const match = await db.reviewInvitation.findUnique({ where: { tokenHash: reviewTokenHash(input.token) }, select: { id: true, orderId: true } });
  if (!match) throw new ApiError(404, "El enlace no está disponible o venció.");
  return db.$transaction(async tx => {
    // Same order lock used by cancellation/payment changes. All review mutations
    // take Order before Invitation/Review to serialize status and token rotation.
    await lockOrder(tx, match.orderId);
    const invitation = await tx.reviewInvitation.findUnique({ where: { id: match.id }, include: { order: { select: { status: true, paymentStatus: true } } } });
    if (!invitation || invitation.tokenHash !== reviewTokenHash(input.token) || !reviewPermission(invitation)) throw new ApiError(404, "El enlace no está disponible o venció.");
    const purchased = await tx.orderItem.findFirst({ where: { orderId: match.orderId, variant: { is: { productId: input.productId, product: { status: "ACTIVE" } } } }, select: { id: true } });
    if (!purchased) throw new ApiError(403, "Solo puedes valorar productos de este pedido que sigan publicados.");
    const key = { invitationId: match.id, productId: input.productId };
    const existing = await tx.productReview.findUnique({ where: { invitationId_productId: key } });
    if (existing) {
      if (existing.rating !== input.rating || existing.comment !== input.comment || existing.displayName !== input.displayName) throw new ApiError(409, "Ya enviaste una valoración para este producto en este pedido.");
      return { id: existing.id, status: existing.status, repeated: true };
    }
    const review = await tx.productReview.create({ data: { ...key, rating: input.rating, displayName: input.displayName, comment: input.comment, status: "PENDING" }, select: { id: true, status: true } });
    return { ...review, repeated: false };
  }, { maxWait: 10000, timeout: 15000 });
}

export async function moderateProductReview(db: PrismaClient, id: number, status: "APPROVED" | "REJECTED" | "PENDING", note: string | undefined, actorId: number) {
  const existing = await db.productReview.findUnique({ where: { id }, select: { invitation: { select: { orderId: true } } } });
  if (!existing) throw new ApiError(404, "Reseña no encontrada.");
  return db.$transaction(async tx => {
    await lockOrder(tx, existing.invitation.orderId);
    const review = await tx.productReview.findUniqueOrThrow({ where: { id }, include: { invitation: { include: { order: { select: { status: true, paymentStatus: true } } } }, product: { select: { status: true } } } });
    if (status === "APPROVED" && (!reviewEligible(review.invitation.order) || review.product.status !== "ACTIVE")) throw new ApiError(409, "El producto debe estar publicado y el pedido pagado y entregado para aprobar.");
    return tx.productReview.update({ where: { id }, data: { status, moderationNote: note || null, moderatedById: actorId, moderatedAt: new Date() }, select: { id: true, status: true } });
  }, { maxWait: 10000, timeout: 15000 });
}
