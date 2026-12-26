
from django.shortcuts import get_object_or_404
from django.db.models import Exists, OuterRef

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied

from .models import AvailabilitySlot, Appointment, BlockedDay

from .serializers import (
    AvailabilitySlotSerializer,
    AppointmentSerializer,
    CancelAppointmentSerializer,
    RejectAppointmentSerializer,
    MarkAttendanceSerializer,
)

from .permissions import (
    IsStudent,
    IsLecturer,
    get_assigned_advisor_id,
)

from .services import (
    create_availability,
    update_availability,
    remove_availability,
    book_appointment,
    cancel_appointment,
    accept_appointment,
    reject_appointment,
    mark_appointment_attendance,
    update_expired_appointments,
    slot_datetime, MIN_NOTICE,
)

from django.utils import timezone

from accounts.audit import log_audit
from accounts.models import AuditLog


# ==========================================
# AVAILABILITY SLOT API
# ==========================================

class AvailabilitySlotViewSet(viewsets.ModelViewSet):

    serializer_class = AvailabilitySlotSerializer

    http_method_names = [
        'get', 'post', 'patch',
        'delete', 'head', 'options'
    ]

    def get_permissions(self):
        if self.action in [
            'create',
            'partial_update',
            'destroy'
        ]:
            return [
                IsAuthenticated(),
                IsLecturer()
            ]

        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user

        reservations = Appointment.objects.filter(slot_id=OuterRef('pk')).exclude(
            status=Appointment.Status.CANCELLED
        )
        queryset = AvailabilitySlot.objects.select_related('lecturer').annotate(
            reserved=Exists(reservations)
        )

        role = getattr(user, 'role', None)

        # Lecturer can view their own availability.
        if role == 'lecturer':
            return queryset.filter(
                lecturer=user,
                is_active=True
            )

        # Student can view assigned advisor's
        # available consultation slots.
        if role == 'student':
            advisor_id = get_assigned_advisor_id(user)

            if advisor_id is None:
                return queryset.none()

            now = timezone.localtime() + MIN_NOTICE

            booked_slot_ids = Appointment.objects.exclude(
                status=Appointment.Status.CANCELLED
            ).values_list('slot_id', flat=True)

            from django.db.models import Q

            return queryset.filter(
                lecturer_id=advisor_id,
                private=False,
                is_active=True
            ).filter(
                Q(date__gt=now.date()) |
                Q(
                    date=now.date(),
                    start_time__gte=now.time()
                )
            ).exclude(
                date__in=BlockedDay.objects.filter(lecturer_id=advisor_id).values("date")
            ).exclude(
                id__in=booked_slot_ids
            )

        # Admin can view all active availability slots (read-only).
        if role == 'admin':
            return queryset.filter(is_active=True)

        return queryset.none()

    # Create availability.

    def create(self, request, *args, **kwargs):

        serializer = self.get_serializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data

        slot = create_availability(
            lecturer=request.user,
            venue=data.get('venue', ''),
            date=data['date'],
            start_time=data['start_time'],
            end_time=data['end_time'],
            meeting_format=data.get(
                'meeting_format',
                AvailabilitySlot.MeetingFormat.ONLINE
            )
        )

        return Response(
            self.get_serializer(slot).data,
            status=status.HTTP_201_CREATED
        )


    # Update availability.
    def partial_update(self, request, *args, **kwargs):
        slot = self.get_object()

        serializer = self.get_serializer(
            slot,
            data=request.data,
            partial=True
        )

        serializer.is_valid(raise_exception=True)

        updated_slot = update_availability(
            slot=slot,
            lecturer=request.user,
            data=serializer.validated_data
        )

        return Response(
            self.get_serializer(updated_slot).data
        )

    # Remove availability.
    def destroy(self, request, *args, **kwargs):
        slot = self.get_object()

        remove_availability(
            slot=slot,
            lecturer=request.user
        )

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )


# ==========================================
# APPOINTMENT API
# ==========================================

