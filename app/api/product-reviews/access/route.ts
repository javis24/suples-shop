import { prisma } from "@/lib/prisma";
import { reviewAccessSchema } from "@/lib/product-engagement";
import { reviewAccess } from "@/lib/product-reviews";
import { engagementBody, engagementError, engagementHeaders, requireReviews } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    requireReviews();
    const { token } = await engagementBody(request, reviewAccessSchema);
    return Response.json({ success: true, data: await reviewAccess(prisma, token) }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
