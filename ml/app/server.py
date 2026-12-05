import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .classifier import classify


class Handler(BaseHTTPRequestHandler):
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
        if self.path != "/classify":
            self.reply(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8192:
                raise ValueError
            payload = json.loads(self.rfile.read(length))
            text = payload.get("text") if isinstance(payload, dict) else None
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 1000:
                raise ValueError
        except (ValueError, UnicodeError):
            self.reply(400, {"error": "invalid_text"})
            return
        self.reply(200, classify(text, payload.get("previous_intent")))


if __name__ == "__main__":
    port = int(os.getenv("ML_PORT", "8000"))
    with ThreadingHTTPServer((os.getenv("BIND_HOST", "0.0.0.0"), port), Handler) as server:
        server.serve_forever()
