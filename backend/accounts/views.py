import json

from django.conf import settings
from django.contrib.auth import update_session_auth_hash
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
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
from notifications.models import Escalation, Notification, SemesterRequirement
from scheduling.models import Appointment, AvailabilitySlot
from scheduling.services import update_expired_appointments
from sentiment.models import SentimentAnalysisResult
from scheduling.session_views import (
    csrf_token,
    current_user_with_roles,
    login_with_roles,
    logout_user,
    serialize_user,
)
from .audit import log_audit
from .emails import (
    send_password_reset_email,
    send_verification_email,
)
from .models import AuditLog, CourseGrade, StudentProfile, User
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


def _require_role(request, required_role, error_message):
    if not request.user.is_authenticated:
        return JsonResponse({'detail': 'Authentication required.'}, status=401)
    if getattr(request.user, 'role', None) != required_role:
        return JsonResponse({'detail': error_message}, status=403)
    return None


def _require_admin(request):
    return _require_role(request, User.Role.ADMIN, 'Administrator access required.')


def _serialize_semester(semester):
    if not semester:
        return None
    return {
        'id': semester.id,
        'semester_name': semester.semester_name,
        'start_date': semester.start_date.isoformat(),
        'end_date': semester.end_date.isoformat(),
        'reminder_deadline': (
            semester.reminder_deadline.isoformat()
            if semester.reminder_deadline
            else None
        ),
        'min_sessions': semester.min_sessions,
    }


def _serialize_dashboard_appointment(apt):
    return {
        'id': apt.id,
        'student_id': apt.student_id,
        'student_name': apt.student.get_full_name() or apt.student.username,
        'lecturer_id': apt.slot.lecturer_id,
        'lecturer_name': apt.slot.lecturer.get_full_name() or apt.slot.lecturer.username,
        'date': apt.slot.date.isoformat(),
        'start_time': apt.slot.start_time.strftime('%H:%M:%S'),
        'end_time': apt.slot.end_time.strftime('%H:%M:%S'),
        'meeting_format': apt.slot.meeting_format,
        'purpose': apt.purpose,
        'status': apt.status,
        'booking_status': apt.booking_status,
        'attendance_status': apt.attendance_status,
    }


def _unread_notifications_count_for(user):
    scope = Q(recipient=user)
    if user.email:
        scope |= Q(recipient_email__iexact=user.email)
    return Notification.objects.filter(scope, is_read=False).count()


@require_POST
@csrf_protect
def login_user(request):
    return login_with_roles(request, PORTAL_ROLES)


@require_GET
@ensure_csrf_cookie
def current_user(request):
    return current_user_with_roles(request, PORTAL_ROLES)


# ==========================================
# SELF-SERVICE SIGN UP (ADMIN APPROVAL FLOW)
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
    log_audit(
        AuditLog.Action.REGISTER,
        actor=user,
        request=request,
        target=f'User:{user.username}',
        details={'email': user.email, 'role': user.role},
    )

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
# STUDENT & LECTURER PARALLEL DASHBOARDS
# ==========================================


