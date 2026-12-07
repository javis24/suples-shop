import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ApiError, parseId } from "@/lib/api";
import { engagementBody, engagementHeaders } from "@/lib/engagement-api";
import { loyaltyApplySchema } from "@/lib/loyalty-policy";
import { changeLoyaltyPromotion, orderLoyalty } from "@/lib/loyalty-service";
import { promotionError } from "@/lib/promotion-api";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try { await requireUser(["ADMIN"]); return Response.json({ data: await orderLoyalty(prisma, parseId((await context.params).id)) }, { headers: engagementHeaders }); }
  catch (error) { return promotionError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const user = await requireUser(["ADMIN"]);
    const input = await engagementBody(request, loyaltyApplySchema);
    if (input.action === "remove" && input.variantIds.length) throw new ApiError(422, "Retirar no admite productos.");
    return Response.json({ data: await changeLoyaltyPromotion(prisma, parseId((await context.params).id), input, user.id) }, { headers: engagementHeaders });
  } catch (error) { return promotionError(error); }
}
