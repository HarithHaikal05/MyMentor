
from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from rest_framework.exceptions import (
    ValidationError,
    PermissionDenied,
)

from .models import AvailabilitySlot, Appointment

from .services import (
    create_availability,
    update_availability,
    remove_availability,
    book_appointment,
    cancel_appointment,
    update_expired_appointments,
    is_slot_booked,
)


User = get_user_model()


# ==========================================
# SHARED TEST DATA
# ==========================================

class SchedulingTestBase(TestCase):

    @classmethod
    def setUpTestData(cls):

        cls.lecturer = User.objects.create_user(
            username="test_lecturer",
            password="TestPassword123!",
            first_name="Test",
            last_name="Lecturer",
            role="lecturer",
        )

        cls.lecturer2 = User.objects.create_user(
            username="test_lecturer2",
            password="TestPassword123!",
            first_name="Second",
            last_name="Lecturer",
            role="lecturer",
        )

        cls.student = User.objects.create_user(
            username="test_student",
            password="TestPassword123!",
            first_name="Test",
            last_name="Student",
            role="student",
            assigned_advisor=cls.lecturer,
        )

        cls.student2 = User.objects.create_user(
            username="test_student2",
            password="TestPassword123!",
            first_name="Second",
            last_name="Student",
            role="student",
            assigned_advisor=cls.lecturer,
        )

        cls.future_date = (
            timezone.localdate() +
            timedelta(days=14 - timezone.localdate().weekday())
        )

        cls.past_date = (
            timezone.localdate() -
            timedelta(days=7)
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


# ==========================================
# CREATE AVAILABILITY TESTS
# ==========================================

class AvailabilityTests(SchedulingTestBase):

    # UT01
    def test_create_valid_availability(self):

        slot = create_availability(
            lecturer=self.lecturer,
            date=self.future_date,
            start_time=time(9, 0),
            end_time=time(9, 30),
            meeting_format="online",
        )

        self.assertIsNotNone(slot.pk)
        self.assertEqual(slot.lecturer, self.lecturer)
        self.assertTrue(slot.is_active)
        self.assertEqual(slot.meeting_format, "online")

        self.assertTrue(
            AvailabilitySlot.objects.filter(
                pk=slot.pk
            ).exists()
        )


    # UT02
    def test_reject_invalid_time_range(self):

        with self.assertRaises(ValidationError):

            create_availability(
                lecturer=self.lecturer,
                date=self.future_date,
                start_time=time(10, 0),
                end_time=time(9, 0),
                meeting_format="online",
            )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            0,
        )


    # UT03
    def test_reject_past_availability(self):

        with self.assertRaises(ValidationError):

            create_availability(
                lecturer=self.lecturer,
                date=self.past_date,
                start_time=time(9, 0),
                end_time=time(9, 30),
                meeting_format="online",
            )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            0,
        )


    # UT04
    def test_reject_overlapping_availability(self):

        self.make_slot(
            start_time=time(9, 0),
            end_time=time(10, 0),
        )

        with self.assertRaises(ValidationError):

            create_availability(
                lecturer=self.lecturer,
                date=self.future_date,
                start_time=time(9, 30),
                end_time=time(10, 30),
                meeting_format="online",
            )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            1,
        )


    # UT05
    def test_allow_non_overlapping_availability(self):

        self.make_slot()

        second_slot = create_availability(
            lecturer=self.lecturer,
            date=self.future_date,
            start_time=time(10, 0),
            end_time=time(10, 30),
            meeting_format="in_person",
        )

        self.assertIsNotNone(second_slot.pk)

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            2,
        )


    # UT17
    def test_reject_invalid_meeting_format(self):

        with self.assertRaises(ValidationError):

            create_availability(
                lecturer=self.lecturer,
                date=self.future_date,
                start_time=time(9, 0),
                end_time=time(9, 30),
                meeting_format="invalid",
            )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            0,
        )


    # UT18
    def test_allow_adjacent_availability(self):

        self.make_slot(
            start_time=time(9, 0),
            end_time=time(9, 30),
        )

        slot = create_availability(
            lecturer=self.lecturer,
            date=self.future_date,
            start_time=time(9, 30),
            end_time=time(10, 0),
            meeting_format="online",
        )

        self.assertIsNotNone(slot.pk)

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            2,
        )


    # UT19
    def test_allow_same_time_different_lecturers(self):

        self.make_slot()

        slot = create_availability(
            lecturer=self.lecturer2,
            date=self.future_date,
            start_time=time(9, 0),
            end_time=time(9, 30),
            meeting_format="online",
        )

        self.assertEqual(
            slot.lecturer,
            self.lecturer2,
        )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            2,
        )


# ==========================================
# UPDATE AVAILABILITY TESTS
# ==========================================

