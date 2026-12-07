import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { engagementHeaders } from "@/lib/engagement-api";
import { loyaltyGroups } from "@/lib/loyalty-service";
import { LOYALTY_PURCHASES, LOYALTY_DAYS } from "@/lib/loyalty-policy";
import { promotionError } from "@/lib/promotion-api";
export async function GET(request: Request) {
  try {
    await requireUser(["ADMIN"]);
    const groups = (await loyaltyGroups(prisma)).filter(row => row.purchases >= LOYALTY_PURCHASES).sort((a,b) => b.purchases-a.purchases || a.phone.localeCompare(b.phone));
    const page = Math.floor(Math.max(1, Math.min(100000, Number(new URL(request.url).searchParams.get("page")) || 1)));
    const selected = groups.slice((Math.floor(page)-1)*20,Math.floor(page)*20);
    const alerts = await Promise.all(selected.map(async group => {
      const where = { customerPhone: { in: group.aliases }, createdAt: { lte: new Date() } };
      const select = { id: true, orderNumber: true, customerName: true, status: true, paymentStatus: true } as const;
      const recent = await prisma.order.findFirst({ where: { ...where, status: { in: ["PENDING", "CONFIRMED", "PREPARING"] }, paymentStatus: { in: ["PENDING", "FAILED"] }, microsipIncludedAt: null, paymentPreferenceId: null, paymentReference: null, paymentMethod: { not: "ONLINE" } }, orderBy: { createdAt: "desc" }, select }) || await prisma.order.findFirst({ where, orderBy: { createdAt: "desc" }, select });
      return { phone: group.phone, purchases: group.purchases, recent };
    }));
    return Response.json({ data: { alerts, total: groups.length, page: Math.floor(page), threshold: LOYALTY_PURCHASES, days: LOYALTY_DAYS, hasMore: groups.length > page*20 } }, { headers: engagementHeaders });
  } catch (error) { return promotionError(error); }
}
