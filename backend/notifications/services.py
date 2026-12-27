from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail

from .models import Notification

DEFAULT_FROM_EMAIL = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@mymentor.usm.my')
DEFAULT_DEAN_EMAIL = 'dean@usm.my'


def _display_name(user):
    return user.get_full_name() or user.username


def _role_label(user):
    return (getattr(user, 'role', '') or 'student').upper()


def _format_slot_when(slot):
    date_str = slot.date.strftime('%d %b %Y')
    start_str = slot.start_time.strftime('%I:%M %p').lstrip('0')
    end_str = slot.end_time.strftime('%I:%M %p').lstrip('0')
    return f"{date_str}, {start_str} - {end_str}"


def create_notification(
    *,
    recipient_name,
    recipient_email,
    recipient_role='STUDENT',
    notification_type='GENERAL',
    title,
    message,
    recipient=None,
    appointment=None,
    send_email=True,
):
    """Persist a Notification record and optionally send an email."""
    if recipient is not None:
        recipient_name = recipient_name or _display_name(recipient)
        recipient_email = recipient_email or recipient.email
        recipient_role = recipient_role or _role_label(recipient)

    notification = Notification.objects.create(
        recipient=recipient,
        appointment=appointment,
        recipient_name=recipient_name,
        recipient_email=recipient_email or '',
        recipient_role=recipient_role.upper(),
        notification_type=notification_type,
        title=title,
        message=message,
    )

    if send_email and notification.recipient_email:
        send_mail(
            subject=f"[MyMentor] {notification.title}",
            message=notification.message,
            from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', DEFAULT_FROM_EMAIL),
            recipient_list=[notification.recipient_email],
            fail_silently=True,
        )

    return notification


def notify_user(
    user,
    *,
    notification_type='GENERAL',
    title,
    message,
    appointment=None,
    send_email=True,
):
    """Create a notification tied directly to a User instance."""
    return create_notification(
        recipient=user,
        recipient_name=_display_name(user),
        recipient_email=user.email,
        recipient_role=_role_label(user),
        notification_type=notification_type,
        title=title,
        message=message,
        appointment=appointment,
        send_email=send_email,
    )


def has_notification(
    *,
    recipient=None,
    recipient_email=None,
    notification_type=None,
    title=None,
    appointment=None,
    unread_only=False,
):
    """Check whether a matching notification already exists to prevent duplicates."""
    qs = Notification.objects.all()
    if recipient is not None:
        qs = qs.filter(recipient=recipient)
    elif recipient_email:
        qs = qs.filter(recipient_email__iexact=recipient_email)
    if notification_type:
        qs = qs.filter(notification_type=notification_type)
    if title:
        qs = qs.filter(title=title)
    if appointment is not None:
        qs = qs.filter(appointment=appointment)
    if unread_only:
        qs = qs.filter(is_read=False)
    return qs.exists()


# ==========================================
# TRIGGER 1: Lecturer creates availability slot
# ==========================================

def notify_students_slot_available(slot):
    """Notify all students assigned to the lecturer when a new slot becomes available."""
    User = get_user_model()
    lecturer = slot.lecturer
    lecturer_name = _display_name(lecturer)
    when = _format_slot_when(slot)
    format_label = slot.get_meeting_format_display()

    mentees = User.objects.filter(
        role=User.Role.STUDENT,
        assigned_advisor=lecturer,
        is_active=True,
    )

    created = []
    for student in mentees:
        notif = notify_user(
            student,
            notification_type='SLOT_AVAILABLE',
            title=f"New consultation slot from {lecturer_name}",
            message=(
                f"{lecturer_name} has opened a new {format_label.lower()} slot "
                f"on {when}. Book early to reserve your session."
            ),
        )
        created.append(notif)
    return created


# ==========================================
# TRIGGER 2: Student books an appointment
# ==========================================

def notify_advisor_appointment_booked(appointment):
    """Notify the academic advisor when a student books one of their slots."""
    slot = appointment.slot
    lecturer = slot.lecturer
    student = appointment.student
    student_name = _display_name(student)
    when = _format_slot_when(slot)

    return notify_user(
        lecturer,
        notification_type='APPOINTMENT_BOOKED',
        title=f"New appointment booked by {student_name}",
        message=(
            f"{student_name} booked your consultation slot on {when}. "
            f"Purpose: {appointment.purpose}"
        ),
        appointment=appointment,
    )


def notify_student_booking_submitted(appointment):
    """Notify the student that their booking request has been sent to their advisor."""
    slot = appointment.slot
    lecturer_name = _display_name(slot.lecturer)
    student = appointment.student
    when = _format_slot_when(slot)

    return notify_user(
        student,
        notification_type='APPOINTMENT_BOOKED',
        title=f"Booking request sent to {lecturer_name}",
        message=(
            f"Your consultation request with {lecturer_name} on {when} has been sent "
            f"and is waiting for advisor approval. Purpose: {appointment.purpose}"
        ),
        appointment=appointment,
    )


