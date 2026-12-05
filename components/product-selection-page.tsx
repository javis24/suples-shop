"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart-provider";
import { ProductActions, ProductRating, ProductToolsNav, useProductTools } from "@/components/product-tools-provider";
import type { SelectionProduct, SelectionVariant } from "@/lib/product-engagement";
import styles from "./product-tools.module.css";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const variantLabel = (v: SelectionVariant) => [v.presentation, v.flavor].filter(Boolean).join(" · ") || v.sku;
const initialVariant = (p: SelectionProduct) => p.variants.find(v => v.stock > 0) || p.variants[0];

export function ProductSelectionPage({ kind }: { kind: "favorites" | "compare" }) {
  const tools = useProductTools();
  const { addItem, openCart, itemCount } = useCart();
  const ids = kind === "favorites" ? tools.favorites : tools.comparison;
  const key = ids.join(",");
  const [products, setProducts] = useState<SelectionProduct[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!tools.ready || !key) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true); setError("");
    fetch(`/api/product-selection?ids=${key}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || "No fue posible actualizar tu selección.");
      if (!controller.signal.aborted) { setProducts(payload.data); setLoadedKey(key); }
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible consultar el catálogo."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key, tools.ready, refresh]);
  const byId = new Map(products.map(product => [product.id, product]));
  const pending = tools.ready && !!ids.length && (loading || loadedKey !== key) && !error;
  function variant(product: SelectionProduct) { return product.variants.find(v => v.id === selected[product.id]) || initialVariant(product); }
  function add(product: SelectionProduct) {
    const v = variant(product);
    if (!v || v.stock < 1) return;
    addItem({ productId: product.id, variantId: v.id, slug: product.slug, productName: product.name, sku: v.sku, variantName: variantLabel(v), unit: v.unit, price: v.price, stock: v.stock, imageUrl: product.images[0]?.url ?? null });
    openCart();
  }
  function choice(product: SelectionProduct) { return <select aria-label={`Presentación de ${product.name}`} value={variant(product)?.id ?? ""} onChange={e => setSelected(current => ({ ...current, [product.id]: Number(e.target.value) }))}>{product.variants.map(v => <option key={v.id} value={v.id}>{variantLabel(v)}{v.stock < 1 ? " — Agotado" : ""}</option>)}</select>; }
  function picture(product: SelectionProduct) { return product.images[0] ? <img src={product.images[0].url} alt={product.images[0].alt || product.name} loading="lazy" /> : <span>{product.name.slice(0, 2)}</span>; }
  return <main className={styles.page}>
    <header className={styles.pageHeader}><div><Link href="/">← Volver a la tienda</Link><h1>{kind === "favorites" ? "Tus favoritos" : "Compara tus productos"}</h1><p>{kind === "favorites" ? "Tu selección se guarda en este navegador. Puedes elegir una presentación antes de comprar." : "Hasta tres productos, con el precio y la existencia de cada presentación elegida."}</p></div><button type="button" onClick={openCart}>Carrito ({itemCount})</button></header>
    <ProductToolsNav />
    <div className={styles.pageControls}><button type="button" disabled={!ids.length || loading} onClick={() => setRefresh(value => value + 1)}>{loading ? "Actualizando…" : "Actualizar precios y existencia"}</button>{kind === "compare" && ids.length ? <button type="button" onClick={tools.clearCompare}>Vaciar comparador</button> : null}</div>
    {!tools.ready || pending ? <p role="status">Consultando tu selección…</p> : null}
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    {tools.ready && !ids.length ? <section className={styles.empty}><h2>{kind === "favorites" ? "Todavía no has guardado favoritos" : "Elige productos para comparar"}</h2><p>Utiliza los botones de las tarjetas o de la ficha del producto.</p><Link href="/">Explorar catálogo</Link></section> : null}
    {tools.ready && !!ids.length && !pending && !error && kind === "favorites" ? <div className={styles.grid}>{ids.map(id => { const p = byId.get(id); return p ? <article className={styles.card} key={id}><Link href={`/productos/${p.slug}`} className={styles.photo}>{picture(p)}</Link><small>{p.brand?.name || p.category.name}</small><h2><Link href={`/productos/${p.slug}`}>{p.name}</Link></h2><ProductRating productId={id} />{choice(p)}<strong className={styles.price}>{money.format(variant(p)?.price ?? 0)}</strong><p>{variant(p)?.stock ?? 0} {variant(p)?.unit.toLowerCase()} disponibles</p><ProductActions productId={id} /><button type="button" disabled={!variant(p) || variant(p).stock < 1} onClick={() => add(p)}>Agregar al carrito</button></article> : <article className={styles.card} key={id}><h2>Producto no disponible</h2><p>Ya no está publicado en el catálogo.</p><button type="button" onClick={() => tools.toggleFavorite(id)}>Quitar de favoritos</button></article>; })}</div> : null}
    {tools.ready && !!ids.length && !pending && !error && kind === "compare" ? <div className={styles.tableScroll}><table className={styles.comparison}><caption>La comparación usa la presentación seleccionada. El precio y el stock se validan al registrar el pedido.</caption><thead><tr><th scope="col">Característica</th>{ids.map(id => { const p = byId.get(id); return <th scope="col" key={id}>{p ? <><Link href={`/productos/${p.slug}`} className={styles.photo}>{picture(p)}</Link><Link href={`/productos/${p.slug}`}>{p.name}</Link></> : "Producto no disponible"}<button type="button" aria-label={`Quitar ${p?.name || "producto"} del comparador`} onClick={() => tools.toggleCompare(id)}>Quitar</button></th>; })}</tr></thead><tbody>
      {[
        ["Presentación", (p: SelectionProduct) => choice(p)],
        ["Marca", (p: SelectionProduct) => p.brand?.name || "Sin especificar"],
        ["Categoría", (p: SelectionProduct) => p.category.name],
        ["Sabor", (p: SelectionProduct) => variant(p)?.flavor || "Sin especificar"],
        ["Contenido / presentación", (p: SelectionProduct) => variant(p)?.presentation || "Sin especificar"],
        ["Precio", (p: SelectionProduct) => <strong className={styles.price}>{money.format(variant(p)?.price ?? 0)}</strong>],
        ["Existencia", (p: SelectionProduct) => `${variant(p)?.stock ?? 0} ${variant(p)?.unit || "piezas"}`],
        ["Valoraciones", (p: SelectionProduct) => <ProductRating productId={p.id} />],
        ["Comprar", (p: SelectionProduct) => <button type="button" disabled={!variant(p) || variant(p).stock < 1} onClick={() => add(p)}>Agregar al carrito</button>],
      ].map(([label, render]) => <tr key={label as string}><th scope="row">{label as string}</th>{ids.map(id => <td key={id}>{byId.has(id) ? (render as (p: SelectionProduct) => React.ReactNode)(byId.get(id)!) : "—"}</td>)}</tr>)}
    </tbody></table></div> : null}
    {kind === "compare" ? <p className={styles.note}>Ingredientes, alérgenos y valores nutricionales no se comparan hasta contar con datos verificados de las etiquetas.</p> : null}
  </main>;
}
