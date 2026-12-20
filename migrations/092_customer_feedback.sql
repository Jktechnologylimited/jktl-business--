-- Extend the existing customer review record; testimonial moderation remains separate.
ALTER TABLE business_reviews ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE business_reviews ADD COLUMN IF NOT EXISTS improvement_status text NOT NULL DEFAULT 'NEW';
ALTER TABLE business_reviews ADD COLUMN IF NOT EXISTS internal_notes text NOT NULL DEFAULT '';
ALTER TABLE business_reviews ADD COLUMN IF NOT EXISTS feedback_revision integer NOT NULL DEFAULT 0;
ALTER TABLE business_reviews ADD COLUMN IF NOT EXISTS feedback_updated_at timestamptz;
ALTER TABLE business_reviews DROP CONSTRAINT IF EXISTS business_reviews_category_check;
ALTER TABLE business_reviews ADD CONSTRAINT business_reviews_category_check CHECK(category IS NULL OR category IN('WEBSITE_BUILDER','INVOICING','PAYMENTS','CUSTOMER_SUPPORT','DOMAINS','EASE_OF_USE','FEATURE_REQUEST','OTHER'));
ALTER TABLE business_reviews DROP CONSTRAINT IF EXISTS business_reviews_improvement_status_check;
ALTER TABLE business_reviews ADD CONSTRAINT business_reviews_improvement_status_check CHECK(improvement_status IN('NEW','UNDER_REVIEW','PLANNED','RESOLVED','CLOSED'));
ALTER TABLE business_reviews DROP CONSTRAINT IF EXISTS business_reviews_internal_notes_check;
ALTER TABLE business_reviews ADD CONSTRAINT business_reviews_internal_notes_check CHECK(length(internal_notes)<=5000);
CREATE INDEX IF NOT EXISTS business_reviews_feedback_queue ON business_reviews(improvement_status,created_at DESC);
CREATE INDEX IF NOT EXISTS business_reviews_feedback_category ON business_reviews(category,created_at DESC);

-- Original feedback must survive publication, withdrawal and product triage unchanged.
CREATE OR REPLACE FUNCTION preserve_business_review_original() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rating IS DISTINCT FROM OLD.rating OR NEW.quote IS DISTINCT FROM OLD.quote THEN
    RAISE EXCEPTION 'Original customer rating and wording cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS business_review_original ON business_reviews;
CREATE TRIGGER business_review_original BEFORE UPDATE ON business_reviews FOR EACH ROW EXECUTE FUNCTION preserve_business_review_original();
