CREATE TABLE IF NOT EXISTS secure_audit (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subject text NOT NULL,
    event text NOT NULL,
    result text NOT NULL,
    payload text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION prevent_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'secure audit is append-only';
END;
$$;
DROP TRIGGER IF EXISTS secure_audit_append_only ON secure_audit;
CREATE TRIGGER secure_audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON secure_audit
FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_mutation();
