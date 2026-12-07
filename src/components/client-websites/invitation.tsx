"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, LoaderCircle, ArrowUpRight } from "lucide-react";
import { PasswordInput } from "@/components/ui/password-input";
import {
  acceptClientWebsiteAction,
  checkInvitedWebsiteAddressAction,
} from "@/lib/actions/client-website-actions";
import { formatShortDate } from "@/lib/format";
type Account = {
  email: string;
  currentOrganization: string;
  organizations: { id: string; name: string }[];
} | null;
const field =
  "mt-2 w-full rounded-lg border border-border bg-paper px-3 py-3 text-sm text-ink";
export function ClientWebsiteInvitation({
  token,
  name,
  email,
  subdomain: initial,
  accountExists,
  expiresAt,
  account,
}: {
  token: string;
  name: string;
  email: string;
  subdomain: string;
  accountExists: boolean;
  expiresAt: string;
  account: Account;
}) {
  const router = useRouter();
  const [subdomain, setSubdomain] = useState(initial),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirm] = useState("");
  const [organizationId, setOrganization] = useState(
    account?.organizations.find((o) => o.id === account.currentOrganization)
      ?.id ||
      account?.organizations[0]?.id ||
      "",
  );
  const [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [error, setError] = useState(""),
    [accepted, setAccepted] = useState("");
  const [address, setAddress] = useState<{
    slug: string;
    available: boolean;
    suggestions: string[];
    error: string;
  } | null>(null);
  const login = `/login?next=website-invite&invite=${token}`;
  const wrongAccount = Boolean(
    account && account.email.toLowerCase() !== email,
  );
  async function openWorkspace(href: string) {
    const { useBusinessStore } = await import("@/lib/store");
    const resumed = await useBusinessStore.getState().resumeServerSession();
    if (!resumed.ok) {
      setError(
        `Your website was accepted, but this browser could not open the workspace: ${resumed.error}`,
      );
      return;
    }
    router.push(href);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const consent = new FormData(event.currentTarget).get("consent") === "on";
    try {
      const result = await acceptClientWebsiteAction(token, {
        password: accountExists ? undefined : password,
        confirmPassword: accountExists ? undefined : confirmPassword,
        subdomain,
        organizationId,
        consent,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAccepted(result.href);
      setPassword("");
      setConfirm("");
      if (!result.sessionReady) {
        setError(
          "Your website was accepted. Sign in with the invited email and your password to open your Website list.",
        );
        return;
      }
      await openWorkspace(result.href);
    } catch {
      setError(
        "We could not confirm the result. Reload this invitation and sign in to check your Website list before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function switchAccount() {
    setBusy(true);
    setError("");
    try {
      const { useBusinessStore } = await import("@/lib/store");
      await useBusinessStore.getState().logout();
      router.push(login);
    } catch {
      setError("Could not sign out. Please try again.");
      setBusy(false);
    }
  }
  if (accepted)
    return (
      <section className="mt-8 space-y-4 rounded-2xl border border-border bg-paper p-6">
        <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
        <h1 className="text-2xl font-semibold">
          Your website is in your account
        </h1>
        <p className="text-sm leading-7 text-ink-muted">
          Open the editor to review the text and images, then publish when you
          are ready. You also have access to the existing JKTL Business tools.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button
          className="rounded-lg bg-primary px-5 py-3 font-semibold text-on-primary disabled:opacity-50"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await openWorkspace(accepted);
            } catch {
              setError("Please sign in again to open your workspace.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Open my website
        </button>
        <Link href="/login" className="ml-4 inline-block text-sm underline">
          Sign in again
        </Link>
      </section>
    );
  return (
    <section className="mt-8 rounded-2xl border border-border bg-paper p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary-strong">
        Your website is ready
      </p>
      <h1 className="mt-3 text-3xl font-semibold">Welcome, {name}</h1>
      <p className="mt-4 text-sm leading-7 text-ink-muted">
        JKTL has prepared your website. Accept it into your own Business
        account, review the content and publish when you are ready.
      </p>
      <p className="mt-3 break-all text-sm">
        <strong>Invited email:</strong> {email}
      </p>
      <p className="mt-2 text-xs text-ink-muted">
        This invitation expires {formatShortDate(expiresAt)}.
      </p>
      {wrongAccount ? (
        <div className="mt-6 space-y-4 rounded-xl border border-border bg-surface p-5">
          <p className="text-sm leading-7">
            You are signed in as {account!.email}. Use the invited email to
            accept this website.
          </p>
          <button
            className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-on-primary"
            disabled={busy}
            onClick={switchAccount}
          >
            Use a different account
          </button>
        </div>
      ) : accountExists && !account ? (
        <div className="mt-6 space-y-4">
          <p className="text-sm leading-7">
            You already have a JKTL Business account. Sign in with {email}; your
            current password and existing websites stay in place.
          </p>
          <Link
            href={login}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-on-primary"
          >
            Sign in to accept <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-5">
          {account && (
            <label className="block text-sm font-medium">
              Add the website to
              <select
                className={field}
                value={organizationId}
                onChange={(e) => setOrganization(e.target.value)}
                required
              >
                {!account.organizations.length && (
                  <option value="">An owner workspace is required</option>
                )}
                {account.organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <span className="mt-2 block text-xs leading-6 text-ink-muted">
                This adds a new website. It does not replace the workspace’s
                existing sites.
              </span>
            </label>
          )}
          {!accountExists && (
            <>
              <label className="block text-sm font-medium">
                Choose your password
                <PasswordInput
                  className={field}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={10}
                  autoComplete="new-password"
                />
              </label>
              <label className="block text-sm font-medium">
                Confirm your password
                <PasswordInput
                  className={field}
                  value={confirmPassword}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  minLength={10}
                  autoComplete="new-password"
                />
              </label>
              <p className="text-xs leading-6 text-ink-muted">
                Use at least 10 characters. Your account will use {email}. Keep
                your password private.
              </p>
            </>
          )}
          <label className="block text-sm font-medium">
            Your free website address
            <div className="mt-2 flex items-center rounded-lg border border-border bg-paper pr-3">
              <input
                className="min-w-0 flex-1 rounded-lg bg-transparent px-3 py-3 text-sm"
                aria-label="Website address"
                value={subdomain}
                onChange={(e) => {
                  setSubdomain(e.target.value.toLowerCase());
                  setAddress(null);
                }}
                required
                minLength={3}
                maxLength={30}
                pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
              />
              <span className="shrink-0 text-xs text-ink-muted">
                .jktl.com.ng
              </span>
            </div>
          </label>
          <button
            type="button"
            disabled={checking || busy}
            className="text-sm font-semibold text-primary-strong underline"
            onClick={async () => {
              setChecking(true);
              try {
                const r = await checkInvitedWebsiteAddressAction(
                  token,
                  subdomain,
                );
                if (!r.ok) setError(r.error);
                else
                  setAddress({
                    slug: subdomain,
                    available: r.available,
                    suggestions: r.suggestions,
                    error: r.error,
                  });
              } catch {
                setError("Could not check this address. Try again.");
              } finally {
                setChecking(false);
              }
            }}
          >
            {checking ? "Checking address…" : "Check address"}
          </button>
          {address && address.slug === subdomain && (
            <div
              role="status"
              className="space-y-2 rounded-lg border border-border bg-surface p-3 text-sm"
            >
              <p>
                {address.error ||
                  (address.available
                    ? "Available now. The address is reserved when you accept."
                    : "That address is in use. Choose another.")}
              </p>
              {!address.available && (
                <div className="flex flex-wrap gap-2">
                  {address.suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="rounded border border-border px-2 py-1"
                      onClick={() => {
                        setSubdomain(s);
                        setAddress(null);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <label className="flex items-start gap-3 text-sm leading-7">
            <input className="mt-1.5" name="consent" type="checkbox" required />
            <span>
              I accept this website into my JKTL Business account and agree to
              the{" "}
              <a
                href="https://jktl.com.ng/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                terms
              </a>{" "}
              and{" "}
              <a
                href="https://jktl.com.ng/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                privacy policy
              </a>
              . The website stays a draft until I publish it.
            </span>
          </label>
          <p className="text-xs leading-6 text-ink-muted">
            Accepting does not start a paid subscription or take payment.
          </p>
          <button
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-on-primary disabled:opacity-50"
            disabled={busy || Boolean(account && !account.organizations.length)}
          >
            {busy && (
              <LoaderCircle
                size={17}
                className="animate-spin"
                aria-hidden="true"
              />
            )}
            {busy
              ? "Opening your website…"
              : accountExists
                ? "Accept my website"
                : "Create my account & accept website"}
          </button>
        </form>
      )}
      {!accepted && error && (
        <p role="alert" className="mt-5 text-sm leading-7 text-danger">
          {error}
        </p>
      )}
      <p className="mt-6 text-xs leading-6 text-ink-muted">
        Already accepted?{" "}
        <Link href="/login" className="font-semibold underline">
          Sign in to JKTL Business
        </Link>
        . Need help?{" "}
        <a href="mailto:info@jktl.com.ng" className="font-semibold underline">
          Contact JKTL
        </a>
        .
      </p>
    </section>
  );
}
