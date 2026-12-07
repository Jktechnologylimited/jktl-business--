-- Sales operations extend the existing prospect records; no new customer tenant
-- is created until the verified owner accepts the existing handover invitation.
CREATE TABLE IF NOT EXISTS sales_campaigns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL DEFAULT 'Seven-day sales campaign',
 target_kobo bigint NOT NULL DEFAULT 59000000000 CHECK(target_kobo BETWEEN 1 AND 100000000000000),
 starts_on date NOT NULL DEFAULT ((now() AT TIME ZONE 'Africa/Lagos')::date),
 duration_days integer NOT NULL DEFAULT 7 CHECK(duration_days BETWEEN 1 AND 365),
 current boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES admin_users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_one_current_campaign ON sales_campaigns(current) WHERE current;
CREATE TABLE IF NOT EXISTS sales_leads (
 prospect_id uuid PRIMARY KEY REFERENCES prospects(id),
 dedupe_key text NOT NULL UNIQUE,
 campaign_id uuid NOT NULL REFERENCES sales_campaigns(id),
 created_by uuid NOT NULL REFERENCES admin_users(id),
 assigned_to uuid REFERENCES admin_users(id),
 source_note text NOT NULL CHECK(length(source_note) BETWEEN 3 AND 500),
 stage text NOT NULL DEFAULT 'new' CHECK(stage IN('new','qualified','demo_generated','permission_requested','demo_sent','interested','negotiating','payment_pending','converted','not_interested')),
 consent text NOT NULL DEFAULT 'unknown' CHECK(consent IN('unknown','permission_only','granted','opted_out')),
 consent_evidence text NOT NULL DEFAULT '',
 contact_verified boolean NOT NULL DEFAULT false,
 score integer NOT NULL CHECK(score BETWEEN 0 AND 100),
 score_reasons jsonb NOT NULL DEFAULT '[]',
 recommended_plan text NOT NULL DEFAULT 'starter' CHECK(recommended_plan IN('starter','growth','business','elite')),
 requirements jsonb NOT NULL DEFAULT '{}',
 template_id text NOT NULL,
 notes text NOT NULL DEFAULT '',
 first_contact_at timestamptz,
 last_contact_at timestamptz,
 next_followup_at timestamptz,
 followup_step integer NOT NULL DEFAULT 0 CHECK(followup_step BETWEEN 0 AND 3),
 owner_name text NOT NULL DEFAULT '',
 owner_email text NOT NULL DEFAULT '',
 ownership_evidence text NOT NULL DEFAULT '',
 ownership_verified_at timestamptz,
 demo_approved_at timestamptz,
 handover_draft_id uuid UNIQUE REFERENCES client_website_drafts(id),
 version integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sales_leads_pipeline ON sales_leads(campaign_id,stage,updated_at DESC,prospect_id);
CREATE INDEX IF NOT EXISTS sales_leads_followups ON sales_leads(next_followup_at) WHERE next_followup_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS sales_leads_priority ON sales_leads(score DESC,updated_at DESC,prospect_id);
CREATE TABLE IF NOT EXISTS sales_demos (
 prospect_id uuid PRIMARY KEY REFERENCES sales_leads(prospect_id),
 public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 template_id text NOT NULL,
 document jsonb NOT NULL,
 generation_mode text NOT NULL CHECK(generation_mode IN('template','ai_assisted')),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '14 days',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sales_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 prospect_id uuid NOT NULL REFERENCES sales_leads(prospect_id),
 kind text NOT NULL CHECK(kind IN('demo','invite','activate')),
 use_ai boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','running','done','failed')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 available_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz,
 lease_id uuid,
 error text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(prospect_id,kind)
);
CREATE INDEX IF NOT EXISTS sales_jobs_due ON sales_jobs(status,available_at) WHERE status IN('pending','running');
CREATE TABLE IF NOT EXISTS sales_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 prospect_id uuid NOT NULL REFERENCES sales_leads(prospect_id),
 public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 reference text NOT NULL UNIQUE CHECK(reference ~ '^jktl_sales_[a-f0-9]{32}$'),
 plan_id text NOT NULL CHECK(plan_id IN('starter','growth','business','elite')),
 amount_kobo bigint NOT NULL CHECK(amount_kobo>0),
 refunded_kobo bigint NOT NULL DEFAULT 0 CHECK(refunded_kobo>=0 AND refunded_kobo<=amount_kobo),
 payer_email text NOT NULL,
 status text NOT NULL DEFAULT 'issued' CHECK(status IN('issued','initializing','ready','paid','refunded','disputed','void')),
 authorization_url text NOT NULL DEFAULT '',
 terms_accepted_at timestamptz,
 provider_transaction_id text UNIQUE,
 provider_customer_code text NOT NULL DEFAULT '',
 paid_at timestamptz,
 risk_hold boolean NOT NULL DEFAULT false,
 risk_note text NOT NULL DEFAULT '',
 activation_state text NOT NULL DEFAULT 'awaiting_payment' CHECK(activation_state IN('awaiting_payment','awaiting_owner','active','manual_review')),
 activated_at timestamptz,
 organization_id uuid REFERENCES organizations(id),
 created_by uuid NOT NULL REFERENCES admin_users(id),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_one_open_order ON sales_orders(prospect_id) WHERE status IN('issued','initializing','ready','paid','disputed');
CREATE INDEX IF NOT EXISTS sales_orders_revenue ON sales_orders(paid_at) WHERE paid_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS sales_refunds (
 provider_refund_id text PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES sales_orders(id),
 amount_kobo bigint NOT NULL CHECK(amount_kobo>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sales_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 prospect_id uuid REFERENCES sales_leads(prospect_id),
 actor_id uuid REFERENCES admin_users(id),
 kind text NOT NULL,
 detail jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sales_events_lead ON sales_events(prospect_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS sales_api_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid REFERENCES admin_users(id),
 prospect_id uuid REFERENCES sales_leads(prospect_id),
 provider text NOT NULL,
 operation text NOT NULL,
 model text NOT NULL DEFAULT '',
 input_tokens integer NOT NULL DEFAULT 0,
 cached_tokens integer NOT NULL DEFAULT 0,
 output_tokens integer NOT NULL DEFAULT 0,
 estimated_cost_kobo bigint,
 outcome text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sales_api_usage_date ON sales_api_usage(created_at DESC);
CREATE TABLE IF NOT EXISTS sales_ai_budget (
 day date PRIMARY KEY,
 calls integer NOT NULL CHECK(calls BETWEEN 1 AND 50)
);
-- Only Place IDs are retained from Google. Names, phone numbers, websites,
-- addresses, photos and other Places content are never imported or cached.
CREATE TABLE IF NOT EXISTS sales_discovery_refs (
 place_id text PRIMARY KEY CHECK(length(place_id) BETWEEN 1 AND 255),
 created_by uuid NOT NULL REFERENCES admin_users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