# ==========================================
# TRIGGER 3: Upcoming appointment reminder (<= 24h)
# ==========================================

def notify_upcoming_appointment_reminder(appointment):
    """Notify both student and advisor when an appointment is within 24 hours."""
    slot = appointment.slot
    student = appointment.student
    lecturer = slot.lecturer
    student_name = _display_name(student)
    lecturer_name = _display_name(lecturer)
    when = _format_slot_when(slot)
    created = []

    if not has_notification(
        recipient=student,
        notification_type='MEETING_24H',
        appointment=appointment,
    ):
        created.append(
            notify_user(
                student,
                notification_type='MEETING_24H',
                title=f"Upcoming consultation with {lecturer_name}",
                message=(
                    f"Reminder: You have an upcoming consultation with {lecturer_name} "
                    f"on {when}."
                ),
                appointment=appointment,
            )
        )

    if not has_notification(
        recipient=lecturer,
        notification_type='MEETING_24H',
        appointment=appointment,
    ):
        created.append(
            notify_user(
                lecturer,
                notification_type='MEETING_24H',
                title=f"Upcoming consultation with {student_name}",
                message=(
                    f"Reminder: You have an upcoming consultation with {student_name} "
                    f"on {when}."
                ),
                appointment=appointment,
            )
        )

    return created


# ==========================================
# TRIGGER 4: Appointment ended -> student reflection due
# ==========================================

def notify_student_reflection_due(appointment):
    """Notify the student to submit their post-consultation reflection after the session ends."""
    student = appointment.student
    lecturer_name = _display_name(appointment.slot.lecturer)
    title = f"Please complete your reflection (Appointment #{appointment.id})"

    if has_notification(
        recipient=student,
        notification_type='SUMMARY_PENDING',
        appointment=appointment,
    ):
        return None

    return notify_user(
        student,
        notification_type='SUMMARY_PENDING',
        title=title,
        message=(
            f"Your consultation session with {lecturer_name} has ended. "
            f"Please submit your post-consultation reflection and feedback to complete this session."
        ),
        appointment=appointment,
    )


# ==========================================
# TRIGGER 5: Student submits reflection -> notify advisor
# ==========================================

def notify_advisor_reflection_submitted(record):
    """Notify the academic advisor when a student submits their reflection."""
    student_name = _display_name(record.student)
    lecturer = record.lecturer

    from scheduling.models import Appointment
    appointment = Appointment.objects.filter(id=record.appointment_id).first()

    return notify_user(
        lecturer,
        notification_type='REFLECTION_SUBMITTED',
        title=f"Reflection submitted by {student_name}",
        message=(
            f"{student_name} has submitted their post-consultation reflection "
            f"and feedback for Appointment #{record.appointment_id}."
        ),
        appointment=appointment,
    )


# ==========================================
# TRIGGER 6A: Lecturer requests escalation -> notify admin
# ==========================================

def notify_admin_escalation_requested(escalation):
    """Notify administrators when an advisor confirms non-compliance and requests escalation to the Dean."""
    User = get_user_model()
    admins = list(User.objects.filter(role=User.Role.ADMIN, is_active=True))

    title = f"Escalation request: {escalation.student_name}"
    message = (
        f"Academic Advisor {escalation.advisor_name} has confirmed non-compliance for "
        f"{escalation.student_name} ({escalation.completed_sessions}/"
        f"{escalation.semester.min_sessions} sessions in {escalation.semester.semester_name}). "
        f"Advisor notes: {escalation.advisor_notes or 'None provided.'} "
        f"Please review and finalize escalation to the Dean."
    )

    created = []
    if admins:
        for admin_user in admins:
            created.append(
                notify_user(
                    admin_user,
                    notification_type='NON_COMPLIANCE',
                    title=title,
                    message=message,
                )
            )
    else:
        created.append(
            create_notification(
                recipient_name='Admin / Dean Office',
                recipient_email=DEFAULT_DEAN_EMAIL,
                recipient_role='ADMIN',
                notification_type='NON_COMPLIANCE',
                title=title,
                message=message,
            )
        )
    return created


# ==========================================
# TRIGGER 6B: Admin confirms escalation to Dean -> notify Dean & Student
# ==========================================

