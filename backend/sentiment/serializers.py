from rest_framework import serializers

from .models import SentimentAnalysisResult


class SentimentRequestSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=5000, trim_whitespace=True)


class SentimentAnalysisResultSerializer(serializers.ModelSerializer):
    appointment_id = serializers.IntegerField(source='consultation.appointment_id', read_only=True)
    student_id = serializers.IntegerField(source='consultation.student_id', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_email = serializers.EmailField(source='consultation.student.email', read_only=True)
    lecturer_name = serializers.SerializerMethodField()
    analyzed_by_name = serializers.SerializerMethodField()
    scores = serializers.SerializerMethodField()

    class Meta:
        model = SentimentAnalysisResult
        fields = [
            'id',
            'appointment_id',
            'student_id',
            'student_name',
            'student_email',
            'lecturer_name',
            'analyzed_text',
            'processed_text',
            'lemmatized_tokens',
            'compound_score',
            'scores',
            'label',
            'is_at_risk',
            'analyzed_by_name',
            'analyzed_at',
        ]

    def get_student_name(self, obj):
        return obj.consultation.student.get_full_name() or obj.consultation.student.username

    def get_lecturer_name(self, obj):
        return obj.consultation.lecturer.get_full_name() or obj.consultation.lecturer.username

    def get_analyzed_by_name(self, obj):
        if not obj.analyzed_by:
            return None
        return obj.analyzed_by.get_full_name() or obj.analyzed_by.username

    def get_scores(self, obj):
        return {
            'positive': obj.positive_score,
            'neutral': obj.neutral_score,
            'negative': obj.negative_score,
        }
