from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.utils import timezone

from notifications.models import Escalation, Notification, SemesterRequirement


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
        self, recipient_name, recipient_email, recipient_role, notif_type, title, message
    ):
        Notification.objects.create(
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

    def handle(self, *args, **options):
        today = timezone.localdate()
        sent_count = 0

        # 1. Upcoming 24-hour meetings & pending post-session summaries
        # TODO (Team Integration): Replace --demo sample entries with queries to
        # scheduling.Appointment (start_time within 24h) and
        # consultation.Summary (missing lecturer summary or student reflection).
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

        # 2. Active semester compliance reminder check
        active_semester = SemesterRequirement.objects.filter(is_active=True).first()
        if active_semester:
            deadline = active_semester.reminder_deadline or active_semester.end_date
            if today >= deadline or options["demo"]:
                pending_cases = Escalation.objects.filter(status="PENDING_ADVISOR")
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
                    )
                    sent_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Scheduled reminder run complete ({today}). Notifications sent: {sent_count}"
            )
        )