from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db.models import Q
from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response

from accounts.audit import log_audit
from accounts.models import AuditLog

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
        if self.action in (
            'create',
            'update',
            'partial_update',
            'destroy',
            'send_reminder',
            'remind_incomplete',
            'broadcast',
        ):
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
        cleaned = {}
        missing = []
        for f in required_fields:
            raw = request.data.get(f)
            if not isinstance(raw, str) or not raw.strip():
                missing.append(f)
            else:
                cleaned[f] = raw.strip()
        if missing:
            return Response(
                {'error': f"Missing or invalid required fields: {', '.join(missing)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        recipient_email = cleaned['recipient_email']
        try:
            validate_email(recipient_email)
        except DjangoValidationError:
            return Response(
                {'error': 'Please enter a valid recipient email address.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        valid_roles = {c[0] for c in Notification.ROLE_CHOICES}
        valid_types = {c[0] for c in Notification.TYPE_CHOICES}
        recipient_role = request.data.get('recipient_role', 'STUDENT')
        notification_type = request.data.get('notification_type', 'MEETING_24H')
        if not isinstance(recipient_role, str) or recipient_role not in valid_roles:
            return Response(
                {'error': f'Invalid recipient_role. Choose one of: {", ".join(sorted(valid_roles))}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(notification_type, str) or notification_type not in valid_types:
            return Response(
                {'error': 'Invalid notification_type.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        recipient_user = User.objects.filter(email__iexact=recipient_email).first()

        notification = create_notification(
            recipient=recipient_user,
            recipient_name=cleaned['recipient_name'],
            recipient_email=recipient_email,
            recipient_role=recipient_role,
            notification_type=notification_type,
            title=cleaned['title'],
            message=cleaned['message'],
        )
        log_audit(
            AuditLog.Action.REMINDER_SENT,
            request=request,
            target=recipient_email,
            details={'notification_type': notification.notification_type},
        )

        return Response(
            self.get_serializer(notification).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['post'])
    def remind_incomplete(self, request):
        """Send a consultation reminder to assigned mentees filtered by progress."""
        from scheduling.models import Appointment

        raw_filter = request.data.get('filter')
        if raw_filter is not None and not isinstance(raw_filter, str):
            return Response(
                {
                    'error': (
                        'Invalid reminder filter. Choose all_incomplete, '
                        'zero_only, or partial_only.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        reminder_filter = (raw_filter or 'all_incomplete').strip().lower()
        if reminder_filter not in ('all_incomplete', 'zero_only', 'partial_only'):
            return Response(
                {
                    'error': (
                        'Invalid reminder filter. Choose all_incomplete, '
                        'zero_only, or partial_only.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        semester = SemesterRequirement.objects.filter(is_active=True).order_by('-start_date').first()
        min_sessions = semester.min_sessions if semester else 2
        semester_name = semester.semester_name if semester else 'the current semester'
        raw_message = request.data.get('message')
        if raw_message is not None and not isinstance(raw_message, str):
            return Response(
                {'error': 'Reminder message must be text.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        custom_message = (raw_message or '').strip()
        if len(custom_message) > 1000:
            return Response(
                {'error': 'Reminder message must be 1000 characters or fewer.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        advisor = request.user
        advisor_name = advisor.get_full_name() or advisor.username

        mentees = (
            User.objects.filter(
                assigned_advisor=advisor,
                role=User.Role.STUDENT,
                is_active=True,
            )
            .select_related('academic_profile')
            .order_by('first_name', 'last_name', 'username')
        )

        recipients = []
        for student in mentees:
            appt_qs = (
                Appointment.objects.filter(student=student)
                .exclude(status=Appointment.Status.CANCELLED)
                .filter(Q(verified_at__isnull=False) | Q(status=Appointment.Status.COMPLETED))
            )
            if semester:
                appt_qs = appt_qs.filter(
                    slot__date__gte=semester.start_date,
                    slot__date__lte=semester.end_date,
                )
            completed_count = appt_qs.count()

            if reminder_filter == 'zero_only' and completed_count != 0:
                continue
            if reminder_filter == 'partial_only' and not (0 < completed_count < min_sessions):
                continue
            if reminder_filter == 'all_incomplete' and completed_count >= min_sessions:
                continue

            student_name = student.get_full_name() or student.username
            remaining = min_sessions - completed_count
            profile = getattr(student, 'academic_profile', None)
            deadline_text = (
                f" before {semester.end_date.strftime('%d %b %Y')}"
                if semester and semester.end_date
                else ''
            )

            if completed_count == 0:
                title = f"Reminder: Book your first consultation (0/{min_sessions})"
                body = (
                    f"Hi {student_name}, we haven't had our first mentoring session yet "
                    f"for {semester_name}. You need {min_sessions} consultations this "
                    f"semester — please book a slot{deadline_text} with {advisor_name}."
                )
            else:
                title = (
                    f"Reminder: {remaining} more "
                    f"{'consultation' if remaining == 1 else 'consultations'} needed "
                    f"({completed_count}/{min_sessions})"
                )
                body = (
                    f"Hi {student_name}, thanks for meeting earlier! You have completed "
                    f"{completed_count} of {min_sessions} consultations for {semester_name}. "
                    f"Please book {remaining} more "
                    f"{'session' if remaining == 1 else 'sessions'}"
                    f"{deadline_text} with {advisor_name}."
                )

            if custom_message:
                body = f"{body}\n\nNote from {advisor_name}: {custom_message}"

            create_notification(
                recipient=student,
                recipient_name=student_name,
                recipient_email=student.email,
                recipient_role='STUDENT',
                notification_type='NON_COMPLIANCE',
                title=title,
                message=body,
            )
            recipients.append({
                'id': student.id,
                'name': student_name,
                'email': student.email,
                'year_of_study': getattr(profile, 'year_of_study', None),
                'intake_batch': getattr(profile, 'intake_batch', '') or '',
                'completed_sessions': completed_count,
            })

        group_labels = {
            'zero_only': "who haven't met at all",
            'partial_only': 'with 1 session left',
            'all_incomplete': "who haven't finished yet",
        }
        empty_messages = {
            'zero_only': 'Every student has met with you at least once this semester.',
            'partial_only': 'No students are currently waiting on their remaining consultation.',
            'all_incomplete': 'All assigned students have finished their consultations for this semester.',
        }

        if not recipients:
            return Response({
                'sent_count': 0,
                'filter': reminder_filter,
                'min_sessions': min_sessions,
                'semester_name': semester_name if semester else '',
                'recipients': [],
                'message': empty_messages[reminder_filter],
            })

        count = len(recipients)
        log_audit(
            AuditLog.Action.REMINDER_SENT,
            request=request,
            target=f'{count} mentees',
            details={'sent_count': count, 'filter': reminder_filter},
        )
        return Response({
            'sent_count': count,
            'filter': reminder_filter,
            'min_sessions': min_sessions,
            'semester_name': semester_name if semester else '',
            'recipients': recipients,
            'message': (
                f"Reminder sent to {count} "
                f"{'student' if count == 1 else 'students'} {group_labels[reminder_filter]}."
            ),
        })

    @action(detail=False, methods=['post'])
    def broadcast(self, request):
        """Send an announcement to all assigned mentees, or filter by year or intake batch."""
        raw_scope = request.data.get('target_scope', 'all')
        raw_title = request.data.get('title', '')
        raw_message = request.data.get('message', '')
        if not isinstance(raw_scope, str) or not isinstance(raw_title, str) or not isinstance(raw_message, str):
            return Response(
                {'error': 'target_scope, title, and message must be text values.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target_scope = raw_scope.strip().lower() or 'all'
        title = raw_title.strip()
        message = raw_message.strip()

        if target_scope not in ('all', 'year', 'batch'):
            return Response(
                {'error': 'target_scope must be one of: all, year, batch.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not title:
            return Response(
                {'error': 'Please enter a subject for your announcement.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(title) > 200:
            return Response(
                {'error': 'Subject must be 200 characters or fewer.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not message:
            return Response(
                {'error': 'Please enter a message for your announcement.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        advisor = request.user
        advisor_name = advisor.get_full_name() or advisor.username

        qs = (
            User.objects.filter(
                assigned_advisor=advisor,
                role=User.Role.STUDENT,
                is_active=True,
            )
            .select_related('academic_profile')
            .order_by('first_name', 'last_name', 'username')
        )

        target_label = 'All assigned mentees'
        if target_scope == 'year':
            raw_year = request.data.get('year_of_study')
            if isinstance(raw_year, bool):
                return Response(
                    {'error': 'Please select a valid year of study (1 to 6).'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                year_val = int(raw_year)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'Please select a valid year of study (1 to 6).'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if year_val < 1 or year_val > 6:
                return Response(
                    {'error': 'Year of study must be between 1 and 6.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(academic_profile__year_of_study=year_val)
            target_label = f'Year {year_val} mentees'
        elif target_scope == 'batch':
            raw_batch = request.data.get('intake_batch', '')
            if not isinstance(raw_batch, str):
                return Response(
                    {'error': 'Please select or enter a valid intake batch code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            batch_val = raw_batch.strip()
            if not batch_val:
                return Response(
                    {'error': 'Please select or enter an intake batch code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            qs = qs.filter(academic_profile__intake_batch__iexact=batch_val)
            target_label = f'Intake Batch {batch_val}'

        matched = list(qs)
        if not matched:
            return Response(
                {'error': f'No assigned mentees found for {target_label}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        full_message = f"{message}\n\n— {advisor_name}"
        recipients = []
        for student in matched:
            student_name = student.get_full_name() or student.username
            profile = getattr(student, 'academic_profile', None)
            create_notification(
                recipient=student,
                recipient_name=student_name,
                recipient_email=student.email,
                recipient_role='STUDENT',
                notification_type='ANNOUNCEMENT',
                title=title,
                message=full_message,
            )
            recipients.append({
                'id': student.id,
                'name': student_name,
                'email': student.email,
                'year_of_study': getattr(profile, 'year_of_study', None),
                'intake_batch': getattr(profile, 'intake_batch', '') or '',
            })

        log_audit(
            AuditLog.Action.BROADCAST_SENT,
            request=request,
            target=target_label,
            details={'sent_count': len(recipients), 'title': title},
        )

        return Response(
            {
                'sent_count': len(recipients),
                'target_scope': target_scope,
                'target_label': target_label,
                'recipients': recipients,
                'message': (
                    f"Announcement sent to {len(recipients)} "
                    f"{'mentee' if len(recipients) == 1 else 'mentees'} ({target_label})."
                ),
            },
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
            if isinstance(raw_completed, bool):
                return Response(
                    {'error': 'completed_sessions must be a non-negative whole number.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                completed_sessions = int(raw_completed)
            except (TypeError, ValueError):
                return Response(
                    {'error': 'completed_sessions must be a whole number.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if completed_sessions < 0:
                return Response(
                    {'error': 'completed_sessions cannot be negative.'},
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

        for email_field, email_val in (('student_email', student_email), ('advisor_email', advisor_email)):
            if not isinstance(email_val, str):
                return Response(
                    {'error': f'{email_field} must be a valid email address.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                validate_email(email_val)
            except DjangoValidationError:
                return Response(
                    {'error': f'Please provide a valid {email_field}.'},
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
        log_audit(
            AuditLog.Action.ESCALATION_CREATED,
            request=request,
            target=f'Escalation #{escalation.id}',
            details={'student_email': student_email, 'completed_sessions': completed_sessions},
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

        advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        dean_email = request.data.get('dean_email', DEFAULT_DEAN_EMAIL)
        if not isinstance(advisor_notes, str):
            return Response({'error': 'advisor_notes must be text.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            if not isinstance(dean_email, str):
                raise DjangoValidationError('Invalid email.')
            validate_email(dean_email)
        except DjangoValidationError:
            return Response({'error': 'Please provide a valid dean_email.'}, status=status.HTTP_400_BAD_REQUEST)

        escalation.status = 'SENT_TO_DEAN'
        escalation.advisor_notes = advisor_notes
        escalation.escalated_to_dean_at = timezone.now()
        escalation.save(update_fields=['status', 'advisor_notes', 'escalated_to_dean_at', 'updated_at'])

        notify_escalation_confirmed_to_dean(escalation, dean_email=dean_email)
        log_audit(
            AuditLog.Action.ESCALATION_SENT_TO_DEAN,
            request=request,
            target=f'Escalation #{escalation.id}',
            details={'dean_email': dean_email, 'student_email': escalation.student_email},
        )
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

        admin_notes = request.data.get('admin_notes', escalation.admin_notes)
        dean_email = request.data.get('dean_email', DEFAULT_DEAN_EMAIL)
        if not isinstance(admin_notes, str):
            return Response({'error': 'admin_notes must be text.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            if not isinstance(dean_email, str):
                raise DjangoValidationError('Invalid email.')
            validate_email(dean_email)
        except DjangoValidationError:
            return Response({'error': 'Please provide a valid dean_email.'}, status=status.HTTP_400_BAD_REQUEST)

        escalation.status = 'SENT_TO_DEAN'
        escalation.admin_notes = admin_notes
        escalation.escalated_to_dean_at = timezone.now()
        escalation.save(update_fields=['status', 'admin_notes', 'escalated_to_dean_at', 'updated_at'])

        notify_escalation_confirmed_to_dean(escalation, dean_email=dean_email)
        log_audit(
            AuditLog.Action.ESCALATION_SENT_TO_DEAN,
            request=request,
            target=f'Escalation #{escalation.id}',
            details={'dean_email': dean_email, 'student_email': escalation.student_email},
        )

        return Response(self.get_serializer(escalation).data)

    @action(detail=True, methods=['post'])
    def resolve(self, request, pk=None):
        """Marks an escalation as resolved or excused by the advisor or admin."""
        escalation = self.get_object()
        advisor_notes = request.data.get('advisor_notes', escalation.advisor_notes)
        admin_notes = request.data.get('admin_notes', escalation.admin_notes)
        if not isinstance(advisor_notes, str) or not isinstance(admin_notes, str):
            return Response(
                {'error': 'advisor_notes and admin_notes must be text.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        escalation.status = 'RESOLVED'
        escalation.advisor_notes = advisor_notes
        escalation.admin_notes = admin_notes
        escalation.save(update_fields=['status', 'advisor_notes', 'admin_notes', 'updated_at'])
        log_audit(
            AuditLog.Action.ESCALATION_RESOLVED,
            request=request,
            target=f'Escalation #{escalation.id}',
            details={'student_email': escalation.student_email},
        )
        return Response(self.get_serializer(escalation).data)
