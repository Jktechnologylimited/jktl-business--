"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Save,
  Monitor,
  Link2,
  Mail,
  Copy,
  ExternalLink,
  ShieldCheck,
  LoaderCircle,
  Search,
  LockKeyhole,
} from "lucide-react";
import {
  websiteTemplates,
  templateDraft,
  getWebsiteTemplate,
  personalizeWebsiteDocument,
  type WebsiteDocument,
} from "@/lib/website-templates";
import { WebsiteFields } from "@/components/support/website-fields";
import { TemplateCanvas } from "@/components/templates/TemplateCanvas";
import { addressSuggestions } from "@/lib/websites/model";
import {
  businessTypes,
  draftIdentity,
  websiteProgress,
  websiteNextStep,
  WEBSITE_PROGRESS,
  type ExistingWebsitePayment,
  type DraftCard,
  type DraftDetail,
  type DraftInput,
} from "@/lib/client-websites/model";
import * as actions from "@/lib/actions/client-website-actions";
import { formatShortDate, formatKobo } from "@/lib/format";
import { ClientLogoField } from "./logo-field";
const inputClass =
  "mt-2 block w-full rounded-lg border border-border bg-paper px-3 py-3 text-sm text-ink placeholder:text-ink-faint disabled:opacity-60";
const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const initialInput = (draft?: DraftDetail): DraftInput =>
  draft
    ? {
        businessName: draft.business_name,
        ownerName: draft.owner_name,
        email: draft.owner_email,
        phone: draft.phone,
        businessType: draft.business_type,
        subdomain: draft.preferred_subdomain,
        templateId: draft.template_id,
        logoUrl: draft.document.logoUrl || "",
        businessEmail: draft.document.contactDetails?.email || "",
        address: draft.document.contactDetails?.address || "",
        city: draft.document.contactDetails?.city || "",
        state: draft.document.contactDetails?.state || "",
      }
    : {
        businessName: "",
        ownerName: "",
        email: "",
        phone: "",
        businessType: "general",
        subdomain: "",
        templateId: "",
        logoUrl: "",
        businessEmail: "",
        address: "",
        city: "",
        state: "",
      };
