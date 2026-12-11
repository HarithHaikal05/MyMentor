from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from scheduling.models import Appointment
from .models import PostConsultationRecord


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


def ensure_consultation_record_for_id(appointment_id):
    """Return (appointment, record) for an ended or completed appointment."""
    appointment = get_object_or_404(
        Appointment.objects.select_related('slot__lecturer', 'student'),
        id=appointment_id,
    )
    record = PostConsultationRecord.objects.filter(
        appointment_id=appointment.id
    ).first()
    if record is not None:
        return appointment, record

    if appointment.status not in (
        Appointment.Status.INCOMPLETE,
        Appointment.Status.COMPLETED,
    ):
        raise ValidationError(
            'Consultation record is only available after the appointment ends.'
        )

    return appointment, ensure_consultation_record(appointment)


def sync_appointment_completion(record):
    """Mark the linked scheduling Appointment completed once consultation finishes."""
    if record.status != 'COMPLETED':
        return

    Appointment.objects.filter(id=record.appointment_id).exclude(
        status=Appointment.Status.COMPLETED
    ).update(
        status=Appointment.Status.COMPLETED,
        completed_at=timezone.now(),
    )
