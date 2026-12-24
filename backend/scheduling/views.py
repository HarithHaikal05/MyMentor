
from django.shortcuts import get_object_or_404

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
    update_expired_appointments,
    slot_datetime,
)

from django.utils import timezone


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

        queryset = AvailabilitySlot.objects.select_related(
            'lecturer'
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

            now = timezone.localtime()

            booked_slot_ids = Appointment.objects.exclude(
                status=Appointment.Status.CANCELLED
            ).values_list('slot_id', flat=True)

            from django.db.models import Q

            return queryset.filter(
                lecturer_id=advisor_id, private=False,
                is_active=True
            ).filter(
                Q(date__gt=now.date()) |
                Q(
                    date=now.date(),
                    start_time__gt=now.time()
                )
            ).exclude(
                date__in=BlockedDay.objects.filter(lecturer_id=advisor_id).values("date")
            ).exclude(
                id__in=booked_slot_ids
            )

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

        return Response(
            self.get_serializer(
                cancelled_appointment
            ).data,
            status=status.HTTP_200_OK
        )
