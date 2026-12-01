-- JKTL-owned navigation only. No changes to tenant branding, plans or permissions.
CREATE TABLE IF NOT EXISTS platform_appearance (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 main_mode text NOT NULL DEFAULT 'auto' CHECK(main_mode IN('auto','christmas','easter','off')),
 business_mode text NOT NULL DEFAULT 'auto' CHECK(business_mode IN('auto','christmas','easter','off')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_by text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_appearance(id) VALUES(true) ON CONFLICT(id) DO NOTHING;
