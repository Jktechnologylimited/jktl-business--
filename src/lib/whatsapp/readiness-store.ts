import { parseWhatsappSetup, whatsappConnectionInfo } from "./readiness-model";

type Query = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;
type Account = { organizationId: string; userId: string };

export async function readWhatsappConnection(q: Query, account: Account) {
  const rows = await q(`SELECT r.state,r.business_account_id,r.phone_number_id,r.revision,r.updated_at
    FROM organization_members m LEFT JOIN whatsapp_connection_requests r ON r.organization_id=m.organization_id
    WHERE m.organization_id=$1 AND m.user_id=$2 AND m.active=true AND m.role='owner' LIMIT 1`, [account.organizationId, account.userId]);
  if (!rows.length) throw Error("Only the business owner can manage WhatsApp connections.");
  return whatsappConnectionInfo(rows[0]);
}

export async function requestWhatsappConnection(q: Query, account: Account, raw: unknown) {
  const input = parseWhatsappSetup(raw);
  // Recheck active ownership inside the write; no caller-supplied tenant IDs are accepted by actions.
  const rows = await q(`WITH changed AS (
    INSERT INTO whatsapp_connection_requests(organization_id,state,business_account_id,phone_number_id,requested_by)
    SELECT $1,'pending_setup',$3,$4,$2
    WHERE EXISTS(SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2 AND active=true AND role='owner')
      AND ($5::integer=0 OR EXISTS(SELECT 1 FROM whatsapp_connection_requests WHERE organization_id=$1 AND revision=$5))
    ON CONFLICT(organization_id) DO UPDATE SET state='pending_setup',business_account_id=EXCLUDED.business_account_id,
      phone_number_id=EXCLUDED.phone_number_id,requested_by=$2,revision=whatsapp_connection_requests.revision+1,updated_at=now()
    WHERE whatsapp_connection_requests.revision=$5 AND EXISTS(SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2 AND active=true AND role='owner')
    RETURNING state,business_account_id,phone_number_id,revision,updated_at,organization_id
  ), audit AS (
    INSERT INTO whatsapp_connection_audit(organization_id,actor_id,event,revision)
    SELECT organization_id,$2,'SETUP_REQUESTED',revision FROM changed RETURNING id
  ) SELECT state,business_account_id,phone_number_id,revision,updated_at FROM changed`, [account.organizationId, account.userId, input.businessAccountId, input.phoneNumberId, input.revision]);
  if (!rows[0]) throw Error("Reload the WhatsApp setup; access or settings changed.");
  return whatsappConnectionInfo(rows[0]);
}

export async function disconnectWhatsappConnection(q: Query, account: Account, revision: number) {
  if (!Number.isSafeInteger(revision) || revision < 1) throw Error("Reload the WhatsApp setup before disconnecting.");
  const rows = await q(`WITH changed AS (
    UPDATE whatsapp_connection_requests SET state='disconnected',business_account_id='',phone_number_id='',revision=revision+1,updated_at=now()
    WHERE organization_id=$1 AND revision=$3 AND EXISTS(SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2 AND active=true AND role='owner')
    RETURNING state,business_account_id,phone_number_id,revision,updated_at,organization_id
  ), audit AS (
    INSERT INTO whatsapp_connection_audit(organization_id,actor_id,event,revision) SELECT organization_id,$2,'DISCONNECTED',revision FROM changed RETURNING id
  ) SELECT state,business_account_id,phone_number_id,revision,updated_at FROM changed`, [account.organizationId, account.userId, revision]);
  if (!rows[0]) throw Error("Reload the WhatsApp setup; access or settings changed.");
  return whatsappConnectionInfo(rows[0]);
}
