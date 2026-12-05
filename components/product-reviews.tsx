"use client";

import { useEffect, useState } from "react";
import styles from "./product-tools.module.css";

type Review = { id: number; rating: number; displayName: string; comment: string; createdAt: string };
type ReviewsData = { enabled: boolean; reviews: Review[]; count: number; average: number | null; hasMore: boolean };

export function ProductReviews({ productId }: { productId: number }) {
  const [selection, setSelection] = useState({ productId, page: 1 });
  const page = selection.productId === productId ? selection.page : 1;
  const [data, setData] = useState<ReviewsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true); setError("");
    fetch(`/api/product-reviews?productId=${productId}&page=${page}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible consultar las valoraciones.");
      if (!controller.signal.aborted) setData(payload.data);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible consultar las valoraciones."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [productId, page]);
  if (data?.enabled === false && !error) return null;
  return <section id="opiniones" className={styles.reviews} aria-labelledby="reviews-heading"><h2 id="reviews-heading">Valoraciones del producto</h2>
    {loading ? <p role="status">Consultando opiniones…</p> : error ? <p role="alert">{error}</p> : data ? <>
      <p className={styles.reviewSummary}>{data.count && data.average !== null ? `★ ${data.average.toFixed(1)} / 5 · ${data.count} valoraciones` : "Este producto todavía no tiene valoraciones publicadas."}</p>
      <p className={styles.note}>Opiniones de compras verificadas, revisadas antes de publicarse. Si tu pedido ya fue pagado y entregado, solicita a la tienda tu enlace privado para valorar sus productos.</p>
      {data.reviews.map(review => <article key={review.id} className={styles.review}><header><strong>{review.displayName}</strong><span>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)} <span className={styles.srOnly}>{review.rating} de 5 estrellas</span></span></header><small>Compra verificada · {new Date(review.createdAt).toLocaleDateString("es-MX")}</small><p>{review.comment}</p></article>)}
      {(page > 1 || data.hasMore) ? <div className={styles.pagination}><button type="button" disabled={page <= 1} onClick={() => setSelection({ productId, page: page - 1 })}>Anterior</button><span>Página {page}</span><button type="button" disabled={!data.hasMore} onClick={() => setSelection({ productId, page: page + 1 })}>Siguiente</button></div> : null}
    </> : null}
  </section>;
}
