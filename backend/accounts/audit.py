import ipaddress

from mymentor.throttling import client_ip

from .models import AuditLog


def _safe_ip(request):
    if request is None:
        return None
    raw = client_ip(request)
    try:
        return str(ipaddress.ip_address(raw))
    except (TypeError, ValueError):
        return None


def log_audit(action, *, actor=None, request=None, target='', details=None):
    """Record an immutable audit trail entry."""
    if actor is None and request is not None:
        req_user = getattr(request, 'user', None)
        if req_user is not None and req_user.is_authenticated:
            actor = req_user

    payload = details if isinstance(details, dict) else {}
    actor_username = (
        actor.username if actor is not None else str(payload.get('identifier', ''))[:150]
    )

    return AuditLog.objects.create(
        actor=actor,
        actor_username=actor_username,
        action=action,
        target=str(target)[:255],
        ip_address=_safe_ip(request),
        details=payload,
    )
