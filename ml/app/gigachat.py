import json
import os
import threading
import time
from urllib.parse import urlencode
from urllib.request import Request
from .transport import open_request
from uuid import uuid4

_lock = threading.Lock()
_access_token = None
_expires_at = 0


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
