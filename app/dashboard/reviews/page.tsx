import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { reviewsEnabled } from "@/lib/engagement-api";
import { AdminSidebar } from "@/components/admin-sidebar";
import { ReviewsAdminClient } from "@/components/reviews-admin-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Administrar valoraciones", robots: { index: false, follow: false } };
export default async function ReviewsAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/dashboard");
  if (user.role !== "ADMIN") notFound();
  return <main className="admin-shell"><AdminSidebar active="reviews" user={user} /><section className="admin-content"><header className="admin-topbar"><div><Link href="/dashboard">← Panel de control</Link><h1>Valoraciones de productos</h1><p>Invitaciones de compra verificada y moderación de opiniones.</p></div></header><ReviewsAdminClient enabled={reviewsEnabled()} /></section></main>;
}
