from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .auth_token import extract_bearer_token, resolve_tab_token


class TabTokenAuthentication(BaseAuthentication):
    """DRF authentication class for per-tab signed Bearer tokens."""

    def authenticate(self, request):
        token = extract_bearer_token(request)
        if token is None:
            return None

        user = resolve_tab_token(token)
        if user is None:
            raise AuthenticationFailed('Invalid or expired session token.')

        return (user, token)
