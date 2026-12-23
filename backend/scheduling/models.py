
from django.db import models
from django.conf import settings
from django.core.exceptions import ValidationError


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
        if self.start_time and self.end_time:
            if self.end_time <= self.start_time:
                raise ValidationError(
                    "End time must be after start time."
                )

    def __str__(self):
        return f"{self.lecturer} - {self.date} ({self.start_time} - {self.end_time})"


class Appointment(models.Model):

    class Status(models.TextChoices):
        SCHEDULED = 'scheduled', 'Scheduled'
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
