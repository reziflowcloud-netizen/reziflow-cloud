-- Disposable isolated fixture only. No schema or permission change during application build.
CREATE SCHEMA stripe_qa;
REVOKE ALL ON SCHEMA stripe_qa FROM PUBLIC;
CREATE TABLE stripe_qa.binding (
  organization text PRIMARY KEY REFERENCES public."Organization"(id),
  customer text NOT NULL UNIQUE,
  subscription text NOT NULL UNIQUE,
  price text NOT NULL,
  plan text NOT NULL CHECK (plan IN ('starter','pro')),
  amount integer NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency ~ '^[a-z]{3}$'),
  revision integer NOT NULL DEFAULT 0,
  refunded integer NOT NULL DEFAULT 0,
  invoice text,
  review boolean NOT NULL DEFAULT false,
  UNIQUE (organization, subscription)
);
CREATE TABLE stripe_qa.receipt (
  id text PRIMARY KEY,
  organization text NOT NULL,
  subscription text NOT NULL,
  type text NOT NULL,
  invoice text,
  result text NOT NULL,
  received timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization, subscription) REFERENCES stripe_qa.binding (organization, subscription)
);
-- Fixture-only registration and reduced worker rights. The runtime cannot install this schema.
CREATE TABLE stripe_qa.inbox (
  id text PRIMARY KEY CHECK(id ~ '^evt_[[:alnum:]]{1,128}$'),
  trigger_data jsonb NOT NULL CHECK(octet_length(trigger_data::text) < 2048),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','done','rejected')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX retry_due ON stripe_qa.inbox(next_attempt,id) WHERE status='pending';
ALTER TABLE stripe_qa.binding ADD COLUMN paused boolean NOT NULL DEFAULT false;
ALTER TABLE stripe_qa.receipt ADD COLUMN revision integer NOT NULL,
  ADD COLUMN previous jsonb NOT NULL, ADD COLUMN applied jsonb NOT NULL,
  ADD UNIQUE(organization,revision);
CREATE TABLE stripe_qa.rollback_log(
  event text PRIMARY KEY REFERENCES stripe_qa.receipt(id),
  restored timestamptz NOT NULL DEFAULT now()
);
CREATE VIEW stripe_qa.contract WITH (security_barrier=true) AS
 SELECT id,"billingCustomerId","billingSubscriptionId","billingProvider","billingPriceId",
        "billingStatus","currentPeriodEndsAt","cancelAtPeriodEnd",plan,status
 FROM public."Organization" o
 WHERE o.id LIKE 'stripe-fixture-%' AND o."billingProvider"='stripe' AND o.status='active'
 AND EXISTS(SELECT 1 FROM stripe_qa.binding b WHERE b.organization=o.id AND b.subscription=o."billingSubscriptionId"
  AND b.customer=o."billingCustomerId" AND b.price=o."billingPriceId" AND b.plan=o.plan AND NOT b.paused)
 WITH LOCAL CHECK OPTION;
CREATE ROLE stripe_qa_worker LOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA stripe_qa TO stripe_qa_worker;
GRANT SELECT, INSERT (id,trigger_data), UPDATE(status,attempts,next_attempt) ON stripe_qa.inbox TO stripe_qa_worker;
GRANT SELECT,INSERT ON stripe_qa.receipt TO stripe_qa_worker;
GRANT SELECT,UPDATE(revision,invoice,refunded,review) ON stripe_qa.binding TO stripe_qa_worker;
GRANT SELECT,UPDATE("billingStatus","currentPeriodEndsAt","cancelAtPeriodEnd") ON stripe_qa.contract TO stripe_qa_worker;
