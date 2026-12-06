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

-- Fictional demo credits only. Never represents a real payment.
CREATE TABLE IF NOT EXISTS demo_payments (
    payment_id uuid PRIMARY KEY,
    subscriber_id text NOT NULL CHECK (subscriber_id IN ('1','2','3','4','5','6','7','8')),
    amount integer NOT NULL CHECK (amount BETWEEN 100 AND 1500000),
    expires_at timestamptz NOT NULL,
    paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS demo_payments_subscriber_idx ON demo_payments (subscriber_id);

-- Only confirmed demo service activations are debited. One row per challenge.
CREATE TABLE IF NOT EXISTS demo_service_debits (
    challenge_id uuid PRIMARY KEY REFERENCES service_challenges(challenge_id),
    subscriber_id text NOT NULL CHECK (subscriber_id IN ('1','2','3','4','5','6','7','8')),
    service_code integer NOT NULL,
    amount integer NOT NULL CHECK (amount > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS demo_service_debits_subscriber_idx ON demo_service_debits (subscriber_id);
