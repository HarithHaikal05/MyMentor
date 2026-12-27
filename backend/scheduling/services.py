
from datetime import datetime, timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoError
from django.core.validators import URLValidator
from django.db import transaction, IntegrityError
from django.utils import timezone
from rest_framework.exceptions import ValidationError, PermissionDenied

from .models import AvailabilitySlot, Appointment, BlockedDay, Proposal, validate_working_hours


# ==========================================
# HELPER FUNCTIONS
# ==========================================

def validate_venue(kind, venue):
    if not venue:
        raise ValidationError("Provide a meeting room or online link.")
    if kind == 'online':
        try:
            URLValidator(schemes=['https'])(venue)
        except DjangoError:
            raise ValidationError("Use a valid HTTPS meeting link.")
    return venue

def slot_datetime(date, time):
    value = datetime.combine(date, time)

    if timezone.is_naive(value):
        value = timezone.make_aware(
            value,
            timezone.get_current_timezone()
        )

    return value


def validate_hours(date, start, end, *, window=False):
    try:
        validate_working_hours(date, start, end, window=window)
    except DjangoError as error:
        raise ValidationError(error.messages) from error


def validate_slot_time(date, start_time, end_time):
    if end_time <= start_time:
        raise ValidationError(
            "End time must be after start time."
        )

    validate_hours(date, start_time, end_time)
    if slot_datetime(date, start_time) <= timezone.now():
        raise ValidationError(
            "Availability must be scheduled in the future."
        )


def check_slot_overlap(
    lecturer,
    date,
    start_time,
    end_time,
    exclude_id=None
):
    if BlockedDay.objects.filter(lecturer=lecturer, date=date).exists():
        raise ValidationError("This date is blocked.")
    slots = AvailabilitySlot.objects.filter(
        lecturer=lecturer,
        date=date,
        is_active=True,
        start_time__lt=end_time,
        end_time__gt=start_time
    )

    if exclude_id is not None:
        slots = slots.exclude(id=exclude_id)

    if slots.exists():
        raise ValidationError(
            "This time overlaps with an existing availability slot."
        )


def is_slot_booked(slot):
    return slot.appointments.exclude(
        status=Appointment.Status.CANCELLED
    ).exists()


# ==========================================
# CREATE AVAILABILITY
# ==========================================


@transaction.atomic
def create_availability(
    lecturer,
    date,
    start_time,
    end_time,
    meeting_format=AvailabilitySlot.MeetingFormat.ONLINE,
    venue="",
    private=False,
    notify=True,
):

    get_user_model().objects.select_for_update().get(
        pk=lecturer.pk
    )

    validate_slot_time(
        date,
        start_time,
        end_time
    )

    check_slot_overlap(
        lecturer,
        date,
        start_time,
        end_time
    )

    if meeting_format not in AvailabilitySlot.MeetingFormat.values:
        raise ValidationError(
            "Invalid meeting format."
        )

    if venue:
        validate_venue(meeting_format, venue)

    slot = AvailabilitySlot.objects.create(
        lecturer=lecturer,
        date=date,
        start_time=start_time,
        end_time=end_time,
        meeting_format=meeting_format,
        venue=venue,
        private=private,
        is_active=True
    )

    if notify and not slot.private:
        from notifications.services import notify_students_slot_available
        notify_students_slot_available(slot)

    return slot


# ==========================================
# UPDATE AVAILABILITY
# ==========================================


