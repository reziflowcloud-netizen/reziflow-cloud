-- Dedicated private pilot only. Existing grants are never extended.
ALTER TABLE mcp_private."Connection" ALTER COLUMN expires
  SET DEFAULT (now()+interval '365 days');
