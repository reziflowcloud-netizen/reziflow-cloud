-- Apply only to the disposable CRM with an explicitly named authority role.
CREATE SCHEMA bridge;
REVOKE ALL ON SCHEMA bridge FROM PUBLIC;
CREATE TABLE bridge.state (
 key text PRIMARY KEY, version integer NOT NULL,
 expires timestamptz NOT NULL
);
CREATE INDEX ON bridge.state(expires);
REVOKE ALL ON bridge.state FROM PUBLIC;
GRANT USAGE ON SCHEMA bridge TO :"authority";
GRANT SELECT, INSERT, UPDATE, DELETE ON bridge.state TO :"authority";
