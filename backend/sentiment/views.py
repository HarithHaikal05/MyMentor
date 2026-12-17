from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from consultation.models import PostConsultationRecord
from consultation.services import (
    ensure_ended_consultation_record,
    get_appointment_for_consultation,
)
from scheduling.models import Appointment
from .models import SentimentAnalysisResult
from .serializers import (
    SentimentAnalysisResultSerializer,
    SentimentRequestSerializer,
)
from .services import analyze_sentiment


def _require_lecturer_or_admin(user):
    if getattr(user, 'role', None) not in ('lecturer', 'admin'):
        raise PermissionDenied(
            'Only lecturers or administrators can access sentiment analysis.'
        )


def _serialize_consultation_sentiment_item(record, appointment_map):
    apt = appointment_map.get(record.appointment_id)
    sentiment_obj = getattr(record, 'sentiment_result', None)

    return {
        'appointment_id': record.appointment_id,
        'consultation_id': record.id,
        'consultation_status': record.status,
        'student_id': record.student_id,
        'student_name': record.student.get_full_name() or record.student.username,
        'student_email': record.student.email,
        'lecturer_name': record.lecturer.get_full_name() or record.lecturer.username,
        'purpose': apt.purpose if apt else f'Consultation #{record.appointment_id}',
        'appointment_date': apt.slot.date.isoformat() if apt else None,
        'appointment_start_time': apt.slot.start_time.strftime('%H:%M') if apt else None,
        'appointment_end_time': apt.slot.end_time.strftime('%H:%M') if apt else None,
        'student_feedback': record.student_feedback or '',
        'student_submitted_at': (
            record.student_submitted_at.isoformat()
            if record.student_submitted_at
            else None
        ),
        'sentiment': (
            SentimentAnalysisResultSerializer(sentiment_obj).data
            if sentiment_obj is not None
            else None
        ),
    }


class SentimentAnalysisView(APIView):
    """Run VADER-safe preprocessing and sentiment analysis on arbitrary feedback text."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        _require_lecturer_or_admin(request.user)
        serializer = SentimentRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = analyze_sentiment(serializer.validated_data['text'])
        return Response(result, status=status.HTTP_200_OK)


class ConsultationSentimentAnalyzeView(APIView):
    """Run VADER sentiment analysis on a consultation's student feedback and save the result."""

    permission_classes = [IsAuthenticated]

    def post(self, request, appointment_id):
        _require_lecturer_or_admin(request.user)

        appointment = get_appointment_for_consultation(appointment_id)
        if (
            getattr(request.user, 'role', None) == 'lecturer'
            and appointment.slot.lecturer_id != request.user.id
        ):
            raise PermissionDenied(
                'You can only analyze feedback for your own consultations.'
            )

        record = ensure_ended_consultation_record(appointment)
        feedback_text = (record.student_feedback or '').strip()
        if not feedback_text:
            raise ValidationError(
                'Student feedback has not been submitted for this consultation yet.'
            )

        result = analyze_sentiment(feedback_text)
        preprocessing = result['preprocessing']

        sentiment_obj, _ = SentimentAnalysisResult.objects.update_or_create(
            consultation=record,
            defaults={
                'analyzed_text': feedback_text,
                'processed_text': preprocessing['processed_text'],
                'lemmatized_tokens': preprocessing['lemmatized_tokens'],
                'compound_score': result['score'],
                'positive_score': result['scores']['positive'],
                'neutral_score': result['scores']['neutral'],
                'negative_score': result['scores']['negative'],
                'label': result['label'],
                'is_at_risk': result['is_at_risk'],
                'analyzed_by': request.user,
            },
        )

        payload = SentimentAnalysisResultSerializer(sentiment_obj).data
        payload['preprocessing'] = preprocessing
        return Response(payload, status=status.HTTP_200_OK)


class SentimentOverviewView(APIView):
    """Return sentiment analysis summary, at-risk priority list, and student feedback records."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        _require_lecturer_or_admin(request.user)

        queryset = (
            PostConsultationRecord.objects.select_related(
                'student',
                'lecturer',
                'sentiment_result',
                'sentiment_result__analyzed_by',
            )
            .exclude(student_feedback__isnull=True)
            .exclude(student_feedback__exact='')
            .order_by('-student_submitted_at', '-updated_at')
        )

        if getattr(request.user, 'role', None) == 'lecturer':
            queryset = queryset.filter(lecturer=request.user)

        records = list(queryset)
        appointment_ids = [rec.appointment_id for rec in records]
        appointments = (
            Appointment.objects.select_related('slot')
            .filter(id__in=appointment_ids)
        )
        appointment_map = {apt.id: apt for apt in appointments}

        items = [
            _serialize_consultation_sentiment_item(rec, appointment_map)
            for rec in records
        ]

        analyzed_items = [item for item in items if item['sentiment'] is not None]
        at_risk_items = sorted(
            [item for item in analyzed_items if item['sentiment']['is_at_risk']],
            key=lambda item: item['sentiment']['compound_score'],
        )

        summary = {
            'total_feedback': len(items),
            'analyzed_count': len(analyzed_items),
            'pending_analysis_count': len(items) - len(analyzed_items),
            'concerning_count': len(at_risk_items),
            'neutral_count': sum(
                1 for item in analyzed_items if item['sentiment']['label'] == 'Neutral'
            ),
            'positive_count': sum(
                1 for item in analyzed_items if item['sentiment']['label'] == 'Positive'
            ),
        }

        return Response(
            {
                'summary': summary,
                'at_risk': at_risk_items,
                'records': items,
            },
            status=status.HTTP_200_OK,
        )
