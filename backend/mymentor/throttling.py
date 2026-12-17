"""Small cache-based helpers for rate limiting authentication endpoints."""

from django.core.cache import cache


def client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', 'unknown')


def _rate_key(scope, identifier):
    return f'mymentor:rate:{scope}:{identifier}'


def is_rate_limited(scope, identifier, limit, window):
    """Return True when the fixed-window attempt limit is reached."""
    if limit <= 0:
        return False
    return cache.get(_rate_key(scope, identifier), 0) >= limit


def register_attempt(scope, identifier, window):
    key = _rate_key(scope, identifier)
    if cache.add(key, 1, timeout=window):
        return 1

    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=window)
        return 1


def clear_attempts(scope, identifier):
    cache.delete(_rate_key(scope, identifier))


def is_cooling_down(scope, identifier):
    return cache.get(f'mymentor:cooldown:{scope}:{identifier}') is not None


def start_cooldown(scope, identifier, seconds):
    cache.set(
        f'mymentor:cooldown:{scope}:{identifier}',
        True,
        timeout=max(1, seconds),
    )
