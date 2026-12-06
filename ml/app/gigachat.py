import json
import os
import threading
import time
from urllib.parse import urlencode
from urllib.parse import urlsplit
from urllib.error import URLError
from urllib.request import Request
from .transport import open_request
from uuid import uuid4

_lock = threading.Lock()
_access_token = None
_expires_at = 0


def provider_config(oauth_only=False):
    oauth = bool(os.getenv("GIGACHAT_CREDENTIALS"))
    base = (os.getenv("ML_BASE_URL") or ("https://api.giga.chat/v1" if oauth else "")).rstrip("/")
    model = os.getenv("ML_MODEL") or ("GigaChat-2" if oauth else "")
    key = os.getenv("ML_API_KEY")
    if not base or not model or (oauth_only and not oauth):
        return None
    if oauth and (base != "https://api.giga.chat/v1" or not os.getenv("GIGACHAT_SCOPE")):
        return None
    if key and urlsplit(base).scheme != "https":
        return None
    return base, model, oauth, key


def complete(config, messages, *, max_tokens, temperature):
    if not config:
        return None
    base, model, oauth, api_key = config
    payload = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": temperature}
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    deadline = time.monotonic() + 3
    try:
        api_key = access_token(deadline) if oauth else api_key
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        request = Request(f"{base}/chat/completions", data=json.dumps(payload).encode(), headers=headers)
        with open_request(request, timeout=max(0.01, deadline - time.monotonic())) as response:
            data = json.loads(response.read(256 * 1024))
        value = data["choices"][0]["message"]["content"]
        return value.strip() if isinstance(value, str) else None
    except (URLError, OSError, ValueError, KeyError, TypeError, IndexError):
        return None


def access_token(deadline):
    global _access_token, _expires_at
    if not _lock.acquire(timeout=max(0, deadline - time.monotonic())):
        raise TimeoutError
    try:
        if _access_token and _expires_at > time.time() + 30:
            return _access_token
        credentials = os.environ["GIGACHAT_CREDENTIALS"]
        scope = os.environ["GIGACHAT_SCOPE"]
        request = Request(
            "https://ngw.devices.sberbank.ru:9443/api/v2/oauth",
            data=urlencode({"scope": scope}).encode(),
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "Accept": "application/json",
                "RqUID": str(uuid4()),
                "Authorization": f"Basic {credentials}",
            },
        )
        with open_request(request, timeout=max(0.01, deadline - time.monotonic())) as response:
            payload = json.loads(response.read(64 * 1024))
        _access_token = payload["access_token"]
        _expires_at = float(payload["expires_at"]) / 1000
        return _access_token
    finally:
        _lock.release()
