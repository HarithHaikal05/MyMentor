from .auth_token import extract_bearer_token, resolve_tab_token


class TabTokenAuthMiddleware:
    """Authenticate requests bearing a valid per-tab Bearer token without overwriting other tabs."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        token = extract_bearer_token(request)
        if token:
            user = resolve_tab_token(token)
            if user is not None:
                request.user = user
                request._cached_user = user
                request._tab_token_auth = True
        return self.get_response(request)
