from rest_framework import serializers
from .models import SemesterRequirement, Notification, Escalation


class SemesterRequirementSerializer(serializers.ModelSerializer):
    class Meta:
        model = SemesterRequirement
        fields = '__all__'

    def validate_semester_name(self, value):
        name = (value or '').strip()
        if len(name) < 3:
            raise serializers.ValidationError(
                'Please enter a semester name with at least 3 characters.'
            )
        return name

    def validate_min_sessions(self, value):
        if value < 1:
            raise serializers.ValidationError(
                'The minimum number of sessions must be at least 1.'
            )
        if value > 50:
            raise serializers.ValidationError(
                'The minimum number of sessions cannot be more than 50.'
            )
        return value

    def validate(self, attrs):
        start_date = attrs.get(
            'start_date',
            getattr(self.instance, 'start_date', None),
        )
        end_date = attrs.get(
            'end_date',
            getattr(self.instance, 'end_date', None),
        )
        reminder_deadline = attrs.get(
            'reminder_deadline',
            getattr(self.instance, 'reminder_deadline', None),
        )

        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({
                'end_date': 'The end date must be on or after the start date.'
            })

        if reminder_deadline and start_date and reminder_deadline < start_date:
            raise serializers.ValidationError({
                'reminder_deadline': (
                    'The reminder deadline must be on or after the start date.'
                )
            })

        if reminder_deadline and end_date and reminder_deadline > end_date:
            raise serializers.ValidationError({
                'reminder_deadline': (
                    'The reminder deadline must be on or before the end date.'
                )
            })

        return attrs


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = '__all__'
        read_only_fields = ['id', 'created_at']


class EscalationSerializer(serializers.ModelSerializer):
    semester_name = serializers.CharField(source='semester.semester_name', read_only=True)
    min_sessions = serializers.IntegerField(source='semester.min_sessions', read_only=True)

    class Meta:
        model = Escalation
        fields = [
            'id',
            'semester',
            'semester_name',
            'min_sessions',
            'student',
            'advisor',
            'student_name',
            'student_email',
            'advisor_name',
            'advisor_email',
            'completed_sessions',
            'status',
            'advisor_notes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']