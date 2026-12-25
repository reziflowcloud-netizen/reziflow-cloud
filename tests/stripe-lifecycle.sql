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
