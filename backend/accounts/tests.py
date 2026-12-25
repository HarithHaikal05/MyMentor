from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings

from .tokens import (
    make_email_verification_token,
    make_password_reset_token,
)

User = get_user_model()

LOCMEM_MAILERS = {
    'default': {
        'BACKEND': 'django.core.mail.backends.locmem.EmailBackend',
    },
}


class AccountsAuthTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='portal_admin',
            password='TestPassword123!',
            first_name='System',
            last_name='Admin',
            email='admin@usm.my',
            role='admin',
        )
        self.lecturer = User.objects.create_user(
            username='portal_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Ahmad',
            email='ahmad@usm.my',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='portal_student',
            password='TestPassword123!',
            first_name='Aina',
            last_name='Rahman',
            email='aina@student.usm.my',
            role='student',
            assigned_advisor=self.lecturer,
        )

    def test_admin_can_login_and_fetch_current_user(self):
        res = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'portal_admin', 'password': 'TestPassword123!'},
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['role'], 'admin')

        me = self.client.get('/api/accounts/auth/me/')
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()['username'], 'portal_admin')

    def test_student_and_lecturer_can_login_and_logout(self):
        for user in (self.lecturer, self.student):
            res = self.client.post(
                '/api/accounts/auth/login/',
                {'username': user.username, 'password': 'TestPassword123!'},
                content_type='application/json',
            )
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json()['role'], user.role)

            logout_res = self.client.post('/api/accounts/auth/logout/')
            self.assertEqual(logout_res.status_code, 200)
            self.assertEqual(self.client.get('/api/accounts/auth/me/').status_code, 401)

    def test_invalid_credentials_rejected(self):
        res = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'portal_admin', 'password': 'WrongPassword'},
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 401)


    def test_admin_overview_and_mentor_assignment_permissions_and_flow(self):
        from datetime import time
        from django.utils import timezone
        from consultation.models import PostConsultationRecord
        from scheduling.models import Appointment, AvailabilitySlot

        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=timezone.localdate(),
            start_time=time(14, 0),
            end_time=time(15, 0),
        )
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose='Career mentoring',
            status=Appointment.Status.COMPLETED,
        )
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            student_feedback='Very constructive advice.',
            student_submitted_at=timezone.now(),
            status='PENDING_LECTURER',
        )

        # Non-admin users are rejected
        for non_admin in (self.student, self.lecturer):
            self.client.force_login(non_admin)
            self.assertEqual(self.client.get('/api/accounts/admin/overview/').status_code, 403)
            self.assertEqual(
                self.client.patch(
                    f'/api/accounts/admin/students/{self.student.id}/advisor/',
                    {'assigned_advisor_id': None},
                    content_type='application/json',
                ).status_code,
                403,
            )

        # Admin can read overview and analytics
        self.client.force_login(self.admin)
        overview = self.client.get('/api/accounts/admin/overview/')
        self.assertEqual(overview.status_code, 200)
        data = overview.json()
        self.assertEqual(data['analytics']['appointments']['total'], 1)
        self.assertEqual(data['analytics']['appointments']['completed'], 1)
        self.assertEqual(len(data['recent_feedback']), 1)
        self.assertEqual(data['lecturers'][0]['mentee_count'], 1)
        self.assertEqual(data['lecturers'][0]['monthly_appointment_count'], 1)

        # Invalid advisor (student id) returns 400
        bad_assign = self.client.patch(
            f'/api/accounts/admin/students/{self.student.id}/advisor/',
            {'assigned_advisor_id': self.student.id},
            content_type='application/json',
        )
        self.assertEqual(bad_assign.status_code, 400)

        # Admin can unassign and re-assign advisor
        unassign = self.client.patch(
            f'/api/accounts/admin/students/{self.student.id}/advisor/',
            {'assigned_advisor_id': None},
            content_type='application/json',
        )
        self.assertEqual(unassign.status_code, 200)
        self.student.refresh_from_db()
        self.assertIsNone(self.student.assigned_advisor_id)

        reassign = self.client.patch(
            f'/api/accounts/admin/students/{self.student.id}/advisor/',
            {'assigned_advisor_id': self.lecturer.id},
            content_type='application/json',
        )
        self.assertEqual(reassign.status_code, 200)
        self.student.refresh_from_db()
        self.assertEqual(self.student.assigned_advisor_id, self.lecturer.id)


