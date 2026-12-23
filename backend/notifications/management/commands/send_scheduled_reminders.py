from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.utils import timezone

from consultation.models import PostConsultationRecord
from notifications.models import Escalation, Notification, SemesterRequirement
from scheduling.models import Appointment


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

    def _create_and_email(
        self,
        recipient_name,
        recipient_email,
        recipient_role,
        notif_type,
        title,
        message,
        recipient=None,
        appointment=None,
    ):
        Notification.objects.create(
            recipient=recipient,
            appointment=appointment,
            recipient_name=recipient_name,
            recipient_email=recipient_email,
            recipient_role=recipient_role,
            notification_type=notif_type,
            title=title,
            message=message,
        )
        send_mail(
            subject=f"[MyMentor] {title}",
            message=message,
            from_email="noreply@mymentor.usm.my",
            recipient_list=[recipient_email],
            fail_silently=False,
        )

    def _has_unread_notification(self, recipient_email, notif_type, title):
        return Notification.objects.filter(
            recipient_email=recipient_email,
            notification_type=notif_type,
            title=title,
            is_read=False,
        ).exists()

    def _send_pending_summary_reminders(self):
        sent = 0
        pending_records = list(
            PostConsultationRecord.objects.exclude(status="COMPLETED")
            .select_related("lecturer", "student")
            .prefetch_related("follow_up_questions")
        )
        appointments_by_id = Appointment.objects.in_bulk(
            [r.appointment_id for r in pending_records]
        )

        for record in pending_records:
            appointment = appointments_by_id.get(record.appointment_id)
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
                if not self._has_unread_notification(
                    lecturer.email, "SUMMARY_PENDING", title
                ):
                    message = (
                        f"Please submit your post-consultation summary for "
                        f"Appointment #{record.appointment_id} with {student_name}."
                    )
                    self._create_and_email(
                        recipient_name=lecturer_name,
                        recipient_email=lecturer.email,
                        recipient_role="LECTURER",
                        notif_type="SUMMARY_PENDING",
                        title=title,
                        message=message,
                        recipient=lecturer,
                        appointment=appointment,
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
                if not self._has_unread_notification(
                    student.email, "SUMMARY_PENDING", title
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
                    self._create_and_email(
                        recipient_name=student_name,
                        recipient_email=student.email,
                        recipient_role="STUDENT",
                        notif_type="SUMMARY_PENDING",
                        title=title,
                        message=message,
                        recipient=student,
                        appointment=appointment,
                    )
                    sent += 1

        return sent

    def handle(self, *args, **options):
        today = timezone.localdate()
        sent_count = 0

        # 1. Pending post-session summaries & student reflections (Module 2 integration)
        sent_count += self._send_pending_summary_reminders()

        # 2. Upcoming 24-hour meetings (demo entries kept for standalone testing)
        # TODO (Module 1 Integration): Query scheduling.Appointment for meetings within 24h.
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
            for item in demo_reminders:
                self._create_and_email(*item)
                sent_count += 1

        # 3. Active semester compliance reminder check
        active_semester = SemesterRequirement.objects.filter(is_active=True).first()
        if active_semester:
            deadline = active_semester.reminder_deadline or active_semester.end_date
            if today >= deadline or options["demo"]:
                pending_cases = Escalation.objects.select_related("advisor").filter(
                    status="PENDING_ADVISOR"
                )
                for case in pending_cases:
                    self._create_and_email(
                        recipient_name=case.advisor_name,
                        recipient_email=case.advisor_email,
                        recipient_role="LECTURER",
                        notif_type="NON_COMPLIANCE",
                        title=f"Mentee progress requires review: {case.student_name}",
                        message=(
                            f"{case.student_name} has completed {case.completed_sessions} of "
                            f"{active_semester.min_sessions} compulsory consultations for "
                            f"{active_semester.semester_name}. Please review and confirm or resolve."
                        ),
                        recipient=case.advisor,
                    )
                    sent_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Scheduled reminder run complete ({today}). Notifications sent: {sent_count}"
            )
        )