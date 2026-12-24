import json

from django.conf import settings
from django.contrib.auth import update_session_auth_hash
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from consultation.models import PostConsultationRecord
from mymentor.throttling import (
    clear_attempts,
    client_ip,
    is_cooling_down,
    is_rate_limited,
    register_attempt,
    start_cooldown,
)
from scheduling.models import Appointment
from scheduling.services import update_expired_appointments
from scheduling.session_views import (
    csrf_token,
    current_user_with_roles,
    login_with_roles,
    logout_user,
)
from .emails import (
    send_password_reset_email,
    send_verification_email,
)
from .models import User
from .serializers import (
    ChangePasswordSerializer,
    EmailOnlySerializer,
    PasswordResetConfirmSerializer,
    ResendVerificationSerializer,
    SignupSerializer,
    VerifyEmailSerializer,
)
from .tokens import (
    InvalidTokenError,
    get_user_from_password_reset_token,
    get_user_from_verification_token,
)

PORTAL_ROLES = ('student', 'lecturer', 'admin')


def _parse_json(request):
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None

    return data if isinstance(data, dict) else None


def _validation_error(serializer):
    return JsonResponse({
        'detail': 'Please check the highlighted fields and try again.',
        'code': 'validation_error',
        'fields': serializer.errors,
    }, status=400)


def _require_admin(request):
    if not request.user.is_authenticated:
        return JsonResponse({'detail': 'Authentication required.'}, status=401)
    if getattr(request.user, 'role', None) != User.Role.ADMIN:
        return JsonResponse({'detail': 'Administrator access required.'}, status=403)
    return None


@require_POST
@csrf_protect
def login_user(request):
    return login_with_roles(request, PORTAL_ROLES)


@require_GET
@ensure_csrf_cookie
def current_user(request):
    return current_user_with_roles(request, PORTAL_ROLES)


# ==========================================
# SELF-SERVICE SIGN UP + EMAIL VERIFICATION
# ==========================================


@require_POST
@csrf_protect
def signup(request):
    ip = client_ip(request)
    if is_rate_limited(
        'signup',
        ip,
        settings.SIGNUP_THROTTLE_LIMIT,
        settings.SIGNUP_THROTTLE_WINDOW,
    ):
        return JsonResponse({
            'detail': (
                'Too many sign-up attempts from this device. '
                'Please wait a little while and try again.'
            ),
            'code': 'throttled',
        }, status=429)

    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = SignupSerializer(data=data)
    if not serializer.is_valid():
        return _validation_error(serializer)

    register_attempt('signup', ip, settings.SIGNUP_THROTTLE_WINDOW)
    user = serializer.save()

    return JsonResponse({
        'detail': (
            'Your account has been submitted. An administrator will review it '
            'before you can sign in.'
        ),
        'code': 'account_pending_approval',
        'email': user.email,
    }, status=201)


@require_POST
@csrf_protect
def verify_email(request):
    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = VerifyEmailSerializer(data=data)
    if not serializer.is_valid():
        return _validation_error(serializer)

    try:
        user = get_user_from_verification_token(
            serializer.validated_data['token']
        )
    except InvalidTokenError as exc:
        return JsonResponse({
            'detail': str(exc),
            'code': exc.code,
        }, status=400)

    if not user.email_verified:
        user.email_verified = True
        user.email_verified_at = timezone.now()
        user.save(update_fields=['email_verified', 'email_verified_at'])

    return JsonResponse({
        'detail': (
            'Your email is verified. You can now sign in to MyMentor.'
        ),
        'code': 'email_verified',
        'email': user.email,
    })