def notify_escalation_confirmed_to_dean(escalation, dean_email=DEFAULT_DEAN_EMAIL):
    """Notify both the Dean's office and the affected student when Admin escalates a case to the Dean."""
    created = []

    dean_title = f"Escalation to Dean: {escalation.student_name}"
    admin_note_line = (
        f" Admin notes: {escalation.admin_notes}"
        if escalation.admin_notes
        else ""
    )
    dean_message = (
        f"Academic Advisor {escalation.advisor_name} has formally escalated "
        f"{escalation.student_name}'s non-compliance case "
        f"({escalation.completed_sessions}/{escalation.semester.min_sessions} sessions in "
        f"{escalation.semester.semester_name}). "
        f"Advisor notes: {escalation.advisor_notes or 'None provided.'}"
        f"{admin_note_line}"
    )

    created.append(
        create_notification(
            recipient_name='Dean Office',
            recipient_email=dean_email,
            recipient_role='ADMIN',
            notification_type='ESCALATION_NOTICE',
            title=dean_title,
            message=dean_message,
        )
    )

    student_title = "Non-compliance case escalated to the Dean"
    student_message = (
        f"Dear {escalation.student_name}, your academic mentoring non-compliance case for "
        f"{escalation.semester.semester_name} ({escalation.completed_sessions}/"
        f"{escalation.semester.min_sessions} completed sessions) has been reviewed and "
        f"escalated to the Dean Office by your academic advisor ({escalation.advisor_name}). "
        f"Please contact your advisor or the school office for further guidance."
    )

    created.append(
        create_notification(
            recipient=escalation.student,
            recipient_name=escalation.student_name,
            recipient_email=escalation.student_email,
            recipient_role='STUDENT',
            notification_type='ESCALATION_NOTICE',
            title=student_title,
            message=student_message,
        )
    )

    return created


# ==========================================
# APPOINTMENT LIFECYCLE NOTIFICATIONS
# ==========================================

def notify_appointment_cancelled(appointment, cancelled_by):
    """Notify the other participant when an appointment is cancelled."""
    slot = appointment.slot
    student = appointment.student
    lecturer = slot.lecturer
    when = _format_slot_when(slot)
    canceller_name = _display_name(cancelled_by)
    reason = appointment.cancellation_reason or 'No reason provided.'

    recipient = lecturer if cancelled_by.id == student.id else student

    return notify_user(
        recipient,
        notification_type='APPOINTMENT_CANCELLED',
        title=f"Appointment cancelled by {canceller_name}",
        message=(
            f"The consultation scheduled for {when} has been cancelled by "
            f"{canceller_name}. Reason: {reason}"
        ),
        appointment=appointment,
    )


def notify_student_booking_decision(appointment, accepted: bool, reason: str = ''):
    """Notify the student when their advisor accepts or rejects a booking."""
    slot = appointment.slot
    student = appointment.student
    lecturer_name = _display_name(slot.lecturer)
    when = _format_slot_when(slot)

    if accepted:
        title = f"Appointment confirmed by {lecturer_name}"
        message = (
            f"Your consultation booking with {lecturer_name} on {when} "
            f"has been accepted."
        )
    else:
        reason_text = reason.strip() if reason else 'No reason provided.'
        title = f"Appointment declined by {lecturer_name}"
        message = (
            f"Your consultation booking with {lecturer_name} on {when} "
            f"was rejected. Reason: {reason_text} Please choose another available slot."
        )

    return notify_user(
        student,
        notification_type='APPOINTMENT_STATUS',
        title=title,
        message=message,
        appointment=appointment,
    )


def notify_student_booking_expired(appointment):
    """Notify the student when a pending booking expires without advisor approval."""
    slot = appointment.slot
    student = appointment.student
    lecturer_name = _display_name(slot.lecturer)
    when = _format_slot_when(slot)

    if has_notification(
        recipient=student,
        notification_type='APPOINTMENT_CANCELLED',
        appointment=appointment,
    ):
        return None

    return notify_user(
        student,
        notification_type='APPOINTMENT_CANCELLED',
        title=f"Booking request expired ({lecturer_name})",
        message=(
            f"Your pending consultation request with {lecturer_name} on {when} "
            f"expired without advisor approval. Please book another available slot."
        ),
        appointment=appointment,
    )


def notify_student_attendance_marked(appointment):
    """Notify the student after attendance is recorded by the advisor."""
    if appointment.attendance_status == 'attended':
        return notify_student_reflection_due(appointment)

    if appointment.attendance_status == 'not_attended':
        slot = appointment.slot
        lecturer_name = _display_name(slot.lecturer)
        when = _format_slot_when(slot)
        return notify_user(
            appointment.student,
            notification_type='APPOINTMENT_STATUS',
            title="Consultation marked as not attended",
            message=(
                f"You were marked as not attended for your consultation with "
                f"{lecturer_name} on {when}. Please reschedule a new slot with your advisor."
            ),
            appointment=appointment,
        )

    return None