@override_settings(MAILERS=LOCMEM_MAILERS)
class AccountLifecycleTests(TestCase):
    """Sign-up, email verification, password reset and login edge cases."""

    def setUp(self):
        cache.clear()

    def signup_payload(self, **overrides):
        payload = {
            'full_name': 'Nur Aisyah Rahman',
            'email': 'aisyah@student.usm.my',
            'username': 'aisyah',
            'password': 'SecurePass123!',
            'password_confirm': 'SecurePass123!',
            'agree_terms': True,
        }
        payload.update(overrides)
        return payload

    def post_json(self, path, payload):
        return self.client.post(
            path,
            payload,
            content_type='application/json',
        )

    def test_signup_creates_unverified_student_without_sending_email(self):
        res = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(),
        )
        self.assertEqual(res.status_code, 201)
        body = res.json()
        self.assertEqual(body['email'], 'aisyah@student.usm.my')
        self.assertEqual(body['code'], 'account_pending_approval')
        self.assertNotIn('dev_verification_url', body)
        self.assertEqual(len(mail.outbox), 0)

        user = User.objects.get(email='aisyah@student.usm.my')
        self.assertEqual(user.role, 'student')
        self.assertFalse(user.email_verified)
        self.assertIsNone(user.email_verified_at)
        self.assertFalse(user.is_staff)
        self.assertEqual(user.first_name, 'Nur')
        self.assertEqual(user.last_name, 'Aisyah Rahman')

    def test_signup_rejects_non_usm_domain(self):
        res = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(email='someone@gmail.com'),
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn('email', res.json()['fields'])
        self.assertFalse(User.objects.filter(email='someone@gmail.com').exists())

    def test_signup_rejects_duplicate_email_case_insensitive(self):
        User.objects.create_user(
            username='existing',
            email='Existing@student.usm.my',
            password='SecurePass123!',
        )
        res = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(email='existing@student.usm.my'),
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn('email', res.json()['fields'])

    def test_signup_rejects_duplicate_username(self):
        User.objects.create_user(
            username='aisyah',
            email='other@student.usm.my',
            password='SecurePass123!',
        )
        res = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(),
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn('username', res.json()['fields'])

    def test_signup_rejects_weak_password_and_mismatch(self):
        weak = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(password='12345678', password_confirm='12345678'),
        )
        self.assertEqual(weak.status_code, 400)
        self.assertIn('password', weak.json()['fields'])

        mismatch = self.post_json(
            '/api/accounts/auth/signup/',
            self.signup_payload(password_confirm='DifferentPass123!'),
        )
        self.assertEqual(mismatch.status_code, 400)
        self.assertIn('password_confirm', mismatch.json()['fields'])

    def test_unverified_user_cannot_login_and_can_resend(self):
        self.post_json('/api/accounts/auth/signup/', self.signup_payload())

        login = self.post_json(
            '/api/accounts/auth/login/',
            {'username': 'aisyah', 'password': 'SecurePass123!'},
        )
        self.assertEqual(login.status_code, 403)
        self.assertEqual(login.json()['code'], 'email_not_verified')

        resend = self.post_json(
            '/api/accounts/auth/resend-verification/',
            {'email': 'aisyah@student.usm.my'},
        )
        self.assertEqual(resend.status_code, 200)
        self.assertEqual(resend.json()['code'], 'verification_resent')

    def test_verify_email_token_activates_account(self):
        self.post_json('/api/accounts/auth/signup/', self.signup_payload())
        user = User.objects.get(email='aisyah@student.usm.my')
        token = make_email_verification_token(user)

        res = self.post_json(
            '/api/accounts/auth/verify-email/',
            {'token': token},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['code'], 'email_verified')

        user.refresh_from_db()
        self.assertTrue(user.email_verified)
        self.assertIsNotNone(user.email_verified_at)

        login = self.post_json(
            '/api/accounts/auth/login/',
            {'username': 'aisyah@student.usm.my', 'password': 'SecurePass123!'},
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.json()['role'], 'student')

    def test_tampered_verification_token_is_rejected(self):
        self.post_json('/api/accounts/auth/signup/', self.signup_payload())
        res = self.post_json(
            '/api/accounts/auth/verify-email/',
            {'token': 'not-a-real-token'},
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['code'], 'invalid_token')

    def test_password_reset_flow(self):
        user = User.objects.create_user(
            username='resetme',
            email='reset@student.usm.my',
            password='OldPassword123!',
        )

        request_res = self.post_json(
            '/api/accounts/auth/password-reset/',
            {'email': 'reset@student.usm.my'},
        )
        self.assertEqual(request_res.status_code, 200)
        self.assertEqual(request_res.json()['code'], 'password_reset_sent')

        uid, token = make_password_reset_token(user)
        confirm = self.post_json(
            '/api/accounts/auth/password-reset/confirm/',
            {
                'uid': uid,
                'token': token,
                'password': 'BrandNewPass123!',
                'password_confirm': 'BrandNewPass123!',
            },
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.json()['code'], 'password_reset_complete')

        user.refresh_from_db()
        self.assertTrue(user.check_password('BrandNewPass123!'))

    def test_password_reset_request_is_generic_for_unknown_email(self):
        res = self.post_json(
            '/api/accounts/auth/password-reset/',
            {'email': 'nobody@student.usm.my'},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['code'], 'password_reset_sent')

    def test_password_reset_rejects_invalid_token(self):
        res = self.post_json(
            '/api/accounts/auth/password-reset/confirm/',
            {
                'uid': 'abc',
                'token': 'def',
                'password': 'BrandNewPass123!',
                'password_confirm': 'BrandNewPass123!',
            },
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['code'], 'invalid_token')

    def test_change_password_requires_correct_current_password(self):
        user = User.objects.create_user(
            username='changeme',
            email='change@student.usm.my',
            password='OldPassword123!',
        )
        self.client.force_login(user)

        wrong = self.post_json(
            '/api/accounts/auth/change-password/',
            {
                'current_password': 'NopePassword1!',
                'password': 'BrandNewPass123!',
                'password_confirm': 'BrandNewPass123!',
            },
        )
        self.assertEqual(wrong.status_code, 400)
        self.assertIn('current_password', wrong.json()['fields'])

        good = self.post_json(
            '/api/accounts/auth/change-password/',
            {
                'current_password': 'OldPassword123!',
                'password': 'BrandNewPass123!',
                'password_confirm': 'BrandNewPass123!',
            },
        )
        self.assertEqual(good.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password('BrandNewPass123!'))

    def test_login_accepts_email_identifier(self):
        User.objects.create_user(
            username='emailuser',
            email='emailuser@student.usm.my',
            password='SecurePass123!',
        )
        res = self.post_json(
            '/api/accounts/auth/login/',
            {'username': 'emailuser@student.usm.my', 'password': 'SecurePass123!'},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['username'], 'emailuser')

    def test_login_is_throttled_after_repeated_failures(self):
        User.objects.create_user(
            username='throttle',
            email='throttle@student.usm.my',
            password='SecurePass123!',
        )
        for _ in range(5):
            self.post_json(
                '/api/accounts/auth/login/',
                {'username': 'throttle', 'password': 'WrongPassword'},
            )

        limited = self.post_json(
            '/api/accounts/auth/login/',
            {'username': 'throttle', 'password': 'WrongPassword'},
        )
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.json()['code'], 'throttled')


