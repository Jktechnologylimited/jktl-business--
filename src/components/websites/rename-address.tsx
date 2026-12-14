"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { renameBusinessWebsiteAction } from "@/lib/actions/multiple-website-actions";
import { addressSuggestions, websiteUrl } from "@/lib/websites/model";
import { AddressPicker, type AddressCheck } from "./address-picker";

export function RenameAddressForm({
  siteId,
  name,
  previousSubdomain,
  onDone,
  onCancel,
  checkAddress,
  renameAddress = renameBusinessWebsiteAction,
}: {
  siteId: string;
  name: string;
  previousSubdomain: string;
  onDone: (subdomain: string) => void;
  onCancel: () => void;
  checkAddress?: AddressCheck;
  renameAddress?: typeof renameBusinessWebsiteAction;
}) {
  const [slug, setSlug] = useState(previousSubdomain || addressSuggestions(name)[0] || "");
  const [availableSlug, setAvailableSlug] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkVersion, setCheckVersion] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const available = availableSlug === slug && slug !== previousSubdomain;
  const checkAvailability = useCallback((ok: boolean, checkedValue: string) => {
    setAvailableSlug(ok ? checkedValue : null);
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [reviewing]);

  async function confirmChange() {
    if (!reviewing || !available || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await renameAddress({
        siteId,
        subdomain: slug,
        previousSubdomain,
      });
      if (!result.ok) {
        setError(result.error);
        setAvailableSlug(null);
        setReviewing(false);
        setCheckVersion((current) => current + 1);
        return;
      }
      onDone(result.subdomain);
    } catch {
      setError("Could not change the address. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={id} className="my-5 min-w-0 space-y-4 rounded-xl border border-border bg-surface p-4">
      <h3 id={id} ref={heading} tabIndex={-1} className="font-semibold focus:outline-none">
        {reviewing ? "Confirm website address" : "Change free website address"}
      </h3>
      {reviewing ? (
        <div className="space-y-3 text-sm leading-7">
          {previousSubdomain && (
            <p className="break-all">Current address: <strong>{websiteUrl(previousSubdomain)}</strong></p>
          )}
          <p className="break-all">New address: <strong>{websiteUrl(slug)}</strong></p>
          <p>Confirm this exact address before saving.</p>
        </div>
      ) : (
        <AddressPicker
          key={checkVersion}
          value={slug}
          onChange={(value) => {
            setSlug(value);
            setAvailableSlug(null);
            setError("");
          }}
          exclude={siteId}
          businessName={name}
          onAvailable={checkAvailability}
          checkAddress={checkAddress}
        />
      )}
      <p className="text-sm leading-7 text-ink-muted">
        {previousSubdomain ? "Your old address will keep redirecting visitors to this website. " : "This reserves the address for your website. "}
        Your website ID, content and connected custom domain stay the same.
      </p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap gap-3">
        {reviewing ? (
          <>
            <button
              type="button"
              disabled={busy || !available}
              onClick={confirmChange}
              className="min-h-11 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
            >
              {busy ? "Saving address…" : "Confirm address change"}
            </button>
            <button type="button" disabled={busy} onClick={() => setReviewing(false)} className="min-h-11 rounded-full border border-border px-4 py-3 text-sm">
              Edit address
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={!available || busy}
            onClick={() => setReviewing(true)}
            className="min-h-11 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
          >
            Review address change
          </button>
        )}
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-full border border-border px-4 py-3 text-sm">
          Cancel
        </button>
      </div>
    </section>
  );
}
