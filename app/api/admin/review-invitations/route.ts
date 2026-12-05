import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { invitationSchema } from "@/lib/product-engagement";
import { issueReviewInvitation } from "@/lib/product-reviews";
import { engagementBody, engagementError, engagementHeaders, requireReviews } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const user = await requireUser(["ADMIN"]);
    requireReviews();
    const input = await engagementBody(request, invitationSchema);
    return Response.json({ success: true, data: await issueReviewInvitation(prisma, input.orderNumber, user.id, input.action) }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
