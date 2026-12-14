"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { RenameAddressForm } from "@/components/websites/rename-address";
import {
  checkAdminWebsiteAddressAction,
  listAdminWebsiteAddressesAction,
  renameAdminWebsiteAddressAction,
} from "@/lib/actions/admin-website-address-actions";
import type { AddressCheck } from "@/components/websites/address-picker";

type Site = Awaited<ReturnType<typeof listAdminWebsiteAddressesAction>>[number];

function SiteAddress({ organizationId, site }: { organizationId: string; site: Site }) {
  const [editing, setEditing] = useState(false);
  const [subdomain, setSubdomain] = useState(site.subdomain);
  const router = useRouter();
  const checkAddress = useCallback<AddressCheck>(
    (value) => checkAdminWebsiteAddressAction(organizationId, site.id, value),
    [organizationId, site.id],
  );
  const renameAddress = useCallback(
    (input: { siteId: string; subdomain: string; previousSubdomain: string }) =>
      renameAdminWebsiteAddressAction({ ...input, organizationId }),
    [organizationId],
  );
  return (
    <div className="min-w-0 border-t border-border pt-3">
      <p className="text-xs font-semibold">{site.name}{site.id === "primary" ? " · Primary website" : ""}</p>
      <p className="mt-1 break-all text-xs text-ink-muted">
        {subdomain ? subdomain + "." + (process.env.NEXT_PUBLIC_ROOT_DOMAIN || "jktl.com.ng") : "No free website address reserved"}
      </p>
      {editing ? (
        <RenameAddressForm
          siteId={site.id}
          name={site.name}
          previousSubdomain={subdomain}
          checkAddress={checkAddress}
          renameAddress={renameAddress}
          onCancel={() => setEditing(false)}
          onDone={(value) => { setSubdomain(value); setEditing(false); router.refresh(); }}
        />
      ) : (
        <button type="button" className="mt-2 min-h-10 text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setEditing(true)}>
          {subdomain ? "Change free address" : "Choose free address"}
        </button>
      )}
    </div>
  );
}

export function BusinessAddresses({ organizationId }: { organizationId: string }) {
  const [open, setOpen] = useState(false);
  const [sites, setSites] = useState<Site[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    if (busy) return;
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (sites) return;
    setBusy(true);
    setError("");
    try { setSites(await listAdminWebsiteAddressesAction(organizationId)); }
    catch { setError("Could not load addresses. Check your owner access and try again."); }
    finally { setBusy(false); }
  }
  return (
    <div className="min-w-0">
      <button type="button" onClick={() => void toggle()} disabled={busy} aria-expanded={open} className="min-h-9 text-left text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">
        {busy ? "Loading website addresses…" : open ? "Close website addresses" : "Manage website addresses"}
      </button>
      {open && <div className="mt-2 w-80 max-w-full space-y-3 rounded-lg border border-border bg-paper p-3">
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        {sites?.map((site) => <SiteAddress key={site.id} organizationId={organizationId} site={site} />)}
        {sites?.length === 0 && <p className="text-xs text-ink-muted">No template websites on this account.</p>}
      </div>}
    </div>
  );
}
