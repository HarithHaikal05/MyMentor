from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import SemesterRequirement, Notification, Escalation
from .serializers import (
    SemesterRequirementSerializer,
    NotificationSerializer,
    EscalationSerializer,
)


def _resolve_user_by_email(email):
    cleaned = (email or '').strip()
    if not cleaned:
        return None
    return get_user_model().objects.filter(email__iexact=cleaned).first()


class SemesterRequirementViewSet(viewsets.ModelViewSet):
    """Manage semester dates and minimum compulsory sessions (default: 2)."""
    queryset = SemesterRequirement.objects.all().order_by('-start_date')
    serializer_class = SemesterRequirementSerializer


class NotificationViewSet(viewsets.ModelViewSet):
    """View, filter, send, and mark notifications as read."""
    queryset = Notification.objects.all().order_by('-created_at')
    serializer_class = NotificationSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        recipient_email = self.request.query_params.get('recipient_email')
        recipient_role = self.request.query_params.get('recipient_role')
        is_read = self.request.query_params.get('is_read')

        if recipient_email:
            queryset = queryset.filter(recipient_email=recipient_email)
        if recipient_role:
            queryset = queryset.filter(recipient_role=recipient_role.upper())
        if is_read is not None:
            queryset = queryset.filter(is_read=is_read.lower() == 'true')
        return queryset

    @action(detail=True, methods=['post'])
    def mark_as_read(self, request, pk=None):
        """Marks a single notification as read."""
        notification = self.get_object()
        notification.is_read = True
        notification.save()
        return Response(self.get_serializer(notification).data)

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

        payload = {
            'recipient': (
                request.data['recipient']
                if 'recipient' in request.data and request.data['recipient'] not in ('', None)
                else getattr(_resolve_user_by_email(request.data['recipient_email']), 'id', None)
            ),
            'appointment': (
                request.data['appointment']
                if 'appointment' in request.data and request.data['appointment'] not in ('', None)
                else None
            ),
            'recipient_name': request.data['recipient_name'],
            'recipient_email': request.data['recipient_email'],
            'recipient_role': request.data.get('recipient_role', 'STUDENT'),
            'notification_type': request.data.get('notification_type', 'MEETING_24H'),
            'title': request.data['title'],
            'message': request.data['message'],
        }
        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)
        notification = serializer.save()

        send_mail(
            subject=f"[MyMentor] {notification.title}",
            message=notification.message,
            from_email='noreply@mymentor.usm.my',
            recipient_list=[notification.recipient_email],
            fail_silently=True,
        )

        return Response(
            self.get_serializer(notification).data,
            status=status.HTTP_201_CREATED,
        )


class EscalationViewSet(viewsets.ModelViewSet):
    """Tracks non-compliance and handles advisor confirmation to the Dean."""
    queryset = Escalation.objects.all().order_by('-created_at')
    serializer_class = EscalationSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        escalation_status = self.request.query_params.get('status')
        advisor_email = self.request.query_params.get('advisor_email')

        if escalation_status:
            queryset = queryset.filter(status=escalation_status.upper())
        if advisor_email:
            queryset = queryset.filter(advisor_email=advisor_email)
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

        required_fields = [
            'student_name',
            'student_email',
            'advisor_name',
            'advisor_email',
            'completed_sessions',
        ]
        missing = [f for f in required_fields if request.data.get(f) is None]
        if missing:
            return Response(
                {'error': f"Missing required fields: {', '.join(missing)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            completed_sessions = int(request.data['completed_sessions'])
        except (TypeError, ValueError):
            return Response(
                {'error': 'completed_sessions must be a whole number.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        student_name = request.data['student_name']
        student_email = request.data['student_email']
        advisor_name = request.data['advisor_name']
        advisor_email = request.data['advisor_email']

        if completed_sessions >= semester.min_sessions:
            return Response({
                'compliant': True,
                'message': (
                    f"{student_name} is compliant "
                    f"({completed_sessions}/{semester.min_sessions} sessions completed)."
                ),
            })

        student_user = _resolve_user_by_email(student_email)
        advisor_user = _resolve_user_by_email(advisor_email)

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

        Notification.objects.create(
            recipient=advisor_user,
            recipient_name=advisor_name,
            recipient_email=advisor_email,
            recipient_role='LECTURER',
            notification_type='NON_COMPLIANCE',
            title=alert_title,
            message=alert_message,
        )

        send_mail(
            subject=f"[MyMentor] {alert_title}",
            message=alert_message,
            from_email='noreply@mymentor.usm.my',
            recipient_list=[advisor_email],
            fail_silently=True,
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
        """Advisor confirms non-compliance and escalates the case to the Dean."""
        escalation = self.get_object()
        escalation.status = 'SENT_TO_DEAN'
        escalation.advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        escalation.save()

        dean_email = request.data.get('dean_email', 'dean@usm.my')
        title = f"Escalation to Dean: {escalation.student_name}"
        message = (
            f"Academic Advisor {escalation.advisor_name} has confirmed non-compliance for "
            f"{escalation.student_name} ({escalation.completed_sessions}/"
            f"{escalation.semester.min_sessions} sessions in {escalation.semester.semester_name}). "
            f"Advisor notes: {escalation.advisor_notes or 'None provided.'}"
        )

        Notification.objects.create(
            recipient=_resolve_user_by_email(dean_email),
            recipient_name='Dean Office',
            recipient_email=dean_email,
            recipient_role='ADMIN',
            notification_type='NON_COMPLIANCE',
            title=title,
            message=message,
        )

        send_mail(
            subject=f"[MyMentor] {title}",
            message=message,
            from_email='noreply@mymentor.usm.my',
            recipient_list=[dean_email],
            fail_silently=True,
        )

        return Response(self.get_serializer(escalation).data)

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Marks an escalation as resolved or excused by the advisor."""
        escalation = self.get_object()
        escalation.status = 'RESOLVED'
        escalation.advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        escalation.save()
        return Response(self.get_serializer(escalation).data)