export type PriceInput = {
  row: number;
  name: string;
  price: number | null;
};

export type CatalogPrice = {
  id: number;
  name: string;
  price: number;
};

export type PriceReviewRow = PriceInput & {
  status: "change" | "same" | "missing" | "ambiguous" | "duplicate" | "invalid";
  currentPrice: number | null;
  variantId: number | null;
  matches: number;
};

export function reviewExactPrices(input: PriceInput[], catalog: CatalogPrice[]): PriceReviewRow[] {
  const frequency = new Map<string, number>();
  const byName = new Map<string, CatalogPrice[]>();
  for (const row of input) {
    frequency.set(row.name, (frequency.get(row.name) ?? 0) + 1);
  }
  for (const variant of catalog) {
    const matches = byName.get(variant.name);
    if (matches) matches.push(variant);
    else byName.set(variant.name, [variant]);
  }
  return input.map(row => {
    const candidates = byName.get(row.name) ?? [];
    const base = { ...row, matches: candidates.length, currentPrice: null, variantId: null };
    if (!row.name.trim() || row.name.length > 255 || row.price === null) {
      return { ...base, status: "invalid" };
    }
    if (candidates.length > 1) return { ...base, status: "ambiguous" };
    if ((frequency.get(row.name) ?? 0) > 1) return { ...base, status: "duplicate" };
    if (candidates.length === 0) return { ...base, status: "missing" };
    const variant = candidates[0];
    return {
      ...base,
      currentPrice: variant.price,
      variantId: variant.id,
      status: variant.price === row.price ? "same" : "change",
    };
  });
}
