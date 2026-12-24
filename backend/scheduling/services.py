
from datetime import datetime, timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoError
from django.core.validators import URLValidator
from django.db import transaction, IntegrityError
from django.utils import timezone
from rest_framework.exceptions import ValidationError, PermissionDenied

from .models import AvailabilitySlot, Appointment, BlockedDay, Proposal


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


MIN_SLOT_MINUTES = 15
MAX_SLOT_MINUTES = 240
MAX_ADVANCE_DAYS = 90
MIN_PURPOSE_LENGTH = 10
MAX_PURPOSE_LENGTH = 250
MIN_CANCEL_REASON_LENGTH = 3
MAX_CANCEL_REASON_LENGTH = 500


def validate_slot_time(date, start_time, end_time):
    if end_time <= start_time:
        raise ValidationError(
            "The end time must be later than the start time."
        )

    if slot_datetime(date, start_time) <= timezone.now():
        raise ValidationError(
            "Availability must be scheduled in the future."
        )

    if date > timezone.localdate() + timedelta(days=MAX_ADVANCE_DAYS):
        raise ValidationError(
            f"Availability can only be set up to {MAX_ADVANCE_DAYS} days ahead."
        )

    duration_minutes = (
        datetime.combine(date, end_time)
        - datetime.combine(date, start_time)
    ).total_seconds() / 60

    if duration_minutes < MIN_SLOT_MINUTES:
        raise ValidationError(
            f"Each consultation slot must be at least "
            f"{MIN_SLOT_MINUTES} minutes long."
        )

    if duration_minutes > MAX_SLOT_MINUTES:
        raise ValidationError(
            f"Each consultation slot can be at most "
            f"{MAX_SLOT_MINUTES // 60} hours long."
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
    meeting_format=AvailabilitySlot.MeetingFormat.ONLINE, venue="", private=False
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
    return AvailabilitySlot.objects.create(
        lecturer=lecturer,
        date=date,
        start_time=start_time,
        end_time=end_time,
        meeting_format=meeting_format,
        venue=venue, private=private, is_active=True
    )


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

    if slot.appointments.exists():
        raise ValidationError(
            "A slot with appointment history cannot be modified."
        )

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

@transaction.atomic
def book_appointment(student, slot_id, purpose, *, negotiated=False):
    student = get_user_model().objects.select_for_update().get(pk=student.pk)
    if student.assigned_advisor_id:
        get_user_model().objects.select_for_update().get(pk=student.assigned_advisor_id)
    purpose = purpose.strip()

    if not purpose:
        raise ValidationError(
            "Please provide a consultation purpose."
        )

    if len(purpose) < MIN_PURPOSE_LENGTH:
        raise ValidationError(
            "Please describe your consultation topic in at least "
            f"{MIN_PURPOSE_LENGTH} characters."
        )

    if len(purpose) > MAX_PURPOSE_LENGTH:
        raise ValidationError(
            f"Please keep the consultation topic to "
            f"{MAX_PURPOSE_LENGTH} characters or fewer."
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
    if active.filter(slot__date=slot.date, slot__start_time__lt=slot.end_time,
                     slot__end_time__gt=slot.start_time).exists():
        raise ValidationError("You already have an appointment at that time.")

    if not slot.is_active:
        raise ValidationError(
            "This availability slot is no longer active."
        )

    if slot_datetime(slot.date, slot.start_time) <= timezone.now():
        raise ValidationError(
            "You cannot book a past or ongoing time slot."
        )

    if is_slot_booked(slot):
        raise ValidationError(
            "This time slot has already been booked."
        )

    try:
        with transaction.atomic():
            return Appointment.objects.create(
                student=student,
                slot=slot,
                purpose=purpose,
                status=Appointment.Status.SCHEDULED
            )

    except IntegrityError:
        raise ValidationError(
            "The appointment could not be booked."
        )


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

    if len(reason) < MIN_CANCEL_REASON_LENGTH:
        raise ValidationError(
            "Please give a short reason for cancelling."
        )

    if len(reason) > MAX_CANCEL_REASON_LENGTH:
        raise ValidationError(
            f"Please keep the cancellation reason to "
            f"{MAX_CANCEL_REASON_LENGTH} characters or fewer."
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
        ensure_consultation_record(appointment)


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

        if end_datetime <= timezone.now():
            finish_session(appointment)
            updated_count += 1

    return updated_count
