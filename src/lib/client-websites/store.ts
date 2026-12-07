import type { Query } from "@/lib/domains/model";
import {
  draftId,
  draftInput,
  draftDocument,
  draftIdentity,
  type DraftInput,
  type DraftCard,
  type DraftDetail,
} from "./model";
import { templateDraft, personalizeWebsiteDocument } from "@/lib/website-templates";

const activeOwner = (parameter: string) =>
  `EXISTS(SELECT 1 FROM admin_users a WHERE a.id=${parameter} AND a.role='owner' AND a.disabled_at IS NULL AND a.staff_revoked_at IS NULL)`;
const fields = `id,business_name,owner_name,owner_email,phone,business_type,preferred_subdomain,template_id,document,revision,state,invite_delivery,invite_expires_at,organization_id,site_id,updated_at,preview_expires_at,(preview_hash IS NOT NULL AND preview_expires_at>now()) preview_active`;
export async function listDrafts(q: Query, actor: string, page = 0) {
  const rows = await q(
    `SELECT id,business_name,owner_email,template_id,state,invite_delivery,updated_at FROM client_website_drafts WHERE created_by=$1 AND ${activeOwner("$1")} ORDER BY updated_at DESC,id LIMIT 26 OFFSET $2`,
    [actor, Math.max(0, Math.min(10000, Math.floor(page))) * 25],
  );
  return {
    drafts: rows.slice(0, 25) as unknown as DraftCard[],
    hasMore: rows.length > 25,
  };
}
export async function ownerDraft(q: Query, actor: string, id: string) {
  const rows = await q(
    `SELECT ${fields} FROM client_website_drafts WHERE id=$1 AND created_by=$2 AND ${activeOwner("$2")}`,
    [draftId(id), actor],
  );
  if (!rows[0]) throw Error("Website draft is unavailable.");
  return rows[0] as unknown as DraftDetail;
}
export async function createDraft(q: Query, actor: string, source: DraftInput, prepared?: { id: string; document: unknown }) {
  const input = draftInput(source),
    doc = draftDocument(prepared ? personalizeWebsiteDocument(draftDocument(prepared.document), draftIdentity(input)) : templateDraft(input.templateId, input.businessName, draftIdentity(input)));
  const rows = await q(
    `WITH added AS(INSERT INTO client_website_drafts(id,created_by,business_name,owner_name,owner_email,phone,business_type,preferred_subdomain,template_id,document) SELECT COALESCE($10::uuid,gen_random_uuid()),$1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb WHERE ${activeOwner("$1")} ON CONFLICT(id) DO NOTHING RETURNING id), logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $1,'CLIENT_WEBSITE_DRAFT_CREATED',jsonb_build_object('draft',id) FROM added) SELECT id FROM added`,
    [
      actor,
      input.businessName,
      input.ownerName,
      input.email,
      input.phone,
      input.businessType,
      input.subdomain,
      input.templateId,
      JSON.stringify(doc),
      prepared ? draftId(prepared.id) : null,
    ],
  );
  if (!rows[0] && prepared) {
    const existing = await ownerDraft(q, actor, prepared.id);
    return existing.id;
  }
  if (!rows[0])
    throw Error("Only the platform owner can prepare client websites.");
  return String(rows[0].id);
}
export async function saveDraft(
  q: Query,
  actor: string,
  id: string,
  revision: number,
  source: DraftInput,
  content: unknown,
) {
  const input = draftInput(source),
    doc = draftDocument(personalizeWebsiteDocument(draftDocument(content), draftIdentity(input)));
  if (!Number.isSafeInteger(revision) || revision < 0)
    throw Error("Check the draft version.");
  const rows = await q(
    `WITH changed AS(UPDATE client_website_drafts SET business_name=$4,owner_name=$5,owner_email=$6,phone=$7,business_type=$8,preferred_subdomain=$9,template_id=$10,document=$11::jsonb,revision=revision+1,updated_at=now() WHERE id=$1 AND created_by=$2 AND revision=$3 AND state='DRAFT' AND ${activeOwner("$2")} RETURNING id,revision), logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,'CLIENT_WEBSITE_DRAFT_SAVED',jsonb_build_object('draft',id,'revision',revision) FROM changed) SELECT revision FROM changed`,
    [
      draftId(id),
      actor,
      revision,
      input.businessName,
      input.ownerName,
      input.email,
      input.phone,
      input.businessType,
      input.subdomain,
      input.templateId,
      JSON.stringify(doc),
    ],
  );
  if (!rows[0])
    throw Error(
      "The draft changed or has an active invitation. Reload, or revoke the invitation before editing.",
    );
}
export async function setPreview(
  q: Query,
  actor: string,
  id: string,
  hash: string | null,
) {
  const rows = await q(
    `WITH changed AS(UPDATE client_website_drafts SET preview_hash=$3,preview_expires_at=CASE WHEN $3::text IS NULL THEN NULL ELSE now()+interval '7 days' END,updated_at=now() WHERE id=$1 AND created_by=$2 AND state<>'CLAIMED' AND ${activeOwner("$2")} RETURNING id,preview_expires_at), logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,CASE WHEN $3::text IS NULL THEN 'CLIENT_PREVIEW_REVOKED' ELSE 'CLIENT_PREVIEW_CREATED' END,jsonb_build_object('draft',id) FROM changed) SELECT preview_expires_at FROM changed`,
    [draftId(id), actor, hash],
  );
  if (!rows[0])
    throw Error("Website draft is unavailable or has been handed over.");
  return rows[0].preview_expires_at;
}
export async function prepareInvitation(
  q: Query,
  actor: string,
  id: string,
  revision: number,
  hash: string,
) {
  const rows = await q(
    `WITH changed AS(UPDATE client_website_drafts SET invite_hash=$4,invite_expires_at=now()+interval '48 hours',invite_delivery='SENDING',state='INVITED',invited_at=now(),updated_at=now() WHERE id=$1 AND created_by=$2 AND revision=$3 AND (state='DRAFT' OR state='INVITED' AND invite_expires_at<=now()) AND ${activeOwner("$2")} RETURNING id,business_name,owner_name,owner_email,invite_expires_at), logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,'CLIENT_WEBSITE_INVITATION_PREPARED',jsonb_build_object('draft',id) FROM changed) SELECT * FROM changed`,
    [draftId(id), actor, revision, hash],
  );
  if (!rows[0])
    throw Error(
      "The draft changed, was handed over or already has an active invitation. Reload before sending again.",
    );
  return rows[0];
}
export async function invitationDelivery(
  q: Query,
  actor: string,
  id: string,
  hash: string,
  state: "ACCEPTED" | "FAILED" | "UNKNOWN",
) {
  await q(
    `WITH changed AS(UPDATE client_website_drafts SET invite_delivery=$4,invite_hash=CASE WHEN $4='FAILED' THEN NULL ELSE invite_hash END,invite_expires_at=CASE WHEN $4='FAILED' THEN NULL ELSE invite_expires_at END,state=CASE WHEN $4='FAILED' THEN 'DRAFT' ELSE state END,updated_at=now() WHERE id=$1 AND created_by=$2 AND invite_hash=$3 AND state='INVITED' AND ${activeOwner("$2")} RETURNING id),logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,'CLIENT_WEBSITE_INVITATION_DELIVERY',jsonb_build_object('draft',id,'state',$4::text) FROM changed) SELECT id FROM changed`,
    [draftId(id), actor, hash, state],
  );
}
export async function revokeInvitation(q: Query, actor: string, id: string) {
  const rows = await q(
    `WITH changed AS(UPDATE client_website_drafts SET invite_hash=NULL,invite_expires_at=NULL,invite_delivery='NOT_SENT',state='DRAFT',revision=revision+1,updated_at=now() WHERE id=$1 AND created_by=$2 AND state='INVITED' AND ${activeOwner("$2")} RETURNING id),logged AS(INSERT INTO distribution_audit(actor_id,event,detail) SELECT $2,'CLIENT_WEBSITE_INVITATION_REVOKED',jsonb_build_object('draft',id) FROM changed) SELECT id FROM changed`,
    [draftId(id), actor],
  );
  if (!rows[0])
    throw Error("Website draft is unavailable or the client already accepted.");
}
export async function previewDraft(q: Query, hash: string) {
  return (
    (
      await q(
        `SELECT d.business_name,d.template_id,d.document,d.updated_at FROM client_website_drafts d WHERE d.preview_hash=$1 AND d.preview_expires_at>now() AND d.state<>'CLAIMED' AND ${activeOwner("d.created_by")}`,
        [hash],
      )
    )[0] || null
  );
}
export async function invitationDraft(q: Query, hash: string) {
  return (
    (
      await q(
        `SELECT d.id,d.business_name,d.owner_name,d.owner_email,d.preferred_subdomain,d.template_id,d.document,d.revision,d.invite_expires_at,EXISTS(SELECT 1 FROM users u WHERE lower(u.email)=d.owner_email) account_exists FROM client_website_drafts d WHERE d.invite_hash=$1 AND d.invite_expires_at>now() AND d.state='INVITED' AND ${activeOwner("d.created_by")}`,
        [hash],
      )
    )[0] || null
  );
}
