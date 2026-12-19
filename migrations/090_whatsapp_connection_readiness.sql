-- Connection intent only. An unverified Meta ID never authorizes messaging.
-- No credentials, conversations, provider charges or existing entitlements are changed.
CREATE TABLE IF NOT EXISTS whatsapp_connection_requests (
 organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
 state text NOT NULL CHECK (state IN ('pending_setup','disconnected')),
 business_account_id text NOT NULL DEFAULT '' CHECK (business_account_id='' OR business_account_id ~ '^[0-9]{5,25}$'),
 phone_number_id text NOT NULL DEFAULT '' CHECK (phone_number_id='' OR phone_number_id ~ '^[0-9]{5,25}$'),
 revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
 requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS whatsapp_connection_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
 event text NOT NULL CHECK (event IN ('SETUP_REQUESTED','DISCONNECTED')),
 revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_connection_audit_org ON whatsapp_connection_audit(organization_id,created_at DESC);
