import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { queryProductIds } from "@/lib/product-engagement";
import { publicReviewWhere } from "@/lib/product-reviews";
import { engagementError, engagementHeaders, reviewsEnabled } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    let ids: number[];
    try { ids = queryProductIds(new URL(request.url).searchParams.get("ids")); } catch { throw new ApiError(422, "Identificadores no válidos."); }
    if (!reviewsEnabled()) return Response.json({ success: true, data: { enabled: false, ratings: [] } }, { headers: engagementHeaders });
    const ratings = await prisma.productReview.groupBy({ by: ["productId"], where: { ...publicReviewWhere, productId: { in: ids } }, _avg: { rating: true }, _count: { _all: true } });
    const byId = new Map(ratings.map(row => [row.productId, row]));
    return Response.json({ success: true, data: { enabled: true, ratings: ids.map(productId => ({ productId, count: byId.get(productId)?._count._all ?? 0, average: byId.get(productId)?._avg.rating ?? null })) } }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
