from django.contrib.auth import get_user_model
from django.test import TestCase

User = get_user_model()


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
