from datetime import timedelta, time
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from consultation.models import PostConsultationRecord
from notifications.models import Escalation, Notification, SemesterRequirement
from scheduling.models import Appointment, AvailabilitySlot
from scheduling.services import (
    book_appointment,
    create_availability,
    update_expired_appointments,
)

User = get_user_model()


class Module4NotificationsAPITests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="m4_admin",
            email="m4_admin@usm.my",
            password="password123",
            role=User.Role.ADMIN,
            first_name="Portal",
            last_name="Admin",
        )
        self.client.force_authenticate(user=self.admin)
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

    def test_two_step_escalation_notifies_admin_then_dean_and_student(self):
        admin_user = User.objects.create_user(
            username="admin_test",
            email="admin@usm.my",
            password="password123",
            role=User.Role.ADMIN,
            first_name="School",
            last_name="Admin",
        )
        lecturer = User.objects.create_user(
            username="dr_nadia_test",
            email="nadia@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Nadia",
        )
        student = User.objects.create_user(
            username="siti_test",
            email="siti@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Siti",
            last_name="Lim",
            assigned_advisor=lecturer,
        )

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
        self.assertEqual(check_res.status_code, status.HTTP_201_CREATED)
        case = Escalation.objects.first()
        self.assertEqual(case.status, "PENDING_ADVISOR")
        self.assertEqual(case.student, student)
        self.assertEqual(case.advisor, lecturer)

        # Advisor confirms non-compliance -> SENT_TO_DEAN directly + Dean & Student notified
        step1 = self.client.post(
            f"/api/notifications/escalations/{case.id}/confirm_and_escalate/",
            {
                "advisor_notes": "Student missed both scheduled follow-ups.",
                "dean_email": "dean@usm.my",
            },
            format="json",
        )
        self.assertEqual(step1.status_code, status.HTTP_200_OK)
        case.refresh_from_db()
        self.assertEqual(case.status, "SENT_TO_DEAN")
        self.assertIn("missed both", case.advisor_notes)
        self.assertIsNotNone(case.escalated_to_dean_at)

        self.assertTrue(
            Notification.objects.filter(
                recipient_email="dean@usm.my",
                recipient_role="ADMIN",
                notification_type="ESCALATION_NOTICE",
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=student,
                recipient_role="STUDENT",
                notification_type="ESCALATION_NOTICE",
            ).exists()
        )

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


