"use client";

import { type FormEvent, useState } from "react";
import type { PriceReviewRow } from "@/lib/price-only-import";
import styles from "./catalog-import.module.css";

type Review = { token: string; rows: PriceReviewRow[] };
type PublicRow = PriceReviewRow;

const labels: Record<PublicRow["status"], string> = {
  change: "Listo para actualizar",
  same: "Mismo precio",
  missing: "Sin coincidencia vigente",
  ambiguous: "Varias coincidencias",
  duplicate: "Nombre repetido en el Excel",
  invalid: "Nombre o precio inválido",
};
const amount = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function PriceRows({ rows }: { rows: PublicRow[] }) {
  return <div className={styles.priceRows} role="region" aria-label="Detalle de los precios" tabIndex={0}>
    <table>
      <thead><tr><th>Fila</th><th>Producto</th><th>Precio actual</th><th>Precio nuevo</th><th>Resultado</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.row}>
        <td>{row.row}</td>
        <th scope="row">{row.name || "Sin nombre"}</th>
        <td>{row.currentPrice === null ? "—" : amount.format(row.currentPrice)}</td>
        <td>{row.price === null ? "—" : amount.format(row.price)}</td>
        <td>{labels[row.status]}{row.status === "ambiguous" ? ` (${row.matches})` : ""}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function PriceOnlyImport({ onImported }: { onImported: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const changes = review?.rows.filter(row => row.status === "change") ?? [];
  const same = review?.rows.filter(row => row.status === "same").length ?? 0;
  const issues = review?.rows.filter(row => row.status !== "change" && row.status !== "same") ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy || (review && !changes.length)) return;
    setBusy(true);
    setMessage("");
    const body = new FormData();
    body.set("file", file);
    body.set("mode", review ? "apply" : "preview");
    if (review) body.set("reviewToken", review.token);
    try {
      const response = await fetch("/api/imports/prices", { method: "POST", body });
      const payload = await response.json();
      if (!response.ok) {
        if (response.status === 409) setReview(null);
        throw new Error(payload.error?.message || "No fue posible procesar la lista.");
      }
      if (review) {
        setReview(null);
        setMessage(`Precios actualizados: ${payload.data.updated}. Filas que requieren revisión: ${issues.length}.`);
        await onImported();
      } else {
        setReview(payload.data as Review);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No fue posible actualizar los precios.");
    } finally {
      setBusy(false);
    }
  }

  return <details className={styles.priceOnly}>
    <summary>Actualizar solo precios</summary>
    <form className={styles.form} onSubmit={submit}>
      <p>Usa un Excel con <strong>Producto</strong> y <strong>Precio</strong> en las columnas A y B. La búsqueda se hace en el catálogo vigente y respeta mayúsculas, acentos, espacios y puntuación.</p>
      <label className={styles.field}>Lista de precios (.xlsx)
        <input type="file" accept=".xlsx" required disabled={busy} onChange={event => {
          setFile(event.target.files?.[0] ?? null);
          setReview(null);
          setMessage("");
        }} />
      </label>
      {review && <section className={styles.review} aria-label="Revisión de precios">
        <h3>Revisión de precios</h3>
        <p>{changes.length} por actualizar · {same} con el mismo precio · {issues.length} por revisar.</p>
        {changes.length === 0 && <p>{same > 0
          ? "Las coincidencias únicas ya tienen el precio del Excel."
          : "Ninguna fila tiene una coincidencia vigente única."}</p>}
        {issues.length > 0 && <section>
          <h4>Filas que requieren revisión</h4>
          <PriceRows rows={issues} />
        </section>}
        {changes.length > 0 && <details>
          <summary>Ver precios que se aplicarán ({changes.length})</summary>
          <PriceRows rows={changes} />
        </details>}
        <button className={styles.secondary} disabled={busy} type="button" onClick={() => {
          setReview(null);
          setMessage("");
        }}>Volver a revisar</button>
      </section>}
      <p className={styles.notice} role="status">{busy ? "Procesando la lista de precios…" : message}</p>
      <button className="primary-admin-action import-new-action" type="submit"
        disabled={busy || !file || Boolean(review && !changes.length)}>
        {review ? (changes.length ? `Aplicar cambios de precio (${changes.length})` : "Sin cambios de precio") : "Revisar lista de precios"}
      </button>
    </form>
  </details>;
}
