import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ShopChatbot } from "@/components/shop-chatbot";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prueba del asistente de compras", robots: { index: false, follow: false } };

export default async function ChatbotPage() {
  if (process.env.CHATBOT_ENABLED !== "true") notFound();
  const user = await getCurrentUser();
  if (!user) redirect("/dashboard");
  if (user.role !== "ADMIN") notFound();
  return <ShopChatbot />;
}
