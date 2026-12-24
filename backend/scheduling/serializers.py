
from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework import serializers

from .models import AvailabilitySlot, Appointment


MIN_SLOT_MINUTES = 15
MAX_SLOT_MINUTES = 240
MAX_ADVANCE_DAYS = 90
MIN_PURPOSE_LENGTH = 10
MAX_PURPOSE_LENGTH = 250
MIN_CANCEL_REASON_LENGTH = 3
MAX_CANCEL_REASON_LENGTH = 500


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
            'is_booked', 'venue',
            'created_at'
        ]

        read_only_fields = [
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
        return obj.appointments.exclude(
            status=Appointment.Status.CANCELLED
        ).exists()

    def validate_date(self, value):
        today = timezone.localdate()

        if value < today:
            raise serializers.ValidationError(
                'Please choose today or a future date.'
            )

        if value > today + timedelta(days=MAX_ADVANCE_DAYS):
            raise serializers.ValidationError(
                f'Availability can only be set up to '
                f'{MAX_ADVANCE_DAYS} days ahead.'
            )

        return value

    def validate(self, data):
        date = data.get('date', getattr(self.instance, 'date', None))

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
                        'The end time must be later than the start time.'
                })

            if date:
                duration_minutes = (
                    datetime.combine(date, end_time)
                    - datetime.combine(date, start_time)
                ).total_seconds() / 60

                if duration_minutes < MIN_SLOT_MINUTES:
                    raise serializers.ValidationError({
                        'end_time': (
                            f'Each consultation slot must be at least '
                            f'{MIN_SLOT_MINUTES} minutes long.'
                        )
                    })

                if duration_minutes > MAX_SLOT_MINUTES:
                    raise serializers.ValidationError({
                        'end_time': (
                            f'Each consultation slot can be at most '
                            f'{MAX_SLOT_MINUTES // 60} hours long.'
                        )
                    })

        return data


class AppointmentSerializer(serializers.ModelSerializer):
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

    purpose = serializers.CharField(
        min_length=MIN_PURPOSE_LENGTH,
        max_length=MAX_PURPOSE_LENGTH,
        trim_whitespace=True,
        error_messages={
            'min_length': (
                'Please describe what you would like to discuss in at least '
                f'{MIN_PURPOSE_LENGTH} characters.'
            ),
            'max_length': (
                'Please keep the consultation topic to '
                f'{MAX_PURPOSE_LENGTH} characters or fewer.'
            ),
            'blank': 'Please describe what you would like to discuss.',
        },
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
            'venue', 'student_checkin', 'lecturer_checkin', 'verified_at',
            'ended_at', 'student_report', 'lecturer_report', 'cancellation_reason',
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
            'venue', 'student_checkin', 'lecturer_checkin', 'verified_at',
            'ended_at', 'student_report', 'lecturer_report', 'cancellation_reason',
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
        trim_whitespace=True,
        min_length=MIN_CANCEL_REASON_LENGTH,
        max_length=MAX_CANCEL_REASON_LENGTH,
        error_messages={
            'min_length': 'Please give a short reason for cancelling.',
            'max_length': (
                'Please keep the cancellation reason to '
                f'{MAX_CANCEL_REASON_LENGTH} characters or fewer.'
            ),
            'blank': 'Please give a short reason for cancelling.',
        },
    )
