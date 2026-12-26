
from datetime import time, timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.db import (
    connection,
    connections,
    transaction,
    IntegrityError,
    close_old_connections,
)
from django.db.models.deletion import ProtectedError
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from rest_framework.exceptions import ValidationError

from .models import AvailabilitySlot, Appointment

from .services import (
    create_availability,
    book_appointment,
    remove_availability,
)


User = get_user_model()


# ==========================================
# DATABASE TEST HELPERS
# ==========================================

class DatabaseTestMixin:

    def create_test_users(self):

        self.lecturer = User.objects.create_user(
            username="db_lecturer",
            password="TestPassword123!",
            first_name="Test",
            last_name="Lecturer",
            role="lecturer",
        )

        self.student = User.objects.create_user(
            username="db_student",
            password="TestPassword123!",
            first_name="First",
            last_name="Student",
            role="student",
            assigned_advisor=self.lecturer,
        )

        self.student2 = User.objects.create_user(
            username="db_student2",
            password="TestPassword123!",
            first_name="Second",
            last_name="Student",
            role="student",
            assigned_advisor=self.lecturer,
        )

        self.future_date = (
            timezone.localdate()
            + timedelta(days=14 - timezone.localdate().weekday())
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
            "purpose": "Database testing",
            "status": Appointment.Status.SCHEDULED,
        }

        data.update(overrides)

        if "slot" not in data:
            data["slot"] = self.make_slot()

        return Appointment.objects.create(
            **data
        )


# ==========================================
# DATABASE CONSTRAINT TESTS
# ==========================================

class DatabaseConstraintTests(
    DatabaseTestMixin,
    TestCase
):

    def setUp(self):
        self.create_test_users()


    # DB01
    def test_database_rejects_invalid_time_range(self):

        with self.assertRaises(IntegrityError):

            with transaction.atomic():

                self.make_slot(
                    start_time=time(10, 0),
                    end_time=time(9, 0),
                )

        self.assertEqual(
            AvailabilitySlot.objects.count(),
            0,
        )


    # DB02
    def test_database_rejects_duplicate_active_booking(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
            student=self.student,
        )

        with self.assertRaises(IntegrityError):

            with transaction.atomic():

                self.make_appointment(
                    slot=slot,
                    student=self.student2,
                )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).count(),
            1,
        )


    # DB03
    def test_database_allows_booking_cancelled_slot(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
            status=Appointment.Status.CANCELLED,
            cancellation_reason="Test cancellation",
            cancelled_by=self.student,
            cancelled_at=timezone.now(),
        )

        appointment = self.make_appointment(
            slot=slot,
            student=self.student2,
            status=Appointment.Status.SCHEDULED,
        )

        self.assertIsNotNone(appointment.pk)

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
                status=Appointment.Status.CANCELLED
            ).count(),
            1,
        )


    # DB04
    def test_database_allows_multiple_cancelled_records(self):

        slot = self.make_slot()

        self.make_appointment(
            slot=slot,
            student=self.student,
            status=Appointment.Status.CANCELLED,
            cancellation_reason="First cancellation",
            cancelled_by=self.student,
            cancelled_at=timezone.now(),
        )

        self.make_appointment(
            slot=slot,
            student=self.student2,
            status=Appointment.Status.CANCELLED,
            cancellation_reason="Second cancellation",
            cancelled_by=self.student2,
            cancelled_at=timezone.now(),
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot,
                status=Appointment.Status.CANCELLED,
            ).count(),
            2,
        )


    # DB05
    def test_protect_slot_with_appointment_history(self):

        slot = self.make_slot()

        appointment = self.make_appointment(
            slot=slot,
            status=Appointment.Status.CANCELLED,
            cancellation_reason="Test cancellation",
            cancelled_by=self.student,
            cancelled_at=timezone.now(),
        )

        with self.assertRaises(ProtectedError):
            slot.delete()

        self.assertTrue(
            AvailabilitySlot.objects.filter(
                pk=slot.pk
            ).exists()
        )

        self.assertTrue(
            Appointment.objects.filter(
                pk=appointment.pk
            ).exists()
        )


    # DB06
    def test_protect_student_with_appointment_history(self):

        appointment = self.make_appointment(
            student=self.student,
        )

        with self.assertRaises(ProtectedError):
            self.student.delete()

        self.assertTrue(
            User.objects.filter(
                pk=self.student.pk
            ).exists()
        )

        self.assertTrue(
            Appointment.objects.filter(
                pk=appointment.pk
            ).exists()
        )


    # DB07
    def test_protect_lecturer_with_availability(self):

        slot = self.make_slot()

        with self.assertRaises(ProtectedError):
            self.lecturer.delete()

        self.assertTrue(
            User.objects.filter(
                pk=self.lecturer.pk
            ).exists()
        )

        self.assertTrue(
            AvailabilitySlot.objects.filter(
                pk=slot.pk
            ).exists()
        )


    # DB08
    def test_transaction_rollback(self):

        slot = self.make_slot()

        with self.assertRaises(RuntimeError):

            with transaction.atomic():

                book_appointment(
                    student=self.student,
                    slot_id=slot.id,
                    purpose="Rollback test",
                )

                # Simulate a failure before commit.
                raise RuntimeError(
                    "Simulated transaction failure"
                )

        self.assertEqual(
            Appointment.objects.filter(
                slot=slot
            ).count(),
            0,
        )

        slot.refresh_from_db()

        self.assertTrue(slot.is_active)


# ==========================================
# CONCURRENT TRANSACTION TESTS
# ==========================================

