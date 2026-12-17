from rest_framework import serializers
from .models import PostConsultationRecord, FollowUpQuestion


MIN_SUMMARY_LENGTH = 5
MAX_SUMMARY_LENGTH = 5000
MIN_REFLECTION_LENGTH = 5
MAX_REFLECTION_LENGTH = 3000
MIN_FEEDBACK_LENGTH = 3
MAX_FEEDBACK_LENGTH = 2000
MIN_QUESTION_LENGTH = 5
MAX_QUESTION_LENGTH = 500
MAX_QUESTIONS = 10
MAX_ANSWER_LENGTH = 2000


class FollowUpQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FollowUpQuestion
        fields = ['id', 'question_text', 'student_answer']


class PostConsultationRecordSerializer(serializers.ModelSerializer):
    follow_up_questions = FollowUpQuestionSerializer(many=True, read_only=True)

    class Meta:
        model = PostConsultationRecord
        fields = [
            'id', 'appointment_id', 'lecturer', 'student',
            'lecturer_summary', 'lecturer_submitted_at',
            'student_reflection', 'student_feedback', 'student_submitted_at',
            'status', 'updated_at', 'follow_up_questions'
        ]


class LecturerSubmissionSerializer(serializers.Serializer):
    """FR-22, FR-23, FR-28"""
    lecturer_summary = serializers.CharField(
        required=True,
        allow_blank=False,
        min_length=MIN_SUMMARY_LENGTH,
        max_length=MAX_SUMMARY_LENGTH,
        error_messages={
            'blank': 'Please write a short summary of the consultation.',
            'min_length': (
                'Please write at least '
                f'{MIN_SUMMARY_LENGTH} characters for the summary.'
            ),
            'max_length': (
                'Please keep the summary to '
                f'{MAX_SUMMARY_LENGTH} characters or fewer.'
            ),
        },
    )
    follow_up_questions = serializers.ListField(
        child=serializers.CharField(
            allow_blank=False,
            min_length=MIN_QUESTION_LENGTH,
            max_length=MAX_QUESTION_LENGTH,
            trim_whitespace=True,
            error_messages={
                'blank': 'Please remove blank follow-up questions.',
                'min_length': (
                    'Each follow-up question needs at least '
                    f'{MIN_QUESTION_LENGTH} characters.'
                ),
                'max_length': (
                    'Please keep each follow-up question to '
                    f'{MAX_QUESTION_LENGTH} characters or fewer.'
                ),
            },
        ),
        required=False,
        default=list,
        max_length=MAX_QUESTIONS,
        error_messages={
            'max_length': (
                f'Please add no more than {MAX_QUESTIONS} follow-up '
                'questions.'
            ),
        },
    )

    def validate_follow_up_questions(self, value):
        cleaned = [question.strip() for question in value]
        seen = set()

        for question in cleaned:
            key = question.casefold()
            if key in seen:
                raise serializers.ValidationError(
                    'Please remove duplicate follow-up questions.'
                )
            seen.add(key)

        return cleaned


class StudentAnswerItemSerializer(serializers.Serializer):
    question_id = serializers.IntegerField()
    student_answer = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=MAX_ANSWER_LENGTH,
        trim_whitespace=True,
        error_messages={
            'blank': 'Please answer every follow-up question.',
            'max_length': (
                'Please keep each answer to '
                f'{MAX_ANSWER_LENGTH} characters or fewer.'
            ),
        },
    )


class StudentSubmissionSerializer(serializers.Serializer):
    """FR-25, FR-26, FR-27, FR-28"""
    student_reflection = serializers.CharField(
        required=True,
        allow_blank=False,
        min_length=MIN_REFLECTION_LENGTH,
        max_length=MAX_REFLECTION_LENGTH,
        error_messages={
            'blank': 'Please write your reflection before submitting.',
            'min_length': (
                'Please write at least '
                f'{MIN_REFLECTION_LENGTH} characters for your reflection.'
            ),
            'max_length': (
                'Please keep your reflection to '
                f'{MAX_REFLECTION_LENGTH} characters or fewer.'
            ),
        },
    )
    student_feedback = serializers.CharField(
        required=True,
        allow_blank=False,
        min_length=MIN_FEEDBACK_LENGTH,
        max_length=MAX_FEEDBACK_LENGTH,
        error_messages={
            'blank': 'Please share your feedback before submitting.',
            'min_length': (
                'Please write at least '
                f'{MIN_FEEDBACK_LENGTH} characters for your feedback.'
            ),
            'max_length': (
                'Please keep your feedback to '
                f'{MAX_FEEDBACK_LENGTH} characters or fewer.'
            ),
        },
    )
    answers = StudentAnswerItemSerializer(
        many=True,
        required=False,
        default=list,
        max_length=MAX_QUESTIONS,
    )