@require_POST
@csrf_protect
def resend_verification(request):
    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = ResendVerificationSerializer(data=data)
    if not serializer.is_valid():
        return _validation_error(serializer)

    email = serializer.validated_data['email']
    generic_payload = {
        'detail': (
            'If an unverified account exists for that email address, '
            'a new verification link is on its way.'
        ),
        'code': 'verification_resent',
    }

    if is_rate_limited(
        'resend-verification',
        f'{client_ip(request)}:{email}',
        5,
        3600,
    ):
        return JsonResponse({
            'detail': (
                'Too many verification requests. Please wait a while, '
                'then try again.'
            ),
            'code': 'throttled',
        }, status=429)

    user = User.objects.filter(
        email__iexact=email,
        is_active=True,
        email_verified=False,
    ).first()

    if user is None:
        register_attempt(
            'resend-verification',
            f'{client_ip(request)}:{email}',
            3600,
        )
        return JsonResponse(generic_payload)

    if is_cooling_down('resend-verification', user.id):
        register_attempt(
            'resend-verification',
            f'{client_ip(request)}:{email}',
            3600,
        )
        return JsonResponse(generic_payload)

    start_cooldown(
        'resend-verification',
        user.id,
        settings.RESEND_VERIFICATION_COOLDOWN,
    )
    register_attempt(
        'resend-verification',
        f'{client_ip(request)}:{email}',
        3600,
    )
    sent, link = send_verification_email(user)

    if not sent:
        generic_payload['detail'] = (
            'We could not send the verification email right now. '
            'Please try again in a moment.'
        )
        generic_payload['code'] = 'verification_email_failed'

    if settings.DEBUG:
        generic_payload['dev_verification_url'] = link

    return JsonResponse(generic_payload)


# ==========================================
# PASSWORD RESET
# ==========================================


@require_POST
@csrf_protect
def password_reset_request(request):
    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = EmailOnlySerializer(data=data)
    if not serializer.is_valid():
        return _validation_error(serializer)

    email = serializer.validated_data['email']
    throttle_key = f'{client_ip(request)}:{email}'

    if is_rate_limited(
        'password-reset',
        throttle_key,
        settings.PASSWORD_RESET_THROTTLE_LIMIT,
        settings.PASSWORD_RESET_THROTTLE_WINDOW,
    ):
        return JsonResponse({
            'detail': (
                'Too many password reset requests. Please wait a while, '
                'then try again.'
            ),
            'code': 'throttled',
        }, status=429)

    register_attempt(
        'password-reset',
        throttle_key,
        settings.PASSWORD_RESET_THROTTLE_WINDOW,
    )

    payload = {
        'detail': (
            'If an account exists for that email address, a password reset '
            'link is on its way. The link is valid for '
            f'{settings.PASSWORD_RESET_MAX_AGE // 60} minutes.'
        ),
        'code': 'password_reset_sent',
    }

    user = User.objects.filter(
        email__iexact=email,
        is_active=True,
    ).exclude(email='').first()

    if user is None:
        return JsonResponse(payload)

    sent, link = send_password_reset_email(user)

    if not sent:
        payload['detail'] = (
            'We could not send the reset email right now. '
            'Please try again in a moment.'
        )
        payload['code'] = 'password_reset_email_failed'

    if settings.DEBUG:
        payload['dev_reset_url'] = link

    return JsonResponse(payload)


@require_POST
@csrf_protect
def password_reset_confirm(request):
    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = PasswordResetConfirmSerializer(data=data)
    if not serializer.is_valid():
        return _validation_error(serializer)

    try:
        user = get_user_from_password_reset_token(
            serializer.validated_data['uid'],
            serializer.validated_data['token'],
        )
    except InvalidTokenError as exc:
        return JsonResponse({
            'detail': str(exc),
            'code': exc.code,
        }, status=400)

    user.set_password(serializer.validated_data['password'])
    user.email_verified = True
    user.email_verified_at = user.email_verified_at or timezone.now()
    user.save(update_fields=[
        'password',
        'email_verified',
        'email_verified_at',
    ])
    clear_attempts('login', f'{client_ip(request)}:{user.username.lower()}')

    if request.user.is_authenticated and request.user.id == user.id:
        update_session_auth_hash(request, user)

    return JsonResponse({
        'detail': (
            'Your password has been updated. You can now sign in with '
            'your new password.'
        ),
        'code': 'password_reset_complete',
        'email': user.email,
    })


