from rest_framework import serializers
from .models import SemesterRequirement, Notification, Escalation


class SemesterRequirementSerializer(serializers.ModelSerializer):
    class Meta:
        model = SemesterRequirement
        fields = '__all__'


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