import { ApiError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { queryProductIds } from "@/lib/product-engagement";
import { engagementError, engagementHeaders } from "@/lib/engagement-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    let ids: number[];
    try { ids = queryProductIds(new URL(request.url).searchParams.get("ids")); } catch { throw new ApiError(422, "Selecciona hasta 100 productos válidos."); }
    const products = await prisma.product.findMany({
      where: { id: { in: ids }, status: "ACTIVE", category: { active: true }, variants: { some: { active: true } } },
      select: {
        id: true, name: true, slug: true, category: { select: { name: true } }, brand: { select: { name: true } },
        images: { orderBy: [{ primary: "desc" }, { sortOrder: "asc" }], take: 1, select: { url: true, alt: true } },
        variants: { where: { active: true }, orderBy: { id: "asc" }, select: { id: true, sku: true, flavor: true, presentation: true, unit: true, price: true, stock: true } },
      },
    });
    return Response.json({ success: true, data: products.map(p => ({ ...p, variants: p.variants.map(v => ({ ...v, price: Number(v.price) })) })) }, { headers: engagementHeaders });
  } catch (error) { return engagementError(error); }
}
