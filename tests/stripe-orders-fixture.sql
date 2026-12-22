-- Only for disposable local DBs created by the isolated checkout rehearsal.
DO $$ BEGIN
  IF current_database() <> 'lead_assignment_qa' THEN RAISE EXCEPTION 'fixture database required'; END IF;
END $$;
CREATE TABLE stripe_test_orders (
  organization text PRIMARY KEY REFERENCES "Organization"(id) ON DELETE CASCADE,
  actor int NOT NULL,
  session_version int NOT NULL,
  reference text NOT NULL UNIQUE,
  customer text NOT NULL UNIQUE,
  price text NOT NULL,
  session text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);