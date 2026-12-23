from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from consultation.models import PostConsultationRecord
from notifications.models import Escalation, SemesterRequirement
from notifications.services import (
    create_notification,
    has_notification,
    notify_upcoming_appointment_reminder,
)
from scheduling.models import Appointment
from scheduling.services import slot_datetime


class Command(BaseCommand):
    help = (
        "Send automated 24-hour meeting reminders, pending post-session summary "
        "reminders, and semester deadline non-compliance follow-ups."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--demo",
            action="store_true",
            help="Generate sample 24h and pending-summary reminders for standalone testing.",
        )

    def _send_upcoming_meeting_reminders(self):
        """Query real scheduled Appointments starting within the next 24 hours."""
        now = timezone.now()
        window_end = now + timedelta(hours=24)
        sent = 0

        upcoming = (
            Appointment.objects.select_related("student", "slot", "slot__lecturer")
            .filter(
                status=Appointment.Status.SCHEDULED,
                slot__date__gte=timezone.localdate(),
                slot__date__lte=timezone.localdate(window_end),
            )
        )

        for appointment in upcoming:
            start_dt = slot_datetime(appointment.slot.date, appointment.slot.start_time)
            if now < start_dt <= window_end:
                created = notify_upcoming_appointment_reminder(appointment)
                sent += len(created)

        return sent

    def _send_pending_summary_reminders(self):
        sent = 0
        pending_records = (
            PostConsultationRecord.objects.exclude(status="COMPLETED")
            .select_related("lecturer", "student")
            .prefetch_related("follow_up_questions")
        )

        for record in pending_records:
            lecturer = record.lecturer
            student = record.student
            lecturer_name = lecturer.get_full_name() or lecturer.username
            student_name = student.get_full_name() or student.username

            has_unanswered_questions = any(
                not (q.student_answer or "").strip()
                for q in record.follow_up_questions.all()
            )

            # Remind lecturer if their summary is still unsubmitted
            lecturer_pending = (
                record.status in ("PENDING_BOTH", "PENDING_LECTURER")
                or not record.lecturer_submitted_at
            )
            if lecturer_pending and lecturer.email:
                title = f"Pending consultation summary (Appointment #{record.appointment_id})"
                if not has_notification(
                    recipient_email=lecturer.email,
                    notification_type="SUMMARY_PENDING",
                    title=title,
                    unread_only=True,
                ):
                    message = (
                        f"Please submit your post-consultation summary for "
                        f"Appointment #{record.appointment_id} with {student_name}."
                    )
                    create_notification(
                        recipient=lecturer,
                        recipient_name=lecturer_name,
                        recipient_email=lecturer.email,
                        recipient_role="LECTURER",
                        notification_type="SUMMARY_PENDING",
                        title=title,
                        message=message,
                    )
                    sent += 1

            # Remind student if their reflection or follow-up answers are still missing
            student_pending = (
                record.status in ("PENDING_BOTH", "PENDING_STUDENT")
                or not record.student_submitted_at
                or has_unanswered_questions
            )
            if student_pending and student.email:
                title = f"Pending consultation reflection (Appointment #{record.appointment_id})"
                if not has_notification(
                    recipient_email=student.email,
                    notification_type="SUMMARY_PENDING",
                    title=title,
                    unread_only=True,
                ):
                    if record.student_submitted_at and has_unanswered_questions:
                        message = (
                            f"You still have unanswered follow-up questions for "
                            f"Appointment #{record.appointment_id} with {lecturer_name}. "
                            f"Please complete them to finish your session."
                        )
                    else:
                        message = (
                            f"Please submit your post-consultation reflection and feedback "
                            f"for Appointment #{record.appointment_id} with {lecturer_name} "
                            f"to complete your session."
                        )
                    create_notification(
                        recipient=student,
                        recipient_name=student_name,
                        recipient_email=student.email,
                        recipient_role="STUDENT",
                        notification_type="SUMMARY_PENDING",
                        title=title,
                        message=message,
                    )
                    sent += 1

        return sent

    def handle(self, *args, **options):
        today = timezone.localdate()
        sent_count = 0

        # 1. Pending post-session summaries & student reflections (Module 2 integration)
        sent_count += self._send_pending_summary_reminders()

        # 2. Real upcoming 24-hour meetings (Module 1 integration)
        sent_count += self._send_upcoming_meeting_reminders()

        # Optional demo entries for standalone testing
        if options["demo"]:
            demo_reminders = [
                (
                    "Aina Rahman",
                    "aina@student.usm.my",
                    "STUDENT",
                    "MEETING_24H",
                    "Upcoming consultation reminder",
                    "Reminder: You have a scheduled consultation with Dr. Nadia in 24 hours.",
                ),
                (
                    "Dr. Nadia",
                    "nadia@usm.my",
                    "LECTURER",
                    "MEETING_24H",
                    "Upcoming consultation with Aina Rahman",
                    "Reminder: You have a scheduled consultation with Aina Rahman in 24 hours.",
                ),
                (
                    "Amir Hassan",
                    "amir@student.usm.my",
                    "STUDENT",
                    "SUMMARY_PENDING",
                    "Your reflection is due",
                    "Please submit your post-consultation reflection and feedback to complete your session.",
                ),
            ]
            for name, email, role, ntype, title, message in demo_reminders:
                create_notification(
                    recipient_name=name,
                    recipient_email=email,
                    recipient_role=role,
                    notification_type=ntype,
                    title=title,
                    message=message,
                )
                sent_count += 1

        # 3. Active semester compliance reminder check
        active_semester = SemesterRequirement.objects.filter(is_active=True).first()
        if active_semester:
            deadline = active_semester.reminder_deadline or active_semester.end_date
            if today >= deadline or options["demo"]:
                pending_cases = Escalation.objects.filter(status="PENDING_ADVISOR")
                for case in pending_cases:
                    create_notification(
                        recipient=case.advisor,
                        recipient_name=case.advisor_name,
                        recipient_email=case.advisor_email,
                        recipient_role="LECTURER",
                        notification_type="NON_COMPLIANCE",
                        title=f"Mentee progress requires review: {case.student_name}",
                        message=(
                            f"{case.student_name} has completed {case.completed_sessions} of "
                            f"{active_semester.min_sessions} compulsory consultations for "
                            f"{active_semester.semester_name}. Please review and confirm or resolve."
                        ),
                    )
                    sent_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Scheduled reminder run complete ({today}). Notifications sent: {sent_count}"
            )
        )
