import type { Metadata } from "next";
import { ProductSelectionPage } from "@/components/product-selection-page";
export const metadata: Metadata = { title: "Comparador de productos", robots: { index: false, follow: true } };
export default function ComparePage() { return <ProductSelectionPage kind="compare" />; }
