-- Private store only. Supply existing reader and separate operator writer.
BEGIN;
CREATE SCHEMA pilot_control;
REVOKE ALL ON SCHEMA pilot_control FROM PUBLIC;
CREATE TABLE pilot_control.receipt (
  project text NOT NULL, deployment text NOT NULL, epoch bigint NOT NULL CHECK(epoch>=0),
  packet text NOT NULL CHECK(octet_length(packet) BETWEEN 1 AND 49152),
  PRIMARY KEY(project,deployment,epoch)
);
REVOKE ALL ON pilot_control.receipt FROM PUBLIC;
ALTER TABLE pilot_control.receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE pilot_control.receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY receive ON pilot_control.receipt FOR SELECT TO :"reader" USING(true);
CREATE POLICY deliver ON pilot_control.receipt FOR INSERT TO :"writer" WITH CHECK(true);
GRANT USAGE ON SCHEMA pilot_control TO :"reader", :"writer";
GRANT SELECT ON pilot_control.receipt TO :"reader";
GRANT INSERT ON pilot_control.receipt TO :"writer";
COMMIT;