class AppointmentViewSet(viewsets.ModelViewSet):

    serializer_class = AppointmentSerializer

    http_method_names = [
        'get', 'post', 'head', 'options'
    ]

    def get_permissions(self):
        if self.action == 'create':
            return [
                IsAuthenticated(),
                IsStudent()
            ]

        if self.action in ('accept', 'reject', 'attendance'):
            return [
                IsAuthenticated(),
                IsLecturer()
            ]

        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user

        queryset = Appointment.objects.select_related(
            'student',
            'slot',
            'slot__lecturer',
            'cancelled_by'
        )

        role = getattr(user, 'role', None)

        # Student can only view their own appointments.
        if role == 'student':
            return queryset.filter(student=user)

        # Lecturer can only view their own bookings.
        if role == 'lecturer':
            return queryset.filter(
                slot__lecturer=user
            )

        # Admin can view all appointments (read-only).
        if role == 'admin':
            return queryset

        return queryset.none()

    # Retrieve appointment list.
    def list(self, request, *args, **kwargs):
        update_expired_appointments()

        return super().list(
            request, *args, **kwargs
        )

    # Retrieve individual appointment.
    def retrieve(self, request, *args, **kwargs):
        update_expired_appointments()

        return super().retrieve(
            request, *args, **kwargs
        )

    # Book appointment.
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        slot = data['slot']

        advisor_id = get_assigned_advisor_id(
            request.user
        )

        if (
            advisor_id is None
            or slot.lecturer_id != advisor_id
        ):
            raise PermissionDenied(
                "You can only book appointments "
                "with your assigned academic advisor."
            )

        appointment = book_appointment(
            student=request.user,
            slot_id=slot.id,
            purpose=data['purpose']
        )
        log_audit(
            AuditLog.Action.BOOKING_CREATED,
            request=request,
            target=f'Appointment #{appointment.id}',
            details={'slot_id': slot.id, 'date': str(slot.date)},
        )

        return Response(
            self.get_serializer(appointment).data,
            status=status.HTTP_201_CREATED
        )

    # Cancel appointment.
    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        appointment = self.get_object()

        serializer = CancelAppointmentSerializer(
            data=request.data
        )

        serializer.is_valid(raise_exception=True)

        cancelled_appointment = cancel_appointment(
            appointment=appointment,
            user=request.user,
            reason=serializer.validated_data[
                'cancellation_reason'
            ]
        )
        log_audit(
            AuditLog.Action.BOOKING_CANCELLED,
            request=request,
            target=f'Appointment #{cancelled_appointment.id}',
            details={'reason': serializer.validated_data['cancellation_reason']},
        )

        return Response(
            self.get_serializer(
                cancelled_appointment
            ).data,
            status=status.HTTP_200_OK
        )

    # Accept appointment booking (lecturer).
    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        appointment = self.get_object()
        accepted_appointment = accept_appointment(
            appointment=appointment,
            lecturer=request.user,
        )
        log_audit(
            AuditLog.Action.BOOKING_ACCEPTED,
            request=request,
            target=f'Appointment #{accepted_appointment.id}',
        )
        return Response(
            self.get_serializer(accepted_appointment).data,
            status=status.HTTP_200_OK
        )

    # Reject appointment booking (lecturer).
    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        appointment = self.get_object()
        serializer = RejectAppointmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        rejected_appointment = reject_appointment(
            appointment=appointment,
            lecturer=request.user,
            reason=serializer.validated_data['reason'],
            reopen=serializer.validated_data['reopen'],
        )
        log_audit(
            AuditLog.Action.BOOKING_REJECTED,
            request=request,
            target=f'Appointment #{rejected_appointment.id}',
            details={
                'reason': serializer.validated_data['reason'],
                'reopen': serializer.validated_data['reopen'],
            },
        )
        return Response(
            self.get_serializer(rejected_appointment).data,
            status=status.HTTP_200_OK
        )

    # Mark appointment attendance (lecturer).
    @action(detail=True, methods=['post'])
    def attendance(self, request, pk=None):
        appointment = self.get_object()
        serializer = MarkAttendanceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated_appointment = mark_appointment_attendance(
            appointment=appointment,
            lecturer=request.user,
            attendance_status=serializer.validated_data['attendance_status'],
        )
        return Response(
            self.get_serializer(updated_appointment).data,
            status=status.HTTP_200_OK
        )