class NotificationTriggersIntegrationTests(APITestCase):
    def setUp(self):
        self.lecturer = User.objects.create_user(
            username="dr_azman",
            email="azman@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Azman",
        )
        self.other_lecturer = User.objects.create_user(
            username="dr_farah",
            email="farah@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Farah",
        )
        self.student = User.objects.create_user(
            username="aina_s",
            email="aina@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Aina",
            last_name="Rahman",
            assigned_advisor=self.lecturer,
        )
        self.other_student = User.objects.create_user(
            username="danish_s",
            email="danish@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Danish",
            last_name="Ali",
            assigned_advisor=self.other_lecturer,
        )

    def _future_slot_args(self, hours_ahead=6):
        start_dt = timezone.localtime() + timedelta(hours=hours_ahead)
        end_dt = start_dt + timedelta(hours=1)
        # Avoid crossing midnight inside one test slot
        if start_dt.date() != end_dt.date():
            start_dt = start_dt.replace(hour=10, minute=0, second=0, microsecond=0) + timedelta(days=1)
            end_dt = start_dt + timedelta(hours=1)
        return start_dt.date(), start_dt.time().replace(microsecond=0), end_dt.time().replace(microsecond=0)

    def test_trigger_1_slot_available_notifies_only_assigned_mentees(self):
        slot_date = timezone.localdate() + timedelta(days=14 - timezone.localdate().weekday())
        start_time, end_time = time(10), time(11)
        create_availability(
            lecturer=self.lecturer,
            date=slot_date,
            start_time=start_time,
            end_time=end_time,
        )

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                notification_type="SLOT_AVAILABLE",
            ).exists()
        )
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.other_student,
                notification_type="SLOT_AVAILABLE",
            ).exists()
        )

    def test_trigger_2_booking_notifies_advisor(self):
        slot_date = timezone.localdate() + timedelta(days=14 - timezone.localdate().weekday())
        start_time, end_time = time(10), time(11)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=slot_date,
            start_time=start_time,
            end_time=end_time,
            is_active=True,
        )
        appointment = book_appointment(
            student=self.student,
            slot_id=slot.id,
            purpose="Course registration advice",
        )

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.lecturer,
                appointment=appointment,
                notification_type="APPOINTMENT_BOOKED",
            ).exists()
        )

    def test_trigger_3_upcoming_24h_reminder_notifies_both_without_duplicates(self):
        slot_date, start_time, end_time = self._future_slot_args(hours_ahead=6)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=slot_date,
            start_time=start_time,
            end_time=end_time,
            is_active=True,
        )
        appointment = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Mid-semester check-in",
            status=Appointment.Status.SCHEDULED,
        )

        call_command("send_scheduled_reminders", stdout=StringIO())
        call_command("send_scheduled_reminders", stdout=StringIO())

        self.assertEqual(
            Notification.objects.filter(
                recipient=self.student,
                appointment=appointment,
                notification_type="MEETING_24H",
            ).count(),
            1,
        )
        self.assertEqual(
            Notification.objects.filter(
                recipient=self.lecturer,
                appointment=appointment,
                notification_type="MEETING_24H",
            ).count(),
            1,
        )

    def test_trigger_4_ended_appointment_notifies_student_for_reflection(self):
        past_date = timezone.localdate() - timedelta(days=1)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=past_date,
            start_time="10:00:00",
            end_time="11:00:00",
            is_active=True,
        )
        appointment = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Academic review",
            status=Appointment.Status.SCHEDULED,
            verified_at=timezone.now(),
        )

        updated = update_expired_appointments()
        self.assertEqual(updated, 1)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=appointment,
                notification_type="SUMMARY_PENDING",
            ).exists()
        )

    def test_trigger_5_student_reflection_submission_notifies_advisor(self):
        past_date = timezone.localdate() - timedelta(days=1)
        slot = AvailabilitySlot.objects.create(
            lecturer=self.lecturer,
            date=past_date,
            start_time="14:00:00",
            end_time="15:00:00",
            is_active=True,
        )
        appointment = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Thesis progress",
            status=Appointment.Status.INCOMPLETE,
        )
        PostConsultationRecord.objects.create(
            appointment_id=appointment.id,
            lecturer=self.lecturer,
            student=self.student,
        )

        self.client.force_authenticate(user=self.student)
        res = self.client.post(
            f"/api/consultation/{appointment.id}/student/",
            {
                "student_reflection": "I will finish chapter 2 this week.",
                "student_feedback": "Very helpful guidance from my advisor.",
                "answers": [],
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.lecturer,
                appointment=appointment,
                notification_type="REFLECTION_SUBMITTED",
            ).exists()
        )

    def test_authenticated_user_only_sees_own_notifications(self):
        Notification.objects.create(
            recipient=self.student,
            recipient_name="Aina Rahman",
            recipient_email=self.student.email,
            recipient_role="STUDENT",
            notification_type="GENERAL",
            title="Private Aina alert",
            message="Only for Aina.",
        )
        Notification.objects.create(
            recipient=self.other_student,
            recipient_name="Danish Ali",
            recipient_email=self.other_student.email,
            recipient_role="STUDENT",
            notification_type="GENERAL",
            title="Private Danish alert",
            message="Only for Danish.",
        )

        self.client.force_authenticate(user=self.student)
        res = self.client.get("/api/notifications/alerts/?recipient_role=STUDENT")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        titles = [item["title"] for item in res.data]
        self.assertEqual(titles, ["Private Aina alert"])


