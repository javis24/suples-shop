"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./product-tools.module.css";

type Access = { products: { id: number; name: string; slug: string }[]; submitted: { productId: number; status: string }[]; expiresAt: string };

function ReviewForm({ product, token, done }: { product: Access["products"][number]; token: string; done: (id: number, status: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/product-reviews", { method: "POST", headers: { "Content-Type": "application/json" }, referrerPolicy: "no-referrer", body: JSON.stringify({ token, productId: product.id, rating: Number(form.get("rating")), displayName: String(form.get("displayName") || ""), comment: String(form.get("comment") || ""), publishConsent: form.get("publishConsent") === "on", website: String(form.get("website") || "") }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible guardar tu valoración.");
      done(product.id, payload.data.status);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No fue posible enviar la valoración."); }
    finally { setBusy(false); }
  }
  return <form className={styles.reviewForm} onSubmit={submit}><h2>{product.name}</h2><fieldset disabled={busy}><legend>Tu valoración</legend><div className={styles.starsInput}>{[1, 2, 3, 4, 5].map(value => <label key={value}><input type="radio" name="rating" value={value} required />{value} ★</label>)}</div><label>Alias público<input name="displayName" required minLength={2} maxLength={60} placeholder="Ej. Comprador" autoComplete="off" /></label><label>Tu experiencia con el producto<textarea name="comment" required minLength={10} maxLength={1500} rows={4} placeholder="Escribe tu experiencia sin teléfonos, correos, enlaces ni datos personales." /></label><div className={styles.honeypot} aria-hidden="true"><label>Dejar vacío<input name="website" tabIndex={-1} autoComplete="off" /></label></div><label className={styles.checkbox}><input type="checkbox" name="publishConsent" required /> Autorizo publicar este alias, calificación y comentario después de su revisión. No incluyo datos personales.</label></fieldset>{error ? <p role="alert" className={styles.error}>{error}</p> : null}<button type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar valoración"}</button></form>;
}

export function ReviewInvitationClient() {
  const [token, setToken] = useState("");
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const value = window.location.hash.slice(1);
    if (!/^[a-f0-9]{64}$/.test(value)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError("Abre el enlace privado que te proporcionó la tienda."); return;
    }
    setToken(value);
    const controller = new AbortController();
    fetch("/api/product-reviews/access", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal, body: JSON.stringify({ token: value }) }).then(async response => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible abrir el enlace.");
      if (!controller.signal.aborted) setAccess(payload.data);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible abrir el enlace."); });
    return () => controller.abort();
  }, []);
  return <main className={styles.page}><header className={styles.pageHeader}><div><Link href="/">← Volver a la tienda</Link><h1>Cuéntanos tu experiencia</h1><p>Tu enlace es personal. No lo compartas ni publiques capturas que lo muestren.</p></div></header>{error ? <p className={styles.error} role="alert">{error}</p> : !access ? <p role="status">Verificando tu enlace…</p> : <>
    <p>El enlace permite valorar una vez cada producto de tu pedido pagado y entregado. Las opiniones se revisan antes de publicarse. Vence el {new Date(access.expiresAt).toLocaleDateString("es-MX")}.</p>
    {!access.products.length ? <p>No hay productos publicados disponibles para valorar en este pedido.</p> : access.products.map(product => {
      const submitted = access.submitted.find(review => review.productId === product.id);
      return submitted ? <section className={styles.card} key={product.id}><h2>{product.name}</h2><p role="status">{submitted.status === "APPROVED" ? "Tu valoración fue publicada. Gracias." : submitted.status === "REJECTED" ? "Tu valoración fue revisada y no se publicó. Puedes consultar a la tienda." : "Recibimos tu valoración. Está pendiente de revisión."}</p></section> : <ReviewForm key={product.id} product={product} token={token} done={(productId, status) => setAccess(current => current ? { ...current, submitted: [...current.submitted, { productId, status }] } : current)} />;
    })}
  </>}</main>;
}
