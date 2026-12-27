
from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from rest_framework import status
from rest_framework.test import APITestCase, APIClient

from .models import AvailabilitySlot, Appointment


User = get_user_model()

BASE_URL = "/api/scheduling/"

SLOTS_URL = f"{BASE_URL}slots/"
APPOINTMENTS_URL = f"{BASE_URL}appointments/"

CSRF_URL = f"{BASE_URL}auth/csrf/"
LOGIN_URL = f"{BASE_URL}auth/login/"
ME_URL = f"{BASE_URL}auth/me/"
LOGOUT_URL = f"{BASE_URL}auth/logout/"

TEST_PASSWORD = "TestPassword123!"


# ==========================================
# SHARED TEST DATA
# ==========================================

class SchedulingAPITestBase(APITestCase):

    @classmethod
    def setUpTestData(cls):

        cls.lecturer = User.objects.create_user(
            username="api_lecturer",
            password=TEST_PASSWORD,
            first_name="Alex",
            last_name="Adams",
            role="lecturer",
        )

        cls.lecturer2 = User.objects.create_user(
            username="api_lecturer2",
            password=TEST_PASSWORD,
            first_name="Second",
            last_name="Lecturer",
            role="lecturer",
        )

        cls.student = User.objects.create_user(
            username="api_student",
            password=TEST_PASSWORD,
            first_name="Bob",
            last_name="Brown",
            role="student",
            assigned_advisor=cls.lecturer,
        )

        cls.student2 = User.objects.create_user(
            username="api_student2",
            password=TEST_PASSWORD,
            first_name="Charlie",
            last_name="Wilson",
            role="student",
            assigned_advisor=cls.lecturer,
        )

        cls.student3 = User.objects.create_user(
            username="api_student3",
            password=TEST_PASSWORD,
            role="student",
            assigned_advisor=cls.lecturer2,
        )

        cls.unassigned_student = User.objects.create_user(
            username="api_unassigned",
            password=TEST_PASSWORD,
            role="student",
        )

        cls.admin_user = User.objects.create_user(
            username="api_admin",
            password=TEST_PASSWORD,
            role="admin",
            is_staff=True,
        )

        cls.future_date = (
            timezone.localdate() +
            timedelta(days=14 - timezone.localdate().weekday())
        )

        cls.past_date = (
            timezone.localdate() -
            timedelta(days=7)
        )


    def authenticate(self, user):

        self.client.force_authenticate(
            user=user
        )


    def make_slot(self, **overrides):

        data = {
            "lecturer": self.lecturer,
            "date": self.future_date,
            "start_time": time(9, 0),
            "end_time": time(9, 30),
            "meeting_format": "online",
            "is_active": True,
        }

        data.update(overrides)

        return AvailabilitySlot.objects.create(
            **data
        )


    def make_appointment(self, **overrides):

        data = {
            "student": self.student,
            "purpose": "Academic planning",
            "status": "scheduled",
        }

        data.update(overrides)

        if "slot" not in data:
            data["slot"] = self.make_slot()

        return Appointment.objects.create(
            **data
        )


    def slot_payload(self, **overrides):

        data = {
            "date": self.future_date.isoformat(),
            "start_time": "10:00:00",
            "end_time": "10:30:00",
            "meeting_format": "online",
        }

        data.update(overrides)

        return data


    def slot_url(self, slot):

        return f"{SLOTS_URL}{slot.id}/"


    def appointment_url(self, appointment):

        return (
            f"{APPOINTMENTS_URL}"
            f"{appointment.id}/"
        )


    def cancel_url(self, appointment):

        return (
            f"{APPOINTMENTS_URL}"
            f"{appointment.id}/cancel/"
        )


    def response_records(self, response):

        data = response.data

        if isinstance(data, dict):
            return data["results"]

        return data


    def assert_denied(self, response):

        self.assertIn(
            response.status_code,
            [
                status.HTTP_403_FORBIDDEN,
                status.HTTP_404_NOT_FOUND,
            ],
            response.content,
        )