@transaction.atomic
def update_availability(slot, lecturer, data):

    get_user_model().objects.select_for_update().get(
        pk=lecturer.pk
    )

    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=slot.pk
    )

    if slot.lecturer_id != lecturer.id:
        raise PermissionDenied(
            "You cannot modify another lecturer's availability."
        )

    if slot.private or slot.appointments.exclude(status='cancelled').exists():
        raise ValidationError("Only open public slots can be modified.")

    if not slot.is_active:
        raise ValidationError(
            "This availability slot has been removed."
        )

    date = data.get('date', slot.date)

    start_time = data.get(
        'start_time',
        slot.start_time
    )

    end_time = data.get(
        'end_time',
        slot.end_time
    )

    meeting_format = data.get(
        'meeting_format',
        slot.meeting_format
    )

    if meeting_format not in AvailabilitySlot.MeetingFormat.values:
        raise ValidationError(
            "Invalid meeting format."
        )

    validate_slot_time(
        date,
        start_time,
        end_time
    )

    check_slot_overlap(
        lecturer,
        date,
        start_time,
        end_time,
        exclude_id=slot.id
    )

    # Keep the exact time and venue referenced by historical appointments.
    if slot.appointments.exists():
        slot.is_active = False
        slot.save(update_fields=['is_active'])
        slot = AvailabilitySlot(lecturer=lecturer, venue=slot.venue)

    slot.date = date
    slot.start_time = start_time
    slot.end_time = end_time
    slot.meeting_format = meeting_format
    slot.venue = data.get("venue", slot.venue)
    if slot.venue:
        validate_venue(meeting_format, slot.venue)

    slot.save()

    return slot


# ==========================================
# REMOVE AVAILABILITY
# ==========================================

@transaction.atomic
def remove_availability(slot, lecturer):
    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=slot.pk
    )

    if slot.lecturer_id != lecturer.id:
        raise PermissionDenied(
            "You cannot remove another lecturer's availability."
        )

    if is_slot_booked(slot):
        raise ValidationError(
            "A booked availability slot cannot be removed."
        )

    slot.is_active = False
    slot.save(update_fields=['is_active'])

    return slot


# ==========================================
# BOOK APPOINTMENT
# ==========================================

MIN_NOTICE = timedelta(hours=24)


def check_notice(day, start, minimum=MIN_NOTICE):
    if slot_datetime(day, start) < timezone.now() + minimum:
        raise ValidationError(f"Please request a meeting at least {minimum // timedelta(hours=1)} hours in advance.")


def check_pending(student, lecturer):
    # Both participants are locked by the booking and negotiation entry points.
    from django.db.models import Q
    now = timezone.localtime()
    pending = Appointment.objects.filter(
        student=student, slot__lecturer=lecturer, status='scheduled', booking_status='pending'
    ).filter(Q(slot__date__gt=now.date()) |
             Q(slot__date=now.date(), slot__start_time__gt=now.time()))
    if pending.exists() or Proposal.objects.filter(
        student=student, lecturer=lecturer, state='pending'
    ).exists():
        raise ValidationError("Review or withdraw your pending request before making another.")


@transaction.atomic
def book_appointment(student, slot_id, purpose, *, negotiated=False, notify=True):
    student = get_user_model().objects.select_for_update().get(pk=student.pk)
    if student.assigned_advisor_id:
        get_user_model().objects.select_for_update().get(pk=student.assigned_advisor_id)
    purpose = purpose.strip()

    if not purpose:
        raise ValidationError(
            "Please provide a consultation purpose."
        )

    try:
        slot = AvailabilitySlot.objects.select_for_update().get(
            id=slot_id
        )

    except AvailabilitySlot.DoesNotExist:
        raise ValidationError(
            "The selected availability slot does not exist."
        )

    if slot.private and not negotiated:
        raise ValidationError("This is a private appointment.")
    if student.assigned_advisor_id != slot.lecturer_id:
        raise PermissionDenied("Your advisor assignment has changed.")
    if BlockedDay.objects.filter(lecturer=slot.lecturer, date=slot.date).exists():
        raise ValidationError("This date is blocked.")
    active = Appointment.objects.filter(student=student, status='scheduled')
    if active.filter(
        slot__date=slot.date,
        slot__start_time__lt=slot.end_time,
        slot__end_time__gt=slot.start_time,
    ).exists():
        raise ValidationError("You already have an appointment at that time.")

    if not slot.is_active:
        raise ValidationError(
            "This availability slot is no longer active."
        )

    if slot_datetime(slot.date, slot.start_time) <= timezone.now():
        raise ValidationError(
            "You cannot book a past or ongoing time slot."
        )

    validate_hours(slot.date, slot.start_time, slot.end_time)
    if not negotiated:
        from .workflow import expire
        expire(Proposal.objects.filter(student=student, lecturer=slot.lecturer))
        check_notice(slot.date, slot.start_time)
        check_pending(student, slot.lecturer)
    if is_slot_booked(slot):
        raise ValidationError(
            "This time slot has already been booked."
        )

    try:
        with transaction.atomic():
            appointment = Appointment.objects.create(
                student=student,
                slot=slot,
                purpose=purpose,
                status=Appointment.Status.SCHEDULED,
                booking_status="accepted" if negotiated else "pending",
            )

    except IntegrityError:
        raise ValidationError(
            "The appointment could not be booked."
        )

    if notify:
        from notifications.services import (
            notify_advisor_appointment_booked,
            notify_student_booking_submitted,
        )
        notify_advisor_appointment_booked(appointment)
        notify_student_booking_submitted(appointment)

    return appointment