@skipUnless(
    connection.vendor == "postgresql",
    "Concurrency tests require PostgreSQL.",
)
class ConcurrencyTests(
    DatabaseTestMixin,
    TransactionTestCase
):

    def setUp(self):
        self.create_test_users()


    def run_concurrently(self, *operations):

        barrier = Barrier(len(operations))

        def worker(operation):

            close_old_connections()

            try:

                # Limit database waits so a failed
                # locking test cannot wait indefinitely.
                with connection.cursor() as cursor:
                    cursor.execute(
                        "SET lock_timeout = '10s'"
                    )
                    cursor.execute(
                        "SET statement_timeout = '20s'"
                    )

                # Synchronize worker start.
                barrier.wait(timeout=15)

                try:
                    result = operation()

                    return (
                        "success",
                        result.pk,
                    )

                except ValidationError as error:

                    return (
                        "rejected",
                        str(error.detail),
                    )

            finally:

                # Each thread has its own connection.
                connections.close_all()

        with ThreadPoolExecutor(
            max_workers=len(operations)
        ) as executor:

            futures = [
                executor.submit(worker, operation)
                for operation in operations
            ]

            return [
                future.result(timeout=60)
                for future in futures
            ]


    # DB09
    def test_simultaneous_booking_same_slot(self):

        slot = self.make_slot()

        student_id = self.student.id
        student2_id = self.student2.id
        slot_id = slot.id

        def first_booking():

            student = User.objects.get(
                pk=student_id
            )

            return book_appointment(
                student=student,
                slot_id=slot_id,
                purpose="First concurrent booking",
            )

        def second_booking():

            student = User.objects.get(
                pk=student2_id
            )

            return book_appointment(
                student=student,
                slot_id=slot_id,
                purpose="Second concurrent booking",
            )

        results = self.run_concurrently(
            first_booking,
            second_booking,
        )

        outcomes = [
            result[0]
            for result in results
        ]

        self.assertCountEqual(
            outcomes,
            ["success", "rejected"],
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot_id=slot_id
            ).exclude(
                status=Appointment.Status.CANCELLED
            ).count(),
            1,
        )


    # DB10
    def test_simultaneous_overlapping_availability(self):

        lecturer_id = self.lecturer.id
        future_date = self.future_date

        def first_availability():

            lecturer = User.objects.get(
                pk=lecturer_id
            )

            return create_availability(
                lecturer=lecturer,
                date=future_date,
                start_time=time(9, 0),
                end_time=time(10, 0),
                meeting_format="online",
            )

        def second_availability():

            lecturer = User.objects.get(
                pk=lecturer_id
            )

            return create_availability(
                lecturer=lecturer,
                date=future_date,
                start_time=time(9, 30),
                end_time=time(10, 30),
                meeting_format="in_person",
            )

        results = self.run_concurrently(
            first_availability,
            second_availability,
        )

        outcomes = [
            result[0]
            for result in results
        ]

        self.assertCountEqual(
            outcomes,
            ["success", "rejected"],
        )

        self.assertEqual(
            AvailabilitySlot.objects.filter(
                lecturer_id=lecturer_id,
                date=future_date,
                is_active=True,
            ).count(),
            1,
        )


    # DB11
    def test_simultaneous_booking_different_slots(self):

        first_slot = self.make_slot(
            start_time=time(9, 0),
            end_time=time(9, 30),
        )

        second_slot = self.make_slot(
            start_time=time(10, 0),
            end_time=time(10, 30),
        )

        student_id = self.student.id
        student2_id = self.student2.id

        first_slot_id = first_slot.id
        second_slot_id = second_slot.id

        def first_booking():

            student = User.objects.get(
                pk=student_id
            )

            return book_appointment(
                student=student,
                slot_id=first_slot_id,
                purpose="First independent booking",
            )

        def second_booking():

            student = User.objects.get(
                pk=student2_id
            )

            return book_appointment(
                student=student,
                slot_id=second_slot_id,
                purpose="Second independent booking",
            )

        results = self.run_concurrently(
            first_booking,
            second_booking,
        )

        outcomes = [
            result[0]
            for result in results
        ]

        self.assertCountEqual(
            outcomes,
            ["success", "success"],
        )

        self.assertEqual(
            Appointment.objects.count(),
            2,
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot_id=first_slot_id
            ).count(),
            1,
        )

        self.assertEqual(
            Appointment.objects.filter(
                slot_id=second_slot_id
            ).count(),
            1,
        )


    # DB12
    def test_simultaneous_booking_and_slot_removal(self):

        slot = self.make_slot()

        slot_id = slot.id
        student_id = self.student.id
        lecturer_id = self.lecturer.id

        def booking_operation():

            student = User.objects.get(
                pk=student_id
            )

            return book_appointment(
                student=student,
                slot_id=slot_id,
                purpose="Concurrent removal test",
            )

        def removal_operation():

            lecturer = User.objects.get(
                pk=lecturer_id
            )

            target_slot = AvailabilitySlot.objects.get(
                pk=slot_id
            )

            return remove_availability(
                slot=target_slot,
                lecturer=lecturer,
            )

        results = self.run_concurrently(
            booking_operation,
            removal_operation,
        )

        outcomes = [
            result[0]
            for result in results
        ]

        self.assertCountEqual(
            outcomes,
            ["success", "rejected"],
        )

        slot.refresh_from_db()

        active_appointments = (
            Appointment.objects.filter(
                slot_id=slot_id
            ).exclude(
                status=Appointment.Status.CANCELLED
            ).count()
        )

        if outcomes[0] == "success":

            # Booking won the race.
            self.assertTrue(slot.is_active)

            self.assertEqual(
                active_appointments,
                1,
            )

        else:

            # Removal won the race.
            self.assertFalse(slot.is_active)

            self.assertEqual(
                active_appointments,
                0,
            )
