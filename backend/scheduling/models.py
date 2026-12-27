from datetime import datetime, timedelta, time

from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError


def validate_working_hours(date, start, end, *, window=False):
    if date.weekday() >= 5 or start < time(8) or end > time(17, 30):
        raise ValidationError("Choose Monday–Friday between 08:00 and 17:30 (MYT).")
    if any(t.minute % 30 or t.second or t.microsecond for t in (start, end)):
        raise ValidationError("Choose a time on the hour or half hour.")
    length = datetime.combine(date, end) - datetime.combine(date, start)
    if length <= timedelta(0) or (not window and length not in (timedelta(minutes=30), timedelta(hours=1))):
        raise ValidationError("Choose a 30-minute or 1-hour session.")


class AvailabilitySlot(models.Model):
    
    class MeetingFormat(models.TextChoices):
        ONLINE = 'online', 'Online consultation'
        IN_PERSON = 'in_person', 'In-person consultation'

    lecturer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='availability_slots'
    )

    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()

    meeting_format = models.CharField(
    max_length=20,
    choices=MeetingFormat.choices,
    default=MeetingFormat.ONLINE
    )
    
    venue = models.CharField(max_length=500, blank=True)
    private = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['date', 'start_time']
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_time__gt=models.F('start_time')),
                name='valid_slot_time'
            )
        ]

    def clean(self):
        if self.date and self.start_time and self.end_time:
            validate_working_hours(self.date, self.start_time, self.end_time)

    def __str__(self):
        return f"{self.lecturer} - {self.date} ({self.start_time} - {self.end_time})"


class Appointment(models.Model):

    class Status(models.TextChoices):
        SCHEDULED = 'scheduled', 'Scheduled'
        ENDED = 'ended', 'Ended without verified attendance'
        INCOMPLETE = 'incomplete', 'Incomplete'
        COMPLETED = 'completed', 'Completed'
        CANCELLED = 'cancelled', 'Cancelled'

    class BookingStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        ACCEPTED = 'accepted', 'Accepted'
        REJECTED = 'rejected', 'Rejected'

    class AttendanceStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        ATTENDED = 'attended', 'Attended'
        NOT_ATTENDED = 'not_attended', 'Not Attended'

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='student_appointments'
    )

    slot = models.ForeignKey(
        AvailabilitySlot,
        on_delete=models.PROTECT,
        related_name='appointments'
    )

    purpose = models.TextField()

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.SCHEDULED
    )

    booking_status = models.CharField(
        max_length=20,
        choices=BookingStatus.choices,
        default=BookingStatus.PENDING
    )

    attendance_status = models.CharField(
        max_length=20,
        choices=AttendanceStatus.choices,
        default=AttendanceStatus.PENDING
    )

    attendance_marked_at = models.DateTimeField(
        null=True,
        blank=True
    )

    lecturer_checkin = models.DateTimeField(null=True, blank=True)
    student_checkin = models.DateTimeField(null=True, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    code_digest = models.CharField(max_length=64, blank=True, editable=False)
    code_expiry = models.DateTimeField(null=True, editable=False)
    attempts = models.PositiveSmallIntegerField(default=0, editable=False)
    student_report = models.CharField(max_length=500, blank=True)
    lecturer_report = models.CharField(max_length=500, blank=True)

    cancellation_reason = models.TextField(blank=True)

    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='cancelled_appointments'
    )

    cancelled_at = models.DateTimeField(
        null=True,
        blank=True
    )

    completed_at = models.DateTimeField(
        null=True,
        blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['slot'],
                condition=~models.Q(status='cancelled'),
                name='unique_active_slot_booking'
            )
        ]

    @property
    def lecturer(self):
        return self.slot.lecturer

    def __str__(self):
        return f"{self.student} - {self.slot.date} - {self.status}"


class BlockedDay(models.Model):
    lecturer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    date = models.DateField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['lecturer', 'date'], name='unique_block_day')]


class Proposal(models.Model):
    """One immutable set of suggested times per round of negotiation."""
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                related_name='student_proposals')
    lecturer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                 related_name='advisor_proposals')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    original = models.ForeignKey(Appointment, null=True, on_delete=models.PROTECT,
                                 related_name='change_requests')
    booking = models.ForeignKey(Appointment, null=True, on_delete=models.PROTECT,
                                related_name='accepted_requests')
    previous = models.OneToOneField('self', null=True, on_delete=models.PROTECT)
    purpose = models.CharField(max_length=250)
    options = models.JSONField()
    state = models.CharField(max_length=20, default='pending')
    reason = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(
            fields=['student', 'lecturer'], condition=models.Q(state='pending'),
            name='one_pending_consultation_request')]
