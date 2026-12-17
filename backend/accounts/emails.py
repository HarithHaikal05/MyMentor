"""Friendly transactional emails for the account lifecycle."""

from urllib.parse import urlencode

from django.conf import settings
from django.core.mail import EmailMultiAlternatives


def _frontend_link(route, params):
    query = urlencode(params)
    return f"{settings.FRONTEND_BASE_URL}/#{route}?{query}"


def _send(subject, text_body, html_body, recipient):
    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[recipient],
    )
    message.attach_alternative(html_body, 'text/html')
    message.send(fail_silently=False)


def verification_email(user):
    token = _verification_token(user)
    link = _frontend_link('verify-email', {'token': token})

    first_name = (user.first_name or user.username).strip()
    subject = 'Verify your MyMentor email address'
    text_body = (
        f"Hello {first_name},\n\n"
        "Welcome to MyMentor, the academic mentoring portal for USM.\n\n"
        "Please confirm your email address by opening this link:\n"
        f"{link}\n\n"
        f"The link is valid for {settings.EMAIL_VERIFICATION_MAX_AGE // 3600} hours. "
        "If it expires, you can request a new one from the sign-in page.\n\n"
        "If you did not create this account, you can safely ignore this email.\n\n"
        "Thank you,\n"
        "MyMentor"
    )
    html_body = (
        f"<p>Hello {first_name},</p>"
        "<p>Welcome to <strong>MyMentor</strong>, the academic mentoring "
        "portal for USM.</p>"
        "<p>Please confirm your email address by opening the link below:</p>"
        f'<p><a href="{link}">Verify my email address</a></p>'
        f"<p>The link is valid for "
        f"{settings.EMAIL_VERIFICATION_MAX_AGE // 3600} hours. If it expires, "
        "you can request a new one from the sign-in page.</p>"
        "<p>If you did not create this account, you can safely ignore this "
        "email.</p>"
        "<p>Thank you,<br />MyMentor</p>"
    )
    return subject, text_body, html_body, user.email, link


def password_reset_email(user):
    from .tokens import make_password_reset_token

    uidb64, token = make_password_reset_token(user)
    link = _frontend_link(
        'reset-password',
        {'uid': uidb64, 'token': token},
    )

    first_name = (user.first_name or user.username).strip()
    subject = 'Reset your MyMentor password'
    text_body = (
        f"Hello {first_name},\n\n"
        "We received a request to reset the password for your MyMentor "
        "account.\n\n"
        "Open this link to choose a new password:\n"
        f"{link}\n\n"
        f"The link is valid for {settings.PASSWORD_RESET_MAX_AGE // 60} minutes. "
        "If you did not request a password reset, you can safely ignore this "
        "email and your password will stay the same.\n\n"
        "Thank you,\n"
        "MyMentor"
    )
    html_body = (
        f"<p>Hello {first_name},</p>"
        "<p>We received a request to reset the password for your "
        "<strong>MyMentor</strong> account.</p>"
        f'<p><a href="{link}">Choose a new password</a></p>'
        f"<p>The link is valid for "
        f"{settings.PASSWORD_RESET_MAX_AGE // 60} minutes. If you did not "
        "request a password reset, you can safely ignore this email and your "
        "password will stay the same.</p>"
        "<p>Thank you,<br />MyMentor</p>"
    )
    return subject, text_body, html_body, user.email, link


def _verification_token(user):
    from .tokens import make_email_verification_token

    return make_email_verification_token(user)


def send_verification_email(user):
    """Send the verification email. Returns (sent, link)."""
    subject, text_body, html_body, recipient, link = verification_email(user)
    if not recipient:
        return False, link

    try:
        _send(subject, text_body, html_body, recipient)
    except Exception:
        return False, link

    return True, link


def send_password_reset_email(user):
    """Send the password reset email. Returns (sent, link)."""
    subject, text_body, html_body, recipient, link = password_reset_email(user)
    if not recipient:
        return False, link

    try:
        _send(subject, text_body, html_body, recipient)
    except Exception:
        return False, link

    return True, link


def mask_email(email):
    if not email or '@' not in email:
        return ''

    local, domain = email.split('@', 1)
    if len(local) <= 2:
        masked_local = local[0] + '*'
    else:
        masked_local = local[0] + '*' * (len(local) - 2) + local[-1]

    return f'{masked_local}@{domain}'
