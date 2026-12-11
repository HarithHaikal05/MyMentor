from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from scheduling.models import Appointment, AvailabilitySlot
from scheduling.services import update_expired_appointments
from .models import FollowUpQuestion, PostConsultationRecord

User = get_user_model()


class ConsultationSyncTests(TestCase):
    def setUp(self):
        self.lecturer = User.objects.create_user(
            username='sync_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Nadia',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='sync_student',
            password='TestPassword123!',
            first_name='Aina',
            last_name='Rahman',
            role='student',
            assigned_advisor=self.lecturer,
        )

    def _create_past_appointment(self, status=Appointment.Status.SCHEDULED):
        past_date = timezone.localdate() - timedelta(days=1)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=past_date,
            start_time=time(9, 0),
            end_time=time(10, 0),
        )
        return Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose='Progress check',
            status=status,
        )

    def test_update_expired_appointments_creates_consultation_record(self):
        apt = self._create_past_appointment(status=Appointment.Status.SCHEDULED)

        updated = update_expired_appointments()

        apt.refresh_from_db()
        self.assertEqual(updated, 1)
        self.assertEqual(apt.status, Appointment.Status.INCOMPLETE)
        record = PostConsultationRecord.objects.get(appointment_id=apt.id)
        self.assertEqual(record.lecturer, self.lecturer)
        self.assertEqual(record.student, self.student)
        self.assertEqual(record.status, 'PENDING_BOTH')

    def test_run_completion_check_marks_appointment_completed(self):
        apt = self._create_past_appointment(status=Appointment.Status.INCOMPLETE)
        now = timezone.now()
        record = PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            lecturer_summary='Reviewed milestone plan.',
            lecturer_submitted_at=now,
            student_reflection='Understood next steps.',
            student_feedback='Very helpful session.',
            student_submitted_at=now,
        )

        record.run_completion_check()

        apt.refresh_from_db()
        self.assertEqual(record.status, 'COMPLETED')
        self.assertEqual(apt.status, Appointment.Status.COMPLETED)
        self.assertIsNotNone(apt.completed_at)

    def test_run_completion_check_waits_for_unanswered_follow_up_questions(self):
        apt = self._create_past_appointment(status=Appointment.Status.INCOMPLETE)
        now = timezone.now()
        record = PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            lecturer_summary='Reviewed milestone plan.',
            lecturer_submitted_at=now,
            student_reflection='Submitted early reflection.',
            student_feedback='Helpful.',
            student_submitted_at=now,
        )
        FollowUpQuestion.objects.create(
            record=record,
            question_text='What is your target date for prototype?',
            student_answer='',
        )

        record.run_completion_check()

        apt.refresh_from_db()
        self.assertEqual(record.status, 'PENDING_STUDENT')
        self.assertEqual(apt.status, Appointment.Status.INCOMPLETE)
        self.assertIsNone(apt.completed_at)