function ContactFields({
  value,
  change,
  onLogoUploading,
  disabled = false,
}: {
  value: DraftInput;
  change: (key: keyof DraftInput, value: string) => void;
  onLogoUploading: (uploading: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium">
        Business name
        <input
          className={inputClass}
          value={value.businessName}
          onChange={(e) => change("businessName", e.target.value)}
          required
          maxLength={120}
          placeholder="e.g. Cedar Health Clinic"
        />
      </label>
      <label className="text-sm font-medium">
        Client owner’s name
        <input
          className={inputClass}
          value={value.ownerName}
          onChange={(e) => change("ownerName", e.target.value)}
          required
          maxLength={120}
          placeholder="Person who will manage the site"
        />
      </label>
      <label className="text-sm font-medium">
        Client owner’s email
        <input
          className={inputClass}
          type="email"
          value={value.email}
          onChange={(e) => change("email", e.target.value)}
          required
          maxLength={254}
          placeholder="owner@example.com"
        />
      </label>
      <label className="text-sm font-medium">
        Public business phone (optional)
        <input
          className={inputClass}
          type="tel"
          value={value.phone}
          onChange={(e) => change("phone", e.target.value)}
          maxLength={40}
          placeholder="Business contact number"
        />
      </label>
      <p className="text-xs leading-6 text-ink-muted sm:col-span-2">The owner’s email is used for the private invitation. The logo and business contact details below appear on the website. Confirm your services, prices and business policies before publishing.</p>
      <ClientLogoField value={value.logoUrl || ""} businessName={value.businessName} onChange={url=>change("logoUrl",url)} onUploadingChange={onLogoUploading} disabled={disabled}/>
      {([
        ["businessEmail", "Public business email (optional)", "hello@yourbusiness.com", 254, "email"],
        ["address", "Street address (optional)", "Business street address", 300, "text"],
        ["city", "City (optional)", "City or town", 100, "text"],
        ["state", "State or region (optional)", "State or region", 100, "text"],
      ] as const).map(([key, label, placeholder, max, type]) => <label className="text-sm font-medium" key={key}>{label}<input className={inputClass} type={type} value={value[key] || ""} onChange={e => change(key, e.target.value)} maxLength={max} placeholder={placeholder} /></label>)}
      <label className="text-sm font-medium">
        Business type
        <select
          className={inputClass}
          value={value.businessType}
          onChange={(e) => change("businessType", e.target.value)}
        >
          {businessTypes.map((type) => (
            <option key={type} value={type}>
              {type === "general"
                ? "General business"
                : type.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Preferred website address
        <input
          className={inputClass}
          value={value.subdomain}
          onChange={(e) => change("subdomain", e.target.value.toLowerCase())}
          required
          minLength={3}
          maxLength={30}
          placeholder="cedar-health"
        />
        <span className="mt-1 block text-xs leading-6 text-ink-muted">
          .jktl.com.ng — availability is confirmed when the client accepts.
        </span>
      </label>
    </div>
  );
}
function NewWebsite() {
  const router = useRouter(),
    [value, setValue] = useState<DraftInput>(() => initialInput()),
    [manualAddress, setManualAddress] = useState(false),
    [busy, setBusy] = useState(false),
    [uploadingLogo, setUploadingLogo] = useState(false),
    [error, setError] = useState("");
  function change(key: keyof DraftInput, next: string) {
    if (key === "subdomain") setManualAddress(true);
    setValue((current) => ({
      ...current,
      [key]: next,
      ...(key === "businessName" && !manualAddress
        ? { subdomain: addressSuggestions(next)[0] || "" }
        : {}),
    }));
  }
  return (
    <section className="rounded-2xl border border-border bg-paper p-5 sm:p-6">
      <h2 className="text-xl font-semibold">Create a client website draft</h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-ink-muted">
        Choose a design and prepare it here. No customer account is created,
        email sent or payment taken at this step.
      </p>
      <form
        className="mt-6 space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || uploadingLogo) return;
          setBusy(true);
          setError("");
          try {
            const result = await actions.createClientWebsiteAction(value);
            if (!result.ok) {
              setError(result.error);
              setBusy(false);
            } else router.push(`/admin/client-websites?id=${result.id}`);
          } catch {
            setError("Could not create this draft. Please retry.");
            setBusy(false);
          }
        }}
      >
        <ContactFields value={value} change={change} onLogoUploading={setUploadingLogo} disabled={busy}/>
        <label className="block text-sm font-medium">
          JKTL template
          <select
            className={inputClass}
            required
            value={value.templateId}
            onChange={(e) => change("templateId", e.target.value)}
          >
            <option value="">Choose a template</option>
            {websiteTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} — {t.category}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button
          disabled={busy || uploadingLogo}
          className={`${buttonClass} bg-primary text-on-primary`}
        >
          {(busy || uploadingLogo) && (
            <LoaderCircle
              size={16}
              className="animate-spin"
              aria-hidden="true"
            />
          )}
          {uploadingLogo ? "Uploading logo…" : busy ? "Creating draft…" : "Create draft & start editing"}
        </button>
      </form>
    </section>
  );
}
function Editor({ draft }: { draft: DraftDetail }) {
  const router = useRouter();
  const [editing, setEditing] = useState(() => ({
    revision: draft.revision,
    value: initialInput(draft),
    document: draft.document,
    dirty: false,
  }));
  if (editing.revision !== draft.revision)
    setEditing({
      revision: draft.revision,
      value: initialInput(draft),
      document: draft.document,
      dirty: false,
    });
  const [busy, setBusy] = useState(false),
    [uploadingLogo, setUploadingLogo] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [previewUrl, setPreviewUrl] = useState(""),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState("website");
  const locked = draft.state !== "DRAFT",
    claimed = draft.state === "CLAIMED";
  const selected = getWebsiteTemplate(editing.value.templateId);
  const layoutUpdateAvailable = selected?.document.medicalLayoutVersion === 2 &&
    editing.document.design === "medical" &&
    editing.document.medicalVariant === selected.document.medicalVariant &&
    editing.document.medicalLayoutVersion !== 2;
  const filtered = websiteTemplates
    .filter((t) =>
      (t.name + " " + t.category).toLowerCase().includes(search.toLowerCase()),
    )
    .slice(0, 12);
  async function run(
    task: () => Promise<{ ok: boolean; error?: string; url?: string }>,
    success: string,
    refreshOnFailure = false,
  ) {
    if (busy || uploadingLogo) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await task();
      if (!result.ok) {
        setError(result.error || "Could not complete this action.");
        if (refreshOnFailure) router.refresh();
      } else {
        if (result.url) setPreviewUrl(result.url);
        setMessage(success);
        router.refresh();
      }
    } catch {
      setError(
        "Could not confirm the result. Reload to check the saved state before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function change(key: keyof DraftInput, value: string) {
    setEditing((current) => ({
      ...current,
      value: { ...current.value, [key]: value },
      document: personalizeWebsiteDocument(current.document, draftIdentity({ ...current.value, [key]: value })),
      dirty: true,
    }));
  }
  const setDocument = (document: WebsiteDocument) =>
    setEditing((current) => ({ ...current, document, dirty: true }));
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-paper p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary-strong">
            Client website
          </p>
          <h2 className="mt-2 text-xl font-semibold">{draft.business_name}</h2>
          <p className="mt-2 text-sm leading-6 text-ink-muted">{websiteNextStep(draft)}</p>
          <p className="mt-2 break-all text-sm text-ink-muted">
            {draft.owner_email}
          </p>
        </div>
        <span
          className={`rounded-full border border-border px-3 py-1.5 text-xs font-semibold ${claimed ? "text-success" : locked ? "text-info" : "text-warning"}`}
        >
          {claimed
            ? "Client accepted"
            : locked
              ? "Invitation pending"
              : "Draft"}
        </span>
      </header>
      <nav
        aria-label="Client website steps"
        className="mt-5 flex flex-wrap gap-2"
      >
        {[
          ["website", "1. Build & preview"],
          ["share", "2. Share preview"],
          ["handover", "3. Hand over"],
        ].map(([id, title]) => (
          <button
            type="button"
            key={id}
            onClick={() => setTab(id)}
            disabled={busy || uploadingLogo}
            aria-current={tab === id ? "step" : undefined}
            className={`${buttonClass} ${tab === id ? "bg-primary text-on-primary" : "bg-surface"}`}
          >
            {title}
          </button>
        ))}
      </nav>
      {editing.dirty && (
        <p className="mt-4 rounded-lg bg-surface p-3 text-sm text-warning">
          You have unsaved changes. Save before sharing or inviting the client.
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm text-success"
        >
          {message}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm leading-7 text-danger"
        >
          <p>{error}</p>
          <p className="mt-2 text-xs text-ink-muted">
            Keep a copy of any unsaved edits before reloading.
          </p>
        </div>
      )}
      {claimed ? (
        <div className="mt-6 space-y-4">
          <ShieldCheck size={28} className="text-success" aria-hidden="true" />
          <h3 className="text-lg font-semibold">
            The client now manages this website
          </h3>
          <p className="max-w-2xl text-sm leading-7 text-ink-muted">
            The saved design is in their own Website list. They can edit the
            content, publish it and use JKTL Business. Preview and handover
            links are closed, and this draft cannot overwrite their account.
          </p>
          <Link
            href="/admin"
            prefetch={false}
            className="inline-block text-sm font-semibold text-primary-strong underline"
          >
            View business accounts
          </Link>
        </div>
      ) : (
        <>
          {tab === "website" && (
            <div className="mt-6 space-y-6">
              {locked && (
                <p className="flex items-start gap-2 rounded-lg bg-surface p-4 text-sm leading-7">
                  <LockKeyhole
                    size={18}
                    className="mt-1 shrink-0"
                    aria-hidden="true"
                  />
                  An invitation is active. Revoke it in Hand over before
                  changing the website or owner details.
                </p>
              )}
              <fieldset disabled={locked || busy || uploadingLogo} className="space-y-6">
                {layoutUpdateAvailable && (
                  <div className="rounded-lg border border-border bg-surface p-4">
                    <p className="mb-3 text-sm leading-7">An updated layout is available for this template. Your current text, images and business details will be kept.</p>
                    <button type="button" className={buttonClass} onClick={() => {
                      setEditing(current => ({ ...current, document: { ...current.document, medicalLayoutVersion: 2 }, dirty: true }));
                      setMessage("Updated layout applied. Save the draft to update its shared preview.");
                    }}>Use updated layout</button>
                  </div>
                )}
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Business & owner details
                  </summary>
                  <div className="mt-5">
                    <ContactFields value={editing.value} change={change} onLogoUploading={setUploadingLogo} disabled={locked || busy}/>
                  </div>
                </details>
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Template: {selected?.name || editing.value.templateId}
                  </summary>
                  <label className="mt-4 block text-sm">
                    <span className="flex items-center gap-2">
                      <Search size={16} aria-hidden="true" />
                      Search templates
                    </span>
                    <input
                      className={inputClass}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="e.g. clinic, salon, law firm"
                    />
                  </label>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {filtered.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        className={`${buttonClass} flex-col items-start text-left ${t.id === selected?.id ? "border-primary bg-surface" : ""}`}
                        onClick={() => {
                          if (t.id === editing.value.templateId) return;
                          if (
                            !window.confirm(
                              "Changing the template replaces this draft’s text and images with the new design. Continue?",
                            )
                          )
                            return;
                          setEditing((current) => ({
                            ...current,
                            value: { ...current.value, templateId: t.id },
                            document: templateDraft(
                              t.id,
                              current.value.businessName,
                              draftIdentity(current.value),
                            ),
                            dirty: true,
                          }));
                        }}
                      >
                        <span>{t.name}</span>
                        <small className="font-normal text-ink-muted">
                          {t.category}
                        </small>
                      </button>
                    ))}
                  </div>
                </details>
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Edit website content
                  </summary>
                  <div className="mt-5">
                    <WebsiteFields
                      templateId={editing.value.templateId}
                      value={editing.document}
                      manageIdentity={false}
                      onChange={setDocument}
                    />
                  </div>
                </details>
              </fieldset>
              <button
                type="button"
                disabled={locked || busy || uploadingLogo || !editing.dirty}
                className={`${buttonClass} bg-primary text-on-primary`}
                onClick={() =>
                  void run(
                    () =>
                      actions.saveClientWebsiteAction(
                        draft.id,
                        editing.revision,
                        editing.value,
                        editing.document,
                      ),
                    "Website draft saved.",
                  )
                }
              >
                <Save size={16} aria-hidden="true" />
                {busy ? "Saving…" : "Save draft"}
              </button>
              {selected && (
                <div>
                  <h3 className="mb-3 flex items-center gap-2 font-semibold">
                    <Monitor size={18} aria-hidden="true" />
                    Preview this draft
                  </h3>
                  <TemplateCanvas
                    key={selected.id}
                    template={selected}
                    document={editing.document}
                    contact={{}}
                    readOnly
                    allowNavigation
                    title={`${draft.business_name} — draft preview`}
                  />
                </div>
              )}
            </div>
          )}
          {tab === "share" && (
            <div className="mt-6 space-y-5">
              <h3 className="text-lg font-semibold">
                Let the client check the website first
              </h3>
              <p className="max-w-2xl text-sm leading-7 text-ink-muted">
                This view-only link works without signup. The client can explore
                the saved pages and check desktop or mobile layouts. It cannot
                create an account, edit the draft, book a service or take a
                payment.
              </p>
              <p className="text-xs leading-6 text-ink-muted">
                Preview links expire after seven days. Anyone with the link can
                view the draft. Creating a replacement immediately closes the
                previous link.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  className={`${buttonClass} bg-primary text-on-primary`}
                  disabled={busy || uploadingLogo || editing.dirty}
                  onClick={() => {
                    if (
                      draft.preview_active &&
                      !window.confirm(
                        "Replace the preview link? The previous link will stop working.",
                      )
                    )
                      return;
                    void run(
                      () => actions.createClientPreviewAction(draft.id),
                      "View-only preview link created.",
                    );
                  }}
                >
                  <Link2 size={16} aria-hidden="true" />
                  {draft.preview_active
                    ? "Replace preview link"
                    : "Create preview link"}
                </button>
                {draft.preview_active && (
                  <button
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm("Close the client’s preview link?"))
                        return;
                      setPreviewUrl("");
                      void run(
                        () => actions.revokeClientPreviewAction(draft.id),
                        "Preview link revoked.",
                      );
                    }}
                  >
                    Revoke preview link
                  </button>
                )}
              </div>
              {draft.preview_active && draft.preview_expires_at && (
                <p className="text-xs text-ink-muted">
                  Expires {formatShortDate(String(draft.preview_expires_at))}.
                </p>
              )}
              {draft.preview_active && !previewUrl && (
                <p className="text-sm leading-7 text-ink-muted">
                  The current link is active. If you no longer have it, replace
                  it to copy a new link.
                </p>
              )}
              {previewUrl && (
                <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
                  <p className="text-xs leading-6 text-ink-muted">
                    Copy this link before leaving the page. You can replace or
                    revoke it later.
                  </p>
                  <label className="block text-sm font-semibold">
                    View-only preview URL
                    <input
                      className={inputClass}
                      value={previewUrl}
                      readOnly
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <button
                      className={buttonClass}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(previewUrl);
                          setMessage("Preview link copied.");
                        } catch {
                          setError(
                            "Copy the preview URL from the field above.",
                          );
                        }
                      }}
                    >
                      <Copy size={16} aria-hidden="true" />
                      Copy link
                    </button>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonClass}
                    >
                      <ExternalLink size={16} aria-hidden="true" />
                      Open preview
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
          {tab === "handover" && (
            <div className="mt-6 space-y-5">
              <h3 className="text-lg font-semibold">
                Invite the owner after their review
              </h3>
              <p className="max-w-2xl text-sm leading-7 text-ink-muted">
                An invitation goes to <strong>{draft.owner_email}</strong>. They
                sign into an existing account or choose their own password. The
                saved site is added to their Website list, ready for them to
                publish. Existing sites and passwords are preserved.
              </p>
              <p className="text-xs leading-6 text-ink-muted">
                The invitation lasts 48 hours and can be used once. It creates
                no paid subscription and sends no password. The draft is locked
                while an invitation is active.
              </p>
              {locked ? (
                <>
                  <p
                    className={`rounded-lg bg-surface p-4 text-sm leading-7 ${draft.invite_delivery === "UNKNOWN" || draft.invite_delivery === "SENDING" ? "text-warning" : "text-info"}`}
                  >
                    {draft.invite_delivery === "ACCEPTED"
                      ? "The email provider accepted the invitation for delivery."
                      : "Email delivery is not confirmed. The client may have received the invitation. Check Emails → History before revoking and resending."}
                    {draft.invite_expires_at
                      ? ` Expires ${formatShortDate(String(draft.invite_expires_at))}.`
                      : ""}
                  </p>
                  <Link
                    href="/admin/emails/history"
                    prefetch={false}
                    className="inline-block text-sm font-semibold text-primary-strong underline"
                  >
                    View email history
                  </Link>
                  <button
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          "Revoke this invitation? Its account-access link will stop working.",
                        )
                      )
                        return;
                      void run(
                        () =>
                          actions.revokeClientWebsiteInvitationAction(draft.id),
                        "Invitation revoked. You can edit the draft or send a new invitation.",
                      );
                    }}
                  >
                    Revoke invitation & unlock draft
                  </button>
                </>
              ) : (
                <button
                  className={`${buttonClass} bg-primary text-on-primary`}
                  disabled={busy || uploadingLogo || editing.dirty}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Send this website invitation to ${draft.owner_email}?`,
                      )
                    )
                      return;
                    void run(
                      () =>
                        actions.inviteClientWebsiteOwnerAction(
                          draft.id,
                          editing.revision,
                        ),
                      "Invitation accepted by the email provider for delivery.",
                      true,
                    );
                  }}
                >
                  <Mail size={16} aria-hidden="true" />
                  {busy ? "Sending invitation…" : "Send owner invitation"}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function ClientWebsiteStudio({
  drafts,
  draft,
  create,
  payment = null,
}: {
  drafts: DraftCard[];
  draft: DraftDetail | null;
  create: boolean;
  payment?: ExistingWebsitePayment | null;
}) {
  return (
    <div className="space-y-5">
      {create && !draft && <NewWebsite />}
      {drafts.length > 0 && (
        <nav
          aria-label="Client website drafts"
          className="rounded-xl border border-border bg-paper p-4"
        >
          <h2 className="mb-3 text-sm font-semibold">Your client websites</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {drafts.map((d) => (
              <Link
                key={d.id}
                href={`/admin/client-websites?id=${d.id}`}
                prefetch={false}
                className={`min-w-0 rounded-lg border p-3 ${draft?.id === d.id ? "border-primary bg-surface" : "border-border"}`}
              >
                <span className="block truncate text-sm font-semibold">
                  {d.business_name}
                </span>
                <span className="mt-1 block truncate text-xs text-ink-muted">
                  {d.owner_email}
                </span>
                <span
                  className={`mt-2 block text-xs ${d.state === "CLAIMED" ? "text-success" : d.state === "INVITED" ? "text-info" : "text-warning"}`}
                >
                  {websiteProgress(d) === "draft" ? "Draft" : WEBSITE_PROGRESS.find(([id]) => id === websiteProgress(d))?.[1]}
                </span>
                <span className="mt-2 block text-xs leading-5 text-ink-muted">{websiteNextStep(d)}</span>
              </Link>
            ))}
          </div>
        </nav>
      )}
      {draft && payment && <ExistingPayment draftId={draft.id} payment={payment}/>}
      {draft ? (
        <Editor draft={draft} />
      ) : (
        !create && (
          <section className="rounded-xl border border-border bg-paper p-5 text-sm text-ink-muted">
            Select a client to continue, or create a new template website.
          </section>
        )
      )}
    </div>
  );
}

function ExistingPayment({ draftId, payment }: { draftId: string; payment: ExistingWebsitePayment }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  return <section className="space-y-3 rounded-xl border border-border bg-paper p-4">
    <h2 className="font-semibold">Existing subscription payment</h2>
    <p className="text-sm leading-6 text-ink-muted">{formatKobo(Number(payment.amount_kobo))} · Payment: {payment.status.replaceAll("_", " ")} · Website activation: {payment.activation_state.replaceAll("_", " ")}</p>
    {payment.risk_hold && <p className="text-sm text-warning">This payment needs Owner review before activation.</p>}
    <div className="flex flex-wrap gap-3">
      <a href={`/sales-checkout/${payment.public_id}`} target="_blank" rel="noopener noreferrer" className={buttonClass}>Open existing payment</a>
      <button disabled={busy} type="button" className={buttonClass} onClick={async () => {
        setBusy(true); setMessage("");
        try { const result = await actions.checkClientWebsitePaymentAction(draftId); setMessage(result.ok ? "Payment check completed. Saved status refreshed." : result.error || "Payment could not be checked."); router.refresh(); }
        catch { setMessage("Could not confirm the payment status. Check the saved payment before trying again."); }
        finally { setBusy(false); }
      }}>{busy ? "Checking payment…" : "Check existing payment"}</button>
    </div>
    {message && <p role="status" className="text-sm leading-6">{message}</p>}
  </section>;
}