# ==========================================
# CANCEL APPOINTMENT
# ==========================================

@transaction.atomic
def cancel_appointment(appointment, user, reason):
    get_user_model().objects.select_for_update().get(pk=appointment.student_id)
    get_user_model().objects.select_for_update().get(pk=appointment.slot.lecturer_id)
    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=appointment.slot_id
    )

    appointment = Appointment.objects.select_for_update().get(
        pk=appointment.pk
    )

    if user.id not in [
        appointment.student_id,
        slot.lecturer_id
    ]:
        raise PermissionDenied(
            "You cannot cancel this appointment."
        )

    if appointment.student_checkin or appointment.lecturer_checkin:
        raise ValidationError('Check-in has already started.')
    if appointment.status != Appointment.Status.SCHEDULED:
        raise ValidationError(
            "Only scheduled appointments can be cancelled."
        )

    if slot_datetime(slot.date, slot.start_time) <= timezone.now():
        raise ValidationError(
            "An appointment cannot be cancelled after it starts."
        )

    reason = reason.strip()

    if not reason:
        raise ValidationError(
            "A cancellation reason is required."
        )

    appointment.status = Appointment.Status.CANCELLED
    appointment.cancellation_reason = reason
    appointment.cancelled_by = user
    appointment.cancelled_at = timezone.now()

    appointment.save()

    if user.id == slot.lecturer_id or slot.private:
        slot.is_active = False
        slot.save(update_fields=['is_active'])
    Proposal.objects.filter(original=appointment, state='pending').update(state='withdrawn')

    from notifications.services import notify_appointment_cancelled
    notify_appointment_cancelled(appointment, user)

    return appointment


# ==========================================
# ACCEPT / REJECT / ATTENDANCE
# ==========================================

@transaction.atomic
def accept_appointment(appointment, lecturer):
    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=appointment.slot_id
    )
    appointment = Appointment.objects.select_for_update().get(
        pk=appointment.pk
    )

    if slot.lecturer_id != lecturer.id:
        raise PermissionDenied(
            "You cannot accept another lecturer's appointment."
        )

    if (appointment.status != 'scheduled' or appointment.booking_status != 'pending'
            or slot_datetime(slot.date, slot.start_time) <= timezone.now()):
        raise ValidationError("Only pending bookings before their start time can be decided.")

    validate_hours(slot.date, slot.start_time, slot.end_time)
    appointment.booking_status = Appointment.BookingStatus.ACCEPTED
    appointment.save(update_fields=['booking_status', 'updated_at'])

    from notifications.services import notify_student_booking_decision
    notify_student_booking_decision(appointment, accepted=True)

    return appointment


@transaction.atomic
def reject_appointment(appointment, lecturer, reason, *, reopen=True):
    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=appointment.slot_id
    )
    appointment = Appointment.objects.select_for_update().get(
        pk=appointment.pk
    )

    if slot.lecturer_id != lecturer.id:
        raise PermissionDenied(
            "You cannot reject another lecturer's appointment."
        )

    if (appointment.status != 'scheduled' or appointment.booking_status != 'pending'
            or slot_datetime(slot.date, slot.start_time) <= timezone.now()):
        raise ValidationError("Only pending bookings before their start time can be decided.")

    reason = (reason or '').strip()
    if not reason:
        raise ValidationError(
            "A rejection reason is required."
        )

    if not reopen or slot.private:
        slot.is_active = False
        slot.save(update_fields=['is_active'])
    appointment.booking_status = Appointment.BookingStatus.REJECTED
    appointment.status = Appointment.Status.CANCELLED
    appointment.cancellation_reason = reason
    appointment.cancelled_by = lecturer
    appointment.cancelled_at = timezone.now()
    appointment.save(
        update_fields=[
            'booking_status',
            'status',
            'cancellation_reason',
            'cancelled_by',
            'cancelled_at',
            'updated_at',
        ]
    )

    from notifications.services import notify_student_booking_decision
    notify_student_booking_decision(appointment, accepted=False, reason=reason)

    return appointment


