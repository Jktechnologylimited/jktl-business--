"use client";
import { useState } from "react";
import Image from "next/image";
import { ShieldCheck, ArrowUpRight, LoaderCircle } from "lucide-react";
import { priceNGN, WEBSITE_PLANS } from "@/lib/website-pricing";
import { startSalesCheckoutAction, checkSalesPaymentAction } from "@/lib/actions/sales-actions";

export function SalesCheckout({ token, name, planId, amount, paid, activation, paymentState, closed }: {
  token: string; name: string; planId: string; amount: number; paid: boolean; activation: string; paymentState: string; closed: boolean;
}) {
  const [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [state, setState] = useState({ paid, activation, paymentState });
  const plan = WEBSITE_PLANS.find(item => item.id === planId);
  async function pay() {
    setBusy(true); setError("");
    try { const result = await startSalesCheckoutAction(token, accepted); if (!result.ok) setError(result.error); else window.location.assign(result.url); }
    catch { setError("We could not confirm payment preparation. Use Check payment before trying again."); }
    finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setError("");
    try { const result = await checkSalesPaymentAction(token); if (!result.ok) setError(result.error); else setState({ paid: result.paid, activation: result.status, paymentState: result.paymentState }); }
    catch { setError("Payment confirmation is temporarily unavailable. Contact info@jktl.com.ng with your Paystack receipt."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-xl px-5 py-10 sm:py-16">
    <a href="https://jktl.com.ng" className="mb-8 inline-flex items-center gap-3 text-sm font-semibold"><Image unoptimized src="/jktl-logo.png" width={48} height={48} alt="JKTL" />JK Technology Limited</a>
    <section className="rounded-2xl border border-border bg-paper p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary-strong">Secure website plan payment</p>
      <h1 className="mt-3 text-3xl font-semibold">{name}</h1>
      <p className="mt-5 text-lg">{plan?.name || planId} · one year</p><p className="mt-2 text-4xl font-semibold">{priceNGN(amount)}</p>
      {state.paid ? <div role="status" className="mt-6 rounded-xl border border-success/30 bg-surface p-4 text-sm leading-7"><ShieldCheck className="mb-2 text-success" size={24} /><strong>{state.paymentState === "refunded" ? "Payment refunded." : state.paymentState === "disputed" ? "Payment under review." : "Payment verified."}</strong><p>{state.activation === "active" ? "Your plan is active. Use your secure owner invitation or your existing JKTL Business login to manage the website." : state.activation === "manual_review" ? "JKTL is reviewing your activation. Your payment record has been preserved; contact us for the next step." : "Your approved owner will receive a secure invitation to complete website handover. Check their inbox and spam folder."}</p></div> : <>
        <p className="mt-5 text-sm leading-7 text-ink-muted">Coverage lasts one year from verified payment. This link does not authorize automatic renewals. Domain registration, business email and custom work are separate unless included in your written agreement. The free website option remains available.</p>
        {!closed && <><label className="mt-6 flex items-start gap-3 text-sm leading-7"><input type="checkbox" className="mt-2" checked={accepted} onChange={e => setAccepted(e.target.checked)} />I am authorized to pay for this business. I accept the one-year prepaid plan and the <a href="https://jktl.com.ng/terms" target="_blank" rel="noopener noreferrer" className="text-primary-strong underline">JKTL terms</a>.</label><button disabled={busy || !accepted} onClick={pay} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary disabled:opacity-50">{busy ? <LoaderCircle size={18} className="animate-spin" /> : <ShieldCheck size={18} />}Continue to secure payment <ArrowUpRight size={18} /></button></>}
        {closed && <p className="mt-6 text-sm text-warning">This payment link is closed. Contact JKTL for an updated link or help with a payment already made.</p>}
      </>}
      <p className="mt-5 text-sm leading-7 text-ink-muted">Activation requires verified payment and the business owner’s secure acceptance. No password will be emailed.</p>
      <button disabled={busy} onClick={check} className="mt-4 min-h-11 rounded-lg border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? "Checking…" : "Already paid? Check payment"}</button>
      {error && <p role="alert" className="mt-4 text-sm leading-7 text-danger">{error}</p>}
      <p className="mt-6 text-sm">Need help? <a className="text-primary-strong underline" href="mailto:info@jktl.com.ng">info@jktl.com.ng</a></p>
    </section>
  </main>;
}
