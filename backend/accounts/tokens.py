"""Signed tokens used by the email verification and password reset flows."""

import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core import signing
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode


EMAIL_SALT = 'mymentor.email-verification'
EMAIL_SIGNER = signing.TimestampSigner(salt=EMAIL_SALT)


class InvalidTokenError(Exception):
    """Raised when a verification or reset token cannot be trusted."""

    def __init__(self, message, code='invalid_token'):
        super().__init__(message)
        self.code = code


def make_email_verification_token(user):
    payload = {
        'uid': user.pk,
        'email': (user.email or '').strip().lower(),
    }
    return EMAIL_SIGNER.sign_object(payload)


def get_user_from_verification_token(token):
    User = get_user_model()

    try:
        payload = EMAIL_SIGNER.unsign_object(
            token,
            max_age=settings.EMAIL_VERIFICATION_MAX_AGE,
        )
    except signing.SignatureExpired as exc:
        raise InvalidTokenError(
            'This verification link has expired. Please request a new one.',
            code='token_expired',
        ) from exc
    except (signing.BadSignature, json.JSONDecodeError, TypeError) as exc:
        raise InvalidTokenError(
            'This verification link is not valid. Please request a new one.',
            code='invalid_token',
        ) from exc

    user = User.objects.filter(pk=payload.get('uid')).first()
    if user is None:
        raise InvalidTokenError(
            'This verification link is not valid. Please request a new one.',
            code='invalid_token',
        )

    if (user.email or '').strip().lower() != payload.get('email', ''):
        raise InvalidTokenError(
            'This verification link is no longer valid because the email '
            'address changed. Please request a new one.',
            code='stale_token',
        )

    return user


def make_password_reset_token(user):
    return (
        urlsafe_base64_encode(force_bytes(user.pk)),
        default_token_generator.make_token(user),
    )


def get_user_from_password_reset_token(uidb64, token):
    User = get_user_model()

    try:
        user_id = force_str(urlsafe_base64_decode(uidb64))
        user = User.objects.get(pk=user_id)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist) as exc:
        raise InvalidTokenError(
            'This reset link is not valid. Please request a new one.',
            code='invalid_token',
        ) from exc

    if not default_token_generator.check_token(user, token):
        raise InvalidTokenError(
            'This reset link has expired or was already used. '
            'Please request a new one.',
            code='token_expired',
        )

    return user
