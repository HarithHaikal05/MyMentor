import json

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from accounts.audit import log_audit
from accounts.auth_token import create_tab_token, extract_bearer_token
from accounts.models import AuditLog
from mymentor.throttling import (
    clear_attempts,
    client_ip,
    is_rate_limited,
    register_attempt,
)


User = get_user_model()


def serialize_user(user):
    advisor = user.assigned_advisor

    return {
        'id': user.id,
        'username': user.username,
        'name': user.get_full_name() or user.username,
        'email': user.email,
        'role': user.role,
        'email_verified': user.email_verified,
        'assigned_advisor': {
            'id': advisor.id,
            'name': (
                advisor.get_full_name()
                or advisor.username
            ),
            'email': advisor.email,
        } if advisor else None,
    }


@require_GET
@ensure_csrf_cookie
def csrf_token(request):

    return JsonResponse({
        'detail': 'CSRF cookie initialized.'
    })


def _resolve_login_username(identifier):
    user = User.objects.filter(username=identifier).first()

    if user is None:
        user = User.objects.filter(email__iexact=identifier).first()

    return user.username if user else identifier


def login_with_roles(request, allowed_roles, portal_label='portal'):

    try:
        data = json.loads(request.body)

    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    if not isinstance(data, dict):
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    identifier = data.get('username')
    password = data.get('password')

    if (
        not isinstance(identifier, str)
        or not isinstance(password, str)
        or not identifier.strip()
        or not password
    ):
        return JsonResponse({
            'detail': 'Please enter your username or email and password.',
            'code': 'missing_credentials',
            'fields': {
                'username': ['Enter your username or USM email address.'],
                'password': ['Enter your password.'],
            },
        }, status=400)

    identifier = identifier.strip()

    throttle_key = f'{client_ip(request)}:{identifier.lower()}'
    if is_rate_limited(
        'login',
        throttle_key,
        settings.LOGIN_THROTTLE_LIMIT,
        settings.LOGIN_THROTTLE_WINDOW,
    ):
        return JsonResponse({
            'detail': (
                'Too many sign-in attempts. Please wait a few minutes, '
                'then try again or reset your password.'
            ),
            'code': 'throttled',
            'retry_after': settings.LOGIN_THROTTLE_WINDOW,
        }, status=429)

    username = _resolve_login_username(identifier)
    user = authenticate(
        request,
        username=username,
        password=password
    )

    if user is None:
        register_attempt(
            'login',
            throttle_key,
            settings.LOGIN_THROTTLE_WINDOW,
        )
        log_audit(
            AuditLog.Action.LOGIN_FAILED,
            actor=None,
            request=request,
            target=identifier,
            details={'identifier': identifier},
        )
        return JsonResponse({
            'detail': (
                "We couldn't match that username or email and password. "
                'Please check your details and try again.'
            ),
            'code': 'invalid_credentials',
        }, status=401)

    if user.role not in allowed_roles:
        return JsonResponse({
            'detail': (
                'This account cannot access the portal. '
                'Please contact your programme administrator if you need help.'
            ),
            'code': 'role_not_allowed',
        }, status=403)

    expected_role = data.get('expected_role')
    if (
        isinstance(expected_role, str)
        and expected_role in ('student', 'lecturer')
        and user.role != expected_role
        and user.role != 'admin'
    ):
        target_label = (
            'Lecturer sign in' if user.role == 'lecturer' else 'Student sign in'
        )
        return JsonResponse({
            'detail': (
                f'This is a {user.role} account. '
                f'Please switch to {target_label} to continue.'
            ),
            'code': 'wrong_portal',
            'actual_role': user.role,
        }, status=403)

    if not user.email_verified:
        return JsonResponse({
            'detail': (
                'Your account is awaiting administrator approval. '
                'Please contact your programme administrator if you have '
                'not been approved yet.'
            ),
            'code': 'email_not_verified',
            'email': user.email,
        }, status=403)

    clear_attempts('login', throttle_key)
    login(request, user)
    log_audit(
        AuditLog.Action.LOGIN,
        actor=user,
        request=request,
        target=f'User:{user.username}',
        details={'role': user.role},
    )

    payload = serialize_user(user)
    payload['auth_token'] = create_tab_token(user)
    return JsonResponse(payload)


@require_POST
@csrf_protect
def login_user(request):
    return login_with_roles(request, ('student', 'lecturer'))


def current_user_with_roles(request, allowed_roles):

    if not request.user.is_authenticated:
        return JsonResponse({
            'detail': 'Authentication required.',
            'code': 'not_authenticated',
        }, status=401)

    if request.user.role not in allowed_roles:
        return JsonResponse({
            'detail': 'Portal access denied.',
            'code': 'role_not_allowed',
        }, status=403)

    if not request.user.email_verified:
        return JsonResponse({
            'detail': 'Your account is awaiting administrator approval.',
            'code': 'email_not_verified',
            'email': request.user.email,
        }, status=403)

    return JsonResponse(
        serialize_user(request.user)
    )


@require_GET
@ensure_csrf_cookie
def current_user(request):
    return current_user_with_roles(request, ('student', 'lecturer'))


@require_POST
@csrf_protect
def logout_user(request):
    actor = request.user if request.user.is_authenticated else None
    # Preserve the shared cookie when logging out a single token-authenticated tab
    if not extract_bearer_token(request):
        logout(request)
    if actor is not None:
        log_audit(
            AuditLog.Action.LOGOUT,
            actor=actor,
            request=request,
            target=f'User:{actor.username}',
        )

    return JsonResponse({
        'detail': 'Logged out successfully.'
    })