class StudentApprovalTests(TestCase):
    """Administrators approve self-registered students before they can sign in."""

    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_user(
            username='approval_admin',
            password='TestPassword123!',
            email='approval-admin@usm.my',
            role='admin',
        )
        self.lecturer = User.objects.create_user(
            username='approval_lecturer',
            password='TestPassword123!',
            email='approval-lecturer@usm.my',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='pending_student',
            password='TestPassword123!',
            email='pending@student.usm.my',
            role='student',
            email_verified=False,
            email_verified_at=None,
        )

    def approve(self, user_id):
        return self.client.post(f'/api/accounts/admin/students/{user_id}/verify/')

    def test_pending_student_cannot_sign_in(self):
        res = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'pending_student', 'password': 'TestPassword123!'},
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()['code'], 'email_not_verified')

    def test_admin_can_approve_student_then_student_can_sign_in(self):
        self.client.force_login(self.admin)
        res = self.approve(self.student.id)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body['code'], 'account_approved')
        self.assertTrue(body['email_verified'])

        self.student.refresh_from_db()
        self.assertTrue(self.student.email_verified)
        self.assertIsNotNone(self.student.email_verified_at)

        self.client.logout()
        login = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'pending_student', 'password': 'TestPassword123!'},
            content_type='application/json',
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.json()['role'], 'student')

    def test_approval_is_idempotent(self):
        self.client.force_login(self.admin)
        self.assertEqual(self.approve(self.student.id).status_code, 200)
        self.student.refresh_from_db()
        approved_at = self.student.email_verified_at

        self.assertEqual(self.approve(self.student.id).status_code, 200)
        self.student.refresh_from_db()
        self.assertEqual(self.student.email_verified_at, approved_at)

    def test_non_admin_cannot_approve(self):
        for user in (self.student, self.lecturer):
            self.client.force_login(user)
            self.assertEqual(self.approve(self.student.id).status_code, 403)
            self.student.refresh_from_db()
            self.assertFalse(self.student.email_verified)

    def test_only_students_can_be_approved(self):
        self.client.force_login(self.admin)
        self.assertEqual(self.approve(self.lecturer.id).status_code, 404)


