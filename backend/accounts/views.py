import json

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from consultation.models import PostConsultationRecord
from scheduling.models import Appointment
from scheduling.services import update_expired_appointments
from scheduling.session_views import (
    csrf_token,
    current_user_with_roles,
    login_with_roles,
    logout_user,
)
from .models import User

PORTAL_ROLES = ('student', 'lecturer', 'admin')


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
            'appointments': status_counts,
        },
        'recent_feedback': feedback_list,
    })


@require_http_methods(['PATCH'])
@csrf_protect
def assign_student_advisor(request, student_id):
    auth_error = _require_admin(request)
    if auth_error:
        return auth_error

    student = get_object_or_404(User, id=student_id, role=User.Role.STUDENT)

    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse({'detail': 'Invalid request data.'}, status=400)

    advisor_id = data.get('assigned_advisor_id') if isinstance(data, dict) else None
    if advisor_id in (None, ''):
        student.assigned_advisor = None
    else:
        advisor = User.objects.filter(id=advisor_id, role=User.Role.LECTURER).first()
        if advisor is None:
            return JsonResponse({'detail': 'Selected advisor must be a valid lecturer.'}, status=400)
        student.assigned_advisor = advisor

    try:
        student.full_clean()
    except DjangoValidationError as exc:
        return JsonResponse({'detail': '; '.join(exc.messages)}, status=400)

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
