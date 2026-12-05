import type { Metadata } from "next";
import { ProductSelectionPage } from "@/components/product-selection-page";
export const metadata: Metadata = { title: "Mis favoritos", robots: { index: false, follow: true } };
export default function FavoritesPage() { return <ProductSelectionPage kind="favorites" />; }
