from django.conf import settings
from django.db import models


class SemesterRequirement(models.Model):
    """Stores each semester's dates and compulsory meeting minimum (default: 2)."""
    semester_name = models.CharField(max_length=100)
    start_date = models.DateField()
    end_date = models.DateField()
    reminder_deadline = models.DateField(null=True, blank=True)
    min_sessions = models.PositiveIntegerField(default=2)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.semester_name} (Min: {self.min_sessions} sessions)"


class Notification(models.Model):
    """Stores event alerts, 24-hour reminders, pending reflection/summary alerts, and escalation notices."""
    TYPE_CHOICES = [
        ('SLOT_AVAILABLE', 'New Time Slot Available'),
        ('APPOINTMENT_BOOKED', 'New Appointment Booked'),
        ('APPOINTMENT_CANCELLED', 'Appointment Cancelled'),
        ('APPOINTMENT_STATUS', 'Appointment Status Update'),
        ('MEETING_24H', '24-Hour Meeting Reminder'),
        ('SUMMARY_PENDING', 'Pending Post-Session Summary Reminder'),
        ('REFLECTION_SUBMITTED', 'Student Reflection Submitted'),
        ('NON_COMPLIANCE', 'Non-Compliance Alert'),
        ('ANNOUNCEMENT', 'Advisor Announcement'),
        ('ESCALATION_NOTICE', 'Escalation Notice'),
        ('GENERAL', 'General Notification'),
    ]

    ROLE_CHOICES = [
        ('STUDENT', 'Student'),
        ('LECTURER', 'Lecturer'),
        ('ADMIN', 'Admin'),
    ]

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='notifications',
    )
    appointment = models.ForeignKey(
        'scheduling.Appointment',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='notifications',
    )
    recipient_name = models.CharField(max_length=120)
    recipient_email = models.EmailField()
    recipient_role = models.CharField(max_length=20, choices=ROLE_CHOICES, default='STUDENT')
    notification_type = models.CharField(max_length=30, choices=TYPE_CHOICES, default='GENERAL')
    title = models.CharField(max_length=200)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"[{self.notification_type}] {self.recipient_name}: {self.title}"


class Escalation(models.Model):
    """Tracks students under the 2-session minimum through advisor review and admin escalation to the Dean."""
    STATUS_CHOICES = [
        ('PENDING_ADVISOR', 'Pending Advisor Confirmation'),
        ('PENDING_ADMIN', 'Pending Admin Escalation to Dean'),
        ('SENT_TO_DEAN', 'Confirmed and Escalated to Dean'),
        ('RESOLVED', 'Resolved / Excused'),
    ]

    semester = models.ForeignKey(SemesterRequirement, on_delete=models.CASCADE)
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='student_escalations',
    )
    advisor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='advisor_escalations',
    )
    student_name = models.CharField(max_length=120)
    student_email = models.EmailField()
    advisor_name = models.CharField(max_length=120)
    advisor_email = models.EmailField()
    completed_sessions = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='PENDING_ADVISOR')
    advisor_notes = models.TextField(blank=True)
    admin_notes = models.TextField(blank=True)
    escalated_to_dean_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.student_name} ({self.completed_sessions} sessions) - {self.status}"
