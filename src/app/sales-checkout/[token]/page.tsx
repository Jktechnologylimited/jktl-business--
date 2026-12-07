import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicOrder, paymentsConfigured } from "@/lib/sales/service";
import { SalesCheckout } from "@/components/sales-engine/checkout";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Secure plan payment | JKTL", robots: { index: false, follow: false, noarchive: true }, referrer: "no-referrer" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token, row = await publicOrder(token);
  if (!row) notFound();
  return <SalesCheckout token={token} name={String(row.business_name)} planId={String(row.plan_id)} amount={Number(row.amount_kobo)} paid={Boolean(row.paid_at)} activation={String(row.activation_state)} paymentState={String(row.status)} closed={!paymentsConfigured() || !row.owner_active || Boolean(row.suppressed) || row.consent !== "granted" || new Date(String(row.expires_at)) <= new Date() || ["void", "refunded", "disputed"].includes(String(row.status))} />;
}
