import readExcelFile from "read-excel-file/node";
import { Prisma } from "@/app/generated/prisma/client";
import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { fileHash, reviewToken, verifyReview } from "@/lib/import-reconciliation";
import { lockInventory } from "@/lib/inventory-lock";
import { type CatalogPrice, type PriceInput, reviewExactPrices } from "@/lib/price-only-import";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

const catalogChanged = "Cambió el archivo o el catálogo, o venció la revisión. Vuelve a revisar el Excel.";

async function readPrices(bytes: Buffer): Promise<PriceInput[]> {
  let rows: unknown[][] | undefined;
  try {
    rows = (await readExcelFile(bytes, { trim: false }))[0]?.data;
  } catch {
    throw new ApiError(422, "No se pudo leer el archivo. Guarda la lista como Excel (.xlsx).");
  }

  const header = rows?.[0]?.map(value => typeof value === "string" ? value.trim().toLowerCase() : "");
  if (!rows || !header || !["producto", "artículo"].includes(header[0]) ||
      !["precio", "precio de lista"].includes(header[1])) {
    throw new ApiError(422, "La primera fila debe tener Producto en la columna A y Precio en la columna B.");
  }

  const inputs = rows.slice(1).flatMap(([nameCell, priceCell], index) => {
    if ((nameCell == null || nameCell === "") && (priceCell == null || priceCell === "")) return [];
    const amount = typeof priceCell === "number" && Number.isFinite(priceCell)
      ? new Prisma.Decimal(priceCell).toDecimalPlaces(2).toNumber()
      : null;
    return [{
      row: index + 2,
      name: typeof nameCell === "string" ? nameCell : "",
      price: amount !== null && amount > 0 && amount <= 9_999_999_999.99 ? amount : null,
    }];
  });
  if (inputs.length === 0 || inputs.length > 5000) {
    throw new ApiError(422, "El archivo debe incluir entre 1 y 5,000 filas de precios.");
  }
  return inputs;
}

async function findPrices(input: PriceInput[], db: Prisma.TransactionClient) {
  const names = [...new Set(input.map(row => row.name).filter(name => name.trim() && name.length <= 255))];
  const catalog = new Map<number, CatalogPrice>();
  for (let index = 0; index < names.length; index += 250) {
    const inNames = names.slice(index, index + 250);
    const candidates = await db.productVariant.findMany({
      where: {
        active: true,
        product: { status: "ACTIVE" },
        OR: [
          { microsipName: { in: inNames } },
          { microsipName: null, product: { name: { in: inNames } } },
        ],
      },
      select: { id: true, microsipName: true, price: true, product: { select: { name: true } } },
    });
    for (const variant of candidates) {
      catalog.set(variant.id, {
        id: variant.id,
        name: variant.microsipName ?? variant.product.name,
        price: variant.price.toNumber(),
      });
    }
  }
  // The database may compare strings case-insensitively. The review compares the original strings.
  return reviewExactPrices(input, [...catalog.values()]);
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(["ADMIN", "STAFF"]);
    const data = await request.formData();
    const file = data.get("file");
    const mode = data.get("mode");
    if (mode !== "preview" && mode !== "apply") throw new ApiError(400, "Elige revisar o aplicar los precios.");
    if (!(file instanceof File) || !/\.xlsx$/i.test(file.name)) {
      throw new ApiError(400, "Selecciona un archivo Excel (.xlsx).");
    }
    if (file.size > 5 * 1024 * 1024) throw new ApiError(413, "El Excel no puede superar 5 MB.");

    const bytes = Buffer.from(await file.arrayBuffer());
    const inputs = await readPrices(bytes);
    const fingerprint = fileHash(bytes);
    const result = await prisma.$transaction(async tx => {
      if (mode === "apply") await lockInventory(tx);
      const rows = await findPrices(inputs, tx);
      const snapshot = "solo-precios:" + fileHash(Buffer.from(JSON.stringify(rows)));

      if (mode === "preview") {
        return { token: reviewToken(user.id, fingerprint, snapshot), rows };
      }

      try {
        verifyReview(String(data.get("reviewToken") ?? ""), user.id, fingerprint, snapshot);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) throw new ApiError(409, catalogChanged);
        throw error;
      }

      const history: Prisma.PriceHistoryCreateManyInput[] = [];
      const groups = new Map<number, number[]>();
      for (const row of rows) {
        if (row.status !== "change" || row.variantId === null || row.price === null || row.currentPrice === null) continue;
        const ids = groups.get(row.price) ?? [];
        ids.push(row.variantId);
        groups.set(row.price, ids);
        history.push({
          variantId: row.variantId,
          previousPrice: row.currentPrice,
          newPrice: row.price,
          reason: "Actualización de precios por nombre exacto",
          userId: user.id,
        });
      }
      for (const [price, ids] of groups) {
        const updated = await tx.productVariant.updateMany({ where: { id: { in: ids } }, data: { price } });
        if (updated.count !== ids.length) throw new ApiError(409, catalogChanged);
      }
      if (history.length) await tx.priceHistory.createMany({ data: history });
      return { updated: history.length };
    }, { timeout: 60000, maxWait: 10000 });
    return ok(result);
  } catch (error) {
    return handleApiError(error);
  }
}
