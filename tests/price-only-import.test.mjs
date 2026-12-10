import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { reviewExactPrices } = loadTs("lib/price-only-import.ts");
const listed = (row, name, price = 50) => ({ row, name, price });
const variant = (id, name, price = 10) => ({ id, name, price });

test("compares the entire original name including case, accents, punctuation and whitespace", () => {
  const catalog = [
    variant(1, "Fresa Ácida"),
    variant(2, "FRESA ÁCIDA"),
    variant(3, "Fresa Ácida  500 G"),
    variant(4, "Fresa Ácida 500 G."),
    variant(5, " Mango "),
  ];
  const rows = [
    listed(2, "Fresa Ácida"), listed(3, "FRESA ÁCIDA"), listed(4, "Fresa Acida"),
    listed(5, "Fresa Ácida 500 G"), listed(6, "Fresa Ácida 500 G."),
    listed(7, " Mango "), listed(8, "Mango"),
  ];
  const result = reviewExactPrices(rows, catalog);
  assert.deepEqual(result.map(row => row.variantId), [1, 2, null, null, 4, 5, null]);
  assert.deepEqual(result.map(row => row.status), ["change", "change", "missing", "missing", "change", "change", "missing"]);
});

test("leaves ambiguous, duplicate, invalid and unchanged rows out of price changes", () => {
  const result = reviewExactPrices([
    listed(2, "Ambiguo"), listed(3, "Repetido"), listed(4, "Repetido"),
    listed(5, "Sin cambios", 10), listed(6, "Incompleto", null),
  ], [
    variant(1, "Ambiguo"), variant(2, "Ambiguo"), variant(3, "Repetido"),
    variant(4, "Sin cambios"), variant(5, "Incompleto"),
  ]);
  assert.deepEqual(result.map(row => row.status), ["ambiguous", "duplicate", "duplicate", "same", "invalid"]);
  assert.equal(result[0].matches, 2);
  assert.equal(result[0].variantId, null);
});
