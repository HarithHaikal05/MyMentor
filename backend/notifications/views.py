from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response

from .models import SemesterRequirement, Notification, Escalation
from .serializers import (
    SemesterRequirementSerializer,
    NotificationSerializer,
    EscalationSerializer,
)
from .services import (
    DEFAULT_DEAN_EMAIL,
    create_notification,
    notify_admin_escalation_requested,
    notify_escalation_confirmed_to_dean,
)


class IsAdminRole(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and getattr(request.user, 'role', None) == 'admin')


class IsLecturerOrAdminRole(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and getattr(request.user, 'role', None) in ('lecturer', 'admin'))


class SemesterRequirementViewSet(viewsets.ModelViewSet):
    """Manage semester dates and minimum compulsory sessions (default: 2)."""
    queryset = SemesterRequirement.objects.all().order_by('-start_date')
    serializer_class = SemesterRequirementSerializer

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy'):
            return [IsAuthenticated(), IsAdminRole()]
        return [IsAuthenticated()]


class NotificationViewSet(viewsets.ModelViewSet):
    """View, filter, send, and mark notifications as read."""
    queryset = Notification.objects.all().order_by('-created_at')
    serializer_class = NotificationSerializer

    def get_permissions(self):
        # Preserve unauthenticated list returning [] via get_queryset (test_portal.py).
        if self.action == 'list':
            return []
        if self.action in ('create', 'update', 'partial_update', 'destroy', 'send_reminder'):
            return [IsAuthenticated(), IsLecturerOrAdminRole()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user

        if not user or not user.is_authenticated:
            return queryset.none()

        # Scope notifications to the signed-in student/lecturer so users
        # never see other people's private notifications.
        if getattr(user, 'role', None) != 'admin':
            scope = Q(recipient=user)
            if user.email:
                scope |= Q(recipient_email__iexact=user.email)
            queryset = queryset.filter(scope)

        recipient_email = self.request.query_params.get('recipient_email')
        recipient_role = self.request.query_params.get('recipient_role')
        notification_type = self.request.query_params.get('notification_type')
        is_read = self.request.query_params.get('is_read')

        if recipient_email:
            queryset = queryset.filter(recipient_email__iexact=recipient_email)
        if recipient_role:
            queryset = queryset.filter(recipient_role=recipient_role.upper())
        if notification_type:
            queryset = queryset.filter(notification_type=notification_type.upper())
        if is_read is not None:
            queryset = queryset.filter(is_read=is_read.lower() == 'true')
        return queryset

    @action(detail=True, methods=['post'])
    def mark_as_read(self, request, pk=None):
        """Marks a single notification as read."""
        notification = self.get_object()
        notification.is_read = True
        notification.save(update_fields=['is_read'])
        return Response(self.get_serializer(notification).data)

    @action(detail=False, methods=['post'])
    def mark_all_as_read(self, request):
        """Marks all unread notifications visible to the caller as read."""
        updated = self.get_queryset().filter(is_read=False).update(is_read=True)
        return Response({'updated': updated})

    @action(detail=False, methods=['get'])
    def unread_count(self, request):
        """Returns the count of unread notifications visible to the caller."""
        count = self.get_queryset().filter(is_read=False).count()
        return Response({'unread_count': count})

    @action(detail=False, methods=['post'])
    def send_reminder(self, request):
        """Creates a reminder (24h meeting or pending summary) and sends an email."""
        required_fields = ['recipient_name', 'recipient_email', 'title', 'message']
        missing = [f for f in required_fields if not request.data.get(f)]
        if missing:
            return Response(
                {'error': f"Missing required fields: {', '.join(missing)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        recipient_email = request.data['recipient_email']
        recipient_user = User.objects.filter(email__iexact=recipient_email).first()

        notification = create_notification(
            recipient=recipient_user,
            recipient_name=request.data['recipient_name'],
            recipient_email=recipient_email,
            recipient_role=request.data.get('recipient_role', 'STUDENT'),
            notification_type=request.data.get('notification_type', 'MEETING_24H'),
            title=request.data['title'],
            message=request.data['message'],
        )

        return Response(
            self.get_serializer(notification).data,
            status=status.HTTP_201_CREATED,
        )


class EscalationViewSet(viewsets.ModelViewSet):
    """Tracks non-compliance and handles 2-step escalation: Advisor -> Admin -> Dean (+ student notice)."""
    queryset = Escalation.objects.all().order_by('-created_at')
    serializer_class = EscalationSerializer

    def get_permissions(self):
        if self.action == 'admin_escalate':
            return [IsAuthenticated(), IsAdminRole()]
        if self.action in (
            'create',
            'update',
            'partial_update',
            'destroy',
            'check_compliance',
            'confirm_and_escalate',
            'resolve',
        ):
            return [IsAuthenticated(), IsLecturerOrAdminRole()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user

        if not user or not user.is_authenticated:
            return queryset.none()

        # Scope escalations by role when authenticated
        role = getattr(user, 'role', None)
        if role == 'lecturer':
            scope = Q(advisor=user)
            if user.email:
                scope |= Q(advisor_email__iexact=user.email)
            queryset = queryset.filter(scope)
        elif role == 'student':
            scope = Q(student=user)
            if user.email:
                scope |= Q(student_email__iexact=user.email)
            queryset = queryset.filter(scope)
        elif role != 'admin':
            queryset = queryset.none()

        escalation_status = self.request.query_params.get('status')
        advisor_email = self.request.query_params.get('advisor_email')
        student_email = self.request.query_params.get('student_email')

        if escalation_status:
            queryset = queryset.filter(status=escalation_status.upper())
        if advisor_email:
            queryset = queryset.filter(advisor_email__iexact=advisor_email)
        if student_email:
            queryset = queryset.filter(student_email__iexact=student_email)
        return queryset

    @action(detail=False, methods=['post'])
    def check_compliance(self, request):
        """Checks if a student met the active semester's minimum session count."""
        semester = SemesterRequirement.objects.filter(is_active=True).first()
        if not semester:
            return Response(
                {'error': 'No active semester found. Add one in /admin or /semesters/ first.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        student_id = request.data.get('student_id')
        student_email = request.data.get('student_email')
        student_user = None
        if student_id:
            student_user = User.objects.filter(id=student_id, role=User.Role.STUDENT).select_related('assigned_advisor').first()
        elif student_email:
            student_user = User.objects.filter(email__iexact=student_email, role=User.Role.STUDENT).select_related('assigned_advisor').first()

        student_name = request.data.get('student_name') or (
            (student_user.get_full_name() or student_user.username) if student_user else None
        )
        student_email = student_email or (student_user.email if student_user else None)

        advisor_user = (
            User.objects.filter(email__iexact=request.data.get('advisor_email'), role=User.Role.LECTURER).first()
            if request.data.get('advisor_email')
            else (student_user.assigned_advisor if student_user else None)
        )
        advisor_name = request.data.get('advisor_name') or (
            (advisor_user.get_full_name() or advisor_user.username) if advisor_user else None
        )
        advisor_email = request.data.get('advisor_email') or (
            advisor_user.email if advisor_user else None
        )

        raw_completed = request.data.get('completed_sessions')
        if raw_completed is None and student_user is not None:
            from scheduling.models import Appointment
            completed_sessions = Appointment.objects.filter(
                student=student_user,
                status=Appointment.Status.COMPLETED,
                slot__date__gte=semester.start_date,
                slot__date__lte=semester.end_date,
            ).count()
        elif raw_completed is None:
            completed_sessions = None
        else:
            try:
                completed_sessions = int(raw_completed)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'completed_sessions must be a whole number.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        required_values = {
            'student_name': student_name,
            'student_email': student_email,
            'advisor_name': advisor_name,
            'advisor_email': advisor_email,
            'completed_sessions': completed_sessions,
        }
        missing = [k for k, v in required_values.items() if v is None or v == '']
        if missing:
            return Response(
                {'error': f"Missing required fields: {', '.join(missing)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if completed_sessions >= semester.min_sessions:
            return Response({
                'compliant': True,
                'completed_sessions': completed_sessions,
                'message': (
                    f"{student_name} is compliant "
                    f"({completed_sessions}/{semester.min_sessions} sessions completed)."
                ),
            })

        escalation, _ = Escalation.objects.update_or_create(
            semester=semester,
            student_email=student_email,
            defaults={
                'student': student_user,
                'advisor': advisor_user,
                'student_name': student_name,
                'advisor_name': advisor_name,
                'advisor_email': advisor_email,
                'completed_sessions': completed_sessions,
                'status': 'PENDING_ADVISOR',
            },
        )

        alert_title = f"Non-Compliance Alert: {student_name}"
        alert_message = (
            f"Dear {advisor_name}, your mentee {student_name} ({student_email}) has only "
            f"completed {completed_sessions} of {semester.min_sessions} required sessions "
            f"for {semester.semester_name}. Please review and confirm whether to escalate to the Dean."
        )

        create_notification(
            recipient=advisor_user,
            recipient_name=advisor_name,
            recipient_email=advisor_email,
            recipient_role='LECTURER',
            notification_type='NON_COMPLIANCE',
            title=alert_title,
            message=alert_message,
        )

        return Response(
            {
                'compliant': False,
                'message': 'Student is below minimum sessions. Advisor alert created.',
                'escalation': self.get_serializer(escalation).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=['post'])
    def confirm_and_escalate(self, request, pk=None):
        """Advisor confirms non-compliance and escalates directly to the Dean, notifying both Dean/Admin and the student."""
        escalation = self.get_object()
        if escalation.status in ('SENT_TO_DEAN', 'RESOLVED'):
            return Response(
                {'error': f'Cannot escalate a case that is already {escalation.status}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        escalation.status = 'SENT_TO_DEAN'
        escalation.advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        escalation.escalated_to_dean_at = timezone.now()
        escalation.save(update_fields=['status', 'advisor_notes', 'escalated_to_dean_at', 'updated_at'])

        dean_email = request.data.get('dean_email', DEFAULT_DEAN_EMAIL)
        notify_escalation_confirmed_to_dean(escalation, dean_email=dean_email)
        return Response(self.get_serializer(escalation).data)

    @action(detail=True, methods=['post'])
    def admin_escalate(self, request, pk=None):
        """Step 2: Admin finalizes escalation to the Dean and notifies both the Dean and the student."""
        escalation = self.get_object()
        if escalation.status == 'SENT_TO_DEAN':
            return Response(
                {'error': 'This case has already been escalated to the Dean.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if escalation.status == 'RESOLVED':
            return Response(
                {'error': 'Cannot escalate a resolved case.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        escalation.status = 'SENT_TO_DEAN'
        escalation.admin_notes = request.data.get('admin_notes', escalation.admin_notes)
        escalation.escalated_to_dean_at = timezone.now()
        escalation.save(update_fields=['status', 'admin_notes', 'escalated_to_dean_at', 'updated_at'])

        dean_email = request.data.get('dean_email', DEFAULT_DEAN_EMAIL)
        notify_escalation_confirmed_to_dean(escalation, dean_email=dean_email)

        return Response(self.get_serializer(escalation).data)

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Marks an escalation as resolved or excused by the advisor or admin."""
        escalation = self.get_object()
        escalation.status = 'RESOLVED'
        escalation.advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        escalation.admin_notes = request.data.get('admin_notes', escalation.admin_notes)
        escalation.save(update_fields=['status', 'advisor_notes', 'admin_notes', 'updated_at'])
        return Response(self.get_serializer(escalation).data)