class SeedMyMentorCommandTests(TestCase):
    @override_settings(DEBUG=True)
    def test_seed_mymentor_creates_25_users_and_linked_domain_data(self):
        from django.core.management import call_command
        from consultation.models import PostConsultationRecord
        from notifications.models import Escalation, Notification, SemesterRequirement
        from scheduling.models import Appointment, AvailabilitySlot
        from sentiment.models import SentimentAnalysisResult

        call_command('seed_mymentor', '--reset')

        self.assertEqual(User.objects.count(), 25)
        self.assertEqual(User.objects.filter(role=User.Role.ADMIN).count(), 1)
        self.assertEqual(User.objects.filter(role=User.Role.LECTURER).count(), 4)
        self.assertEqual(User.objects.filter(role=User.Role.STUDENT).count(), 20)
        self.assertEqual(User.objects.filter(email_verified=True).count(), 25)
        from accounts.models import CourseGrade, StudentProfile
        self.assertEqual(StudentProfile.objects.count(), 20)
        # 5 Y1S1 students have 0 completed semesters; 5 Y2 (2 sems=40), 5 Y3 (4 sems=80), 5 Y4 (6 sems=120) -> 240 grades
        self.assertEqual(StudentProfile.objects.filter(year_of_study=1, gpa__isnull=True, cgpa__isnull=True).count(), 5)
        self.assertEqual(StudentProfile.objects.filter(gpa__isnull=False, cgpa__isnull=False).count(), 15)
        self.assertEqual(CourseGrade.objects.count(), 240)
        # Verify every senior student's GPA matches their latest semester and CGPA matches all semesters
        for profile in StudentProfile.objects.filter(gpa__isnull=False).select_related('student'):
            all_grades = list(CourseGrade.objects.filter(student=profile.student))
            latest_sem = f'Semester {(profile.year_of_study - 1) * 2}'
            latest_grades = [g for g in all_grades if g.semester == latest_sem]
            self.assertEqual(profile.gpa, CourseGrade.compute_gpa(latest_grades))
            self.assertEqual(profile.cgpa, CourseGrade.compute_gpa(all_grades))

        for lecturer in User.objects.filter(role=User.Role.LECTURER):
            self.assertEqual(lecturer.advisees.count(), 5)

        self.assertEqual(SemesterRequirement.objects.filter(is_active=True).count(), 1)
        self.assertTrue(AvailabilitySlot.objects.exists())
        self.assertTrue(Appointment.objects.exists())
        self.assertTrue(PostConsultationRecord.objects.exists())
        self.assertTrue(SentimentAnalysisResult.objects.filter(label='Positive').exists())
        self.assertTrue(SentimentAnalysisResult.objects.filter(label='Neutral').exists())
        self.assertTrue(SentimentAnalysisResult.objects.filter(label='Concerning', is_at_risk=True).exists())

        for esc_status in ('PENDING_ADVISOR', 'SENT_TO_DEAN', 'RESOLVED'):
            qs = Escalation.objects.filter(status=esc_status)
            self.assertTrue(qs.exists(), f'Missing escalation status {esc_status}')
            self.assertTrue(qs.filter(student__isnull=False, advisor__isnull=False).exists())
        self.assertFalse(Escalation.objects.filter(status='PENDING_ADMIN').exists())

        for ntype in (
            'SLOT_AVAILABLE',
            'APPOINTMENT_BOOKED',
            'MEETING_24H',
            'SUMMARY_PENDING',
            'REFLECTION_SUBMITTED',
            'NON_COMPLIANCE',
            'ESCALATION_NOTICE',
        ):
            qs = Notification.objects.filter(notification_type=ntype)
            self.assertTrue(qs.exists(), f'Missing notification type {ntype}')
            self.assertTrue(qs.filter(recipient__isnull=False).exists())

    @override_settings(DEBUG=True)
    def test_seed_mymentor_is_idempotent_and_resets_with_protected_appointments(self):
        from django.core.management import call_command

        call_command('seed_mymentor', '--reset')
        call_command('seed_mymentor')
        self.assertEqual(User.objects.count(), 25)

        call_command('seed_mymentor', '--reset')
        self.assertEqual(User.objects.count(), 25)

    def test_seed_mymentor_reset_requires_force_when_debug_false(self):
        from django.core.management import call_command
        from django.core.management.base import CommandError
        from django.test import override_settings

        with override_settings(DEBUG=False):
            with self.assertRaises(CommandError):
                call_command('seed_mymentor', '--reset')

            call_command('seed_mymentor', '--reset', '--force')
            self.assertEqual(User.objects.count(), 25)

    @override_settings(DEBUG=True)
    def test_seed_mymentor_handles_slot_with_cancelled_and_active_appointment(self):
        from django.core.management import call_command
        from scheduling.models import Appointment, AvailabilitySlot

        call_command('seed_mymentor', '--reset')
        slot = AvailabilitySlot.objects.filter(
            appointments__status=Appointment.Status.CANCELLED
        ).first()
        other_student = User.objects.filter(role=User.Role.STUDENT).last()
        Appointment.objects.create(
            student=other_student,
            slot=slot,
            purpose='Rebooked on same slot',
            status=Appointment.Status.SCHEDULED,
        )

        call_command('seed_mymentor')
        self.assertEqual(User.objects.count(), 25)


