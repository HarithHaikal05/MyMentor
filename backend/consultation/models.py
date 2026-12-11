from django.conf import settings
from django.db import models


class PostConsultationRecord(models.Model):
    STATUS_CHOICES = [
        ('PENDING_BOTH', 'Pending Both'),
        ('PENDING_STUDENT', 'Pending Student'),
        ('PENDING_LECTURER', 'Pending Lecturer'),
        ('COMPLETED', 'Completed'),
    ]

    appointment_id = models.PositiveIntegerField(unique=True)
    lecturer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='lecturer_consultations'
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='student_consultations'
    )

    lecturer_summary = models.TextField(blank=True, null=True)
    lecturer_submitted_at = models.DateTimeField(blank=True, null=True)

    student_reflection = models.TextField(blank=True, null=True)
    student_feedback = models.TextField(blank=True, null=True)
    student_submitted_at = models.DateTimeField(blank=True, null=True)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='PENDING_BOTH'
    )
    updated_at = models.DateTimeField(auto_now=True)

    def run_completion_check(self):
        """FR-30 & FR-31: Update submission status and check completion."""
        has_lecturer = bool(self.lecturer_submitted_at)
        has_student = bool(self.student_submitted_at)
        has_unanswered = any(
            not (q.student_answer or '').strip()
            for q in self.follow_up_questions.all()
        )

        if has_lecturer and has_student and not has_unanswered:
            self.status = 'COMPLETED'
        elif has_lecturer:
            self.status = 'PENDING_STUDENT'
        elif has_student:
            self.status = 'PENDING_LECTURER'
        else:
            self.status = 'PENDING_BOTH'

        self.save()

        if self.status == 'COMPLETED':
            from .services import sync_appointment_completion

            sync_appointment_completion(self)

    def __str__(self):
        return f"Appointment #{self.appointment_id} ({self.status})"


class FollowUpQuestion(models.Model):
    """FR-23 & FR-26: Lecturer follow-up questions and student answers."""
    record = models.ForeignKey(
        PostConsultationRecord,
        on_delete=models.CASCADE,
        related_name='follow_up_questions'
    )
    question_text = models.TextField()
    student_answer = models.TextField(blank=True, null=True)

    def __str__(self):
        return f"Q{self.id} for Appointment #{self.record.appointment_id}"