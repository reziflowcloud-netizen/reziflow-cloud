-- New isolated QA PostgreSQL database only. Never run from build or runtime.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public."Organization"') IS NOT NULL OR
    EXISTS (SELECT 1 FROM pg_namespace WHERE nspname IN ('mcp_private','analytics_private','stripe_qa'))
 THEN RAISE EXCEPTION 'Isolated empty test target required'; END IF;
END $$;
CREATE ROLE lh_sandbox_worker NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA stripe_qa;
REVOKE ALL ON SCHEMA stripe_qa FROM PUBLIC;
CREATE TABLE stripe_qa.binding (
  organization text PRIMARY KEY CHECK (organization='stripe-fixture-single'),
  account text NOT NULL CHECK(account ~ '^acct_[a-zA-Z0-9]+$'),
  customer text NOT NULL CHECK(customer ~ '^cus_[a-zA-Z0-9]+$'),
  subscription text NOT NULL CHECK(subscription ~ '^sub_[a-zA-Z0-9]+$'),
  price text NOT NULL CHECK(price ~ '^price_[a-zA-Z0-9]+$'),
  plan text NOT NULL CHECK(plan='starter'),
  amount integer NOT NULL CHECK(amount=1000),
  currency text NOT NULL CHECK(currency='pln'),
  revision integer NOT NULL DEFAULT 0,
  refunded integer NOT NULL DEFAULT 0,
  invoice text NOT NULL,
  review boolean NOT NULL DEFAULT false,
  paused boolean NOT NULL DEFAULT true,
  since timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization,subscription)
);
CREATE TABLE stripe_qa.contract (
  id text PRIMARY KEY REFERENCES stripe_qa.binding(organization),
  "billingCustomerId" text NOT NULL,
  "billingSubscriptionId" text NOT NULL,
  "billingProvider" text NOT NULL CHECK("billingProvider"='stripe'),
  "billingPriceId" text NOT NULL,
  "billingStatus" text NOT NULL CHECK("billingStatus" IN ('active','past_due','canceled')),
  "currentPeriodEndsAt" timestamp NOT NULL,
  "cancelAtPeriodEnd" boolean NOT NULL,
  plan text NOT NULL CHECK(plan='starter'),
  status text NOT NULL CHECK(status='active')
);
CREATE TABLE stripe_qa.inbox (
  id text PRIMARY KEY CHECK(id ~ '^evt_[[:alnum:]]{1,128}$'),
  trigger_data jsonb NOT NULL CHECK(octet_length(trigger_data::text)<2048),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','review','rejected')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX retry_due ON stripe_qa.inbox(next_attempt,id) WHERE status='pending';
CREATE TABLE stripe_qa.receipt (
  id text PRIMARY KEY, organization text NOT NULL, subscription text NOT NULL,
  type text NOT NULL, invoice text NOT NULL, result text NOT NULL,
  received timestamptz NOT NULL DEFAULT now(), revision integer NOT NULL,
  previous jsonb NOT NULL, applied jsonb NOT NULL,
  FOREIGN KEY(organization,subscription) REFERENCES stripe_qa.binding(organization,subscription),
  UNIQUE(organization,revision)
);
CREATE TABLE stripe_qa.health (
  singleton boolean PRIMARY KEY CHECK(singleton), last_success timestamptz,
  needs_review boolean NOT NULL DEFAULT false
);
INSERT INTO stripe_qa.health(singleton) VALUES(true);
GRANT USAGE ON SCHEMA stripe_qa TO lh_sandbox_worker;
GRANT SELECT, INSERT(id,trigger_data), UPDATE(status,attempts,next_attempt) ON stripe_qa.inbox TO lh_sandbox_worker;
GRANT SELECT,INSERT ON stripe_qa.receipt TO lh_sandbox_worker;
GRANT SELECT,UPDATE(revision,invoice,refunded,review) ON stripe_qa.binding TO lh_sandbox_worker;
GRANT SELECT,UPDATE("billingStatus","currentPeriodEndsAt","cancelAtPeriodEnd") ON stripe_qa.contract TO lh_sandbox_worker;
GRANT SELECT,UPDATE(last_success,needs_review) ON stripe_qa.health TO lh_sandbox_worker;
COMMIT;