class ParallelBackendAPITests(APITestCase):
    def setUp(self):
        today = timezone.localdate()
        self.semester = SemesterRequirement.objects.create(
            semester_name="Semester 1 · 2026/2027",
            start_date=today - timedelta(days=30),
            end_date=today + timedelta(days=60),
            reminder_deadline=today + timedelta(days=50),
            min_sessions=2,
            is_active=True,
        )
        self.admin = User.objects.create_user(
            username="admin_p",
            email="admin_p@usm.my",
            password="password123",
            role=User.Role.ADMIN,
            first_name="Admin",
            last_name="One",
        )
        self.lecturer = User.objects.create_user(
            username="lec_p",
            email="lec_p@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Rahman",
        )
        self.other_lecturer = User.objects.create_user(
            username="lec_p2",
            email="lec_p2@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Mei",
        )
        self.student = User.objects.create_user(
            username="stu_p",
            email="stu_p@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Ali",
            last_name="Hassan",
            assigned_advisor=self.lecturer,
        )
        self.other_student = User.objects.create_user(
            username="stu_p2",
            email="stu_p2@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Siti",
            last_name="Zainab",
            assigned_advisor=self.other_lecturer,
        )

    def _slot(self, lecturer=None, days_offset=2, start="10:00:00", end="11:00:00"):
        return AvailabilitySlot.objects.create(
            lecturer=lecturer or self.lecturer,
            date=timezone.localdate() + timedelta(days=days_offset),
            start_time=start,
            end_time=end,
            is_active=True,
        )

    def test_accept_and_reject_appointment_notify_student(self):
        slot1 = self._slot(days_offset=7-timezone.localdate().weekday())
        apt1 = Appointment.objects.create(
            student=self.student,
            slot=slot1,
            purpose="Course selection",
        )
        self.client.force_authenticate(user=self.lecturer)
        acc_res = self.client.post(f"/api/scheduling/appointments/{apt1.id}/accept/")
        self.assertEqual(acc_res.status_code, status.HTTP_200_OK)
        self.assertEqual(acc_res.data["booking_status"], "accepted")
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt1,
                notification_type="APPOINTMENT_STATUS",
                title__icontains="confirmed",
            ).exists()
        )

        slot2 = self._slot(days_offset=3)
        apt2 = Appointment.objects.create(
            student=self.student,
            slot=slot2,
            purpose="Thesis check",
        )
        rej_res = self.client.post(
            f"/api/scheduling/appointments/{apt2.id}/reject/",
            {"reason": "Faculty meeting conflict."},
            format="json",
        )
        self.assertEqual(rej_res.status_code, status.HTTP_200_OK)
        self.assertEqual(rej_res.data["booking_status"], "rejected")
        self.assertEqual(rej_res.data["status"], "cancelled")
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt2,
                notification_type="APPOINTMENT_STATUS",
                title__icontains="declined",
            ).exists()
        )

    def test_mark_attendance_attended_vs_not_attended(self):
        slot1 = self._slot(days_offset=-1)
        apt1 = Appointment.objects.create(
            student=self.student,
            slot=slot1,
            purpose="Review 1", booking_status="accepted",
        )
        self.client.force_authenticate(user=self.lecturer)
        att_res = self.client.post(
            f"/api/scheduling/appointments/{apt1.id}/attendance/",
            {"attendance_status": "attended"},
            format="json",
        )
        self.assertEqual(att_res.status_code, status.HTTP_200_OK)
        self.assertEqual(att_res.data["attendance_status"], "attended")
        self.assertEqual(att_res.data["status"], "incomplete")
        self.assertTrue(PostConsultationRecord.objects.filter(appointment_id=apt1.id).exists())
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt1,
                notification_type="SUMMARY_PENDING",
            ).exists()
        )

        slot2 = self._slot(days_offset=-2)
        apt2 = Appointment.objects.create(
            student=self.student,
            slot=slot2,
            purpose="Review 2", booking_status="accepted",
        )
        abs_res = self.client.post(
            f"/api/scheduling/appointments/{apt2.id}/attendance/",
            {"attendance_status": "not_attended"},
            format="json",
        )
        self.assertEqual(abs_res.status_code, status.HTTP_200_OK)
        self.assertEqual(abs_res.data["attendance_status"], "not_attended")
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt2,
                notification_type="SUMMARY_PENDING",
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt2,
                notification_type="APPOINTMENT_STATUS",
                title__icontains="not attended",
            ).exists()
        )

    def test_cancel_appointment_notifies_other_party(self):
        slot = self._slot(days_offset=4)
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Academic planning",
        )
        self.client.force_authenticate(user=self.student)
        res = self.client.post(
            f"/api/scheduling/appointments/{apt.id}/cancel/",
            {"cancellation_reason": "Sick leave."},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.lecturer,
                appointment=apt,
                notification_type="APPOINTMENT_CANCELLED",
            ).exists()
        )

    def test_parallel_consultation_pending_and_participant_names(self):
        slot = self._slot(days_offset=-1)
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Feedback session",
            status=Appointment.Status.INCOMPLETE,
            attendance_status=Appointment.AttendanceStatus.ATTENDED,
        )
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
        )

        self.client.force_authenticate(user=self.lecturer)
        lec_res = self.client.get("/api/consultation/pending/")
        self.assertEqual(lec_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(lec_res.data), 1)
        self.assertEqual(lec_res.data[0]["student_name"], "Ali Hassan")
        self.assertEqual(lec_res.data[0]["lecturer_name"], "Dr. Rahman")

        self.client.force_authenticate(user=self.student)
        stu_res = self.client.get("/api/consultation/pending/")
        self.assertEqual(stu_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(stu_res.data), 1)
        self.assertEqual(stu_res.data[0]["appointment_id"], apt.id)

    def test_parallel_student_and_lecturer_dashboards(self):
        # Completed appointment inside active semester
        done_slot = self._slot(days_offset=-3)
        Appointment.objects.create(
            student=self.student,
            slot=done_slot,
            purpose="First session",
            status=Appointment.Status.COMPLETED,
        )
        # Future scheduled appointment
        future_slot = self._slot(days_offset=3)
        Appointment.objects.create(
            student=self.student,
            slot=future_slot,
            purpose="Next session",
            status=Appointment.Status.SCHEDULED,
        )
        # Open unbooked slot
        self._slot(days_offset=5)
        # Unread notification for student
        Notification.objects.create(
            recipient=self.student,
            recipient_name="Ali Hassan",
            recipient_email=self.student.email,
            recipient_role="STUDENT",
            title="Test",
            message="Test message",
        )

        # Student dashboard
        self.client.force_login(self.student)
        stu_dash = self.client.get("/api/accounts/student/dashboard/")
        self.assertEqual(stu_dash.status_code, status.HTTP_200_OK)
        stu_data = stu_dash.json()
        self.assertEqual(stu_data["progress"]["completed_sessions"], 1)
        self.assertEqual(stu_data["progress"]["remaining_sessions"], 1)
        self.assertEqual(stu_data["unread_notifications_count"], 1)
        self.assertIsNotNone(stu_data["appointments"]["next_appointment"])

        # Role enforcement: student cannot access lecturer dashboard
        forbidden = self.client.get("/api/accounts/lecturer/dashboard/")
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        # Lecturer dashboard
        self.client.force_login(self.lecturer)
        lec_dash = self.client.get("/api/accounts/lecturer/dashboard/")
        self.assertEqual(lec_dash.status_code, status.HTTP_200_OK)
        lec_data = lec_dash.json()
        self.assertEqual(lec_data["mentees_summary"]["total_mentees"], 1)
        self.assertEqual(lec_data["appointments"]["pending_approval"], 1)
        self.assertEqual(lec_data["available_slots_count"], 1)

    def test_notifications_unread_count_and_mark_all_as_read(self):
        for i in range(2):
            Notification.objects.create(
                recipient=self.student,
                recipient_name="Ali Hassan",
                recipient_email=self.student.email,
                recipient_role="STUDENT",
                title=f"Alert {i}",
                message="Body",
            )
        self.client.force_authenticate(user=self.student)
        count_res = self.client.get("/api/notifications/alerts/unread_count/")
        self.assertEqual(count_res.status_code, status.HTTP_200_OK)
        self.assertEqual(count_res.data["unread_count"], 2)

        mark_res = self.client.post("/api/notifications/alerts/mark_all_as_read/")
        self.assertEqual(mark_res.status_code, status.HTTP_200_OK)
        self.assertEqual(mark_res.data["updated"], 2)

        after_res = self.client.get("/api/notifications/alerts/unread_count/")
        self.assertEqual(after_res.data["unread_count"], 0)

    def test_escalation_role_scoping_and_auto_session_count(self):
        # Auto-count compliance check (0 completed sessions for student)
        self.client.force_authenticate(user=self.lecturer)
        check_res = self.client.post(
            "/api/notifications/escalations/check_compliance/",
            {"student_id": self.student.id},
            format="json",
        )
        self.assertEqual(check_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(check_res.data["escalation"]["completed_sessions"], 0)

        # Create another escalation under other_lecturer
        Escalation.objects.create(
            semester=self.semester,
            student=self.other_student,
            advisor=self.other_lecturer,
            student_name="Siti Zainab",
            student_email=self.other_student.email,
            advisor_name="Dr. Mei",
            advisor_email=self.other_lecturer.email,
            completed_sessions=0,
        )

        # Lecturer sees only own mentee's escalation
        lec_list = self.client.get("/api/notifications/escalations/")
        self.assertEqual(len(lec_list.data), 1)
        self.assertEqual(lec_list.data[0]["student_email"], self.student.email)

        # Student sees only own escalation
        self.client.force_authenticate(user=self.student)
        stu_list = self.client.get("/api/notifications/escalations/")
        self.assertEqual(len(stu_list.data), 1)
        self.assertEqual(stu_list.data[0]["student_email"], self.student.email)

        # Admin sees all escalations
        self.client.force_authenticate(user=self.admin)
        admin_list = self.client.get("/api/notifications/escalations/")
        self.assertEqual(len(admin_list.data), 2)

    def test_admin_can_read_all_slots_and_appointments(self):
        slot = self._slot(days_offset=2)
        Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Admin audit test",
        )
        self.client.force_authenticate(user=self.admin)
        slots_res = self.client.get("/api/scheduling/slots/")
        apts_res = self.client.get("/api/scheduling/appointments/")
        self.assertEqual(slots_res.status_code, status.HTTP_200_OK)
        self.assertEqual(apts_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(slots_res.data), 1)
        self.assertEqual(len(apts_res.data), 1)

    def test_parallel_tab_tokens_isolate_lecturer_and_student_sessions(self):
        # Tab 1 logs in as lecturer
        lec_login = self.client.post(
            "/api/accounts/auth/login/",
            {"username": "lec_p", "password": "password123"},
            format="json",
        )
        self.assertEqual(lec_login.status_code, status.HTTP_200_OK)
        lec_token = lec_login.json().get("auth_token")
        self.assertTrue(lec_token)

        # Tab 2 logs in as student on the SAME client (overwrites shared session cookie)
        stu_login = self.client.post(
            "/api/accounts/auth/login/",
            {"username": "stu_p", "password": "password123"},
            format="json",
        )
        self.assertEqual(stu_login.status_code, status.HTTP_200_OK)
        stu_token = stu_login.json().get("auth_token")
        self.assertTrue(stu_token)
        self.assertNotEqual(lec_token, stu_token)

        # Tab 1 still authenticates as lecturer via its Bearer token
        lec_me = self.client.get(
            "/api/accounts/auth/me/",
            HTTP_AUTHORIZATION=f"Bearer {lec_token}",
        )
        self.assertEqual(lec_me.status_code, status.HTTP_200_OK)
        self.assertEqual(lec_me.json()["role"], "lecturer")

        lec_dash = self.client.get(
            "/api/accounts/lecturer/dashboard/",
            HTTP_AUTHORIZATION=f"Bearer {lec_token}",
        )
        self.assertEqual(lec_dash.status_code, status.HTTP_200_OK)

        # Tab 2 simultaneously authenticates as student via its Bearer token
        stu_me = self.client.get(
            "/api/accounts/auth/me/",
            HTTP_AUTHORIZATION=f"Bearer {stu_token}",
        )
        self.assertEqual(stu_me.status_code, status.HTTP_200_OK)
        self.assertEqual(stu_me.json()["role"], "student")

        stu_dash = self.client.get(
            "/api/accounts/student/dashboard/",
            HTTP_AUTHORIZATION=f"Bearer {stu_token}",
        )
        self.assertEqual(stu_dash.status_code, status.HTTP_200_OK)

        # Logging out Tab 2 with its Bearer token does not break Tab 1
        logout_res = self.client.post(
            "/api/accounts/auth/logout/",
            HTTP_AUTHORIZATION=f"Bearer {stu_token}",
        )
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)

        lec_still_ok = self.client.get(
            "/api/accounts/auth/me/",
            HTTP_AUTHORIZATION=f"Bearer {lec_token}",
        )
        self.assertEqual(lec_still_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(lec_still_ok.json()["role"], "lecturer")

    def test_proposal_workflow_notifications_and_no_self_notify_on_accept(self):
        future_day = (timezone.localdate() + timedelta(days=14 - timezone.localdate().weekday())).isoformat()
        # Student submits consultation request -> lecturer notified
        self.client.force_authenticate(user=self.student)
        req_res = self.client.post(
            "/api/scheduling/requests/",
            {
                "purpose": "Discuss FYP chapter 3 structure",
                "options": [
                    {
                        "date": future_day,
                        "start_time": "10:00",
                        "end_time": "10:30",
                        "meeting_format": "in_person",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(req_res.status_code, status.HTTP_201_CREATED)
        proposal_id = req_res.data["id"]
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.lecturer,
                notification_type="APPOINTMENT_STATUS",
                title__icontains="request",
            ).exists()
        )

        # Lecturer accepts request -> student notified, lecturer NOT self-notified
        self.client.force_authenticate(user=self.lecturer)
        acc_res = self.client.post(
            f"/api/scheduling/requests/{proposal_id}/",
            {"action": "accept", "choice": 0, "venue": "Room 304"},
            format="json",
        )
        self.assertEqual(acc_res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                notification_type="APPOINTMENT_BOOKED",
                title__icontains="confirmed",
            ).exists()
        )
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.lecturer,
                notification_type="APPOINTMENT_BOOKED",
            ).exists()
        )

    def test_consultation_hours_sends_single_summary_notification_per_mentee(self):
        future_day = (timezone.localdate() + timedelta(days=14 - timezone.localdate().weekday())).isoformat()
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post(
            "/api/scheduling/hours/",
            {
                "date": future_day,
                "until": future_day,
                "start_time": "09:00",
                "end_time": "11:00",
                "duration": 30,
                "gap": 0,
                "meeting_format": "in_person",
                "venue": "Lab 2",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["count"], 4)
        # Student gets ONE summary alert instead of 4 spam alerts
        self.assertEqual(
            Notification.objects.filter(
                recipient=self.student,
                notification_type="SLOT_AVAILABLE",
            ).count(),
            1,
        )

    def test_lecturer_summary_submission_notifies_student(self):
        slot = self._slot(days_offset=-1)
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Semester check-in",
            status=Appointment.Status.INCOMPLETE,
            verified_at=timezone.now(),
        )
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
        )
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post(
            f"/api/consultation/{apt.id}/lecturer/",
            {
                "lecturer_summary": "Discussed study plan and next milestones.",
                "follow_up_questions": ["Which elective will you pick?"],
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt,
                notification_type="SUMMARY_PENDING",
                title__icontains="summary posted",
            ).exists()
        )

    def test_backfill_appointment_notifications_is_idempotent(self):
        slot = self._slot(days_offset=-10)
        apt = Appointment.objects.create(
            student=self.student,
            slot=slot,
            purpose="Historical review",
            status=Appointment.Status.COMPLETED,
            verified_at=timezone.now() - timedelta(days=10),
        )
        PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=self.lecturer,
            student=self.student,
            lecturer_summary="Summary text",
            lecturer_submitted_at=timezone.now() - timedelta(days=10),
            student_reflection="Reflection text",
            student_feedback="Great session",
            student_submitted_at=timezone.now() - timedelta(days=10),
            status="COMPLETED",
        )
        call_command("backfill_appointment_notifications", stdout=StringIO())
        first_count = Notification.objects.count()
        self.assertGreaterEqual(first_count, 5)
        call_command("backfill_appointment_notifications", stdout=StringIO())
        self.assertEqual(Notification.objects.count(), first_count)

    def test_notifications_permissions_enforced_by_role(self):
        esc = Escalation.objects.create(
            semester=self.semester,
            student=self.student,
            advisor=self.lecturer,
            student_name="Ali Hassan",
            student_email=self.student.email,
            advisor_name="Dr. Azman",
            advisor_email=self.lecturer.email,
            completed_sessions=0,
        )
        sem_payload = {
            "semester_name": "Unauthorized Sem",
            "start_date": "2027-07-01",
            "end_date": "2027-10-01",
            "min_sessions": 2,
            "is_active": False,
        }
        alert_payload = {
            "recipient_name": "Ali Hassan",
            "recipient_email": self.student.email,
            "title": "Test",
            "message": "Body",
        }

        # Unauthenticated cannot mutate semesters, send alerts, or touch escalations
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.post("/api/notifications/semesters/", sem_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/alerts/send_reminder/", alert_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/alerts/", alert_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/escalations/check_compliance/", {"student_id": self.student.id}, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/confirm_and_escalate/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/admin_escalate/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/resolve/").status_code, 403)

        # Student cannot mutate semesters, send reminders, or act on escalations
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.post("/api/notifications/semesters/", sem_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/alerts/send_reminder/", alert_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/alerts/", alert_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post("/api/notifications/escalations/check_compliance/", {"student_id": self.student.id}, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/confirm_and_escalate/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/admin_escalate/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/resolve/").status_code, 403)

        # Lecturer cannot mutate semesters or finalize admin_escalate, but can confirm/resolve
        self.client.force_authenticate(user=self.lecturer)
        self.assertEqual(self.client.post("/api/notifications/semesters/", sem_payload, format="json").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/admin_escalate/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/confirm_and_escalate/").status_code, 200)
        self.assertEqual(self.client.post(f"/api/notifications/escalations/{esc.id}/resolve/").status_code, 200)

        # Admin can create semesters
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.post("/api/notifications/semesters/", sem_payload, format="json").status_code, 201)

    def test_remind_incomplete_targets_only_below_target_advisees(self):
        from accounts.models import StudentProfile

        other_lec = User.objects.create_user(
            username="other_lec_bulk",
            email="other.lec@usm.my",
            password="password123",
            role=User.Role.LECTURER,
            first_name="Dr.",
            last_name="Other",
        )
        compliant_student = User.objects.create_user(
            username="compliant_stu",
            email="compliant@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Compliant",
            last_name="Student",
            assigned_advisor=self.lecturer,
        )
        other_student = User.objects.create_user(
            username="other_stu",
            email="other.stu@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Other",
            last_name="Student",
            assigned_advisor=other_lec,
        )
        StudentProfile.objects.get_or_create(student=self.student, defaults={"year_of_study": 1})
        StudentProfile.objects.get_or_create(student=compliant_student, defaults={"year_of_study": 4})

        # Give compliant_student 2 completed consultations inside the active semester
        for offset in (-5, -3):
            slot = self._slot(days_offset=offset)
            Appointment.objects.create(
                student=compliant_student,
                slot=slot,
                purpose="Done session",
                status=Appointment.Status.COMPLETED,
                verified_at=timezone.now() + timedelta(days=offset),
            )

        # Student forbidden
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.post("/api/notifications/alerts/remind_incomplete/").status_code, 403)

        # Lecturer triggers 1-click reminder -> notifies only self.student (0/2)
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post("/api/notifications/alerts/remind_incomplete/", {}, format="json")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["sent_count"], 1)
        self.assertEqual(res.data["recipients"][0]["id"], self.student.id)
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                notification_type="NON_COMPLIANCE",
                title__icontains="0/2",
            ).exists()
        )
        self.assertFalse(Notification.objects.filter(recipient=compliant_student).exists())
        self.assertFalse(Notification.objects.filter(recipient=other_student).exists())

    def test_remind_incomplete_filters_zero_partial_and_all(self):
        from accounts.models import StudentProfile

        stu_zero = self.student  # 0/2
        stu_partial = User.objects.create_user(
            username="partial_stu",
            email="partial@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Partial",
            last_name="Student",
            assigned_advisor=self.lecturer,
        )
        stu_done = User.objects.create_user(
            username="done_stu",
            email="done@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="Done",
            last_name="Student",
            assigned_advisor=self.lecturer,
        )
        StudentProfile.objects.update_or_create(student=stu_zero, defaults={"year_of_study": 1})
        StudentProfile.objects.update_or_create(student=stu_partial, defaults={"year_of_study": 2})
        StudentProfile.objects.update_or_create(student=stu_done, defaults={"year_of_study": 3})

        # 1 completed session for stu_partial
        slot_p = self._slot(days_offset=-4)
        Appointment.objects.create(
            student=stu_partial,
            slot=slot_p,
            purpose="First session",
            status=Appointment.Status.COMPLETED,
            verified_at=timezone.now() - timedelta(days=4),
        )
        # 2 completed sessions for stu_done
        for offset in (-6, -2):
            slot_d = self._slot(days_offset=offset)
            Appointment.objects.create(
                student=stu_done,
                slot=slot_d,
                purpose="Done session",
                status=Appointment.Status.COMPLETED,
                verified_at=timezone.now() + timedelta(days=offset),
            )

        self.client.force_authenticate(user=self.lecturer)

        # Invalid filter -> 400
        bad_res = self.client.post(
            "/api/notifications/alerts/remind_incomplete/",
            {"filter": "invalid"},
            format="json",
        )
        self.assertEqual(bad_res.status_code, 400)

        # zero_only -> notifies only stu_zero (0/2)
        zero_res = self.client.post(
            "/api/notifications/alerts/remind_incomplete/",
            {"filter": "zero_only"},
            format="json",
        )
        self.assertEqual(zero_res.status_code, 200)
        self.assertEqual([r["id"] for r in zero_res.data["recipients"]], [stu_zero.id])
        self.assertTrue(
            Notification.objects.filter(
                recipient=stu_zero,
                title__icontains="first consultation",
            ).exists()
        )
        self.assertFalse(Notification.objects.filter(recipient=stu_partial).exists())
        self.assertFalse(Notification.objects.filter(recipient=stu_done).exists())

        # partial_only -> notifies only stu_partial (1/2)
        partial_res = self.client.post(
            "/api/notifications/alerts/remind_incomplete/",
            {"filter": "partial_only"},
            format="json",
        )
        self.assertEqual(partial_res.status_code, 200)
        self.assertEqual([r["id"] for r in partial_res.data["recipients"]], [stu_partial.id])
        self.assertTrue(
            Notification.objects.filter(
                recipient=stu_partial,
                title__icontains="1 more consultation",
            ).exists()
        )
        self.assertFalse(Notification.objects.filter(recipient=stu_done).exists())

        # all_incomplete -> notifies both stu_zero and stu_partial, never stu_done
        all_res = self.client.post(
            "/api/notifications/alerts/remind_incomplete/",
            {"filter": "all_incomplete"},
            format="json",
        )
        self.assertEqual(all_res.status_code, 200)
        self.assertEqual(
            {r["id"] for r in all_res.data["recipients"]},
            {stu_zero.id, stu_partial.id},
        )
        self.assertFalse(Notification.objects.filter(recipient=stu_done).exists())

    def test_broadcast_by_all_and_year(self):
        from accounts.models import StudentProfile

        stu_y1 = self.student
        stu_y4 = User.objects.create_user(
            username="y4_stu",
            email="y4@student.usm.my",
            password="password123",
            role=User.Role.STUDENT,
            first_name="YearFour",
            last_name="Student",
            assigned_advisor=self.lecturer,
        )
        StudentProfile.objects.update_or_create(student=stu_y1, defaults={"year_of_study": 1})
        StudentProfile.objects.update_or_create(student=stu_y4, defaults={"year_of_study": 4})

        # Student forbidden
        self.client.force_authenticate(user=stu_y1)
        self.assertEqual(
            self.client.post(
                "/api/notifications/alerts/broadcast/",
                {"target_scope": "all", "title": "Hi", "message": "Test"},
                format="json",
            ).status_code,
            403,
        )

        self.client.force_authenticate(user=self.lecturer)

        # Missing fields -> 400
        self.assertEqual(
            self.client.post("/api/notifications/alerts/broadcast/", {"target_scope": "all"}, format="json").status_code,
            400,
        )

        # Target Year 4 only
        res_year = self.client.post(
            "/api/notifications/alerts/broadcast/",
            {"target_scope": "year", "year_of_study": 4, "title": "FYP Meeting", "message": "Meet in 2 days."},
            format="json",
        )
        self.assertEqual(res_year.status_code, 201)
        self.assertEqual(res_year.data["sent_count"], 1)
        self.assertEqual(res_year.data["recipients"][0]["id"], stu_y4.id)
        self.assertTrue(
            Notification.objects.filter(recipient=stu_y4, notification_type="ANNOUNCEMENT", title="FYP Meeting").exists()
        )
        self.assertFalse(
            Notification.objects.filter(recipient=stu_y1, notification_type="ANNOUNCEMENT", title="FYP Meeting").exists()
        )

        # Empty year group -> 400
        res_empty = self.client.post(
            "/api/notifications/alerts/broadcast/",
            {"target_scope": "year", "year_of_study": 3, "title": "Empty", "message": "Nobody here."},
            format="json",
        )
        self.assertEqual(res_empty.status_code, 400)

        # Invalid scope -> 400
        res_invalid = self.client.post(
            "/api/notifications/alerts/broadcast/",
            {"target_scope": "batch", "title": "Removed", "message": "Not supported."},
            format="json",
        )
        self.assertEqual(res_invalid.status_code, 400)

        # Target all
        res_all = self.client.post(
            "/api/notifications/alerts/broadcast/",
            {"target_scope": "all", "title": "Semester Update", "message": "All mentees please check inbox."},
            format="json",
        )
        self.assertEqual(res_all.status_code, 201)
        self.assertEqual(res_all.data["sent_count"], 2)

    def test_booking_notifies_both_advisor_and_student(self):
        from scheduling.services import book_appointment

        slot = self._slot(days_offset=3)
        apt = book_appointment(self.student, slot.id, "FYP planning")

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.lecturer,
                appointment=apt,
                notification_type="APPOINTMENT_BOOKED",
                title__icontains="New appointment booked",
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt,
                notification_type="APPOINTMENT_BOOKED",
                title__icontains="Booking request sent",
            ).exists()
        )

    def test_expired_pending_booking_notifies_student(self):
        from scheduling.services import update_expired_appointments

        past_slot = self._slot(days_offset=-1)
        apt = Appointment.objects.create(
            student=self.student,
            slot=past_slot,
            purpose="Missed approval",
            status=Appointment.Status.SCHEDULED,
            booking_status=Appointment.BookingStatus.PENDING,
        )

        updated = update_expired_appointments()
        self.assertEqual(updated, 1)
        apt.refresh_from_db()
        self.assertEqual(apt.status, Appointment.Status.CANCELLED)
        self.assertEqual(apt.cancellation_reason, "Expired without approval")
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.student,
                appointment=apt,
                notification_type="APPOINTMENT_CANCELLED",
                title__icontains="expired",
            ).exists()
        )

    def test_check_compliance_counts_verified_attended_sessions(self):
        # Two verified (attended) sessions still waiting on student reflection
        for offset in (-5, -2):
            slot = self._slot(days_offset=offset)
            Appointment.objects.create(
                student=self.student,
                slot=slot,
                purpose="Attended session",
                status=Appointment.Status.INCOMPLETE,
                verified_at=timezone.now() + timedelta(days=offset),
            )

        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post(
            "/api/notifications/escalations/check_compliance/",
            {"student_id": self.student.id},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["compliant"])
        self.assertEqual(res.data["completed_sessions"], 2)
