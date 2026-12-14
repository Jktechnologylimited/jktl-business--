"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { SearchInput } from "@/components/app/search-input";
import { FilterTabs } from "@/components/app/filter-tabs";
import { StatusPill, type Tone } from "@/components/app/status-pill";
import { EmptyState } from "@/components/app/empty-state";
import { formatKobo, formatGb, formatRelativeDay } from "@/lib/format";
import { getIndustry } from "@/lib/industry";
import type { AdminBusinessRow } from "@/lib/db/admin";
import type { BusinessType } from "@/lib/types";
import { BusinessRowActions } from "./business-row-actions";
import { BusinessAddresses } from "./business-addresses";

const ROOT_DOMAIN = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "jktl.com.ng";
const ALL = "all";

const SUBSCRIPTION_META: Record<AdminBusinessRow["subscriptionStatus"], { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "success" },
  past_due: { label: "Past due", tone: "danger" },
  canceled: { label: "Canceled", tone: "warning" },
  inactive: { label: "Inactive", tone: "warning" },
};

export function AdminBusinessTable({ businesses, canCreateClientWebsite = false, canRenameAddresses = false }: { businesses: AdminBusinessRow[]; canCreateClientWebsite?: boolean; canRenameAddresses?: boolean }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<string>(ALL);

  const typeOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const b of businesses) seen.add(b.businessType);
    return [{ value: ALL, label: "All types" }, ...Array.from(seen).map((t) => ({ value: t, label: getIndustry(t as BusinessType).label }))];
  }, [businesses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return businesses.filter((b) => {
      if (type !== ALL && b.businessType !== type) return false;
      if (!q) return true;
      return [b.displayName, b.organizationName, b.subdomain].join(" ").toLowerCase().includes(q);
    });
  }, [businesses, query, type]);

  if (businesses.length === 0) {
    return <EmptyState title="No business accounts yet" description={canCreateClientWebsite ? "New Business signups appear here automatically. Prepare a template site in Client websites, or use Custom Projects for custom-built work." : "New Business signups appear here automatically."} action={canCreateClientWebsite ? <Link href="/admin/client-websites?new=1" className="font-semibold text-primary-strong underline">Create a client website</Link> : undefined} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput value={query} onChange={setQuery} placeholder="Search by business name or address" />
      </div>
      <FilterTabs options={typeOptions} value={type} onChange={setType} />

      {filtered.length === 0 ? (
        <EmptyState title="No matching businesses" description="Try another name or clear the search and business-type filter."
          action={<button className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" onClick={() => { setQuery(""); setType(ALL); }}>Clear filters</button>} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-surface text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Storage</th>
                <th className="px-4 py-3">Customers</th>
                <th className="px-4 py-3">Bookings</th>
                <th className="px-4 py-3">Sales</th>
                <th className="px-4 py-3">Revenue</th>
                <th className="px-4 py-3">Last active</th>
                <th className="px-4 py-3">Signed up</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((b) => {
                const sub = SUBSCRIPTION_META[b.subscriptionStatus];
                const siteUrl = b.subdomain ? `https://${b.subdomain}.${ROOT_DOMAIN}` : "";
                return (
                  <tr key={b.organizationId} className="hover:bg-surface/60">
                    <td className="px-4 py-3">
                      <div className="font-medium text-ink">{b.displayName || b.organizationName}</div>
                      <div className="text-xs text-ink-muted">{b.subdomain ? `${b.subdomain}.${ROOT_DOMAIN}` : "No primary website address"}</div>
                      <div className="mt-1 flex flex-col gap-0.5 text-[11px] text-ink-faint">
                        {b.billingEmail && <a href={"mailto:"+b.billingEmail} className="text-blue-600 hover:underline">Billing: {b.billingEmail}</a>}
                        {b.ownerEmail || b.email ? (
                          <a href={`mailto:${b.ownerEmail || b.email}`} className="hover:text-primary hover:underline">
                            {b.ownerEmail || b.email}
                            {b.ownerEmail && b.email && b.ownerEmail !== b.email ? ` (public: ${b.email})` : ""}
                          </a>
                        ) : (
                          <span className="text-danger">No email on file</span>
                        )}
                        {b.phone ? (
                          <a href={`tel:${b.phone}`} className="hover:text-primary hover:underline">{b.phone}</a>
                        ) : (
                          <span>No phone on file</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{getIndustry(b.businessType as BusinessType).label}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        {b.clientStatus && <StatusPill tone={b.clientStatus === "ACTIVE" ? "success" : "warning"}>{b.clientStatus === "ACTIVE" ? "Active client" : b.clientStatus === "PAUSED" ? "Client paused" : "Client closed"}</StatusPill>}
                        {(!b.clientStatus || b.subscriptionStatus !== "inactive") && <StatusPill tone={sub.tone}>{sub.label}</StatusPill>}
                        {b.published ? <span className="text-[11px] text-ink-faint">Published</span> : <span className="text-[11px] text-ink-faint">Not published</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      <div>{formatGb(b.storageUsedBytes)} / {formatGb(b.storageLimitBytes)}</div>
                      {b.overageKobo > 0 ? (
                        <div className="text-[11px] text-danger">+{formatKobo(b.overageKobo)}/cycle overage</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{b.customersCount.toLocaleString()}</td>
                    <td className="px-4 py-3 text-ink-muted">{b.bookingsCount.toLocaleString()}</td>
                    <td className="px-4 py-3 text-ink-muted">{b.salesCount.toLocaleString()}</td>
                    <td className="px-4 py-3 font-medium text-ink">{formatKobo(b.totalRevenueKobo)}</td>
                    <td className="px-4 py-3 text-ink-muted">{b.lastActiveAt ? formatRelativeDay(b.lastActiveAt) : "Never"}</td>
                    <td className="px-4 py-3 text-ink-muted">{formatRelativeDay(b.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1.5">
                        {b.published && siteUrl ? (
                          <a
                            href={siteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            View site <ExternalLink className="size-3" />
                          </a>
                        ) : null}
                        <BusinessRowActions
                          organizationId={b.organizationId}
                          businessName={b.displayName || b.organizationName}
                        />
                        {canRenameAddresses && <BusinessAddresses organizationId={b.organizationId} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
