"""Verify the configured GigaChat using two synthetic, non-identifying requests."""
import argparse
import os
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, help="Optional local Compose .env file")
    args = parser.parse_args()
    if args.env_file:
        names = {"GIGACHAT_CREDENTIALS", "GIGACHAT_SCOPE", "ML_MODEL", "ML_BASE_URL", "GIGACHAT_CA_FILE"}
        for line in args.env_file.read_text(encoding="utf-8-sig").splitlines():
            name, _, value = line.partition("=")
            if name.strip() in names:
                os.environ.setdefault(name.strip(), value.strip().strip("'\042"))
    cert = Path(__file__).resolve().parents[1] / "certs" / "russian-trusted-root.pem"
    if cert.is_file():
        os.environ.setdefault("GIGACHAT_CA_FILE", str(cert))

    from .dialogue import route
    from .gigachat import provider_config
    from .support import explain

    if not provider_config(oauth_only=True):
        raise SystemExit("GigaChat is not configured. Set GIGACHAT_CREDENTIALS and GIGACHAT_SCOPE.")
    classification = route("превет а какая завтра погода и почиму списали деньги", None)
    followup = route("а почему так происходит", "charges")
    explanation = explain("negative_balance", "no_connection", "почему связь пропала")
    print(f"Remote classification: {classification}")
    print(f"Remote follow-up: {followup}")
    print(f"Remote generation accepted: {'yes' if explanation else 'no'}")
    if explanation:
        print(explanation)
    if not classification or classification["intent"] != "charges" or not followup or followup["intent"] != "charges" or not explanation:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
