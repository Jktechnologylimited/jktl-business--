import type { Metadata } from "next";
import Link from "next/link";
import {
  publicInvitation,
  invitationAccount,
} from "@/lib/client-websites/service";
import { ClientWebsiteInvitation } from "@/components/client-websites/invitation";
import { JktlWordmark } from "@/components/app/logo";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Accept your website | JKTL Business",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams,
    token = typeof params.token === "string" ? params.token : "";
  const draft = await publicInvitation(token);
  const account = draft ? await invitationAccount() : null;
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-5 py-10 sm:py-16">
      <JktlWordmark />
      {draft ? (
        <ClientWebsiteInvitation
          token={token}
          name={String(draft.business_name)}
          email={String(draft.owner_email)}
          subdomain={String(draft.preferred_subdomain)}
          accountExists={Boolean(draft.account_exists)}
          expiresAt={new Date(String(draft.invite_expires_at)).toISOString()}
          account={account}
        />
      ) : (
        <section className="mt-8 space-y-4 rounded-2xl border border-border bg-paper p-6">
          <h1 className="text-2xl font-semibold">
            This invitation is unavailable
          </h1>
          <p className="text-sm leading-7 text-ink-muted">
            It may have expired, been replaced or already been accepted. If you
            accepted it, sign in to see your website. Otherwise, ask JKTL for a
            new invitation.
          </p>
          <Link
            href="/login"
            className="inline-block font-semibold text-primary-strong underline"
          >
            Sign in to JKTL Business
          </Link>
          <p className="text-sm">
            <a href="mailto:info@jktl.com.ng" className="underline">
              Contact info@jktl.com.ng
            </a>
          </p>
        </section>
      )}
    </main>
  );
}
