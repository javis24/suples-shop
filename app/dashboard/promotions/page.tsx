import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AdminSidebar } from "@/components/admin-sidebar";
import { LoyaltyAlerts } from "@/components/loyalty-alerts";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Promociones para clientes frecuentes", robots: { index: false, follow: false } };
export default async function PromotionsPage() {
  const user=await getCurrentUser(); if(!user)redirect("/dashboard"); if(user.role!=="ADMIN")notFound();
  return <main className="admin-shell"><AdminSidebar active="promotions" user={user} /><section className="admin-content"><header className="admin-topbar"><div><h1>Promociones para clientes frecuentes</h1><p>Beneficio de $50 por unidad seleccionada, autorizado en cada pedido.</p></div></header><LoyaltyAlerts /><p>Abre un pedido pendiente desde Pedidos para elegir los productos. Los pedidos pagados y entregados solo sirven para comprobar el historial; su importe no se modifica.</p></section></main>;
}
