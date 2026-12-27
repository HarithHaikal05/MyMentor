from datetime import timedelta
from io import StringIO

from django.contrib import admin
from django.core.management import call_command
from django.test import RequestFactory, TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from consultation.serializers import StudentSubmissionSerializer
from notifications.models import Escalation, SemesterRequirement
from scheduling.models import Appointment, AvailabilitySlot

from .admin import AuditLogAdmin, CourseGradeAdmin, CustomUserAdmin
from .models import AuditLog, CourseGrade, StudentProfile, User


class AuditValidationAndSeedTests(APITestCase):
    def setUp(self):
        today = timezone.localdate()
        self.semester = SemesterRequirement.objects.create(
            semester_name='Audit Test Semester',
            start_date=today - timedelta(days=65),
            end_date=today + timedelta(days=60),
            min_sessions=2,
            is_active=True,
        )
        self.admin = User.objects.create_user(
            username='audit_admin',
            email='audit.admin@usm.my',
            password='Password123!',
            role=User.Role.ADMIN,
            is_staff=True,
            is_superuser=True,
            email_verified=True,
        )
        self.lecturer = User.objects.create_user(
            username='audit_lec',
            email='audit.lec@usm.my',
            password='Password123!',
            role=User.Role.LECTURER,
            first_name='Dr.',
            last_name='Audit',
            email_verified=True,
        )
        self.student = User.objects.create_user(
            username='audit_stu',
            email='audit.stu@student.usm.my',
            password='Password123!',
            role=User.Role.STUDENT,
            first_name='Ali',
            last_name='Test',
            assigned_advisor=self.lecturer,
            email_verified=True,
        )

    def _next_weekday(self, days_ahead=7):
        d = timezone.localdate() + timedelta(days=days_ahead)
        while d.weekday() >= 5:
            d += timedelta(days=1)
        return d

    def test_audit_log_immutability_and_readonly_admin(self):
        entry = AuditLog.objects.create(
            actor=self.admin,
            actor_username=self.admin.username,
            action=AuditLog.Action.LOGIN,
            target=f'User:{self.admin.username}',
        )
        with self.assertRaises(ValueError):
            entry.target = 'tampered'
            entry.save()
        with self.assertRaises(ValueError):
            entry.delete()

        rf = RequestFactory()
        request = rf.get('/admin/accounts/auditlog/')
        request.user = self.admin
        model_admin = AuditLogAdmin(AuditLog, admin.site)
        self.assertFalse(model_admin.has_add_permission(request))
        self.assertFalse(model_admin.has_change_permission(request, entry))
        self.assertFalse(model_admin.has_delete_permission(request, entry))
        self.assertEqual(model_admin.get_actions(request), {})

    def test_audit_trail_captures_auth_accounts_booking_grades_and_notifications(self):
        # Failed login + successful login + logout
        self.assertEqual(
            self.client.post(
                '/api/accounts/auth/login/',
                {'username': 'audit_stu', 'password': 'WrongPassword'},
                format='json',
            ).status_code,
            401,
        )
        login_res = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'audit_stu', 'password': 'Password123!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertEqual(self.client.post('/api/accounts/auth/logout/').status_code, 200)

        # Signup -> approve -> assign advisor
        signup_res = self.client.post(
            '/api/accounts/auth/signup/',
            {
                'full_name': 'Siti Aisyah',
                'email': 'siti.audit@student.usm.my',
                'username': 'siti_audit',
                'password': 'StrongPassword123!',
                'password_confirm': 'StrongPassword123!',
                'agree_terms': True,
            },
            format='json',
        )
        self.assertEqual(signup_res.status_code, 201)
        new_stu = User.objects.get(username='siti_audit')

        self.client.force_login(self.admin)
        self.assertEqual(
            self.client.post(f'/api/accounts/admin/students/{new_stu.id}/verify/').status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/accounts/admin/students/{new_stu.id}/advisor/',
                {'assigned_advisor_id': self.lecturer.id},
                format='json',
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f'/api/accounts/admin/students/{new_stu.id}/profile/',
                {
                    'grades': [
                        {
                            'course_code': 'CPT111',
                            'course_name': 'Programming',
                            'semester': 'Semester 1',
                            'grade': 'A',
                            'credit_hours': 3,
                        }
                    ]
                },
                format='json',
            ).status_code,
            200,
        )

        # Student profile update
        self.client.force_login(self.student)
        self.assertEqual(
            self.client.patch(
                '/api/accounts/profile/',
                {'programme': 'Software Engineering'},
                format='json',
            ).status_code,
            200,
        )

        # Booking create -> reject -> create -> accept -> cancel
        slot1_date = self._next_weekday(7)
        slot2_date = slot1_date + timedelta(days=1)
        while slot2_date.weekday() >= 5:
            slot2_date += timedelta(days=1)
        slot1 = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=slot1_date,
            start_time='10:00:00',
            end_time='11:00:00',
            is_active=True,
        )
        slot2 = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=slot2_date,
            start_time='10:00:00',
            end_time='11:00:00',
            is_active=True,
        )
        self.client.force_authenticate(user=self.student)
        b1 = self.client.post(
            '/api/scheduling/appointments/',
            {'slot': slot1.id, 'purpose': 'Discuss study plan'},
            format='json',
        )
        self.assertEqual(b1.status_code, 201)

        self.client.force_authenticate(user=self.lecturer)
        self.assertEqual(
            self.client.post(
                f"/api/scheduling/appointments/{b1.data['id']}/reject/",
                {'reason': 'Clash with meeting', 'reopen': True},
                format='json',
            ).status_code,
            200,
        )

        self.client.force_authenticate(user=self.student)
        b2 = self.client.post(
            '/api/scheduling/appointments/',
            {'slot': slot2.id, 'purpose': 'Review coursework'},
            format='json',
        )
        self.assertEqual(b2.status_code, 201)

        self.client.force_authenticate(user=self.lecturer)
        self.assertEqual(
            self.client.post(
                f"/api/scheduling/appointments/{b2.data['id']}/accept/",
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/scheduling/appointments/{b2.data['id']}/cancel/",
                {'cancellation_reason': 'Rescheduling next week'},
                format='json',
            ).status_code,
            200,
        )

        # Reminders, broadcast, escalation create -> send to dean -> resolve
        self.assertEqual(
            self.client.post(
                '/api/notifications/alerts/send_reminder/',
                {
                    'recipient_name': 'Ali Test',
                    'recipient_email': self.student.email,
                    'title': 'Reminder',
                    'message': 'Please book a slot.',
                },
                format='json',
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                '/api/notifications/alerts/broadcast/',
                {'target_scope': 'all', 'title': 'Notice', 'message': 'Check your schedule.'},
                format='json',
            ).status_code,
            201,
        )
        esc_res = self.client.post(
            '/api/notifications/escalations/check_compliance/',
            {'student_id': self.student.id},
            format='json',
        )
        self.assertEqual(esc_res.status_code, 201)
        esc_id = esc_res.data['escalation']['id']
        self.assertEqual(
            self.client.post(
                f'/api/notifications/escalations/{esc_id}/confirm_and_escalate/',
                {'advisor_notes': 'No response after reminders.'},
                format='json',
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f'/api/notifications/escalations/{esc_id}/resolve/',
                {'advisor_notes': 'Resolved after meeting.'},
                format='json',
            ).status_code,
            200,
        )

        recorded_actions = set(AuditLog.objects.values_list('action', flat=True))
        expected = {
            AuditLog.Action.LOGIN_FAILED,
            AuditLog.Action.LOGIN,
            AuditLog.Action.LOGOUT,
            AuditLog.Action.REGISTER,
            AuditLog.Action.USER_APPROVED,
            AuditLog.Action.ADVISOR_ASSIGNED,
            AuditLog.Action.GRADE_UPDATED,
            AuditLog.Action.PROFILE_UPDATED,
            AuditLog.Action.BOOKING_CREATED,
            AuditLog.Action.BOOKING_REJECTED,
            AuditLog.Action.BOOKING_ACCEPTED,
            AuditLog.Action.BOOKING_CANCELLED,
            AuditLog.Action.REMINDER_SENT,
            AuditLog.Action.BROADCAST_SENT,
            AuditLog.Action.ESCALATION_CREATED,
            AuditLog.Action.ESCALATION_SENT_TO_DEAN,
            AuditLog.Action.ESCALATION_RESOLVED,
        }
        self.assertTrue(expected.issubset(recorded_actions), expected - recorded_actions)

    def test_django_admin_hooks_record_audit_logs(self):
        rf = RequestFactory()
        req = rf.post('/admin/')
        req.user = self.admin

        unverified = User.objects.create_user(
            username='admin_hook_stu',
            email='admin.hook@student.usm.my',
            password='Password123!',
            role=User.Role.STUDENT,
            email_verified=False,
        )
        user_admin = CustomUserAdmin(User, admin.site)
        unverified.email_verified = True
        unverified.assigned_advisor = self.lecturer
        user_admin.save_model(req, unverified, form=None, change=True)

        grade = CourseGrade(
            student=unverified,
            course_code='CPT112',
            course_name='Discrete Structures',
            semester='Semester 1',
            grade='B+',
            credit_hours=4,
        )
        grade_admin = CourseGradeAdmin(CourseGrade, admin.site)
        grade_admin.save_model(req, grade, form=None, change=False)
        grade_admin.delete_model(req, grade)

        actions = list(AuditLog.objects.values_list('action', flat=True))
        self.assertIn(AuditLog.Action.USER_APPROVED, actions)
        self.assertIn(AuditLog.Action.ADVISOR_ASSIGNED, actions)
        self.assertEqual(actions.count(AuditLog.Action.GRADE_UPDATED), 2)

    def test_strict_input_validation(self):
        # Name with digits rejected on signup API
        bad_signup = self.client.post(
            '/api/accounts/auth/signup/',
            {
                'full_name': 'Ali 123',
                'email': 'ali123@student.usm.my',
                'username': 'ali_bad_name',
                'password': 'StrongPassword123!',
                'password_confirm': 'StrongPassword123!',
                'agree_terms': True,
            },
            format='json',
        )
        self.assertEqual(bad_signup.status_code, 400)
        self.assertIn('full_name', bad_signup.json()['fields'])

        # Profile strict type & range checks
        self.client.force_login(self.admin)
        admin_url = f'/api/accounts/admin/students/{self.student.id}/profile/'
        for bad_payload in (
            {'year_of_study': True},
            {'year_of_study': 9},
            {'programme': ['not', 'a', 'string']},
            {
                'grades': [
                    {
                        'course_code': 'CPT111',
                        'course_name': 'Prog',
                        'semester': 'Semester 1',
                        'grade': 'A',
                        'credit_hours': True,
                    }
                ]
            },
            {
                'grades': [
                    {
                        'course_code': 111,
                        'course_name': 'Prog',
                        'semester': 'Semester 1',
                        'grade': 'A',
                        'credit_hours': 3,
                    }
                ]
            },
        ):
            res = self.client.patch(admin_url, bad_payload, format='json')
            self.assertEqual(res.status_code, 400, f'Expected 400 for {bad_payload}')

        # Notifications strict email/type checks
        self.client.force_authenticate(user=self.lecturer)
        self.assertEqual(
            self.client.post(
                '/api/notifications/alerts/send_reminder/',
                {
                    'recipient_name': 'Ali',
                    'recipient_email': 'not-an-email',
                    'title': 'Hi',
                    'message': 'Body',
                },
                format='json',
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                '/api/notifications/alerts/send_reminder/',
                {
                    'recipient_name': ['Ali'],
                    'recipient_email': self.student.email,
                    'title': 'Hi',
                    'message': 'Body',
                },
                format='json',
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                '/api/notifications/alerts/broadcast/',
                {
                    'target_scope': 'year',
                    'year_of_study': True,
                    'title': 'Hi',
                    'message': 'Body',
                },
                format='json',
            ).status_code,
            400,
        )

        # Consultation serializer rejects whitespace-only reflection/feedback
        bad_consult = StudentSubmissionSerializer(
            data={'student_reflection': '   ', 'student_feedback': '   ', 'answers': []}
        )
        self.assertFalse(bad_consult.is_valid())

    def test_seed_reset_preserves_extra_users_and_uses_weekdays_with_tiers(self):
        extra = User.objects.create_user(
            username='extra_test_user',
            email='extra.test@student.usm.my',
            password='Password123!',
            role=User.Role.STUDENT,
            email_verified=True,
        )
        call_command('seed_mymentor', '--reset', '--force', stdout=StringIO())

        # Non-demo user survives reset untouched
        self.assertTrue(User.objects.filter(pk=extra.pk, username='extra_test_user').exists())

        # Zero weekend slots
        weekend_count = sum(
            1 for d in AvailabilitySlot.objects.values_list('date', flat=True) if d.weekday() >= 5
        )
        self.assertEqual(weekend_count, 0)

        # Every demo lecturer has 2 Green (2/2), 2 Orange (1/2), 1 Red (0/2) mentees
        demo_lecturers = User.objects.filter(username__in=('Ahmad', 'dr_nadia', 'dr_farah', 'dr_lim'))
        self.assertEqual(demo_lecturers.count(), 4)
        for lec in demo_lecturers:
            counts = sorted(
                Appointment.objects.filter(
                    student=stu,
                    slot__lecturer=lec,
                    status=Appointment.Status.COMPLETED,
                ).count()
                for stu in User.objects.filter(assigned_advisor=lec, role=User.Role.STUDENT)
            )
            self.assertEqual(counts, [0, 1, 1, 2, 2], f'Unexpected tier counts for {lec.username}: {counts}')
