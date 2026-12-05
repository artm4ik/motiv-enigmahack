import os
import ssl
from urllib.request import HTTPRedirectHandler, HTTPSHandler, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# Authenticated provider requests must never follow a redirect to a different host.
context = ssl.create_default_context()
if os.getenv("GIGACHAT_CA_FILE"):
    context.load_verify_locations(cafile=os.environ["GIGACHAT_CA_FILE"])
open_request = build_opener(NoRedirect(), HTTPSHandler(context=context)).open