@require_GET
def student_dashboard(request):
    auth_error = _require_role(request, User.Role.STUDENT, 'Student access required.')
    if auth_error:
        return auth_error

    update_expired_appointments()
    user = request.user
    now = timezone.localtime()
    active_semester = SemesterRequirement.objects.filter(is_active=True).first()
    required_sessions = active_semester.min_sessions if active_semester else 2

    student_appointments = Appointment.objects.select_related(
        'student', 'slot', 'slot__lecturer'
    ).filter(student=user)

    status_counts = student_appointments.aggregate(
        total=Count('id'),
        scheduled=Count('id', filter=Q(status=Appointment.Status.SCHEDULED)),
        incomplete=Count('id', filter=Q(status=Appointment.Status.INCOMPLETE)),
        completed=Count('id', filter=Q(status=Appointment.Status.COMPLETED)),
        cancelled=Count('id', filter=Q(status=Appointment.Status.CANCELLED)),
    )

    completed_qs = student_appointments.filter(status=Appointment.Status.COMPLETED)
    if active_semester:
        completed_qs = completed_qs.filter(
            slot__date__gte=active_semester.start_date,
            slot__date__lte=active_semester.end_date,
        )
    completed_sessions = completed_qs.count()

    next_apt = (
        student_appointments.filter(status=Appointment.Status.SCHEDULED)
        .filter(
            Q(slot__date__gt=now.date())
            | Q(slot__date=now.date(), slot__start_time__gt=now.time())
        )
        .order_by('slot__date', 'slot__start_time')
        .first()
    )

    not_attended_ids = student_appointments.filter(
        attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED
    ).values_list('id', flat=True)
    candidate_records = (
        PostConsultationRecord.objects.filter(student=user)
        .exclude(status='COMPLETED')
        .exclude(appointment_id__in=not_attended_ids)
        .prefetch_related('follow_up_questions')
    )
    pending_reflections_count = sum(
        1
        for rec in candidate_records
        if not rec.student_submitted_at
        or any(not (q.student_answer or '').strip() for q in rec.follow_up_questions.all())
    )

    esc_scope = Q(student=user)
    if user.email:
        esc_scope |= Q(student_email__iexact=user.email)

    return JsonResponse({
        'student': serialize_user(user),
        'active_semester': _serialize_semester(active_semester),
        'progress': {
            'completed_sessions': completed_sessions,
            'required_sessions': required_sessions,
            'is_compliant': completed_sessions >= required_sessions,
            'remaining_sessions': max(0, required_sessions - completed_sessions),
        },
        'appointments': {
            **status_counts,
            'next_appointment': (
                _serialize_dashboard_appointment(next_apt) if next_apt else None
            ),
        },
        'pending_reflections_count': pending_reflections_count,
        'unread_notifications_count': _unread_notifications_count_for(user),
        'escalations_count': Escalation.objects.filter(esc_scope).count(),
    })


