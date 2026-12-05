from urllib.request import HTTPRedirectHandler, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# Authenticated provider requests must never follow a redirect to a different host.
open_request = build_opener(NoRedirect()).open
