"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useCart } from "@/components/cart-provider";
import type { ChatReply, SearchPlan } from "@/lib/shop-chat";
import styles from "./shop-chatbot.module.css";

type Entry = { id: number; role: "user" | "assistant"; text: string; reply?: ChatReply };
const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const categories = ["Proteína", "Creatina", "Vitaminas", "Accesorios"];
const welcome: Entry = { id: 0, role: "assistant", text: "Hola. Te ayudo a encontrar productos por categoría, marca, sabor y presupuesto. ¿Qué estás buscando?" };

export function ShopChatbot({ publicView = false, onClose }: { publicView?: boolean; onClose?: () => void }) {
  const { addItem, openCart, items, itemCount } = useCart();
  const [entries, setEntries] = useState<Entry[]>([welcome]);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [mode, setMode] = useState<"ai" | "guided">("ai");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<SearchPlan | undefined>();
  const [notice, setNotice] = useState("");
  const busyRef = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const sequence = useRef(1);

  useEffect(() => { const log = end.current?.parentElement; if (log) log.scrollTop = log.scrollHeight; }, [entries, busy]);
  useEffect(() => () => abort.current?.abort(), []);

  async function send(text: string, guided = false, fresh = false) {
    if (busyRef.current || !consent || !text.trim()) return;
    busyRef.current = true;
    setBusy(true); setError(""); setNotice(""); setMessage("");
    setEntries(current => [...current.slice(-19), { id: sequence.current++, role: "user", text: text.trim() }]);
    abort.current = new AbortController();
    const timer = setTimeout(() => abort.current?.abort(), 28000);
    try {
      const response = await fetch(publicView ? "/api/shop-assistant" : "/api/chatbot", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: abort.current.signal,
        body: JSON.stringify({ message: text.trim(), consent, mode: guided ? "guided" : mode, previous: fresh || !plan ? undefined : { terms: plan.terms, maxPrice: plan.maxPrice } }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible consultar el asistente.");
      const reply = payload.data as ChatReply;
      setEntries(current => [...current.slice(-19), { id: sequence.current++, role: "assistant", text: reply.message, reply }]);
      if (reply.plan.intent === "search") setPlan(reply.plan);
      if (reply.notice) { setNotice(reply.notice); setMode("guided"); }
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== "AbortError" ? cause.message : "La consulta tardó demasiado. Puedes volver a intentar en modo Sin IA.");
    } finally {
      clearTimeout(timer); busyRef.current = false; setBusy(false); input.current?.focus({ preventScroll: true });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void send(message); }
  function reset() { if (busyRef.current) return; setEntries([welcome]); setPlan(undefined); setMessage(""); setError(""); setNotice(""); input.current?.focus(); }

  return (
    <div className={publicView ? `${styles.page} ${styles.embedded}` : styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div>{!publicView ? <Link href="/dashboard" className={styles.back}>← Panel de administración</Link> : null}<p className={styles.eyebrow}>{publicView ? "SUPLES SHOP · TE AYUDAMOS A ELEGIR" : "SUPLES SHOP · PRUEBA PRIVADA"}</p><h1>Tu asistente de compras</h1><p>Encuentra tu producto y prepara el carrito.</p></div>
          <div className={styles.headerActions}><button type="button" className={styles.cart} onClick={() => { onClose?.(); openCart(); }}>Ver carrito <span>{itemCount}</span></button>{onClose ? <button type="button" className={styles.close} aria-label="Cerrar asistente" onClick={onClose}>×</button> : null}</div>
        </header>
        <section className={styles.consent} aria-labelledby="pilot-title">
          <strong id="pilot-title">{publicView ? "Encuentra opciones para tu compra" : "Prueba del administrador"}</strong>
          <p>{publicView ? "Busca por producto, marca, sabor o presupuesto. No escribas datos personales ni de salud. La IA solo recibe palabras reconocidas de productos; Google puede usarlas para mejorar sus servicios. No ofrecemos asesoría médica. Tus datos de entrega se solicitan al finalizar el pedido." : "Utiliza ejemplos ficticios y consultas de productos. No escribas nombres de clientes, teléfonos, domicilios, contraseñas o información de salud. En el nivel gratuito Google puede usar las consultas para mejorar sus productos. Este asistente no ofrece asesoría médica."}</p>
          <label><input type="checkbox" checked={consent} disabled={busy} onChange={e => { setConsent(e.target.checked); if (!e.target.checked) reset(); }} /> {publicView ? "Tengo 18 años o más y he leído el aviso de este asistente." : "Soy mayor de 18 años y usaré esta prueba sin datos personales ni de salud."}</label>
        </section>
        <section className={styles.chat} aria-label="Asistente de compras">
          <div className={styles.toolbar}>
            {publicView ? <span>Productos de la tienda · precios en MXN</span> : <label>Modo <select aria-label="Modo del asistente" value={mode} disabled={busy} onChange={e => setMode(e.target.value as "ai" | "guided")}><option value="ai">Con IA</option><option value="guided">Sin IA</option></select></label>}
            <button type="button" onClick={reset} disabled={busy}>Nueva búsqueda</button>
          </div>
          <div className={styles.messages} role="log" aria-label="Conversación" aria-live="polite" aria-busy={busy}>
            {entries.map(entry => <article key={entry.id} className={entry.role === "user" ? styles.user : styles.assistant}>
              <small>{entry.role === "user" ? "Tú" : "Asistente de Suples Shop"}</small><p>{entry.text}</p>
              {entry.reply?.plan.intent === "search" ? <p className={styles.filters}>Filtros: {entry.reply.plan.terms.join(" · ")}{entry.reply.plan.maxPrice !== null ? ` · Hasta ${money.format(entry.reply.plan.maxPrice)}` : ""}{!publicView ? ` · ${entry.reply.mode === "ai" ? "Interpretado con IA" : "Búsqueda sin IA"}` : ""}</p> : null}
              {entry.reply?.products.length ? <div className={styles.products}>{entry.reply.products.map(product => {
                const quantity = items.find(item => item.variantId === product.variantId)?.quantity ?? 0;
                return <div key={product.variantId} className={styles.product}>
                  <Link href={`/productos/${encodeURIComponent(product.slug)}`} target="_blank" rel="noopener noreferrer" className={styles.photo}>
                    {product.imageUrl && /^https?:\/\//i.test(product.imageUrl) ? <img src={product.imageUrl} alt={product.productName} loading="lazy" /> : <span>{product.productName.slice(0, 2)}</span>}
                  </Link>
                  <div className={styles.productInfo}><small>{product.brand || product.category}</small><h2>{product.productName}</h2><p>{product.variantName || product.sku}</p><strong>{money.format(product.price)}</strong><small>{product.stock} disponibles al consultar · {quantity} en carrito</small></div>
                  <button type="button" disabled={!consent || quantity >= Math.min(product.stock, 100)} onClick={() => { addItem(product); setNotice("Revisa el carrito para confirmar lo agregado, ajustar cantidades o quitar productos. Si existe un pedido pendiente, primero debes recuperarlo."); }}>Agregar 1</button>
                </div>;
              })}</div> : null}
            </article>)}
            {busy ? <p className={styles.loading} role="status">Buscando opciones disponibles…</p> : null}<div ref={end} />
          </div>
          <div className={styles.composer}>
            <div className={styles.chips} aria-label="Búsquedas rápidas sin IA">{categories.map(category => <button key={category} type="button" disabled={!consent || busy} onClick={() => void send(category, true, true)}>{category}</button>)}</div>
            {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
            <form onSubmit={submit}><label className={styles.srOnly} htmlFor="shop-chat-message">Escribe una búsqueda de productos</label><input ref={input} id="shop-chat-message" value={message} onChange={e => setMessage(e.target.value)} maxLength={300} disabled={!consent || busy} autoComplete="off" placeholder="Ej. proteína de chocolate por menos de $900" /><button type="submit" disabled={!consent || busy || !message.trim()}>Enviar</button></form>
            <p className={styles.footnote}>El carrito permite cambiar cantidades y eliminar productos. Los datos de entrega se capturan únicamente al finalizar el pedido. Abrir WhatsApp no envía el mensaje automáticamente.</p>
          </div>
        </section>
        {!publicView ? <footer className={styles.footer}><Link href="/">Ver tienda ↗</Link><span>Las compras de prueba registran pedidos reales. No finalices uno salvo que quieras crearlo.</span></footer> : null}
      </div>
    </div>
  );
}