class AdminOverviewSentimentTests(TestCase):
    def setUp(self):
        from datetime import date, time
        from consultation.models import PostConsultationRecord
        from scheduling.models import Appointment, AvailabilitySlot
        from sentiment.models import SentimentAnalysisResult

        self.admin = User.objects.create_user(
            username='sent_admin',
            password='TestPassword123!',
            email='sent-admin@usm.my',
            role='admin',
        )
        self.lecturer = User.objects.create_user(
            username='sent_lecturer',
            password='TestPassword123!',
            email='sent-lecturer@usm.my',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='sent_student',
            password='TestPassword123!',
            email='sent-student@student.usm.my',
            role='student',
        )

        slot1 = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=date(2026, 12, 1),
            start_time=time(10, 0),
            end_time=time(10, 30),
        )
        slot2 = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=date(2026, 12, 2),
            start_time=time(10, 0),
            end_time=time(10, 30),
        )
        appt1 = Appointment.objects.create(
            student=self.student,
            slot=slot1,
            purpose='Check progress',
            status=Appointment.Status.COMPLETED,
        )
        appt2 = Appointment.objects.create(
            student=self.student,
            slot=slot2,
            purpose='Follow up',
            status=Appointment.Status.COMPLETED,
        )
        self.rec_analyzed = PostConsultationRecord.objects.create(
            appointment_id=appt1.id,
            lecturer=self.lecturer,
            student=self.student,
            student_feedback='I feel overwhelmed and stressed about my grades.',
            status='COMPLETED',
        )
        self.rec_unanalyzed = PostConsultationRecord.objects.create(
            appointment_id=appt2.id,
            lecturer=self.lecturer,
            student=self.student,
            student_feedback='Session was helpful.',
            status='COMPLETED',
        )
        SentimentAnalysisResult.objects.create(
            consultation=self.rec_analyzed,
            analyzed_text=self.rec_analyzed.student_feedback,
            compound_score=-0.65,
            label='Concerning',
            is_at_risk=True,
        )

    def test_admin_overview_includes_sentiment_summary_and_feedback_fields(self):
        self.client.force_login(self.admin)
        res = self.client.get('/api/accounts/admin/overview/')
        self.assertEqual(res.status_code, 200)
        body = res.json()

        self.assertEqual(
            body['analytics']['sentiment'],
            {
                'analyzed': 1,
                'positive': 0,
                'neutral': 0,
                'concerning': 1,
                'at_risk': 1,
            },
        )

        by_id = {item['id']: item for item in body['recent_feedback']}
        analyzed = by_id[self.rec_analyzed.id]
        self.assertEqual(analyzed['sentiment_label'], 'Concerning')
        self.assertEqual(analyzed['sentiment_score'], -0.65)
        self.assertTrue(analyzed['is_at_risk'])

        unanalyzed = by_id[self.rec_unanalyzed.id]
        self.assertIsNone(unanalyzed['sentiment_label'])
        self.assertIsNone(unanalyzed['sentiment_score'])
        self.assertFalse(unanalyzed['is_at_risk'])

    def test_non_admin_cannot_access_admin_overview(self):
        for user in (self.student, self.lecturer):
            self.client.force_login(user)
            self.assertEqual(self.client.get('/api/accounts/admin/overview/').status_code, 403)
