
from rest_framework import serializers
from .models import AvailabilitySlot, Appointment



class AvailabilitySlotSerializer(serializers.ModelSerializer):

    lecturer_name = serializers.StringRelatedField(
        source='lecturer',
        read_only=True
    )

    is_booked = serializers.SerializerMethodField()

    class Meta:
        model = AvailabilitySlot

        fields = [
            'id',
            'lecturer',
            'lecturer_name',
            'date',
            'start_time',
            'end_time',
            'meeting_format',
            'is_active',
            'is_booked',
            'private',
            'venue',
            'created_at'
        ]

        read_only_fields = [
            'private',
            'id',
            'lecturer',
            'is_active',
            'created_at'
        ]

    def to_representation(self, instance):
        result = super().to_representation(instance)
        request = self.context.get('request')
        if request is None or request.user.pk != instance.lecturer_id:
            result.pop('venue', None)
        return result

    def get_is_booked(self, obj):
        if hasattr(obj, 'reserved'):
            return obj.reserved
        return obj.appointments.exclude(
            status=Appointment.Status.CANCELLED
        ).exists()

    def validate(self, data):

        start_time = data.get(
            'start_time',
            getattr(self.instance, 'start_time', None)
        )

        end_time = data.get(
            'end_time',
            getattr(self.instance, 'end_time', None)
        )

        if start_time and end_time:
            if end_time <= start_time:
                raise serializers.ValidationError({
                    'end_time':
                        'End time must be after start time.'
                })

        return data



class AppointmentSerializer(serializers.ModelSerializer):
    purpose = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=500,
        error_messages={'blank': 'Please enter the purpose of this consultation.'},
    )
    venue = serializers.SerializerMethodField()

    def get_venue(self, obj):
        # A cancelled slot may have been reused by another student.
        return '' if obj.status == Appointment.Status.CANCELLED else obj.slot.venue

    student_name = serializers.StringRelatedField(
        source='student',
        read_only=True
    )

    lecturer_name = serializers.StringRelatedField(
        source='slot.lecturer',
        read_only=True
    )

    slot_details = AvailabilitySlotSerializer(
        source='slot',
        read_only=True
    )

    meeting_format = serializers.CharField(
        source='slot.meeting_format',
        read_only=True
    )

    class Meta:
        model = Appointment

        fields = [
            'id',
            'student',
            'student_name',
            'lecturer_name',
            'slot',
            'slot_details',
            'purpose',
            'meeting_format',
            'status',
            'booking_status',
            'attendance_status',
            'attendance_marked_at',
            'venue',
            'student_checkin',
            'lecturer_checkin',
            'verified_at',
            'ended_at',
            'student_report',
            'lecturer_report',
            'cancellation_reason',
            'cancelled_by',
            'cancelled_at',
            'completed_at',
            'created_at',
            'updated_at'
        ]

        read_only_fields = [
            'id',
            'student',
            'meeting_format',
            'status',
            'booking_status',
            'attendance_status',
            'attendance_marked_at',
            'venue',
            'student_checkin',
            'lecturer_checkin',
            'verified_at',
            'ended_at',
            'student_report',
            'lecturer_report',
            'cancellation_reason',
            'cancelled_by',
            'cancelled_at',
            'completed_at',
            'created_at',
            'updated_at'
        ]


class CancelAppointmentSerializer(serializers.Serializer):
    cancellation_reason = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True
    )


class RejectAppointmentSerializer(serializers.Serializer):
    reopen = serializers.BooleanField(default=True)
    reason = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True
    )


class MarkAttendanceSerializer(serializers.Serializer):
    attendance_status = serializers.ChoiceField(
        choices=[
            Appointment.AttendanceStatus.ATTENDED,
            Appointment.AttendanceStatus.NOT_ATTENDED,
        ],
        required=True
    )
