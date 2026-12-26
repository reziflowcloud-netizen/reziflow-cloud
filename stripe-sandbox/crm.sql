-- Disposable project only. This is the billing and client slice of the CRM.
BEGIN;
CREATE SCHEMA stripe_crm;
REVOKE ALL ON SCHEMA stripe_crm FROM PUBLIC;
CREATE TABLE stripe_crm."Organization"(
  id text PRIMARY KEY CHECK(id='stripe-fixture-single'),
  name text NOT NULL DEFAULT 'Sandbox fixture', slug text UNIQUE NOT NULL DEFAULT 'sandbox-fixture',
  status text NOT NULL DEFAULT 'active' CHECK(status='active'),
  plan text NOT NULL DEFAULT 'free' CHECK(plan IN ('free','starter')),
  "billingStatus" text NOT NULL DEFAULT 'manual',
  "billingProvider" text NOT NULL DEFAULT 'manual',
  "billingCustomerId" text, "billingSubscriptionId" text, "billingPriceId" text,
  "trialEndsAt" timestamp, "currentPeriodEndsAt" timestamp,
  "cancelAtPeriodEnd" boolean NOT NULL DEFAULT false,
  settings jsonb CHECK(settings IS NULL),
  "notificationAutomationEnabled" boolean NOT NULL DEFAULT false CHECK(NOT "notificationAutomationEnabled"),
  "updatedAt" timestamp NOT NULL DEFAULT timezone('UTC',now())
);
CREATE TABLE stripe_crm."Client"(
  id text PRIMARY KEY, "organizationId" text NOT NULL REFERENCES stripe_crm."Organization",
  "firstName" text NOT NULL, "lastName" text NOT NULL,
  "createdAt" timestamp DEFAULT timezone('UTC',now()), "updatedAt" timestamp DEFAULT timezone('UTC',now()),
  "statusUKR" boolean DEFAULT false, "firstResidenceCard" boolean DEFAULT false, "finesInPoland" boolean DEFAULT false
);
INSERT INTO stripe_crm."Organization"(id) VALUES ('stripe-fixture-single');
INSERT INTO stripe_crm."Client"(id,"organizationId","firstName","lastName")
 SELECT 'sample-'||i,'stripe-fixture-single','Synthetic','Example-'||i FROM generate_series(1,50) i;
-- No direct worker access to client rows. The Edge check can only observe one plan and a count.
CREATE VIEW stripe_crm.access_check WITH (security_barrier=true) AS
 SELECT o.id,o.plan,o.settings,o."billingStatus",o."cancelAtPeriodEnd",
   (SELECT count(*)::int FROM stripe_crm."Client" c WHERE c."organizationId"=o.id) AS clients
 FROM stripe_crm."Organization" o WHERE o.id='stripe-fixture-single';
GRANT USAGE ON SCHEMA stripe_crm TO lh_sandbox_worker;
GRANT SELECT ON stripe_crm.access_check TO lh_sandbox_worker;
-- The CRM update, #93 receipt and contract mutation share one transaction.
CREATE FUNCTION stripe_crm.sync_contract() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b stripe_qa.binding%ROWTYPE;
BEGIN
  SELECT * INTO STRICT b FROM stripe_qa.binding
    WHERE organization=NEW.id AND customer=NEW."billingCustomerId"
    AND subscription=NEW."billingSubscriptionId" AND price=NEW."billingPriceId" AND plan=NEW.plan;
  IF TG_OP='UPDATE' AND (b.paused OR NOT EXISTS(
    SELECT 1 FROM stripe_qa.receipt r WHERE r.organization=b.organization
      AND r.revision=b.revision AND r.subscription=b.subscription
      AND r.applied->>'status'=NEW."billingStatus"
      AND (r.applied->>'period')::timestamptz AT TIME ZONE 'UTC'=NEW."currentPeriodEndsAt"
      AND (r.applied->>'cancel')::boolean=NEW."cancelAtPeriodEnd"
  )) THEN RAISE EXCEPTION 'Missing matching sandbox receipt'; END IF;
  -- Fixture-only policy. Ambiguous changes never choose a new paid tier.
  UPDATE stripe_crm."Organization" o SET
    plan=CASE WHEN b.review THEN o.plan
              WHEN NEW."billingStatus"='active' THEN 'starter'
              WHEN NEW."billingStatus"='canceled' THEN 'free'
              ELSE o.plan END,
    "billingStatus"=NEW."billingStatus","billingProvider"='stripe',
    "billingCustomerId"=b.customer,"billingSubscriptionId"=b.subscription,"billingPriceId"=b.price,
    "currentPeriodEndsAt"=NEW."currentPeriodEndsAt","cancelAtPeriodEnd"=NEW."cancelAtPeriodEnd",
    "updatedAt"=timezone('UTC',now())
  WHERE o.id=b.organization AND ((TG_OP='INSERT' AND o."billingProvider"='manual' AND o.plan='free')
     OR (TG_OP='UPDATE' AND o."billingSubscriptionId"=b.subscription AND o."billingCustomerId"=b.customer
        AND o."billingPriceId"=b.price AND o."billingProvider"='stripe' AND o."billingStatus"=OLD."billingStatus"
        AND o."currentPeriodEndsAt"=OLD."currentPeriodEndsAt" AND o."cancelAtPeriodEnd"=OLD."cancelAtPeriodEnd"));
  IF NOT FOUND THEN RAISE EXCEPTION 'Sandbox CRM drift'; END IF;
  IF b.review OR NEW."billingStatus"='past_due' THEN
    UPDATE stripe_qa.health SET needs_review=true WHERE singleton;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION stripe_crm.sync_contract() FROM PUBLIC;
CREATE TRIGGER apply_verified AFTER INSERT OR UPDATE ON stripe_qa.contract
  FOR EACH ROW EXECUTE FUNCTION stripe_crm.sync_contract();
COMMIT;
