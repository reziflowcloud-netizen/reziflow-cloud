-- Dedicated disposable trial only, no Stripe calls, source imports or activation of real orders.
BEGIN;
CREATE TABLE stripe_lab.provider(
  i integer PRIMARY KEY CHECK(i BETWEEN 1 AND 4),
  start integer NOT NULL,
  offline boolean NOT NULL,
  canceled boolean NOT NULL
);
INSERT INTO stripe_lab.provider VALUES(1,extract(epoch from now())::integer,false,false);
GRANT SELECT ON stripe_lab.provider TO lh_lab_worker;
INSERT INTO stripe_lab.binding
  (organization,account,customer,subscription,price,plan,amount,currency,invoice,paused)
VALUES ('stripe-fixture-single','acct_A','cus_A','sub_A','price_A','starter',1000,'pln','in_1',false);
INSERT INTO stripe_lab.contract
  (id,"billingCustomerId","billingSubscriptionId","billingProvider","billingPriceId",
   "billingStatus","currentPeriodEndsAt","cancelAtPeriodEnd",plan,status)
SELECT 'stripe-fixture-single','cus_A','sub_A','stripe','price_A','active',
  to_timestamp(start+86400) AT TIME ZONE 'UTC',false,'starter','active' FROM stripe_lab.provider;
COMMIT;
