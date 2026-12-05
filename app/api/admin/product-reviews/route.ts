import { ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { engagementError, engagementHeaders, requireReviews } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    await requireUser(["ADMIN"]);
    requireReviews();
    const params = new URL(request.url).searchParams;
    const status = params.get("status") || "PENDING";
    const page = Number(params.get("page") || 1);
    if (!["PENDING", "APPROVED", "REJECTED"].includes(status) || !Number.isSafeInteger(page) || page < 1 || page > 10000) throw new ApiError(422, "Filtro no válido.");
    const where = { status: status as "PENDING" | "APPROVED" | "REJECTED" };
    const [reviews, total] = await Promise.all([
      prisma.productReview.findMany({ where, select: { id: true, productId: true, rating: true, displayName: true, comment: true, status: true, moderationNote: true, moderatedAt: true, createdAt: true, product: { select: { name: true, slug: true } }, invitation: { select: { order: { select: { orderNumber: true, status: true, paymentStatus: true } } } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20 }),
      prisma.productReview.count({ where }),
    ]);
    return Response.json({ success: true, data: { reviews, total, page, hasMore: page * 20 < total } }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