# ==========================================
# AUTHENTICATION AND SESSION TESTS
# ==========================================

class AuthenticationAPITests(
    SchedulingAPITestBase
):

    # API01
    def test_valid_student_login(self):

        response = self.client.post(
            LOGIN_URL,
            {
                "username": self.student.username,
                "password": TEST_PASSWORD,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        data = response.json()

        self.assertEqual(
            data["role"],
            "student",
        )

        self.assertEqual(
            data["id"],
            self.student.id,
        )

        self.assertEqual(
            data["assigned_advisor"]["id"],
            self.lecturer.id,
        )

        self.assertNotIn("password", data)


    # API02
    def test_valid_lecturer_login(self):

        response = self.client.post(
            LOGIN_URL,
            {
                "username": self.lecturer.username,
                "password": TEST_PASSWORD,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            response.json()["role"],
            "lecturer",
        )


    # API03
    def test_reject_invalid_password(self):

        response = self.client.post(
            LOGIN_URL,
            {
                "username": self.student.username,
                "password": "WrongPassword",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.assertNotIn(
            "_auth_user_id",
            self.client.session,
        )


    # API04
    def test_reject_admin_portal_login(self):

        response = self.client.post(
            LOGIN_URL,
            {
                "username": self.admin_user.username,
                "password": TEST_PASSWORD,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertNotIn(
            "_auth_user_id",
            self.client.session,
        )


    # API05
    def test_current_user_session(self):

        self.client.login(
            username=self.student.username,
            password=TEST_PASSWORD,
        )

        response = self.client.get(
            ME_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            response.json()["id"],
            self.student.id,
        )


    # API06
    def test_current_user_requires_login(self):

        response = self.client.get(
            ME_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


    # API07
    def test_logout_terminates_session(self):

        self.client.login(
            username=self.student.username,
            password=TEST_PASSWORD,
        )

        response = self.client.post(
            LOGOUT_URL,
            {},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        response = self.client.get(
            ME_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )


    # API08
    def test_anonymous_availability_access(self):

        response = self.client.get(
            SLOTS_URL
        )

        self.assertIn(
            response.status_code,
            [
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ],
        )


    # API09
    def test_anonymous_appointment_access(self):

        response = self.client.get(
            APPOINTMENTS_URL
        )

        self.assertIn(
            response.status_code,
            [
                status.HTTP_401_UNAUTHORIZED,
                status.HTTP_403_FORBIDDEN,
            ],
        )


# ==========================================
# AVAILABILITY API TESTS
# ==========================================

class AvailabilityAPITests(
    SchedulingAPITestBase
):

    # API10
    def test_lecturer_create_availability(self):

        self.authenticate(self.lecturer)

        response = self.client.post(
            SLOTS_URL,
            self.slot_payload(),
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.content,
        )

        slot = AvailabilitySlot.objects.get(
            id=response.data["id"]
        )

        self.assertEqual(
            slot.lecturer,
            self.lecturer,
        )


    # API11
    def test_student_cannot_create_availability(self):

        self.authenticate(self.student)

        response = self.client.post(
            SLOTS_URL,
            self.slot_payload(),
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            0,
        )


    # API12
    def test_lecturer_sees_own_availability(self):

        own_slot = self.make_slot()

        self.make_slot(
            lecturer=self.lecturer2,
        )

        self.authenticate(self.lecturer)

        response = self.client.get(
            SLOTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        self.assertEqual(
            {item["id"] for item in records},
            {own_slot.id},
        )


    # API13
    def test_student_sees_assigned_advisor_slots(self):

        own_advisor_slot = self.make_slot()

        self.make_slot(
            lecturer=self.lecturer2,
        )

        self.authenticate(self.student)

        response = self.client.get(
            SLOTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        self.assertEqual(
            {item["id"] for item in records},
            {own_advisor_slot.id},
        )


    # API14
    def test_student_cannot_see_booked_slots(self):

        booked_slot = self.make_slot()

        self.make_appointment(
            slot=booked_slot,
            student=self.student2,
        )

        self.authenticate(self.student)

        response = self.client.get(
            SLOTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        self.assertNotIn(
            booked_slot.id,
            {item["id"] for item in records},
        )


    # API15
    def test_student_cannot_see_inactive_or_past_slots(self):

        inactive_slot = self.make_slot(
            is_active=False,
        )

        past_slot = self.make_slot(
            date=self.past_date,
        )

        self.authenticate(self.student)

        response = self.client.get(
            SLOTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        ids = {
            item["id"] for item in records
        }

        self.assertNotIn(inactive_slot.id, ids)
        self.assertNotIn(past_slot.id, ids)


    # API16
    def test_unassigned_student_has_no_slots(self):

        self.make_slot()

        self.authenticate(
            self.unassigned_student
        )

        response = self.client.get(
            SLOTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        self.assertEqual(
            self.response_records(response),
            [],
        )


    # API17
    def test_lecturer_update_own_slot(self):

        slot = self.make_slot()

        self.authenticate(self.lecturer)

        response = self.client.patch(
            self.slot_url(slot),
            {
                "start_time": "11:00:00",
                "end_time": "11:30:00",
                "meeting_format": "in_person",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.content,
        )

        slot.refresh_from_db()

        self.assertEqual(
            slot.start_time,
            time(11, 0),
        )

        self.assertEqual(
            slot.meeting_format,
            "in_person",
        )


    # API18
    def test_lecturer_cannot_update_another_slot(self):

        slot = self.make_slot(
            lecturer=self.lecturer2,
        )

        self.authenticate(self.lecturer)

        response = self.client.patch(
            self.slot_url(slot),
            {
                "start_time": "11:00:00",
                "end_time": "11:30:00",
            },
            format="json",
        )

        self.assert_denied(response)

        slot.refresh_from_db()

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


    # API19
    def test_lecturer_remove_own_slot(self):

        slot = self.make_slot()

        self.authenticate(self.lecturer)

        response = self.client.delete(
            self.slot_url(slot)
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_204_NO_CONTENT,
            response.content,
        )

        slot.refresh_from_db()

        self.assertFalse(
            slot.is_active
        )


    # API20
    def test_lecturer_cannot_remove_another_slot(self):

        slot = self.make_slot(
            lecturer=self.lecturer2,
        )

        self.authenticate(self.lecturer)

        response = self.client.delete(
            self.slot_url(slot)
        )

        self.assert_denied(response)

        slot.refresh_from_db()

        self.assertTrue(
            slot.is_active
        )


    # API21
    def test_student_cannot_modify_or_remove_slot(self):

        slot = self.make_slot()

        self.authenticate(self.student)

        update_response = self.client.patch(
            self.slot_url(slot),
            {
                "start_time": "11:00:00",
                "end_time": "11:30:00",
            },
            format="json",
        )

        delete_response = self.client.delete(
            self.slot_url(slot)
        )

        self.assert_denied(update_response)
        self.assert_denied(delete_response)

        slot.refresh_from_db()

        self.assertTrue(slot.is_active)

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


# ==========================================
# APPOINTMENT BOOKING API TESTS
# ==========================================

class BookingAPITests(
    SchedulingAPITestBase
):

    # API22
    def test_student_book_assigned_advisor(self):

        slot = self.make_slot()

        self.authenticate(self.student)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Academic planning",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.content,
        )

        appointment = Appointment.objects.get(
            id=response.data["id"]
        )

        self.assertEqual(
            appointment.student,
            self.student,
        )

        self.assertEqual(
            appointment.slot,
            slot,
        )

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


    # API23
    def test_student_cannot_book_unassigned_lecturer(self):

        slot = self.make_slot(
            lecturer=self.lecturer2,
        )

        self.authenticate(self.student)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Unauthorized booking",
            },
            format="json",
        )

        self.assertIn(
            response.status_code,
            [
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_403_FORBIDDEN,
                status.HTTP_404_NOT_FOUND,
            ],
            response.content,
        )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # API24
    def test_unassigned_student_cannot_book(self):

        slot = self.make_slot()

        self.authenticate(
            self.unassigned_student
        )

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Academic planning",
            },
            format="json",
        )

        self.assertIn(
            response.status_code,
            [
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_403_FORBIDDEN,
                status.HTTP_404_NOT_FOUND,
            ],
        )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # API25
    def test_lecturer_cannot_book_appointment(self):

        slot = self.make_slot()

        self.authenticate(self.lecturer)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Invalid booking",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # API26
    def test_api_reject_double_booking(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
            student=self.student2,
        )

        self.authenticate(self.student)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Second booking",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
            response.content,
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).count(),
            1,
        )


    # API27
    def test_api_reject_empty_purpose(self):

        slot = self.make_slot()

        self.authenticate(self.student)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "   ",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # API28
    def test_cannot_override_student_or_status(self):

        slot = self.make_slot()

        self.authenticate(self.student)

        response = self.client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Academic planning",
                "student": self.student2.id,
                "status": "completed",
            },
            format="json",
        )

        if response.status_code == status.HTTP_201_CREATED:

            appointment = Appointment.objects.get(
                id=response.data["id"]
            )

            self.assertEqual(
                appointment.student,
                self.student,
            )

            self.assertEqual(
                appointment.status,
                "scheduled",
            )

        else:

            self.assertEqual(
                response.status_code,
                status.HTTP_400_BAD_REQUEST,
            )

            self.assertEqual(
                Appointment.objects.count(),
                0,
            )


# ==========================================
# APPOINTMENT PRIVACY TESTS
# ==========================================

class AppointmentPrivacyAPITests(
    SchedulingAPITestBase
):

    # API29
    def test_student_sees_only_own_appointments(self):

        own_appointment = self.make_appointment()

        self.make_appointment(
            student=self.student2,
            slot=self.make_slot(
                start_time=time(10, 0),
                end_time=time(10, 30),
            ),
        )

        self.authenticate(self.student)

        response = self.client.get(
            APPOINTMENTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        self.assertEqual(
            {item["id"] for item in records},
            {own_appointment.id},
        )


    # API30
    def test_student_cannot_retrieve_another_appointment(self):

        appointment = self.make_appointment(
            student=self.student2,
        )

        self.authenticate(self.student)

        response = self.client.get(
            self.appointment_url(appointment)
        )

        self.assert_denied(response)


    # API31
    def test_lecturer_sees_only_own_appointments(self):

        own_appointment = self.make_appointment()

        other_slot = self.make_slot(
            lecturer=self.lecturer2,
        )

        self.make_appointment(
            student=self.student3,
            slot=other_slot,
        )

        self.authenticate(self.lecturer)

        response = self.client.get(
            APPOINTMENTS_URL
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
        )

        records = self.response_records(
            response
        )

        self.assertEqual(
            {item["id"] for item in records},
            {own_appointment.id},
        )


    # API32
    def test_lecturer_cannot_retrieve_other_appointment(self):

        appointment = self.make_appointment(
            student=self.student3,
            slot=self.make_slot(
                lecturer=self.lecturer2,
            ),
        )

        self.authenticate(self.lecturer)

        response = self.client.get(
            self.appointment_url(appointment)
        )

        self.assert_denied(response)


    # API33
    def test_student_cannot_manually_complete_appointment(self):

        appointment = self.make_appointment()

        self.authenticate(self.student)

        response = self.client.patch(
            self.appointment_url(appointment),
            {
                "status": "completed",
            },
            format="json",
        )

        self.assertIn(
            response.status_code,
            [
                status.HTTP_400_BAD_REQUEST,
                status.HTTP_403_FORBIDDEN,
                status.HTTP_405_METHOD_NOT_ALLOWED,
            ],
            response.content,
        )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


# ==========================================
# CANCELLATION API TESTS
# ==========================================

class CancellationAPITests(
    SchedulingAPITestBase
):

    # API34
    def test_student_cancel_own_appointment(self):

        appointment = self.make_appointment()

        self.authenticate(self.student)

        response = self.client.post(
            self.cancel_url(appointment),
            {
                "cancellation_reason":
                    "Timetable conflict",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.content,
        )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "cancelled",
        )

        self.assertEqual(
            appointment.cancelled_by,
            self.student,
        )

        self.assertEqual(
            appointment.cancellation_reason,
            "Timetable conflict",
        )


    # API35
    def test_student_cannot_cancel_another_appointment(self):

        appointment = self.make_appointment(
            student=self.student2,
        )

        self.authenticate(self.student)

        response = self.client.post(
            self.cancel_url(appointment),
            {
                "cancellation_reason":
                    "Unauthorized cancellation",
            },
            format="json",
        )

        self.assert_denied(response)

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


    # API36
    def test_lecturer_cancel_own_appointment(self):

        appointment = self.make_appointment()

        self.authenticate(self.lecturer)

        response = self.client.post(
            self.cancel_url(appointment),
            {
                "cancellation_reason":
                    "Departmental meeting",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.content,
        )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "cancelled",
        )

        self.assertEqual(
            appointment.cancelled_by,
            self.lecturer,
        )


    # API37
    def test_reject_cancellation_without_reason(self):

        appointment = self.make_appointment()

        self.authenticate(self.student)

        response = self.client.post(
            self.cancel_url(appointment),
            {
                "cancellation_reason": "   ",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


# ==========================================
# CSRF SECURITY TESTS
# ==========================================

class CSRFSecurityTests(
    SchedulingAPITestBase
):

    # API38
    def test_login_requires_csrf_token(self):

        client = APIClient(
            enforce_csrf_checks=True
        )

        response = client.post(
            LOGIN_URL,
            {
                "username": self.student.username,
                "password": TEST_PASSWORD,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )


    # API39
    def test_login_with_valid_csrf_token(self):

        client = APIClient(
            enforce_csrf_checks=True
        )

        csrf_response = client.get(
            CSRF_URL
        )

        self.assertEqual(
            csrf_response.status_code,
            status.HTTP_200_OK,
        )

        self.assertIn(
            "csrftoken",
            client.cookies,
        )

        token = client.cookies[
            "csrftoken"
        ].value

        response = client.post(
            LOGIN_URL,
            {
                "username": self.student.username,
                "password": TEST_PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.content,
        )

        me_response = client.get(
            ME_URL
        )

        self.assertEqual(
            me_response.status_code,
            status.HTTP_200_OK,
        )


    # API40
    def test_authenticated_booking_requires_csrf(self):

        slot = self.make_slot()

        client = APIClient(
            enforce_csrf_checks=True
        )

        client.get(CSRF_URL)

        token = client.cookies[
            "csrftoken"
        ].value

        login_response = client.post(
            LOGIN_URL,
            {
                "username": self.student.username,
                "password": TEST_PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(
            login_response.status_code,
            status.HTTP_200_OK,
        )

        # Attempt booking without CSRF header.

        response = client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Academic planning",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )

        # Retrieve the current token after login.

        client.get(CSRF_URL)

        token = client.cookies[
            "csrftoken"
        ].value

        # Repeat booking with valid CSRF header.

        response = client.post(
            APPOINTMENTS_URL,
            {
                "slot": slot.id,
                "purpose": "Academic planning",
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.content,
        )

        self.assertEqual(
            Appointment.objects.count(),
            1,
        )
