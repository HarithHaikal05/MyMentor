from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from scheduling.models import Appointment
from scheduling.services import update_expired_appointments
from .models import PostConsultationRecord


def get_appointment_for_consultation(appointment_id):
    """Fetch the scheduling Appointment with participant relations."""
    return get_object_or_404(
        Appointment.objects.select_related('slot__lecturer', 'student'),
        id=appointment_id,
    )


def ensure_consultation_record(appointment):
    """Get or create the PostConsultationRecord for a scheduling Appointment."""
    record, _ = PostConsultationRecord.objects.get_or_create(
        appointment_id=appointment.id,
        defaults={
            'lecturer': appointment.slot.lecturer,
            'student': appointment.student,
        },
    )
    return record


def ensure_consultation_records(appointments):
    """Bulk-create missing PostConsultationRecord rows for a queryset/list of appointments."""
    appointments = list(appointments)
    if not appointments:
        return
    existing_ids = set(
        PostConsultationRecord.objects.filter(
            appointment_id__in=[apt.id for apt in appointments]
        ).values_list('appointment_id', flat=True)
    )
    missing = [
        PostConsultationRecord(
            appointment_id=apt.id,
            lecturer=apt.slot.lecturer,
            student=apt.student,
        )
        for apt in appointments
        if apt.id not in existing_ids
    ]
    if missing:
        PostConsultationRecord.objects.bulk_create(missing, ignore_conflicts=True)


def ensure_ended_consultation_record(appointment):
    """Auto-expire if past due, verify ended status, and return its PostConsultationRecord."""
    if appointment.status == Appointment.Status.SCHEDULED:
        update_expired_appointments()
        appointment.refresh_from_db()

    if appointment.attendance_status == Appointment.AttendanceStatus.NOT_ATTENDED:
        raise ValidationError(
            'Post-consultation records are not available for unattended appointments.'
        )

    record = PostConsultationRecord.objects.filter(
        appointment_id=appointment.id
    ).first()
    if record is not None:
        return record

    if appointment.status not in (
        Appointment.Status.INCOMPLETE,
        Appointment.Status.COMPLETED,
    ):
        raise ValidationError(
            'Consultation record is only available after the appointment ends.'
        )

    return ensure_consultation_record(appointment)


def sync_appointment_completion(record):
    """Keep the linked scheduling Appointment status aligned with consultation status."""
    now = timezone.now()
    if record.status == 'COMPLETED':
        Appointment.objects.filter(id=record.appointment_id).exclude(
            status=Appointment.Status.COMPLETED
        ).update(
            status=Appointment.Status.COMPLETED,
            completed_at=now,
            updated_at=now,
        )
        return

    Appointment.objects.filter(
        id=record.appointment_id,
        status=Appointment.Status.COMPLETED,
    ).update(
        status=Appointment.Status.INCOMPLETE,
        completed_at=None,
        updated_at=now,
    )