@transaction.atomic
def mark_appointment_attendance(appointment, lecturer, attendance_status):
    slot = AvailabilitySlot.objects.select_for_update().get(
        pk=appointment.slot_id
    )
    appointment = Appointment.objects.select_for_update().get(
        pk=appointment.pk
    )

    if slot.lecturer_id != lecturer.id:
        raise PermissionDenied(
            "You cannot mark attendance for another lecturer's appointment."
        )

    if appointment.status == Appointment.Status.CANCELLED:
        raise ValidationError(
            "Attendance cannot be marked for a cancelled appointment."
        )

    if attendance_status not in (
        Appointment.AttendanceStatus.ATTENDED,
        Appointment.AttendanceStatus.NOT_ATTENDED,
    ):
        raise ValidationError(
            "Invalid attendance status. Use 'attended' or 'not_attended'."
        )

    if appointment.booking_status != 'accepted':
        raise ValidationError('Accept the booking before marking attendance.')
    appointment.attendance_status = attendance_status
    appointment.attendance_marked_at = timezone.now()

    update_fields = ['attendance_status', 'attendance_marked_at', 'updated_at']

    if attendance_status == Appointment.AttendanceStatus.ATTENDED:
        if appointment.status in (
            Appointment.Status.SCHEDULED,
            Appointment.Status.ENDED,
        ):
            appointment.status = Appointment.Status.INCOMPLETE
            update_fields.append('status')
        if not appointment.verified_at:
            appointment.verified_at = appointment.attendance_marked_at
            update_fields.append('verified_at')
        appointment.save(update_fields=update_fields)

        from consultation.services import ensure_consultation_record
        from notifications.services import notify_student_attendance_marked

        ensure_consultation_record(appointment)
        notify_student_attendance_marked(appointment)
    else:
        if appointment.status == Appointment.Status.SCHEDULED:
            appointment.status = Appointment.Status.INCOMPLETE
            update_fields.append('status')
        appointment.save(update_fields=update_fields)

        from notifications.services import notify_student_attendance_marked
        notify_student_attendance_marked(appointment)

    return appointment


# ==========================================
# UPDATE EXPIRED APPOINTMENTS
# ==========================================

@transaction.atomic
def finish_session(appointment):
    appointment.ended_at = timezone.now()
    appointment.status = 'incomplete' if appointment.verified_at else 'ended'
    appointment.code_digest = ''
    appointment.save()
    Proposal.objects.filter(original=appointment, state='pending').update(state='expired')
    if appointment.verified_at:
        from consultation.services import ensure_consultation_record
        from notifications.services import notify_student_reflection_due
        ensure_consultation_record(appointment)
        notify_student_reflection_due(appointment)


@transaction.atomic
def update_expired_appointments():
    appointments = (
        Appointment.objects
        .select_for_update(of=('self',))
        .filter(
            status=Appointment.Status.SCHEDULED,
            slot__date__lte=timezone.localdate()
        )
    )

    updated_count = 0

    for appointment in appointments:
        end_datetime = slot_datetime(
            appointment.slot.date,
            appointment.slot.end_time
        )

        if (appointment.booking_status == 'pending' and not appointment.verified_at
                and slot_datetime(appointment.slot.date, appointment.slot.start_time) <= timezone.now()):
            appointment.status = 'cancelled'
            appointment.cancelled_at = timezone.now()
            appointment.cancellation_reason = 'Expired without approval'
            appointment.save()
            Proposal.objects.filter(original=appointment, state='pending').update(state='expired')
            from notifications.services import notify_student_booking_expired
            notify_student_booking_expired(appointment)
            updated_count += 1
        elif end_datetime <= timezone.now():
            finish_session(appointment)
            updated_count += 1

    return updated_count
