from io import StringIO
from django.core.management import call_command
from rest_framework import status
from rest_framework.test import APITestCase

from notifications.models import Escalation, Notification, SemesterRequirement


class Module4NotificationsAPITests(APITestCase):
    def setUp(self):
        self.semester = SemesterRequirement.objects.create(
            semester_name="Semester 1 · 2026/2027",
            start_date="2026-10-12",
            end_date="2027-01-22",
            reminder_deadline="2027-01-15",
            min_sessions=2,
            is_active=True,
        )

    def test_create_and_list_semester_requirement(self):
        payload = {
            "semester_name": "Semester 2 · 2026/2027",
            "start_date": "2027-03-01",
            "end_date": "2027-06-20",
            "reminder_deadline": "2027-06-10",
            "min_sessions": 2,
            "is_active": False,
        }
        response = self.client.post("/api/notifications/semesters/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(SemesterRequirement.objects.count(), 2)

    def test_send_reminder_filter_by_role_and_mark_as_read(self):
        payload = {
            "recipient_name": "Aina Rahman",
            "recipient_email": "aina@student.usm.my",
            "recipient_role": "STUDENT",
            "notification_type": "MEETING_24H",
            "title": "Upcoming consultation reminder",
            "message": "Your session is tomorrow at 10:00 AM.",
        }
        send_res = self.client.post(
            "/api/notifications/alerts/send_reminder/", payload, format="json"
        )
        self.assertIn(send_res.status_code, (status.HTTP_200_OK, status.HTTP_201_CREATED))

        list_res = self.client.get("/api/notifications/alerts/?recipient_role=STUDENT")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)
        alert_id = list_res.data[0]["id"]
        self.assertFalse(list_res.data[0]["is_read"])

        read_res = self.client.post(f"/api/notifications/alerts/{alert_id}/mark_as_read/")
        self.assertEqual(read_res.status_code, status.HTTP_200_OK)
        self.assertTrue(Notification.objects.get(id=alert_id).is_read)

    def test_compliant_student_does_not_create_escalation(self):
        payload = {
            "student_name": "Aina Rahman",
            "student_email": "aina@student.usm.my",
            "advisor_name": "Dr. Nadia",
            "advisor_email": "nadia@usm.my",
            "completed_sessions": 2,
        }
        response = self.client.post(
            "/api/notifications/escalations/check_compliance/", payload, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(Escalation.objects.count(), 0)

    def test_non_compliant_student_creates_pending_escalation_and_escalates_to_dean(self):
        payload = {
            "student_name": "Siti Lim",
            "student_email": "siti@student.usm.my",
            "advisor_name": "Dr. Nadia",
            "advisor_email": "nadia@usm.my",
            "completed_sessions": 0,
        }
        check_res = self.client.post(
            "/api/notifications/escalations/check_compliance/", payload, format="json"
        )
        self.assertIn(check_res.status_code, (status.HTTP_200_OK, status.HTTP_201_CREATED))
        self.assertEqual(Escalation.objects.count(), 1)

        case = Escalation.objects.first()
        self.assertEqual(case.status, "PENDING_ADVISOR")

        escalate_res = self.client.post(
            f"/api/notifications/escalations/{case.id}/confirm_and_escalate/",
            {"advisor_notes": "Student missed both scheduled follow-ups."},
            format="json",
        )
        self.assertEqual(escalate_res.status_code, status.HTTP_200_OK)

        case.refresh_from_db()
        self.assertEqual(case.status, "SENT_TO_DEAN")
        self.assertIn("missed both", case.advisor_notes)

    def test_advisor_can_resolve_excused_escalation(self):
        payload = {
            "student_name": "Amir Hassan",
            "student_email": "amir@student.usm.my",
            "advisor_name": "Dr. Nadia",
            "advisor_email": "nadia@usm.my",
            "completed_sessions": 1,
        }
        self.client.post(
            "/api/notifications/escalations/check_compliance/", payload, format="json"
        )
        case = Escalation.objects.first()

        resolve_res = self.client.post(
            f"/api/notifications/escalations/{case.id}/resolve/",
            {"advisor_notes": "Medical leave verified by school office."},
            format="json",
        )
        self.assertEqual(resolve_res.status_code, status.HTTP_200_OK)

        case.refresh_from_db()
        self.assertEqual(case.status, "RESOLVED")

    def test_scheduled_reminders_management_command_demo(self):
        out = StringIO()
        call_command("send_scheduled_reminders", "--demo", stdout=out)
        self.assertIn("Notifications sent:", out.getvalue())
        self.assertGreaterEqual(Notification.objects.count(), 3)


class NotificationSchemaTests(APITestCase):
    def setUp(self):
        self.semester = SemesterRequirement.objects.create(
            semester_name="Semester 1 · 2026/2027",
            start_date="2026-10-12",
            end_date="2027-01-22",
            reminder_deadline="2027-01-15",
            min_sessions=2,
            is_active=True,
        )

    def test_notification_supports_all_new_types_and_nullable_fks(self):
        from datetime import time, timedelta
        from django.contrib.auth import get_user_model
        from django.utils import timezone
        from scheduling.models import Appointment, AvailabilitySlot

        User = get_user_model()
        lecturer = User.objects.create_user(
            username='notif_schema_lec',
            email='notif-lec@usm.my',
            password='TestPassword123!',
            role='lecturer',
        )
        student = User.objects.create_user(
            username='notif_schema_stu',
            email='notif-stu@student.usm.my',
            password='TestPassword123!',
            role='student',
            assigned_advisor=lecturer,
        )
        slot = AvailabilitySlot.objects.create(
            lecturer=lecturer,
            date=timezone.localdate() + timedelta(days=2),
            start_time=time(10, 0),
            end_time=time(11, 0),
        )
        appointment = Appointment.objects.create(
            student=student,
            slot=slot,
            purpose='Schema check',
        )

        new_types = (
            'SLOT_AVAILABLE',
            'APPOINTMENT_BOOKED',
            'MEETING_24H',
            'SUMMARY_PENDING',
            'REFLECTION_SUBMITTED',
            'NON_COMPLIANCE',
            'ESCALATION_NOTICE',
        )
        for idx, ntype in enumerate(new_types):
            notif = Notification(
                recipient=student,
                appointment=appointment,
                recipient_name='Student',
                recipient_email='notif-stu@student.usm.my',
                recipient_role='STUDENT',
                notification_type=ntype,
                title=f'Test {idx}',
                message='Body',
            )
            notif.full_clean()
            notif.save()
            self.assertEqual(notif.recipient_id, student.id)
            self.assertEqual(notif.appointment_id, appointment.id)

        legacy = Notification(
            recipient=None,
            appointment=None,
            recipient_name='Legacy User',
            recipient_email='legacy@student.usm.my',
            recipient_role='STUDENT',
            notification_type='GENERAL',
            title='Legacy',
            message='No FK',
        )
        legacy.full_clean()
        legacy.save()
        self.assertIsNone(legacy.recipient_id)
        self.assertIsNone(legacy.appointment_id)

    def test_escalation_supports_pending_admin_and_nullable_fks(self):
        from django.contrib.auth import get_user_model
        from notifications.serializers import EscalationSerializer

        User = get_user_model()
        lecturer = User.objects.create_user(
            username='esc_schema_lec',
            email='esc-lec@usm.my',
            password='TestPassword123!',
            role='lecturer',
        )
        student = User.objects.create_user(
            username='esc_schema_stu',
            email='esc-stu@student.usm.my',
            password='TestPassword123!',
            role='student',
            assigned_advisor=lecturer,
        )

        esc = Escalation(
            semester=self.semester,
            student=student,
            advisor=lecturer,
            student_name='Esc Student',
            student_email='esc-stu@student.usm.my',
            advisor_name='Esc Advisor',
            advisor_email='esc-lec@usm.my',
            completed_sessions=1,
            status='PENDING_ADMIN',
        )
        esc.full_clean()
        esc.save()

        data = EscalationSerializer(esc).data
        self.assertEqual(data['student'], student.id)
        self.assertEqual(data['advisor'], lecturer.id)
        self.assertEqual(data['status'], 'PENDING_ADMIN')
        self.assertEqual(data['student_name'], 'Esc Student')


class NotificationForeignKeyPopulationTests(APITestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        User = get_user_model()
        self.semester = SemesterRequirement.objects.create(
            semester_name="Semester 1 · 2026/2027",
            start_date="2026-10-12",
            end_date="2027-01-22",
            reminder_deadline="2027-01-15",
            min_sessions=2,
            is_active=True,
        )
        self.lecturer = User.objects.create_user(
            username='fk_lecturer',
            email='nadia@usm.my',
            first_name='Dr.',
            last_name='Nadia',
            password='TestPassword123!',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='fk_student',
            email='aina@student.usm.my',
            first_name='Aina',
            last_name='Rahman',
            password='TestPassword123!',
            role='student',
            assigned_advisor=self.lecturer,
        )

    def test_api_populates_fk_links_when_users_exist_by_email(self):
        send_res = self.client.post(
            '/api/notifications/alerts/send_reminder/',
            {
                'recipient_name': 'Aina Rahman',
                'recipient_email': 'aina@student.usm.my',
                'recipient_role': 'STUDENT',
                'notification_type': 'MEETING_24H',
                'title': 'Reminder',
                'message': 'Meeting tomorrow',
            },
            format='json',
        )
        self.assertEqual(send_res.status_code, status.HTTP_201_CREATED)
        notif = Notification.objects.get(id=send_res.data['id'])
        self.assertEqual(notif.recipient_id, self.student.id)

        comp_res = self.client.post(
            '/api/notifications/escalations/check_compliance/',
            {
                'student_name': 'Aina Rahman',
                'student_email': 'aina@student.usm.my',
                'advisor_name': 'Dr. Nadia',
                'advisor_email': 'nadia@usm.my',
                'completed_sessions': 1,
            },
            format='json',
        )
        self.assertEqual(comp_res.status_code, status.HTTP_201_CREATED)
        esc = Escalation.objects.get(id=comp_res.data['escalation']['id'])
        self.assertEqual(esc.student_id, self.student.id)
        self.assertEqual(esc.advisor_id, self.lecturer.id)
        alert = Notification.objects.filter(notification_type='NON_COMPLIANCE').latest('id')
        self.assertEqual(alert.recipient_id, self.lecturer.id)

    def test_send_scheduled_reminders_links_recipient_and_appointment_fk(self):
        from datetime import time, timedelta
        from django.utils import timezone
        from consultation.models import PostConsultationRecord
        from scheduling.models import Appointment, AvailabilitySlot

        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=timezone.localdate() - timedelta(days=1),
            start_time=time(9, 0),
            end_time=time(10, 0),
        )
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose='FK reminder test',
            status=Appointment.Status.INCOMPLETE,
        )
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            status='PENDING_BOTH',
        )

        out = StringIO()
        call_command('send_scheduled_reminders', stdout=out)

        lec_notif = Notification.objects.get(
            recipient_email='nadia@usm.my',
            notification_type='SUMMARY_PENDING',
        )
        stu_notif = Notification.objects.get(
            recipient_email='aina@student.usm.my',
            notification_type='SUMMARY_PENDING',
        )
        self.assertEqual(lec_notif.recipient_id, self.lecturer.id)
        self.assertEqual(lec_notif.appointment_id, apt.id)
        self.assertEqual(stu_notif.recipient_id, self.student.id)
        self.assertEqual(stu_notif.appointment_id, apt.id)


    def test_send_reminder_rejects_invalid_fk_ids_with_400(self):
        for payload in (
            {
                'recipient_name': 'Aina Rahman',
                'recipient_email': 'aina@student.usm.my',
                'title': 'Bad recipient id',
                'message': 'Test',
                'recipient': 'abc',
            },
            {
                'recipient_name': 'Aina Rahman',
                'recipient_email': 'aina@student.usm.my',
                'title': 'Missing recipient id',
                'message': 'Test',
                'recipient': 999999,
            },
            {
                'recipient_name': 'Aina Rahman',
                'recipient_email': 'aina@student.usm.my',
                'title': 'Bad appointment id',
                'message': 'Test',
                'appointment': 'bad',
            },
            {
                'recipient_name': 'Aina Rahman',
                'recipient_email': 'aina@student.usm.my',
                'title': 'Missing appointment id',
                'message': 'Test',
                'appointment': 999999,
            },
        ):
            res = self.client.post('/api/notifications/alerts/send_reminder/', payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
