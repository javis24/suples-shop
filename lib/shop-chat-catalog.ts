import { prisma } from "@/lib/prisma";
import { type ChatProduct, type SearchPlan, searchTerms } from "@/lib/shop-chat";

export async function chatCatalog(plan: SearchPlan): Promise<ChatProduct[]> {
  if (plan.intent !== "search" || !plan.terms.length) return [];
  const terms = [...new Set(plan.terms.flatMap(searchTerms))].slice(0, 5);
  if (!terms.length) return [];
  const variants = await prisma.productVariant.findMany({
    where: {
      active: true, stock: { gt: 0 }, price: { gt: 0, ...(plan.maxPrice !== null ? { lte: plan.maxPrice } : {}) },
      product: { status: "ACTIVE", category: { active: true } },
      AND: terms.map(term => ({ OR: [
        { product: { name: { contains: term } } },
        { product: { category: { name: { contains: term } } } },
        { product: { brand: { is: { name: { contains: term } } } } },
        { sku: { contains: term } }, { barcode: { contains: term } },
        { flavor: { contains: term } }, { presentation: { contains: term } },
      ] })),
    },
    select: {
      id: true, productId: true, sku: true, flavor: true, presentation: true,
      price: true, stock: true, unit: true,
      product: { select: { name: true, slug: true, category: { select: { name: true } }, brand: { select: { name: true } }, images: { orderBy: [{ primary: "desc" }, { sortOrder: "asc" }], take: 8, select: { url: true, variantId: true } } } },
    },
    orderBy: [{ price: "asc" }, { id: "asc" }], take: 6,
  });
  return variants.map(v => ({
    productId: v.productId, variantId: v.id, slug: v.product.slug, productName: v.product.name,
    sku: v.sku, variantName: [v.flavor, v.presentation].filter(Boolean).join(" · ") || null,
    unit: v.unit, price: Number(v.price), stock: v.stock, brand: v.product.brand?.name ?? null,
    category: v.product.category.name,
    imageUrl: v.product.images.find(i => i.variantId === v.id)?.url ?? v.product.images.find(i => i.variantId === null)?.url ?? null,
  }));
}
