import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { productReviewSchema } from "@/lib/product-engagement";
import { publicReviewWhere, submitProductReview } from "@/lib/product-reviews";
import { engagementBody, engagementError, engagementHeaders, requireReviews, reviewsEnabled } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const productId = Number(params.get("productId"));
    const page = Number(params.get("page") || 1);
    if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(page) || page < 1 || page > 10000) throw new ApiError(422, "Producto o página no válidos.");
    if (!reviewsEnabled()) return Response.json({ success: true, data: { enabled: false, reviews: [], count: 0, average: null, page, hasMore: false } }, { headers: engagementHeaders });
    const where = { ...publicReviewWhere, productId };
    const [reviews, summary] = await Promise.all([
      prisma.productReview.findMany({ where, select: { id: true, rating: true, displayName: true, comment: true, createdAt: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, skip: (page - 1) * 10 }),
      prisma.productReview.aggregate({ where, _count: { _all: true }, _avg: { rating: true } }),
    ]);
    return Response.json({ success: true, data: { enabled: true, reviews, count: summary._count._all, average: summary._avg.rating, page, hasMore: page * 10 < summary._count._all } }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
export async function POST(request: Request) {
  try {
    requireReviews();
    const input = await engagementBody(request, productReviewSchema);
    const review = await submitProductReview(prisma, input);
    return Response.json({ success: true, data: review }, { status: review.repeated ? 200 : 201, headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
