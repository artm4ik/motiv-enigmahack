CREATE TABLE IF NOT EXISTS chat_events (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscriber_id text NOT NULL,
    intent text NOT NULL,
    result_type text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS demo_services (
    subscriber_id text PRIMARY KEY,
    services integer[] NOT NULL
);

CREATE TABLE IF NOT EXISTS service_challenges (
    challenge_id uuid PRIMARY KEY,
    subscriber_id text NOT NULL,
    service_code integer NOT NULL,
    operation text NOT NULL CHECK (operation IN ('activate', 'deactivate')),
    expires_at timestamptz NOT NULL,
    remaining_attempts integer NOT NULL DEFAULT 3 CHECK (remaining_attempts >= 0),
    used_at timestamptz
);
