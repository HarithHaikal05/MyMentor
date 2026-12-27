from datetime import datetime, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from consultation.models import PostConsultationRecord
from notifications.models import Notification
from scheduling.models import Appointment
from scheduling.services import slot_datetime


def _display_name(user):
    return user.get_full_name() or user.username


def _format_when(slot):
    date_str = slot.date.strftime('%d %b %Y')
    start_str = slot.start_time.strftime('%I:%M %p').lstrip('0')
    end_str = slot.end_time.strftime('%I:%M %p').lstrip('0')
    return f"{date_str}, {start_str} - {end_str}"


class Command(BaseCommand):
    help = (
        "Idempotently backfill historical Notification records for existing "
        "appointments and consultation records with realistic timestamps."
    )

    def _ensure_notification(
        self,
        *,
        recipient,
        appointment,
        notif_type,
        title,
        message,
        created_at,
        is_read,
    ):
        role = (getattr(recipient, 'role', '') or 'student').upper()
        exists = Notification.objects.filter(
            recipient=recipient,
            appointment=appointment,
            notification_type=notif_type,
        ).exists()
        if exists:
            return False

        notif = Notification.objects.create(
            recipient=recipient,
            appointment=appointment,
            recipient_name=_display_name(recipient),
            recipient_email=recipient.email or '',
            recipient_role=role,
            notification_type=notif_type,
            title=title,
            message=message,
            is_read=is_read,
        )
        # Preserve authentic historical timestamp (auto_now_add ignores kwargs on create)
        Notification.objects.filter(pk=notif.pk).update(created_at=created_at)
        return True

    def handle(self, *args, **options):
        now = timezone.now()
        today = timezone.localdate()
        created_count = 0

        records_by_apt = {
            r.appointment_id: r
            for r in PostConsultationRecord.objects.select_related('student', 'lecturer')
        }

        appointments = (
            Appointment.objects.select_related('student', 'slot', 'slot__lecturer', 'cancelled_by')
            .order_by('slot__date', 'slot__start_time')
        )

        for apt in appointments:
            slot = apt.slot
            student = apt.student
            lecturer = slot.lecturer
            student_name = _display_name(student)
            lecturer_name = _display_name(lecturer)
            when = _format_when(slot)

            start_dt = slot_datetime(slot.date, slot.start_time)
            end_dt = slot_datetime(slot.date, slot.end_time)
            booked_dt = min(start_dt - timedelta(days=2), now)
            reminder_dt = min(start_dt - timedelta(hours=24), now)
            is_past = end_dt <= now

            # 1. Booking notification to advisor
            if self._ensure_notification(
                recipient=lecturer,
                appointment=apt,
                notif_type='APPOINTMENT_BOOKED',
                title=f"New appointment booked by {student_name}",
                message=(
                    f"{student_name} booked your consultation slot on {when}. "
                    f"Purpose: {apt.purpose}"
                ),
                created_at=booked_dt,
                is_read=is_past or apt.status != Appointment.Status.SCHEDULED,
            ):
                created_count += 1

            # 2. Cancelled appointment notice to the other party
            if apt.status == Appointment.Status.CANCELLED:
                canceller = apt.cancelled_by or student
                other = lecturer if canceller.id == student.id else student
                cancel_dt = apt.cancelled_at or min(start_dt - timedelta(hours=6), now)
                if self._ensure_notification(
                    recipient=other,
                    appointment=apt,
                    notif_type='APPOINTMENT_CANCELLED',
                    title=f"Appointment cancelled by {_display_name(canceller)}",
                    message=(
                        f"The consultation scheduled for {when} was cancelled by "
                        f"{_display_name(canceller)}. Reason: "
                        f"{apt.cancellation_reason or 'No reason provided.'}"
                    ),
                    created_at=cancel_dt,
                    is_read=slot.date < today,
                ):
                    created_count += 1
                continue

            # 3. 24-hour reminder for both student and advisor
            if reminder_dt <= now:
                if self._ensure_notification(
                    recipient=student,
                    appointment=apt,
                    notif_type='MEETING_24H',
                    title=f"Upcoming consultation with {lecturer_name}",
                    message=f"Reminder: You have a scheduled consultation with {lecturer_name} on {when}.",
                    created_at=reminder_dt,
                    is_read=is_past,
                ):
                    created_count += 1

                if self._ensure_notification(
                    recipient=lecturer,
                    appointment=apt,
                    notif_type='MEETING_24H',
                    title=f"Upcoming consultation with {student_name}",
                    message=f"Reminder: You have a scheduled consultation with {student_name} on {when}.",
                    created_at=reminder_dt,
                    is_read=is_past,
                ):
                    created_count += 1

            # 4. Post-consultation summary & reflection notifications
            record = records_by_apt.get(apt.id)
            if not record:
                continue

            if apt.status == Appointment.Status.COMPLETED:
                # Summary posted -> student (Read)
                summary_dt = min(end_dt + timedelta(hours=2), now)
                if self._ensure_notification(
                    recipient=student,
                    appointment=apt,
                    notif_type='SUMMARY_PENDING',
                    title=f"Consultation summary posted by {lecturer_name}",
                    message=(
                        f"{lecturer_name} submitted the post-consultation summary for "
                        f"Appointment #{apt.id} ({when})."
                    ),
                    created_at=summary_dt,
                    is_read=True,
                ):
                    created_count += 1

                # Reflection submitted -> lecturer (Read)
                reflect_dt = min(end_dt + timedelta(hours=5), now)
                if self._ensure_notification(
                    recipient=lecturer,
                    appointment=apt,
                    notif_type='REFLECTION_SUBMITTED',
                    title=f"Reflection submitted by {student_name}",
                    message=(
                        f"{student_name} submitted their post-consultation reflection and "
                        f"feedback for Appointment #{apt.id}."
                    ),
                    created_at=reflect_dt,
                    is_read=True,
                ):
                    created_count += 1
            elif apt.status == Appointment.Status.INCOMPLETE:
                due_dt = min(end_dt + timedelta(minutes=15), now)
                # Student still needs to submit reflection -> Unread reminder
                if not record.student_submitted_at:
                    if self._ensure_notification(
                        recipient=student,
                        appointment=apt,
                        notif_type='SUMMARY_PENDING',
                        title=f"Please complete your reflection (Appointment #{apt.id})",
                        message=(
                            f"Your consultation with {lecturer_name} on {when} has ended. "
                            f"Please submit your post-consultation reflection and feedback."
                        ),
                        created_at=due_dt,
                        is_read=False,
                    ):
                        created_count += 1
                else:
                    # Student submitted, notify lecturer (Unread if lecturer still pending)
                    if self._ensure_notification(
                        recipient=lecturer,
                        appointment=apt,
                        notif_type='REFLECTION_SUBMITTED',
                        title=f"Reflection submitted by {student_name}",
                        message=(
                            f"{student_name} submitted their reflection for Appointment #{apt.id}."
                        ),
                        created_at=due_dt,
                        is_read=bool(record.lecturer_submitted_at),
                    ):
                        created_count += 1

                # Lecturer still needs to submit summary -> Unread reminder
                if not record.lecturer_submitted_at:
                    if self._ensure_notification(
                        recipient=lecturer,
                        appointment=apt,
                        notif_type='SUMMARY_PENDING',
                        title=f"Pending consultation summary (Appointment #{apt.id})",
                        message=(
                            f"Please submit your post-consultation summary for "
                            f"Appointment #{apt.id} with {student_name} ({when})."
                        ),
                        created_at=due_dt,
                        is_read=False,
                    ):
                        created_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Backfill complete. Created {created_count} notifications "
                f"(Total in DB: {Notification.objects.count()})."
            )
        )
