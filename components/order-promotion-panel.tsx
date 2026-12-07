"use client";
import { useEffect, useState } from "react";
import styles from "./loyalty-promotions.module.css";
type Eligibility = { purchases: number; threshold: number; days: number; eligible: boolean; editable: boolean; updatedAt: string; discount: number; subtotal: number; total: number; promotion: { active: boolean; variantIds: number[]; amount: string | number } | null; items: { variantId: number | null; productName: string; variantName: string | null; quantity: number; unitPrice: number }[] };
const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
export function OrderPromotionPanel({ orderId, onChanged }: { orderId: number; onChanged: () => void }) {
  const [data, setData] = useState<Eligibility | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [verified, setVerified] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/promotions/orders/${orderId}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message || "No fue posible consultar la promoción.");
      if (!controller.signal.aborted) { setData(payload.data); setSelected(payload.data.promotion?.active ? payload.data.promotion.variantIds : []); setError(""); }
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible consultar la promoción."); });
    return () => controller.abort();
  }, [orderId, revision]);
  const savings = data?.items.reduce((sum,item) => sum + (selected.includes(item.variantId ?? -1) ? item.quantity * 50 : 0), 0) || 0;
  async function save(action: "apply" | "remove") {
    if (!data || busy) return; setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/admin/promotions/orders/${orderId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, variantIds: action === "apply" ? selected : [], expectedUpdatedAt: data.updatedAt, verifiedCustomer: verified, note }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message || "No fue posible guardar el descuento.");
      setNotice(action === "apply" ? "Descuento autorizado. Prepara un nuevo mensaje de WhatsApp con el total actualizado." : "Descuento retirado. El catálogo y el inventario no cambiaron.");
      setRevision(value => value + 1); setVerified(false); onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "No fue posible guardar el descuento."); }
    finally { setBusy(false); }
  }
  return <section className={styles.panel} aria-label="Promoción de cliente frecuente"><header><h3>Cliente frecuente · $50 por unidad</h3><button type="button" disabled={busy} onClick={() => { setData(null); setVerified(false); setRevision(value=>value+1); }}>Actualizar revisión</button></header>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}
    {!data && !error ? <p role="status">Consultando compras anteriores…</p> : data ? <>
      <p className={data.eligible ? styles.alert : ""}>{data.eligible ? "◆ Cliente frecuente: " : "Compras registradas: "}{data.purchases} compras pagadas y entregadas en los últimos {data.days} días. Se requieren {data.threshold}.</p>
      <p>Verifica la identidad: el historial se agrupa por WhatsApp, que puede ser compartido. Solo cuentan pedidos web; no incluye ventas de mostrador que no estén en la tienda.</p>
      {data.promotion?.active ? <p><strong>Descuento aplicado: {money.format(data.discount)} · Total actual: {money.format(data.total)}</strong></p> : null}
      {!data.editable ? <p>El pedido está bloqueado para cambios de importe: revisa su pago, envío, conciliación con Microsip o ligas de cobro.</p> : <fieldset disabled={busy} className={styles.form}><legend>Selecciona productos guardados en el pedido</legend>
        {data.items.map((item,index) => <label className={styles.check} key={item.variantId ?? index}><input type="checkbox" disabled={!data.eligible || !item.variantId || item.unitPrice < 50} checked={selected.includes(item.variantId ?? -1)} onChange={event => { const id=item.variantId!; setSelected(current => event.target.checked ? [...current,id] : current.filter(value=>value!==id)); }} /><span>{item.productName}{item.variantName ? ` · ${item.variantName}` : ""}<small>{item.quantity} unidades × {money.format(item.unitPrice)} · Descuento: {money.format(50*item.quantity)}{item.unitPrice < 50 ? " · No elegible: precio menor a $50" : ""}</small></span></label>)}
        <p><strong>Descuento seleccionado: {money.format(savings)}</strong>. No se acumula con cupones u otras promociones. Seleccionar una línea aplica $50 a cada unidad de esa presentación.</p>
        <label className={styles.check}><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)} />Verifiqué que las compras corresponden a este cliente.</label>
        <label>Motivo o referencia de autorización<input value={note} onChange={event=>setNote(event.target.value)} minLength={3} maxLength={180} placeholder="Ej. Historial revisado con el cliente" /></label>
        <div className={styles.actions}><button type="button" disabled={!data.eligible || !selected.length || !verified || note.trim().length < 3} onClick={()=>void save("apply")}>{busy ? "Guardando…" : "Autorizar descuento"}</button><button type="button" disabled={!data.promotion?.active || note.trim().length < 3} onClick={()=>void save("remove")}>Retirar descuento</button></div>
        <small>Guarda primero los cambios de productos. Si necesitas editarlos después, retira el descuento, guarda los productos y autorízalo nuevamente.</small>
      </fieldset>}
    </> : null}
  </section>;
}
