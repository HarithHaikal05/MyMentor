from django.db import models

class SemesterRequirement(models.Model):
    """Stores each semester' dates and compulsory meeting minimum (default: 2)."""
    semester_name = models.CharField(max_length=100)
    start_date = models.DateField()
    end_date = models.DateField()
    reminder_deadline = models.DateField(null=True, blank=True)
    min_sessions = models.PositiveIntegerField(default=2)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.semester_name} (Min: {self.min_sessions} sessions)"

class Notification(models.Model):
    """Stores 24-hour remiders, pending summary alerts, and non-compliance notices."""
    TYPE_CHOICES = [
        ('MEETING_24H', '24-Hour Meeting Reminder'),
        ('SUMMARY_PENDING', 'Pending Post-Session Summary Reminder'),
        ('NON_COMPLIANCE', 'Non-Compliance Alert'),
        ('GENERAL', 'General Notification'),
    ]

    ROLE_CHOICES = [
        ('STUDENT', 'Student'),
        ('LECTURER', 'Lecturer'),
        ('ADMIN', 'Admin'),
    ]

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
    """Tracks students under the 2-session minimum and advisor confirmation to the Dean."""
    STATUS_CHOICES = [
        ('PENDING_ADVISOR', 'Pending Advisor Confirmation'),
        ('SENT_TO_DEAN', 'Confirmed and Escalated to Dean'),
        ('RESOLVED', 'Resolved / Excused'),
    ]

    semester = models.ForeignKey(SemesterRequirement, on_delete=models.CASCADE)
    student_name = models.CharField(max_length=120)
    student_email = models.EmailField()
    advisor_name = models.CharField(max_length=120)
    advisor_email = models.EmailField()
    completed_sessions = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='PENDING_ADVISOR')
    advisor_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.student_name} ({self.completed_sessions} sessions) - {self.status}"