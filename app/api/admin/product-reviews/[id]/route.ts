import { ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { moderationSchema } from "@/lib/product-engagement";
import { moderateProductReview } from "@/lib/product-reviews";
import { engagementBody, engagementError, engagementHeaders, requireReviews } from "@/lib/engagement-api";

export const runtime = "nodejs";
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(["ADMIN"]);
    requireReviews();
    const id = Number((await context.params).id);
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(422, "Reseña no válida.");
    const input = await engagementBody(request, moderationSchema);
    return Response.json({ success: true, data: await moderateProductReview(prisma, id, input.status, input.note, user.id) }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