@require_POST
@csrf_protect
def change_password(request):
    if not request.user.is_authenticated:
        return JsonResponse({
            'detail': 'Please sign in first.',
            'code': 'not_authenticated',
        }, status=401)

    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    serializer = ChangePasswordSerializer(
        data=data,
        context={'user': request.user},
    )
    if not serializer.is_valid():
        return _validation_error(serializer)

    if not request.user.check_password(
        serializer.validated_data['current_password']
    ):
        return JsonResponse({
            'detail': 'Please check the highlighted fields and try again.',
            'code': 'validation_error',
            'fields': {
                'current_password': [
                    'That current password does not match our records.'
                ]
            },
        }, status=400)

    request.user.set_password(serializer.validated_data['password'])
    request.user.save(update_fields=['password'])
    update_session_auth_hash(request, request.user)

    return JsonResponse({
        'detail': 'Your password has been updated.',
        'code': 'password_changed',
    })


# ==========================================
# ADMIN OVERVIEW
# ==========================================


@require_GET
def admin_overview(request):
    auth_error = _require_admin(request)
    if auth_error:
        return auth_error

    update_expired_appointments()
    today = timezone.localdate()

    students = (
        User.objects.filter(role=User.Role.STUDENT)
        .select_related('assigned_advisor')
        .annotate(
            appointment_count=Count('student_appointments', distinct=True),
            completed_count=Count(
                'student_appointments',
                filter=Q(student_appointments__status=Appointment.Status.COMPLETED),
                distinct=True,
            ),
        )
        .order_by('first_name', 'username')
    )

    lecturers = (
        User.objects.filter(role=User.Role.LECTURER)
        .annotate(
            mentee_count=Count('advisees', distinct=True),
            appointment_count=Count('availability_slots__appointments', distinct=True),
            monthly_appointment_count=Count(
                'availability_slots__appointments',
                filter=Q(
                    availability_slots__date__year=today.year,
                    availability_slots__date__month=today.month,
                ),
                distinct=True,
            ),
        )
        .order_by('first_name', 'username')
    )

    status_counts = Appointment.objects.aggregate(
        total=Count('id'),
        scheduled=Count('id', filter=Q(status=Appointment.Status.SCHEDULED)),
        incomplete=Count('id', filter=Q(status=Appointment.Status.INCOMPLETE)),
        completed=Count('id', filter=Q(status=Appointment.Status.COMPLETED)),
        cancelled=Count('id', filter=Q(status=Appointment.Status.CANCELLED)),
    )

    recent_feedback = (
        PostConsultationRecord.objects.select_related('student', 'lecturer')
        .exclude(student_feedback__isnull=True)
        .exclude(student_feedback__exact='')
        .order_by('-updated_at')[:10]
    )

    student_list = [
        {
            'id': s.id,
            'username': s.username,
            'name': s.get_full_name() or s.username,
            'email': s.email,
            'email_verified': s.email_verified,
            'assigned_advisor_id': s.assigned_advisor_id,
            'assigned_advisor_name': (
                (s.assigned_advisor.get_full_name() or s.assigned_advisor.username)
                if s.assigned_advisor
                else None
            ),
            'appointment_count': s.appointment_count,
            'completed_count': s.completed_count,
        }
        for s in students
    ]

    lecturer_list = [
        {
            'id': lec.id,
            'username': lec.username,
            'name': lec.get_full_name() or lec.username,
            'email': lec.email,
            'email_verified': lec.email_verified,
            'mentee_count': lec.mentee_count,
            'appointment_count': lec.appointment_count,
            'monthly_appointment_count': lec.monthly_appointment_count,
        }
        for lec in lecturers
    ]

    feedback_list = [
        {
            'id': rec.id,
            'appointment_id': rec.appointment_id,
            'student_name': rec.student.get_full_name() or rec.student.username,
            'lecturer_name': rec.lecturer.get_full_name() or rec.lecturer.username,
            'student_feedback': rec.student_feedback,
            'status': rec.status,
            'updated_at': rec.updated_at.isoformat(),
        }
        for rec in recent_feedback
    ]

    return JsonResponse({
        'students': student_list,
        'lecturers': lecturer_list,
        'analytics': {
            'total_students': len(student_list),
            'total_lecturers': len(lecturer_list),
            'unassigned_students': sum(1 for s in student_list if not s['assigned_advisor_id']),
            'unverified_accounts': (
                sum(1 for s in student_list if not s['email_verified'])
                + sum(1 for lec in lecturer_list if not lec['email_verified'])
            ),
            'appointments': status_counts,
        },
        'recent_feedback': feedback_list,
    })