class UpdateAvailabilityTests(SchedulingTestBase):

    # UT20
    def test_update_valid_availability(self):

        slot = self.make_slot()

        update_availability(
            slot=slot,
            lecturer=self.lecturer,
            data={
                "start_time": time(10, 0),
                "end_time": time(10, 30),
                "meeting_format": "in_person",
            },
        )

        slot.refresh_from_db()

        self.assertEqual(
            slot.start_time,
            time(10, 0),
        )

        self.assertEqual(
            slot.end_time,
            time(10, 30),
        )

        self.assertEqual(
            slot.meeting_format,
            "in_person",
        )


    # UT21
    def test_reject_update_other_lecturer_slot(self):

        slot = self.make_slot()

        with self.assertRaises(PermissionDenied):

            update_availability(
                slot=slot,
                lecturer=self.lecturer2,
                data={
                    "start_time": time(10, 0),
                    "end_time": time(10, 30),
                },
            )

        slot.refresh_from_db()

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


    # UT22
    def test_replace_reopened_slot_preserving_history(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
            status="cancelled",
            cancellation_reason="Timetable conflict",
            cancelled_by=self.student,
            cancelled_at=timezone.now(),
        )

        replacement = update_availability(slot, self.lecturer, {
            "start_time": time(10, 0), "end_time": time(10, 30),
        })
        self.assertNotEqual(replacement.pk, slot.pk)
        self.assertEqual(replacement.start_time, time(10))
        self.assertTrue(replacement.is_active)
        self.assertEqual(slot.appointments.count(), 1)
        slot.refresh_from_db()
        self.assertFalse(slot.is_active)

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


    # UT23
    def test_reject_update_removed_slot(self):

        slot = self.make_slot(
            is_active=False,
        )

        with self.assertRaises(ValidationError):

            update_availability(
                slot=slot,
                lecturer=self.lecturer,
                data={
                    "start_time": time(10, 0),
                    "end_time": time(10, 30),
                },
            )

        slot.refresh_from_db()

        self.assertFalse(slot.is_active)

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


    # UT24
    def test_reject_update_causing_overlap(self):

        slot = self.make_slot(
            start_time=time(9, 0),
            end_time=time(9, 30),
        )

        self.make_slot(
            start_time=time(10, 0),
            end_time=time(11, 0),
        )

        with self.assertRaises(ValidationError):

            update_availability(
                slot=slot,
                lecturer=self.lecturer,
                data={
                    "start_time": time(10, 30),
                    "end_time": time(11, 30),
                },
            )

        slot.refresh_from_db()

        self.assertEqual(
            slot.start_time,
            time(9, 0),
        )


# ==========================================
# REMOVE AVAILABILITY TESTS
# ==========================================

class RemoveAvailabilityTests(SchedulingTestBase):

    # UT16
    def test_reject_removal_of_booked_slot(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
        )

        with self.assertRaises(ValidationError):

            remove_availability(
                slot=slot,
                lecturer=self.lecturer,
            )

        slot.refresh_from_db()

        self.assertTrue(slot.is_active)


    # UT25
    def test_remove_unbooked_slot(self):

        slot = self.make_slot()

        remove_availability(
            slot=slot,
            lecturer=self.lecturer,
        )

        slot.refresh_from_db()

        self.assertFalse(slot.is_active)

        self.assertTrue(
            AvailabilitySlot.objects.filter(
                pk=slot.pk
            ).exists()
        )


    # UT26
    def test_reject_remove_other_lecturer_slot(self):

        slot = self.make_slot()

        with self.assertRaises(PermissionDenied):

            remove_availability(
                slot=slot,
                lecturer=self.lecturer2,
            )

        slot.refresh_from_db()

        self.assertTrue(slot.is_active)


# ==========================================
# APPOINTMENT BOOKING TESTS
# ==========================================

class BookingTests(SchedulingTestBase):

    # UT06
    def test_book_available_slot(self):

        slot = self.make_slot()

        appointment = book_appointment(
            student=self.student,
            slot_id=slot.id,
            purpose="Academic planning",
        )

        self.assertIsNotNone(appointment.pk)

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

        self.assertEqual(
            appointment.purpose,
            "Academic planning",
        )

        self.assertTrue(
            is_slot_booked(slot)
        )


    # UT07
    def test_reject_double_booking(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
        )

        with self.assertRaises(ValidationError):

            book_appointment(
                student=self.student2,
                slot_id=slot.id,
                purpose="Course registration",
            )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).count(),
            1,
        )


    # UT08
    def test_reject_inactive_slot(self):

        slot = self.make_slot(
            is_active=False,
        )

        with self.assertRaises(ValidationError):

            book_appointment(
                student=self.student,
                slot_id=slot.id,
                purpose="Academic planning",
            )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # UT09
    def test_reject_empty_purpose(self):

        slot = self.make_slot()

        with self.assertRaises(ValidationError):

            book_appointment(
                student=self.student,
                slot_id=slot.id,
                purpose="   ",
            )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # UT12
    def test_rebook_cancelled_slot(self):

        slot = self.make_slot()

        old_appointment = self.make_appointment(
            slot=slot,
        )

        cancel_appointment(
            appointment=old_appointment,
            user=self.student,
            reason="Timetable conflict",
        )

        self.assertFalse(
            is_slot_booked(slot)
        )

        new_appointment = book_appointment(
            student=self.student2,
            slot_id=slot.id,
            purpose="Course registration",
        )

        old_appointment.refresh_from_db()

        self.assertEqual(
            old_appointment.status,
            "cancelled",
        )

        self.assertEqual(
            new_appointment.status,
            "scheduled",
        )

        self.assertEqual(
            new_appointment.student,
            self.student2,
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).count(),
            2,
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).exclude(
                status="cancelled"
            ).count(),
            1,
        )

        self.assertTrue(
            is_slot_booked(slot)
        )


    # UT27
    def test_reject_booking_past_slot(self):

        slot = self.make_slot(
            date=self.past_date,
        )

        with self.assertRaises(ValidationError):

            book_appointment(
                student=self.student,
                slot_id=slot.id,
                purpose="Academic planning",
            )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


    # UT28
    def test_reject_nonexistent_slot(self):

        with self.assertRaises(ValidationError):

            book_appointment(
                student=self.student,
                slot_id=999999,
                purpose="Academic planning",
            )

        self.assertEqual(
            Appointment.objects.count(),
            0,
        )


