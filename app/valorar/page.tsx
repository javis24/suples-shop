import type { Metadata } from "next";
import { ReviewInvitationClient } from "@/components/review-invitation-client";
export const metadata: Metadata = { title: "Valorar mi compra", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function ReviewPurchasePage() { return <ReviewInvitationClient />; }
