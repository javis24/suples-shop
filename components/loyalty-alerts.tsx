"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./loyalty-promotions.module.css";
type Alerts = { alerts: { phone: string; purchases: number; recent: { id: number; orderNumber: string; customerName: string; status: string; paymentStatus: string } | null }[]; total: number; page: number; hasMore: boolean; threshold: number; days: number };
export function LoyaltyAlerts({ compact = false }: { compact?: boolean }) {
  const [data,setData] = useState<Alerts | null>(null);
  const [page,setPage] = useState(1);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(`/api/admin/promotions/alerts?page=${page}`,{cache:"no-store",signal:controller.signal}).then(async response=>{
      const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message || "No fue posible revisar las alertas.");
      if(!controller.signal.aborted){setData(payload.data);setError("");}
    }).catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error ? cause.message : "No fue posible revisar las alertas.");});
    return()=>controller.abort();
  },[page,revision]);
  return <section className={styles.panel}><header><h2>Alertas de clientes frecuentes</h2><button type="button" onClick={()=>{setData(null);setRevision(value=>value+1);}}>Actualizar</button></header>
    <p>3 compras pagadas y entregadas en 90 días. La alerta se muestra en el panel; el administrador autoriza cada descuento. No se envían mensajes automáticamente.</p>
    {error ? <p role="alert" className={styles.error}>{error}</p> : !data ? <p role="status">Revisando historial…</p> : <><p role="status"><strong>{data.total} clientes cumplen la condición.</strong></p>
      {compact ? <Link href="/dashboard/promotions">Revisar clientes y promociones →</Link> : <>
        {!data.alerts.length ? <p>Todavía no hay clientes con tres compras dentro del periodo.</p> : data.alerts.map(row=><article className={styles.alertRow} key={row.phone}><div><strong>{row.recent?.customerName || "Cliente"}</strong><p>WhatsApp: {row.phone} · {row.purchases} compras completadas</p><small>Verifica que sea la misma persona antes de autorizar el descuento.</small></div>{row.recent ? <Link href={`/dashboard/orders?order=${row.recent.id}`}>Revisar {row.recent.orderNumber}</Link> : null}</article>)}
        <div className={styles.actions}><button type="button" disabled={page===1} onClick={()=>{setData(null);setPage(value=>value-1);}}>Anterior</button><span>Página {page}</span><button type="button" disabled={!data.hasMore} onClick={()=>{setData(null);setPage(value=>value+1);}}>Siguiente</button></div>
      </>}
    </>}
  </section>;
}