# ==========================================
# APPOINTMENT CANCELLATION TESTS
# ==========================================

class CancellationTests(SchedulingTestBase):

    # UT10
    def test_student_cancel_appointment(self):

        appointment = self.make_appointment()

        cancel_appointment(
            appointment=appointment,
            user=self.student,
            reason="Timetable conflict",
        )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "cancelled",
        )

        self.assertEqual(
            appointment.cancellation_reason,
            "Timetable conflict",
        )

        self.assertEqual(
            appointment.cancelled_by,
            self.student,
        )

        self.assertIsNotNone(
            appointment.cancelled_at
        )

        self.assertFalse(
            is_slot_booked(appointment.slot)
        )


    # UT11
    def test_reject_empty_cancellation_reason(self):

        appointment = self.make_appointment()

        with self.assertRaises(ValidationError):

            cancel_appointment(
                appointment=appointment,
                user=self.student,
                reason="   ",
            )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


    # UT13
    def test_reject_unrelated_student_cancellation(self):

        appointment = self.make_appointment()

        with self.assertRaises(PermissionDenied):

            cancel_appointment(
                appointment=appointment,
                user=self.student2,
                reason="Unauthorized cancellation",
            )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


    # UT14
    def test_lecturer_cancel_appointment(self):

        appointment = self.make_appointment()

        cancel_appointment(
            appointment=appointment,
            user=self.lecturer,
            reason="Departmental meeting",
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

        self.assertEqual(
            appointment.cancellation_reason,
            "Departmental meeting",
        )


    # UT29
    def test_reject_cancellation_after_start(self):

        slot = self.make_slot(
            date=self.past_date,
        )

        appointment = self.make_appointment(
            slot=slot,
        )

        with self.assertRaises(ValidationError):

            cancel_appointment(
                appointment=appointment,
                user=self.student,
                reason="Unable to attend",
            )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "scheduled",
        )


    # UT30
    def test_reject_already_cancelled_appointment(self):

        appointment = self.make_appointment()

        cancel_appointment(
            appointment=appointment,
            user=self.student,
            reason="Original cancellation",
        )

        with self.assertRaises(ValidationError):

            cancel_appointment(
                appointment=appointment,
                user=self.student,
                reason="Second cancellation",
            )

        appointment.refresh_from_db()

        self.assertEqual(
            appointment.status,
            "cancelled",
        )

        self.assertEqual(
            appointment.cancellation_reason,
            "Original cancellation",
        )


# ==========================================
# APPOINTMENT LIFECYCLE TESTS
# ==========================================

class AppointmentLifecycleTests(SchedulingTestBase):

    # UT15
    def test_unverified_appointment_ends_without_documentation(self):

        expired_slot = self.make_slot(
            date=self.past_date,
        )

        expired_appointment = self.make_appointment(
            slot=expired_slot, booking_status="accepted",
        )

        future_appointment = self.make_appointment()

        cancelled_slot = self.make_slot(
            date=self.past_date,
            start_time=time(11, 0),
            end_time=time(11, 30),
        )

        cancelled_appointment = self.make_appointment(
            slot=cancelled_slot,
            status="cancelled",
            cancellation_reason="Timetable conflict",
            cancelled_by=self.student,
            cancelled_at=timezone.now(),
        )

        updated_count = update_expired_appointments()

        expired_appointment.refresh_from_db()
        future_appointment.refresh_from_db()
        cancelled_appointment.refresh_from_db()

        self.assertEqual(
            updated_count,
            1,
        )

        self.assertEqual(
            expired_appointment.status,
            "ended",
        )

        self.assertEqual(
            future_appointment.status,
            "scheduled",
        )

        self.assertEqual(
            cancelled_appointment.status,
            "cancelled",
        )

        self.assertEqual(
            update_expired_appointments(),
            0,
        )
