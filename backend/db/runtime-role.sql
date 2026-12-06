DO $$
DECLARE runtime_role oid;
BEGIN
    IF current_user = 'motiv_app' THEN
        RAISE EXCEPTION 'Use a separate migration role';
    END IF;
    SELECT oid INTO runtime_role FROM pg_roles WHERE rolname = 'motiv_app';
    IF runtime_role IS NULL THEN
        CREATE ROLE motiv_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
    ELSIF EXISTS (
        SELECT FROM pg_roles WHERE oid = runtime_role
        AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
    ) OR EXISTS (
        SELECT FROM pg_auth_members WHERE member = runtime_role
    ) OR EXISTS (
        SELECT FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass
        AND refobjid = runtime_role AND deptype = 'o'
    ) THEN
        RAISE EXCEPTION 'motiv_app must be a dedicated runtime role without elevated privileges or ownership';
    END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO motiv_app;
REVOKE ALL ON chat_events, demo_services, service_challenges, secure_audit FROM motiv_app;
GRANT INSERT ON chat_events TO motiv_app;
GRANT INSERT (subject, event, result, payload) ON secure_audit TO motiv_app;
GRANT SELECT, INSERT ON demo_services, service_challenges TO motiv_app;
GRANT UPDATE (services) ON demo_services TO motiv_app;
GRANT UPDATE (used_at, remaining_attempts) ON service_challenges TO motiv_app;

REVOKE ALL ON demo_payments FROM motiv_app;
GRANT SELECT, INSERT ON demo_payments TO motiv_app;
GRANT UPDATE (paid_at) ON demo_payments TO motiv_app;

REVOKE ALL ON demo_service_debits FROM motiv_app;
GRANT SELECT, INSERT (challenge_id,subscriber_id,service_code,amount) ON demo_service_debits TO motiv_app;
