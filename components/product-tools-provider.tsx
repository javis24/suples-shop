"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { FAVORITES_KEY, COMPARE_KEY, FAVORITES_LIMIT, COMPARE_LIMIT, savedProductIds, toggleProductId, type RatingSummary } from "@/lib/product-engagement";
import styles from "./product-tools.module.css";

type Context = {
  favorites: number[]; comparison: number[]; ready: boolean;
  toggleFavorite: (id: number) => void; toggleCompare: (id: number) => void;
  clearCompare: () => void; ratings: Record<number, RatingSummary | null>;
  ratingsEnabled: boolean | null; loadRatings: (ids: number[]) => void;
};
const ProductToolsContext = createContext<Context | null>(null);

export function ProductToolsProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<number[]>([]);
  const [comparison, setComparison] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [ratings, setRatings] = useState<Record<number, RatingSummary | null>>({});
  const [ratingsEnabled, setRatingsEnabled] = useState<boolean | null>(null);
  const queued = useRef(new Set<number>());
  const requested = useRef(new Set<number>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const off = useRef(false);
  const flush = useRef<() => void>(() => {});

  useEffect(() => {
    try {
      // Browser-only restoration keeps the initial server/client render equal.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFavorites(savedProductIds(localStorage.getItem(FAVORITES_KEY), FAVORITES_LIMIT));
      setComparison(savedProductIds(localStorage.getItem(COMPARE_KEY), COMPARE_LIMIT));
    } catch { setNotice("Tu navegador no permite guardar la selección. Podrás usarla mientras esta página permanezca abierta."); }
    setReady(true);
    function storage(event: StorageEvent) {
      if (event.key === FAVORITES_KEY || event.key === null) setFavorites(savedProductIds(event.newValue, FAVORITES_LIMIT));
      if (event.key === COMPARE_KEY || event.key === null) setComparison(savedProductIds(event.newValue, COMPARE_LIMIT));
    }
    window.addEventListener("storage", storage);
    return () => { window.removeEventListener("storage", storage); if (timer.current) clearTimeout(timer.current); timer.current = null; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); localStorage.setItem(COMPARE_KEY, JSON.stringify(comparison)); }
    catch { /* Memory-only selection remains usable. */ }
  }, [ready, favorites, comparison]);

  // Queue card requests so a catalogue of 30 products makes one ratings request,
  // rather than one database request per card. Only identifiers enter this cache.
  useEffect(() => {
    flush.current = () => {
      timer.current = null;
      const ids = [...queued.current].slice(0, 100);
      ids.forEach(id => queued.current.delete(id));
      if (!ids.length || off.current) return;
      void fetch(`/api/product-ratings?ids=${ids.join(",")}`, { cache: "no-store" }).then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error("ratings");
        off.current = !payload.data.enabled;
        setRatingsEnabled(payload.data.enabled);
        if (payload.data.enabled) setRatings(current => ({ ...current, ...Object.fromEntries((payload.data.ratings as RatingSummary[]).map(row => [row.productId, row])) }));
      }).catch(() => setRatings(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, null])) })))
        .finally(() => { if (queued.current.size && !off.current) timer.current = setTimeout(() => flush.current(), 50); });
    };
  }, []);

  const loadRatings = useCallback((ids: number[]) => {
    if (off.current) return;
    for (const id of ids) if (Number.isSafeInteger(id) && id > 0 && !requested.current.has(id)) { requested.current.add(id); queued.current.add(id); }
    if (queued.current.size && !timer.current) timer.current = setTimeout(() => flush.current(), 50);
  }, []);

  function toggleFavorite(id: number) {
    if (!ready) return;
    if (!favorites.includes(id) && favorites.length >= FAVORITES_LIMIT) { setNotice(`Puedes guardar hasta ${FAVORITES_LIMIT} favoritos.`); return; }
    setFavorites(current => toggleProductId(current, id, FAVORITES_LIMIT));
  }
  function toggleCompare(id: number) {
    if (!ready) return;
    if (!comparison.includes(id) && comparison.length >= COMPARE_LIMIT) { setNotice("Puedes comparar hasta tres productos. Quita uno para elegir otro."); return; }
    setComparison(current => toggleProductId(current, id, COMPARE_LIMIT));
  }
  return <ProductToolsContext.Provider value={{ favorites, comparison, ready, toggleFavorite, toggleCompare, clearCompare: () => setComparison([]), ratings, ratingsEnabled, loadRatings }}>
    {children}
    {notice ? <div className={styles.notice} role="status"><span>{notice}</span><button type="button" aria-label="Cerrar aviso de selección" onClick={() => setNotice("")}>×</button></div> : null}
  </ProductToolsContext.Provider>;
}

export function useProductTools() {
  const context = useContext(ProductToolsContext);
  if (!context) throw new Error("Se requiere ProductToolsProvider.");
  return context;
}

export function ProductToolsNav() {
  const { favorites, comparison } = useProductTools();
  return <nav className={styles.nav} aria-label="Tu selección de productos"><Link href="/favoritos">♡ Favoritos <span>{favorites.length}</span></Link><Link href="/comparar">⇄ Comparar <span>{comparison.length}/3</span></Link></nav>;
}

export function ProductActions({ productId }: { productId: number }) {
  const { favorites, comparison, ready, toggleFavorite, toggleCompare } = useProductTools();
  return <div className={styles.actions}><button type="button" disabled={!ready} aria-pressed={favorites.includes(productId)} onClick={() => toggleFavorite(productId)}>{favorites.includes(productId) ? "♥ Guardado" : "♡ Favorito"}</button><button type="button" disabled={!ready} aria-pressed={comparison.includes(productId)} onClick={() => toggleCompare(productId)}>{comparison.includes(productId) ? "✓ Comparando" : "⇄ Comparar"}</button></div>;
}

export function ProductRating({ productId }: { productId: number }) {
  const { ratings, ratingsEnabled, loadRatings } = useProductTools();
  useEffect(() => { loadRatings([productId]); }, [productId, loadRatings]);
  if (ratingsEnabled === false) return null;
  const summary = ratings[productId];
  if (summary === undefined) return <small className={styles.rating}>Consultando valoraciones…</small>;
  if (summary === null) return <small className={styles.rating}>Valoraciones no disponibles</small>;
  return <span className={styles.rating}>{summary.count && summary.average !== null ? <><span aria-hidden="true">★</span> {summary.average.toFixed(1)} / 5 ({summary.count})</> : "Sin valoraciones"}</span>;
}
