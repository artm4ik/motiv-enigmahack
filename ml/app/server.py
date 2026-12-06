import json
import os
from threading import BoundedSemaphore
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .classifier import classify
from .dialogue import route
from .support import FAQ, explain


class Handler(BaseHTTPRequestHandler):
    timeout = 8
    def reply(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {"ok": True})
        else:
            self.reply(404, {"error": "not_found"})

    def do_POST(self):
        if self.path not in ("/classify", "/explain"):
            self.reply(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8192:
                raise ValueError
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError
            if self.path == "/explain":
                if set(payload) - {"scenario", "focus", "question"} or not isinstance(payload.get("scenario"), str):
                    raise ValueError
                self.reply(200, {"explanation": explain(payload["scenario"], payload.get("focus"), payload.get("question"))})
                return
            text = payload.get("text")
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 1000:
                raise ValueError
        except (ValueError, UnicodeError):
            self.reply(400, {"error": "invalid_text"})
            return
        if payload.get("agent") is True:
            result = route(text, payload.get("previous_intent"))
            if result is None:
                self.reply(503, {"error": "model_unavailable"})
                return
            if result["intent"] in FAQ:
                result["guidance"] = FAQ[result["intent"]][0]
            self.reply(200, result)
            return
        self.reply(200, classify(text, payload.get("previous_intent")))


class ClassificationServer(ThreadingHTTPServer):
    def __init__(self, address, handler):
        self.slots = BoundedSemaphore(32)
        super().__init__(address, handler)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


if __name__ == "__main__":
    port = int(os.getenv("ML_PORT", "8000"))
    with ClassificationServer((os.getenv("BIND_HOST", "127.0.0.1"), port), Handler) as server:
        server.serve_forever()
