from rest_framework import serializers
from .models import PostConsultationRecord, FollowUpQuestion


class FollowUpQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FollowUpQuestion
        fields = ['id', 'question_text', 'student_answer']


class PostConsultationRecordSerializer(serializers.ModelSerializer):
    follow_up_questions = FollowUpQuestionSerializer(many=True, read_only=True)
    student_name = serializers.StringRelatedField(source='student', read_only=True)
    lecturer_name = serializers.StringRelatedField(source='lecturer', read_only=True)

    class Meta:
        model = PostConsultationRecord
        fields = [
            'id', 'appointment_id', 'lecturer', 'lecturer_name',
            'student', 'student_name',
            'lecturer_summary', 'lecturer_submitted_at',
            'student_reflection', 'student_feedback', 'student_submitted_at',
            'status', 'updated_at', 'follow_up_questions'
        ]


class LecturerSubmissionSerializer(serializers.Serializer):
    """FR-22, FR-23, FR-28"""
    lecturer_summary = serializers.CharField(
        required=True, allow_blank=False, trim_whitespace=True, max_length=3000
    )
    follow_up_questions = serializers.ListField(
        child=serializers.CharField(allow_blank=False, trim_whitespace=True, max_length=500),
        required=False,
        default=list
    )


class StudentAnswerItemSerializer(serializers.Serializer):
    question_id = serializers.IntegerField()
    student_answer = serializers.CharField(
        required=True, allow_blank=False, trim_whitespace=True, max_length=2000
    )


class StudentSubmissionSerializer(serializers.Serializer):
    """FR-25, FR-26, FR-27, FR-28"""
    student_reflection = serializers.CharField(
        required=True, allow_blank=False, trim_whitespace=True, max_length=3000
    )
    student_feedback = serializers.CharField(
        required=True, allow_blank=False, trim_whitespace=True, max_length=2000
    )
    answers = StudentAnswerItemSerializer(many=True, required=False, default=list)