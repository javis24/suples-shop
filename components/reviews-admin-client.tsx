"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import styles from "./product-tools.module.css";

type Review = { id: number; rating: number; displayName: string; comment: string; status: "PENDING" | "APPROVED" | "REJECTED"; moderationNote: string | null; createdAt: string; product: { name: string; slug: string }; invitation: { order: { orderNumber: string; status: string; paymentStatus: string } } };

export function ReviewsAdminClient({ enabled }: { enabled: boolean }) {
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ reviews: Review[]; total: number; hasMore: boolean } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [revision, setRevision] = useState(0);
  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/admin/product-reviews?status=${status}&page=${page}`, { cache: "no-store", signal });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible cargar las valoraciones.");
      if (!signal.aborted) setData(payload.data);
    } catch (cause) { if (!signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible cargar las valoraciones."); }
    finally { if (!signal.aborted) setLoading(false); }
  }, [status, page]);
  // Synchronize the remote list when its filters or moderation revision change.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!enabled) return; const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [enabled, load, revision]);

  async function invitation(action: "create" | "revoke") {
    if (busy) return; setBusy(true); setError(""); setNotice(""); setUrl("");
    try {
      const response = await fetch("/api/admin/review-invitations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderNumber: orderNumber.trim(), action }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible preparar la invitación.");
      if (payload.data.path) { setUrl(new URL(payload.data.path, window.location.origin).href); setNotice("Enlace creado. Cópialo y compártelo únicamente con el comprador; vence en 30 días. Un enlace anterior de ese pedido deja de funcionar."); }
      else setNotice("El enlace fue revocado. Las reseñas existentes conservan su moderación.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No fue posible preparar la invitación."); }
    finally { setBusy(false); }
  }
  async function moderate(review: Review, next: Review["status"]) {
    if (busy) return; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/product-reviews/${review.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next, note: notes[review.id] ?? review.moderationNote ?? "" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible moderar la reseña.");
      setRevision(value => value + 1); setNotice("Moderación guardada. Actualiza la página pública para ver el cambio.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No fue posible moderar la reseña."); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void invitation("create"); }
  if (!enabled) return <section className={styles.card}><h2>Valoraciones pendientes de activar</h2><p>Aplica la migración de reseñas, genera Prisma Client y configura PRODUCT_REVIEWS_ENABLED=true antes de habilitar este módulo.</p></section>;
  return <div className={styles.adminReviews}>
    <section className={styles.card}><h2>Invitar a valorar una compra</h2><p>Utiliza el folio de un pedido pagado y entregado. El enlace permite valorar solo sus productos; no se envía ningún mensaje automáticamente.</p><form className={styles.inlineForm} onSubmit={submit}><label>Folio del pedido<input value={orderNumber} onChange={e => setOrderNumber(e.target.value)} required minLength={3} maxLength={40} placeholder="SS-…" /></label><button type="submit" disabled={busy}>Crear enlace privado</button><button type="button" disabled={busy || orderNumber.trim().length < 3} onClick={() => void invitation("revoke")}>Revocar enlace</button></form>{url ? <div className={styles.linkBox}><label>Enlace para el comprador<input readOnly value={url} onFocus={e => e.target.select()} /></label><button type="button" onClick={() => { void navigator.clipboard.writeText(url).then(() => setNotice("Enlace copiado. Compártelo únicamente con el comprador.")).catch(() => setNotice("Selecciona el enlace y cópialo manualmente.")); }}>Copiar enlace</button></div> : null}</section>
    {notice ? <p className={styles.success} role="status">{notice}</p> : null}{error ? <p className={styles.error} role="alert">{error}</p> : null}
    <div className={styles.pageControls}><label>Estado <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="PENDING">Pendientes</option><option value="APPROVED">Publicadas</option><option value="REJECTED">No publicadas</option></select></label><button type="button" onClick={() => setRevision(value => value + 1)} disabled={loading}>Actualizar</button></div>
    {loading ? <p role="status">Cargando valoraciones…</p> : data ? <><p>{data.total} valoraciones · Página {page}</p>{!data.reviews.length ? <p>No hay valoraciones en este estado.</p> : data.reviews.map(review => <article className={styles.review} key={review.id}><header><h2><Link href={`/productos/${review.product.slug}`} target="_blank" rel="noreferrer">{review.product.name}</Link></h2><strong>{review.rating} / 5 ★</strong></header><p>{review.displayName} · Pedido {review.invitation.order.orderNumber} · {new Date(review.createdAt).toLocaleDateString("es-MX")}</p><p>{review.comment}</p><small>Pedido: {review.invitation.order.status} / {review.invitation.order.paymentStatus}</small><label>Nota interna de moderación<textarea value={notes[review.id] ?? review.moderationNote ?? ""} onChange={e => setNotes(current => ({ ...current, [review.id]: e.target.value }))} maxLength={500} rows={2} /></label><div className={styles.actions}><button type="button" disabled={busy || review.status === "APPROVED"} onClick={() => void moderate(review, "APPROVED")}>Aprobar y publicar</button><button type="button" disabled={busy || review.status === "REJECTED"} onClick={() => void moderate(review, "REJECTED")}>No publicar / ocultar</button><button type="button" disabled={busy || review.status === "PENDING"} onClick={() => void moderate(review, "PENDING")}>Volver a pendiente</button></div></article>)}<div className={styles.pagination}><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>Anterior</button><span>Página {page}</span><button type="button" disabled={!data.hasMore || loading} onClick={() => setPage(value => value + 1)}>Siguiente</button></div></> : null}
  </div>;
}
