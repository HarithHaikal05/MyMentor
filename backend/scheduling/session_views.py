
from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.views.decorators.csrf import (
    ensure_csrf_cookie,
    csrf_protect,
)
from django.views.decorators.http import (
    require_GET,
    require_POST,
)

import json


def serialize_user(user):

    advisor = user.assigned_advisor

    return {
        'id': user.id,
        'username': user.username,
        'name': user.get_full_name() or user.username,
        'email': user.email,
        'role': user.role,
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


def login_with_roles(request, allowed_roles):

    try:
        data = json.loads(request.body)

    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({
            'detail': 'Invalid request data.'
        }, status=400)

    if not isinstance(data, dict):
        return JsonResponse({
            'detail': 'Invalid request data.'
        }, status=400)

    username = data.get('username')
    password = data.get('password')

    if (
        not isinstance(username, str)
        or not isinstance(password, str)
        or not username.strip()
        or not password
    ):
        return JsonResponse({
            'detail': 'Username and password are required.'
        }, status=400)

    user = authenticate(
        request,
        username=username.strip(),
        password=password
    )

    if user is None:
        return JsonResponse({
            'detail': 'Invalid username or password.'
        }, status=401)

    if user.role not in allowed_roles:
        return JsonResponse({
            'detail': 'This account cannot access the scheduling portal.'
        }, status=403)

    login(request, user)

    return JsonResponse(serialize_user(user))


@require_POST
@csrf_protect
def login_user(request):
    return login_with_roles(request, ('student', 'lecturer'))


def current_user_with_roles(request, allowed_roles):

    if not request.user.is_authenticated:
        return JsonResponse({
            'detail': 'Authentication required.'
        }, status=401)

    if request.user.role not in allowed_roles:
        return JsonResponse({
            'detail': 'Scheduling portal access denied.'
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

    logout(request)

    return JsonResponse({
        'detail': 'Logged out successfully.'
    })