# ==========================================
# CONSULTATION HOURS (BATCH), SUMMARY & PROPOSALS
# ==========================================

def notify_students_hours_opened(lecturer, slot_count, first_date, last_date):
    """Send one summary notification per mentee when a lecturer opens multiple slots via Consultation Hours."""
    if slot_count <= 0:
        return []
    User = get_user_model()
    lecturer_name = _display_name(lecturer)
    start_str = first_date.strftime('%d %b %Y')
    end_str = last_date.strftime('%d %b %Y')
    range_str = start_str if first_date == last_date else f"{start_str} - {end_str}"

    mentees = User.objects.filter(
        role=User.Role.STUDENT,
        assigned_advisor=lecturer,
        is_active=True,
    )
    created = []
    for student in mentees:
        created.append(
            notify_user(
                student,
                notification_type='SLOT_AVAILABLE',
                title=f"{slot_count} new consultation slots from {lecturer_name}",
                message=(
                    f"{lecturer_name} has opened {slot_count} new consultation "
                    f"{'slot' if slot_count == 1 else 'slots'} ({range_str}). "
                    f"Book early to reserve your session."
                ),
            )
        )
    return created


def notify_student_summary_submitted(record):
    """Notify the student when their advisor submits a post-consultation summary & follow-up questions."""
    lecturer_name = _display_name(record.lecturer)
    from scheduling.models import Appointment
    appointment = Appointment.objects.filter(id=record.appointment_id).first()
    q_count = record.follow_up_questions.count()
    extra = (
        f" There {'is' if q_count == 1 else 'are'} {q_count} follow-up "
        f"{'question' if q_count == 1 else 'questions'} waiting for your reply."
        if q_count
        else " Please submit your reflection and feedback to complete this session."
    )
    return notify_user(
        record.student,
        notification_type='SUMMARY_PENDING',
        title=f"Consultation summary posted by {lecturer_name}",
        message=(
            f"{lecturer_name} has submitted the summary for Appointment #{record.appointment_id}.{extra}"
        ),
        appointment=appointment,
    )


def notify_proposal_submitted(proposal):
    """Notify the other participant when a consultation request or counter-proposal is sent."""
    is_counter = proposal.previous_id is not None
    author = proposal.author
    author_name = _display_name(author)
    recipient = proposal.lecturer if author.id == proposal.student_id else proposal.student
    opt_count = len(proposal.options or [])

    if is_counter:
        title = f"New time suggestion from {author_name}"
        message = (
            f"{author_name} suggested an alternative time for \"{proposal.purpose}\". "
            f"Review and respond under Appointments → Requests."
        )
    elif proposal.original_id:
        title = f"Reschedule request from {author_name}"
        message = (
            f"{author_name} requested to reschedule \"{proposal.purpose}\" "
            f"with {opt_count} proposed {'time' if opt_count == 1 else 'times'}."
        )
    else:
        title = f"New consultation request from {author_name}"
        message = (
            f"{author_name} requested a consultation for \"{proposal.purpose}\" "
            f"with {opt_count} proposed {'time' if opt_count == 1 else 'times'}."
        )

    return notify_user(
        recipient,
        notification_type='APPOINTMENT_STATUS',
        title=title,
        message=message,
    )


def notify_proposal_closed(proposal, closed_by):
    """Notify the other participant when a consultation request is declined or withdrawn."""
    actor_name = _display_name(closed_by)
    recipient = proposal.lecturer if closed_by.id == proposal.student_id else proposal.student

    if proposal.state == 'declined':
        reason = proposal.reason or 'No reason provided.'
        title = f"Consultation request declined by {actor_name}"
        message = (
            f"{actor_name} declined your request for \"{proposal.purpose}\". "
            f"Reason: {reason}"
        )
    else:
        title = f"Consultation request withdrawn by {actor_name}"
        message = f"{actor_name} withdrew the request for \"{proposal.purpose}\"."

    return notify_user(
        recipient,
        notification_type='APPOINTMENT_STATUS',
        title=title,
        message=message,
    )


def notify_proposal_accepted(proposal, accepted_by, booking):
    """Notify the requester when their consultation request is accepted and booked."""
    actor_name = _display_name(accepted_by)
    recipient = proposal.lecturer if accepted_by.id == proposal.student_id else proposal.student
    when = _format_slot_when(booking.slot)

    return notify_user(
        recipient,
        notification_type='APPOINTMENT_BOOKED',
        title=f"Consultation confirmed by {actor_name}",
        message=(
            f"{actor_name} accepted your request for \"{proposal.purpose}\". "
            f"Your consultation is scheduled for {when}."
        ),
        appointment=booking,
    )
