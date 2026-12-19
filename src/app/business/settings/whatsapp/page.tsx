import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSql } from "@/lib/db/client";
import { productCapabilities } from "@/lib/product-capabilities";
import { automationReadiness } from "@/lib/whatsapp/readiness-model";
import { readWhatsappConnection } from "@/lib/whatsapp/readiness-store";
import { WhatsappConnectionSettings } from "@/components/settings/whatsapp-connection";

export const dynamic = "force-dynamic";
export const metadata = { title: "WhatsApp setup | JKTL Business", robots: { index: false, follow: false } };

export default async function WhatsappSetupPage() {
  const account = await getSession();
  if (!account) redirect("/login");
  let initial;
  try {
    initial = await readWhatsappConnection((sql, params) => getSql().query(sql, params), account);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "Only the business owner can manage WhatsApp connections.") throw error;
    return <section className="mx-auto max-w-2xl rounded-xl border border-border p-5"><h1 className="text-xl font-semibold">WhatsApp setup</h1><p className="mt-3 text-sm leading-6">Only the business owner can manage a WhatsApp account connection.</p><Link href="/business/website" className="mt-3 inline-block text-sm text-primary underline">Back to websites</Link></section>;
  }
  return <WhatsappConnectionSettings initial={initial} reason={automationReadiness(productCapabilities()).reason}/>;
}
