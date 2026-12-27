"""Normalised API error payloads shared by every MyMentor endpoint."""

from rest_framework.views import exception_handler


def _flatten_messages(value):
    if isinstance(value, dict):
        return {key: _flatten_messages(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [str(item) for item in value]
    return [str(value)]


def _first_message(value):
    if isinstance(value, dict):
        for item in value.values():
            message = _first_message(item)
            if message:
                return message
        return ''
    if isinstance(value, (list, tuple)):
        for item in value:
            message = _first_message(item)
            if message:
                return message
        return ''
    return str(value)


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)

    if response is None:
        return None

    original = response.data
    fields = {}
    detail = ''

    if isinstance(original, dict):
        detail = str(original.get('detail', '') or '')
        for key, value in original.items():
            if key == 'detail':
                continue
            fields[key] = _flatten_messages(value)
    elif isinstance(original, (list, tuple)):
        fields['non_field_errors'] = _flatten_messages(original)
    else:
        detail = str(original)

    if not detail:
        detail = _first_message(fields) or 'Something went wrong. Please try again.'

    response.data = {
        'detail': detail,
        'code': getattr(exc, 'default_code', None) or 'error',
        'fields': fields,
    }

    return response
