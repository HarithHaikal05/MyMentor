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
        apt.verified_at = timezone.now()
        apt.save()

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


from rest_framework.test import APITestCase


class ConsultationApiTests(APITestCase):
    def setUp(self):
        self.lecturer = User.objects.create_user(
            username='api_cons_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Nadia',
            role='lecturer',
        )
        self.other_lecturer = User.objects.create_user(
            username='api_cons_other_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Other',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='api_cons_student',
            password='TestPassword123!',
            first_name='Aina',
            last_name='Rahman',
            role='student',
            assigned_advisor=self.lecturer,
        )
        self.other_student = User.objects.create_user(
            username='api_cons_other_student',
            password='TestPassword123!',
            first_name='Other',
            last_name='Student',
            role='student',
            assigned_advisor=self.other_lecturer,
        )

    def _create_appointment(self, status=Appointment.Status.INCOMPLETE, days_offset=-1):
        target_date = timezone.localdate() + timedelta(days=days_offset)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=target_date,
            start_time=time(10, 0),
            end_time=time(11, 0),
        )
        return Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose='Mid-semester advising',
            status=status,
        )

    def test_non_participant_forbidden(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
        )

        for outsider in (self.other_student, self.other_lecturer):
            self.client.force_authenticate(user=outsider)
            self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/').status_code, 403)
            self.assertEqual(
                self.client.post(
                    f'/api/consultation/{apt.id}/lecturer/',
                    {'lecturer_summary': 'Test', 'follow_up_questions': []},
                    format='json',
                ).status_code,
                403,
            )
            self.assertEqual(
                self.client.post(
                    f'/api/consultation/{apt.id}/student/',
                    {'student_reflection': 'Test', 'student_feedback': 'Good', 'answers': []},
                    format='json',
                ).status_code,
                403,
            )
            self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/feedback/').status_code, 403)

    def test_submit_rejected_for_scheduled_or_cancelled_appointment(self):
        scheduled_apt = self._create_appointment(status=Appointment.Status.SCHEDULED, days_offset=2)
        cancelled_apt = self._create_appointment(status=Appointment.Status.CANCELLED, days_offset=3)

        self.client.force_authenticate(user=self.lecturer)
        for apt in (scheduled_apt, cancelled_apt):
            res = self.client.post(
                f'/api/consultation/{apt.id}/lecturer/',
                {'lecturer_summary': 'Summary', 'follow_up_questions': []},
                format='json',
            )
            self.assertEqual(res.status_code, 400)

    def test_student_can_submit_before_lecturer_and_lecturer_followup_reopens_pending_student(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)

        self.client.force_authenticate(user=self.student)
        res1 = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'Initial reflection',
                'student_feedback': 'Clear guidance',
                'answers': [],
            },
            format='json',
        )
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.data['status'], 'PENDING_LECTURER')
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.INCOMPLETE)

        self.client.force_authenticate(user=self.lecturer)
        res2 = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {
                'lecturer_summary': 'Discussed coursework plan',
                'follow_up_questions': ['Which elective did you choose?'],
            },
            format='json',
        )
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.data['status'], 'PENDING_STUDENT')
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.INCOMPLETE)
        q_id = res2.data['follow_up_questions'][0]['id']

        self.client.force_authenticate(user=self.student)
        res3 = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'Initial reflection',
                'student_feedback': 'Clear guidance',
                'answers': [{'question_id': q_id, 'student_answer': 'Computer Security'}],
            },
            format='json',
        )
        self.assertEqual(res3.status_code, 200)
        self.assertEqual(res3.data['status'], 'COMPLETED')
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.COMPLETED)

    def test_student_first_then_lecturer_without_questions_completes(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)

        self.client.force_authenticate(user=self.student)
        res1 = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'Great discussion',
                'student_feedback': 'Helpful session',
                'answers': [],
            },
            format='json',
        )
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.data['status'], 'PENDING_LECTURER')

        self.client.force_authenticate(user=self.lecturer)
        res2 = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {'lecturer_summary': 'Agreed on weekly milestones.', 'follow_up_questions': []},
            format='json',
        )
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.data['status'], 'COMPLETED')
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.COMPLETED)

    def test_lecturer_optional_questions_and_blank_answer_rejected(self):
        apt_no_q = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-2)
        self.client.force_authenticate(user=self.lecturer)
        res_empty_q = self.client.post(
            f'/api/consultation/{apt_no_q.id}/lecturer/',
            {'lecturer_summary': 'No questions needed.', 'follow_up_questions': []},
            format='json',
        )
        self.assertEqual(res_empty_q.status_code, 200)

        apt_with_q = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-3)
        res_q = self.client.post(
            f'/api/consultation/{apt_with_q.id}/lecturer/',
            {
                'lecturer_summary': 'Please confirm timeline.',
                'follow_up_questions': ['When will draft 1 be ready?'],
            },
            format='json',
        )
        self.assertEqual(res_q.status_code, 200)
        q_id = res_q.data['follow_up_questions'][0]['id']

        self.client.force_authenticate(user=self.student)
        res_blank = self.client.post(
            f'/api/consultation/{apt_with_q.id}/student/',
            {
                'student_reflection': 'Noted.',
                'student_feedback': 'Good.',
                'answers': [{'question_id': q_id, 'student_answer': '   '}],
            },
            format='json',
        )
        self.assertEqual(res_blank.status_code, 400)

    def test_full_consultation_flow_completes_appointment(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)

        self.client.force_authenticate(user=self.lecturer)
        res_lec = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {
                'lecturer_summary': 'Reviewed FYP scope.',
                'follow_up_questions': ['What dataset will you use?'],
            },
            format='json',
        )
        self.assertEqual(res_lec.status_code, 200)
        self.assertEqual(res_lec.data['status'], 'PENDING_STUDENT')
        q_id = res_lec.data['follow_up_questions'][0]['id']

        self.client.force_authenticate(user=self.student)
        res_stu = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'Narrowed FYP scope to 3 features.',
                'student_feedback': 'Very encouraging and practical advice.',
                'answers': [{'question_id': q_id, 'student_answer': 'USM survey dataset'}],
            },
            format='json',
        )
        self.assertEqual(res_stu.status_code, 200)
        self.assertEqual(res_stu.data['status'], 'COMPLETED')
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.COMPLETED)

        self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/feedback/').status_code, 403)
        self.client.force_authenticate(user=self.lecturer)
        res_fb = self.client.get(f'/api/consultation/{apt.id}/feedback/')
        self.assertEqual(res_fb.status_code, 200)
        self.assertTrue(res_fb.data['submitted'])
        self.assertEqual(res_fb.data['student_feedback'], 'Very encouraging and practical advice.')

    def test_pending_lecturer_consultations_includes_incomplete_appointments(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.get('/api/consultation/pending/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual([item['appointment_id'] for item in res.data], [apt.id])


    def test_non_participant_forbidden_on_scheduled_or_cancelled_without_db_write(self):
        scheduled_apt = self._create_appointment(status=Appointment.Status.SCHEDULED, days_offset=2)
        cancelled_apt = self._create_appointment(status=Appointment.Status.CANCELLED, days_offset=3)
        incomplete_apt = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-2)

        for outsider in (self.other_student, self.other_lecturer):
            self.client.force_authenticate(user=outsider)
            for apt in (scheduled_apt, cancelled_apt, incomplete_apt):
                self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/').status_code, 403)
                self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/feedback/').status_code, 403)
                self.assertEqual(
                    self.client.post(
                        f'/api/consultation/{apt.id}/lecturer/',
                        {'lecturer_summary': 'Test', 'follow_up_questions': []},
                        format='json',
                    ).status_code,
                    403,
                )
                self.assertEqual(
                    self.client.post(
                        f'/api/consultation/{apt.id}/student/',
                        {'student_reflection': 'Test', 'student_feedback': 'Good', 'answers': []},
                        format='json',
                    ).status_code,
                    403,
                )

        self.assertFalse(PostConsultationRecord.objects.filter(appointment_id=incomplete_apt.id).exists())

    def test_completed_consultation_rejects_lecturer_resubmission(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        self.client.force_authenticate(user=self.lecturer)
        res_lec = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {'lecturer_summary': 'Initial summary', 'follow_up_questions': ['Question 1?']},
            format='json',
        )
        q_id = res_lec.data['follow_up_questions'][0]['id']

        self.client.force_authenticate(user=self.student)
        self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'My reflection',
                'student_feedback': 'Great session',
                'answers': [{'question_id': q_id, 'student_answer': 'My answer'}],
            },
            format='json',
        )

        self.client.force_authenticate(user=self.lecturer)
        res_resubmit = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {'lecturer_summary': 'Edited summary', 'follow_up_questions': ['Question 1?']},
            format='json',
        )
        self.assertEqual(res_resubmit.status_code, 400)
        q = FollowUpQuestion.objects.get(record__appointment_id=apt.id)
        self.assertEqual(q.student_answer, 'My answer')

    def test_student_submission_400_is_atomic_for_partial_answers(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        self.client.force_authenticate(user=self.lecturer)
        res_lec = self.client.post(
            f'/api/consultation/{apt.id}/lecturer/',
            {
                'lecturer_summary': 'Two questions',
                'follow_up_questions': ['Question 1?', 'Question 2?'],
            },
            format='json',
        )
        q1_id = res_lec.data['follow_up_questions'][0]['id']
        q2_id = res_lec.data['follow_up_questions'][1]['id']

        self.client.force_authenticate(user=self.student)
        res_bad = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'Reflection',
                'student_feedback': 'Feedback',
                'answers': [
                    {'question_id': q1_id, 'student_answer': 'Valid answer 1'},
                ],
            },
            format='json',
        )
        self.assertEqual(res_bad.status_code, 400)
        q1 = FollowUpQuestion.objects.get(id=q1_id)
        self.assertIsNone(q1.student_answer)

    def test_consultation_endpoints_auto_expire_past_scheduled_appointments(self):
        apt = self._create_appointment(status=Appointment.Status.SCHEDULED, days_offset=-1)
        apt.verified_at = timezone.now()
        apt.save()
        self.client.force_authenticate(user=self.lecturer)
        res_pending = self.client.get('/api/consultation/pending/')
        self.assertEqual(res_pending.status_code, 200)
        self.assertEqual([item['appointment_id'] for item in res_pending.data], [apt.id])
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.INCOMPLETE)


    def test_admin_can_read_detail_and_feedback_but_cannot_submit(self):
        admin_user = User.objects.create_user(
            username='api_cons_admin',
            password='TestPassword123!',
            role='admin',
        )
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            student_feedback='Helpful session.',
            student_submitted_at=timezone.now(),
        )

        self.client.force_authenticate(user=admin_user)
        self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/').status_code, 200)
        res_fb = self.client.get(f'/api/consultation/{apt.id}/feedback/')
        self.assertEqual(res_fb.status_code, 200)
        self.assertEqual(res_fb.data['student_feedback'], 'Helpful session.')
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/lecturer/',
                {'lecturer_summary': 'Admin edit', 'follow_up_questions': []},
                format='json',
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/student/',
                {'student_reflection': 'Admin edit', 'student_feedback': 'x', 'answers': []},
                format='json',
            ).status_code,
            403,
        )

    def test_student_submit_rejected_for_scheduled_or_cancelled(self):
        scheduled_apt = self._create_appointment(status=Appointment.Status.SCHEDULED, days_offset=2)
        cancelled_apt = self._create_appointment(status=Appointment.Status.CANCELLED, days_offset=3)

        self.client.force_authenticate(user=self.student)
        for apt in (scheduled_apt, cancelled_apt):
            res = self.client.post(
                f'/api/consultation/{apt.id}/student/',
                {'student_reflection': 'Too early', 'student_feedback': 'Good', 'answers': []},
                format='json',
            )
            self.assertEqual(res.status_code, 400)

    def test_participant_cross_role_submission_forbidden(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)

        self.client.force_authenticate(user=self.student)
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/lecturer/',
                {'lecturer_summary': 'Student spoofing lecturer', 'follow_up_questions': []},
                format='json',
            ).status_code,
            403,
        )

        self.client.force_authenticate(user=self.lecturer)
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/student/',
                {'student_reflection': 'Lecturer spoofing student', 'student_feedback': 'x', 'answers': []},
                format='json',
            ).status_code,
            403,
        )

    def test_student_feedback_auto_runs_sentiment_analysis(self):
        from sentiment.models import SentimentAnalysisResult

        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE)
        self.client.force_authenticate(user=self.student)
        res = self.client.post(
            f'/api/consultation/{apt.id}/student/',
            {
                'student_reflection': 'I am struggling with deadlines.',
                'student_feedback': 'I feel very stressed, anxious, and overwhelmed about failing.',
                'answers': [],
            },
            format='json',
        )
        self.assertEqual(res.status_code, 200)
        result = SentimentAnalysisResult.objects.get(consultation__appointment_id=apt.id)
        self.assertEqual(result.label, 'Concerning')
        self.assertTrue(result.is_at_risk)
        self.assertIsNone(result.analyzed_by)

    def test_not_attended_appointment_excluded_from_history_and_blocked_from_submission(self):
        apt = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-4)
        apt.attendance_status = Appointment.AttendanceStatus.NOT_ATTENDED
        apt.save(update_fields=['attendance_status'])

        self.client.force_authenticate(user=self.lecturer)
        history = self.client.get('/api/consultation/history/')
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.data, [])
        self.assertFalse(PostConsultationRecord.objects.filter(appointment_id=apt.id).exists())

        self.assertEqual(self.client.get(f'/api/consultation/{apt.id}/').status_code, 400)
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/lecturer/',
                {'lecturer_summary': 'Should fail', 'follow_up_questions': []},
                format='json',
            ).status_code,
            400,
        )

        self.client.force_authenticate(user=self.student)
        self.assertEqual(
            self.client.post(
                f'/api/consultation/{apt.id}/student/',
                {'student_reflection': 'Should fail', 'student_feedback': 'Bad', 'answers': []},
                format='json',
            ).status_code,
            400,
        )

    def test_admin_can_list_all_consultation_history(self):
        admin_user = User.objects.create_user(
            username='api_cons_history_admin',
            password='TestPassword123!',
            role='admin',
        )
        attended = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-2)
        missed = self._create_appointment(status=Appointment.Status.INCOMPLETE, days_offset=-3)
        missed.attendance_status = Appointment.AttendanceStatus.NOT_ATTENDED
        missed.save(update_fields=['attendance_status'])

        self.client.force_authenticate(user=admin_user)
        res = self.client.get('/api/consultation/history/')
        self.assertEqual(res.status_code, 200)
        returned_ids = [row['appointment_id'] for row in res.data]
        self.assertIn(attended.id, returned_ids)
        self.assertNotIn(missed.id, returned_ids)
