from django.contrib.auth import get_user_model
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner

SIGNER_SALT = 'mymentor-tab-auth'
TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24  # 24 hours


def create_tab_token(user):
    """Create a signed, expiring token scoped to a single browser tab."""
    signer = TimestampSigner(salt=SIGNER_SALT)
    return signer.sign(str(user.pk))


def extract_bearer_token(request):
    """Extract token from an Authorization: Bearer <token> header, if present."""
    auth_header = request.META.get('HTTP_AUTHORIZATION', '')
    if not auth_header:
        return None
    parts = auth_header.split(None, 1)
    if len(parts) != 2 or parts[0].lower() != 'bearer':
        return None
    token = parts[1].strip()
    return token or None


def resolve_tab_token(token, max_age=TOKEN_MAX_AGE_SECONDS):
    """Validate a signed tab token and return the active User, or None."""
    if not token:
        return None
    signer = TimestampSigner(salt=SIGNER_SALT)
    try:
        user_id = signer.unsign(token, max_age=max_age)
        user_pk = int(user_id)
    except (BadSignature, SignatureExpired, ValueError, TypeError):
        return None

    User = get_user_model()
    return User.objects.filter(pk=user_pk, is_active=True).first()