@require_POST
@csrf_protect
def approve_student_account(request, student_id):
    auth_error = _require_admin(request)
    if auth_error:
        return auth_error

    student = get_object_or_404(User, id=student_id, role=User.Role.STUDENT)

    if not student.email_verified:
        student.email_verified = True
        student.email_verified_at = timezone.now()
        student.save(update_fields=['email_verified', 'email_verified_at'])

    return JsonResponse({
        'id': student.id,
        'email_verified': True,
        'detail': (
            f'{student.get_full_name() or student.username} can now sign in '
            'to MyMentor.'
        ),
        'code': 'account_approved',
    })


@require_http_methods(['PATCH'])
@csrf_protect
def assign_student_advisor(request, student_id):
    auth_error = _require_admin(request)
    if auth_error:
        return auth_error

    student = get_object_or_404(User, id=student_id, role=User.Role.STUDENT)

    data = _parse_json(request)
    if data is None:
        return JsonResponse({
            'detail': 'Invalid request data.',
            'code': 'invalid_request',
        }, status=400)

    advisor_id = data.get('assigned_advisor_id')
    if advisor_id in (None, ''):
        student.assigned_advisor = None
    else:
        try:
            advisor_id = int(advisor_id)
        except (TypeError, ValueError):
            return JsonResponse({
                'detail': 'Please select a valid academic advisor.',
                'code': 'validation_error',
                'fields': {
                    'assigned_advisor_id': [
                        'Please select a valid academic advisor.'
                    ]
                },
            }, status=400)

        advisor = User.objects.filter(
            id=advisor_id,
            role=User.Role.LECTURER,
        ).first()
        if advisor is None:
            return JsonResponse({
                'detail': 'Please select a valid academic advisor.',
                'code': 'validation_error',
                'fields': {
                    'assigned_advisor_id': [
                        'The selected advisor must be a lecturer account.'
                    ]
                },
            }, status=400)
        student.assigned_advisor = advisor

    try:
        student.full_clean()
    except DjangoValidationError as exc:
        return JsonResponse({
            'detail': 'Please check the advisor assignment and try again.',
            'code': 'validation_error',
            'fields': {'assigned_advisor_id': list(exc.messages)},
        }, status=400)

    student.save(update_fields=['assigned_advisor'])
    return JsonResponse({
        'id': student.id,
        'assigned_advisor_id': student.assigned_advisor_id,
        'assigned_advisor_name': (
            (student.assigned_advisor.get_full_name() or student.assigned_advisor.username)
            if student.assigned_advisor
            else None
        ),
    })


@require_GET
def advisees(request):
    if not request.user.is_authenticated or request.user.role != User.Role.LECTURER:
        return JsonResponse({'detail': 'Lecturer access required.'}, status=403)
    students = User.objects.filter(
        assigned_advisor=request.user, role=User.Role.STUDENT, is_active=True
    ).order_by('first_name', 'last_name', 'username')
    return JsonResponse([
        {'id': student.pk, 'name': student.get_full_name() or student.username,
         'email': student.email, 'username': student.username}
        for student in students
    ], safe=False)


@require_GET
def advisee_profile(request, student_id):
    if not request.user.is_authenticated or request.user.role != User.Role.LECTURER:
        return JsonResponse({'detail': 'Lecturer access required.'}, status=403)
    student = get_object_or_404(
        User.objects.select_related('academic_profile'),
        pk=student_id, assigned_advisor=request.user, role=User.Role.STUDENT, is_active=True,
    )
    profile = getattr(student, 'academic_profile', None)
    response = JsonResponse({
        field: getattr(profile, field, None)
        for field in ('matric_number', 'programme', 'year_of_study', 'current_semester', 'cgpa')
    })
    response['Cache-Control'] = 'private, no-store'
    return response