@require_GET
def lecturer_dashboard(request):
    auth_error = _require_role(request, User.Role.LECTURER, 'Lecturer access required.')
    if auth_error:
        return auth_error

    update_expired_appointments()
    user = request.user
    now = timezone.localtime()
    active_semester = SemesterRequirement.objects.filter(is_active=True).first()
    required_sessions = active_semester.min_sessions if active_semester else 2

    mentees_qs = User.objects.filter(
        role=User.Role.STUDENT,
        assigned_advisor=user,
    ).order_by('first_name', 'username')

    mentees_data = []
    compliant_count = 0
    for mentee in mentees_qs:
        completed_qs = Appointment.objects.filter(
            student=mentee,
            slot__lecturer=user,
            status=Appointment.Status.COMPLETED,
        )
        if active_semester:
            completed_qs = completed_qs.filter(
                slot__date__gte=active_semester.start_date,
                slot__date__lte=active_semester.end_date,
            )
        completed_sessions = completed_qs.count()
        is_compliant = completed_sessions >= required_sessions
        if is_compliant:
            compliant_count += 1
        mentees_data.append({
            'id': mentee.id,
            'name': mentee.get_full_name() or mentee.username,
            'email': mentee.email,
            'completed_sessions': completed_sessions,
            'is_compliant': is_compliant,
        })

    lecturer_appointments = Appointment.objects.select_related(
        'student', 'slot', 'slot__lecturer'
    ).filter(slot__lecturer=user)

    status_counts = lecturer_appointments.aggregate(
        total=Count('id'),
        scheduled=Count('id', filter=Q(status=Appointment.Status.SCHEDULED)),
        incomplete=Count('id', filter=Q(status=Appointment.Status.INCOMPLETE)),
        completed=Count('id', filter=Q(status=Appointment.Status.COMPLETED)),
        cancelled=Count('id', filter=Q(status=Appointment.Status.CANCELLED)),
        pending_approval=Count(
            'id',
            filter=Q(
                status=Appointment.Status.SCHEDULED,
                booking_status=Appointment.BookingStatus.PENDING,
            ),
        ),
    )

    upcoming_appointments = (
        lecturer_appointments.filter(status=Appointment.Status.SCHEDULED)
        .filter(
            Q(slot__date__gt=now.date())
            | Q(slot__date=now.date(), slot__start_time__gt=now.time())
        )
        .order_by('slot__date', 'slot__start_time')[:5]
    )

    booked_slot_ids = Appointment.objects.exclude(
        status=Appointment.Status.CANCELLED
    ).values_list('slot_id', flat=True)
    available_slots_count = (
        AvailabilitySlot.objects.filter(lecturer=user, is_active=True)
        .filter(
            Q(date__gt=now.date())
            | Q(date=now.date(), start_time__gt=now.time())
        )
        .exclude(id__in=booked_slot_ids)
        .count()
    )

    pending_summaries_count = PostConsultationRecord.objects.filter(
        lecturer=user,
        lecturer_submitted_at__isnull=True,
    ).count()

    esc_scope = Q(advisor=user)
    if user.email:
        esc_scope |= Q(advisor_email__iexact=user.email)
    pending_escalations_count = Escalation.objects.filter(
        esc_scope, status='PENDING_ADVISOR'
    ).count()

    total_mentees = len(mentees_data)
    return JsonResponse({
        'lecturer': serialize_user(user),
        'active_semester': _serialize_semester(active_semester),
        'mentees_summary': {
            'total_mentees': total_mentees,
            'compliant_mentees': compliant_count,
            'at_risk_mentees': total_mentees - compliant_count,
        },
        'mentees': mentees_data,
        'appointments': {
            **status_counts,
            'upcoming_appointments': [
                _serialize_dashboard_appointment(apt)
                for apt in upcoming_appointments
            ],
        },
        'available_slots_count': available_slots_count,
        'pending_summaries_count': pending_summaries_count,
        'pending_escalations_count': pending_escalations_count,
        'unread_notifications_count': _unread_notifications_count_for(user),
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

    sentiment_counts = SentimentAnalysisResult.objects.aggregate(
        analyzed=Count('id'),
        positive=Count('id', filter=Q(label='Positive')),
        neutral=Count('id', filter=Q(label='Neutral')),
        concerning=Count('id', filter=Q(label='Concerning')),
        at_risk=Count('id', filter=Q(is_at_risk=True)),
    )

    recent_feedback = (
        PostConsultationRecord.objects.select_related('student', 'lecturer', 'sentiment_result')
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

    feedback_list = []
    for rec in recent_feedback:
        sentiment = getattr(rec, 'sentiment_result', None)
        feedback_list.append({
            'id': rec.id,
            'appointment_id': rec.appointment_id,
            'student_name': rec.student.get_full_name() or rec.student.username,
            'lecturer_name': rec.lecturer.get_full_name() or rec.lecturer.username,
            'student_feedback': rec.student_feedback,
            'status': rec.status,
            'updated_at': rec.updated_at.isoformat(),
            'sentiment_label': sentiment.label if sentiment else None,
            'sentiment_score': sentiment.compound_score if sentiment else None,
            'is_at_risk': sentiment.is_at_risk if sentiment else False,
        })

    pending_escalations = Escalation.objects.filter(
        status__in=('PENDING_ADVISOR', 'PENDING_ADMIN')
    ).count()
    unread_notifications = Notification.objects.filter(is_read=False).count()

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
            'sentiment': sentiment_counts,
            'pending_escalations': pending_escalations,
            'unread_notifications': unread_notifications,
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
        log_audit(
            AuditLog.Action.USER_APPROVED,
            request=request,
            target=f'User:{student.username}',
            details={'student_id': student.id},
        )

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
    log_audit(
        AuditLog.Action.ADVISOR_ASSIGNED,
        request=request,
        target=f'User:{student.username}',
        details={'advisor_id': student.assigned_advisor_id},
    )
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
    students = (
        User.objects.filter(
            assigned_advisor=request.user, role=User.Role.STUDENT, is_active=True
        )
        .select_related('academic_profile')
        .order_by('first_name', 'last_name', 'username')
    )
    payload = []
    for student in students:
        profile = getattr(student, 'academic_profile', None)
        payload.append({
            'id': student.pk,
            'name': student.get_full_name() or student.username,
            'email': student.email,
            'username': student.username,
            'year_of_study': getattr(profile, 'year_of_study', None),
            'intake_batch': getattr(profile, 'intake_batch', '') or '',
        })
    return JsonResponse(payload, safe=False)


def _serialize_grade(entry):
    return {
        'id': entry.pk,
        'course_code': entry.course_code,
        'course_name': entry.course_name,
        'semester': entry.semester,
        'grade': entry.grade,
        'credit_hours': entry.credit_hours,
    }


def _serialize_profile(profile, student=None):
    owner = student or (profile.student if profile is not None else None)
    grades = (
        [_serialize_grade(item) for item in owner.course_grades.all()]
        if owner is not None
        else []
    )
    payload = {
        field: getattr(profile, field, None)
        for field in (
            'matric_number',
            'programme',
            'year_of_study',
            'intake_batch',
            'current_semester',
            'gpa',
            'cgpa',
        )
    }
    payload['grades'] = grades
    return payload


def _update_student_profile(student, data, *, allow_academic_results=False):
    restricted_fields = ('gpa', 'cgpa', 'grades')
    if not allow_academic_results and any(field in data for field in restricted_fields):
        return None, JsonResponse({
            'detail': 'Only administrators can update GPA, CGPA, or course grades.',
            'code': 'academic_results_admin_only',
        }, status=403)

    profile, _ = StudentProfile.objects.get_or_create(student=student)
    allowed_fields = (
        ('matric_number', 'programme', 'year_of_study', 'intake_batch', 'current_semester', 'gpa', 'cgpa')
        if allow_academic_results
        else ('matric_number', 'programme', 'year_of_study', 'intake_batch', 'current_semester')
    )
    nullable_fields = {'matric_number', 'year_of_study', 'gpa', 'cgpa'}
    string_fields = {'matric_number', 'programme', 'intake_batch', 'current_semester'}
    for field in allowed_fields:
        if field in data:
            value = data[field]
            if field == 'year_of_study' and value not in (None, ''):
                if isinstance(value, bool):
                    return None, JsonResponse({
                        'detail': 'Please check your academic profile details and try again.',
                        'code': 'validation_error',
                        'fields': {'year_of_study': ['Year of study must be a whole number between 1 and 6.']},
                    }, status=400)
                try:
                    value = int(value)
                except (TypeError, ValueError):
                    return None, JsonResponse({
                        'detail': 'Please check your academic profile details and try again.',
                        'code': 'validation_error',
                        'fields': {'year_of_study': ['Year of study must be a whole number between 1 and 6.']},
                    }, status=400)
            elif field in string_fields and value is not None:
                if not isinstance(value, str):
                    return None, JsonResponse({
                        'detail': 'Please check your academic profile details and try again.',
                        'code': 'validation_error',
                        'fields': {field: ['Expected a text value.']},
                    }, status=400)
                value = value.strip()
            if value == '' and field in nullable_fields:
                value = None
            elif value is None and field not in nullable_fields:
                value = ''
            setattr(profile, field, value)

    grades_payload = data.get('grades') if allow_academic_results and 'grades' in data else None
    if grades_payload is not None and not isinstance(grades_payload, list):
        return None, JsonResponse({
            'detail': 'Grades must be provided as a list of course grade objects.',
            'code': 'validation_error',
            'fields': {'grades': ['Expected a list of course grades.']},
        }, status=400)

    try:
        with transaction.atomic():
            profile.full_clean()
            profile.save()

            if grades_payload is not None:
                seen_keys = set()
                grade_objects = []
                for idx, item in enumerate(grades_payload):
                    if not isinstance(item, dict):
                        raise DjangoValidationError({
                            f'grades[{idx}]': ['Each grade entry must be an object.']
                        })
                    for text_key in ('course_code', 'course_name', 'semester', 'grade'):
                        raw_text = item.get(text_key)
                        if raw_text is not None and not isinstance(raw_text, str):
                            raise DjangoValidationError({
                                f'grades[{idx}].{text_key}': ['Expected a text value.']
                            })
                    raw_credits = item.get('credit_hours', 3)
                    if isinstance(raw_credits, bool):
                        raise DjangoValidationError({
                            f'grades[{idx}].credit_hours': ['Credit hours must be a whole number between 1 and 12.']
                        })
                    try:
                        credit_hours = int(raw_credits)
                    except (TypeError, ValueError):
                        raise DjangoValidationError({
                            f'grades[{idx}].credit_hours': ['Credit hours must be a whole number between 1 and 12.']
                        })
                    entry = CourseGrade(
                        student=student,
                        course_code=(item.get('course_code') or '').strip().upper(),
                        course_name=(item.get('course_name') or '').strip(),
                        semester=(item.get('semester') or '').strip(),
                        grade=(item.get('grade') or '').strip().upper(),
                        credit_hours=credit_hours,
                    )
                    key = (entry.course_code, entry.semester)
                    if key in seen_keys:
                        raise DjangoValidationError({
                            'grades': [
                                f'Duplicate course "{entry.course_code}" in {entry.semester}.'
                            ]
                        })
                    seen_keys.add(key)
                    grade_objects.append(entry)

                student.course_grades.all().delete()
                for entry in grade_objects:
                    entry.full_clean()
                    entry.save()
    except DjangoValidationError as exc:
        return None, JsonResponse({
            'detail': 'Please check your academic profile details and try again.',
            'code': 'validation_error',
            'fields': exc.message_dict if hasattr(exc, 'message_dict') else {'profile': list(exc.messages)},
        }, status=400)

    return profile, None


@require_GET
def advisee_profile(request, student_id):
    if not request.user.is_authenticated or request.user.role != User.Role.LECTURER:
        return JsonResponse({'detail': 'Lecturer access required.'}, status=403)
    student = get_object_or_404(
        User.objects.select_related('academic_profile').prefetch_related('course_grades'),
        pk=student_id, assigned_advisor=request.user, role=User.Role.STUDENT, is_active=True,
    )
    profile = getattr(student, 'academic_profile', None)
    response = JsonResponse(_serialize_profile(profile, student=student))
    response['Cache-Control'] = 'private, no-store'
    return response


@require_http_methods(['GET', 'PATCH'])
@csrf_protect
def my_academic_profile(request):
    auth_error = _require_role(request, User.Role.STUDENT, 'Student access required.')
    if auth_error:
        return auth_error

    if request.method == 'GET':
        student = (
            User.objects.select_related('academic_profile')
            .prefetch_related('course_grades')
            .get(pk=request.user.pk)
        )
        profile = getattr(student, 'academic_profile', None)
        response = JsonResponse(_serialize_profile(profile, student=student))
        response['Cache-Control'] = 'private, no-store'
        return response

    data = _parse_json(request)
    if data is None:
        return JsonResponse({'detail': 'Invalid request data.', 'code': 'invalid_request'}, status=400)

    profile, error_response = _update_student_profile(
        request.user, data, allow_academic_results=False
    )
    if error_response:
        return error_response
    log_audit(
        AuditLog.Action.PROFILE_UPDATED,
        request=request,
        target=f'StudentProfile:{request.user.username}',
    )
    response = JsonResponse(_serialize_profile(profile, student=request.user))
    response['Cache-Control'] = 'private, no-store'
    return response


@require_http_methods(['GET', 'PATCH'])
@csrf_protect
def admin_student_profile(request, student_id):
    auth_error = _require_admin(request)
    if auth_error:
        return auth_error

    student = get_object_or_404(
        User.objects.select_related('academic_profile').prefetch_related('course_grades'),
        pk=student_id, role=User.Role.STUDENT,
    )

    if request.method == 'GET':
        profile = getattr(student, 'academic_profile', None)
        response = JsonResponse(_serialize_profile(profile, student=student))
        response['Cache-Control'] = 'private, no-store'
        return response

    data = _parse_json(request)
    if data is None:
        return JsonResponse({'detail': 'Invalid request data.', 'code': 'invalid_request'}, status=400)

    profile, error_response = _update_student_profile(
        student, data, allow_academic_results=True
    )
    if error_response:
        return error_response
    has_grades = 'grades' in data
    log_audit(
        AuditLog.Action.GRADE_UPDATED if has_grades else AuditLog.Action.PROFILE_UPDATED,
        request=request,
        target=f'StudentProfile:{student.username}',
        details={'grades_updated': has_grades},
    )
    response = JsonResponse(_serialize_profile(profile, student=student))
    response['Cache-Control'] = 'private, no-store'
    return response
