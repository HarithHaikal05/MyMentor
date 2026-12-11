from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from scheduling.models import Appointment
from .models import FollowUpQuestion, PostConsultationRecord
from .serializers import (
    LecturerSubmissionSerializer,
    PostConsultationRecordSerializer,
    StudentSubmissionSerializer,
)
from .services import ensure_consultation_record, ensure_consultation_record_for_id


def _ensure_ended_status(appointment):
    if appointment.status not in (
        Appointment.Status.INCOMPLETE,
        Appointment.Status.COMPLETED,
    ):
        raise ValidationError(
            'Post-consultation actions are only allowed for ended appointments.'
        )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def pending_lecturer_consultations(request):
    """FR-21: View appointments requiring lecturer post-consultation submission."""
    if getattr(request.user, 'role', None) != 'lecturer':
        raise PermissionDenied('Only lecturers can view pending lecturer consultations.')

    incomplete_appointments = Appointment.objects.select_related(
        'slot__lecturer', 'student'
    ).filter(
        slot__lecturer=request.user,
        status=Appointment.Status.INCOMPLETE,
    )
    for apt in incomplete_appointments:
        ensure_consultation_record(apt)

    records = PostConsultationRecord.objects.filter(
        lecturer=request.user,
        lecturer_submitted_at__isnull=True,
    ).order_by('-updated_at')
    return Response(PostConsultationRecordSerializer(records, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_consultation_detail(request, appointment_id):
    """FR-24: Students & lecturers view summary, questions, reflection, and feedback."""
    _, record = ensure_consultation_record_for_id(appointment_id)
    if (
        request.user.id not in (record.student_id, record.lecturer_id)
        and getattr(request.user, 'role', None) != 'admin'
    ):
        raise PermissionDenied('You do not have permission to view this consultation.')
    return Response(PostConsultationRecordSerializer(record).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_lecturer_summary(request, appointment_id):
    """FR-22, FR-23, FR-28, FR-29, FR-31: Lecturer submits summary & follow-up questions."""
    appointment, record = ensure_consultation_record_for_id(appointment_id)
    if (
        getattr(request.user, 'role', None) != 'lecturer'
        or appointment.slot.lecturer_id != request.user.id
    ):
        raise PermissionDenied('Only the assigned lecturer can submit this summary.')
    _ensure_ended_status(appointment)

    serializer = LecturerSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    record.lecturer_summary = serializer.validated_data['lecturer_summary']
    record.lecturer_submitted_at = timezone.now()
    record.save()

    record.follow_up_questions.all().delete()
    for q_text in serializer.validated_data['follow_up_questions']:
        FollowUpQuestion.objects.create(record=record, question_text=q_text)

    record.run_completion_check()
    return Response(PostConsultationRecordSerializer(record).data, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_student_reflection(request, appointment_id):
    """FR-25, FR-26, FR-27, FR-28, FR-31, FR-33: Student submits reflection, answers & feedback."""
    appointment, record = ensure_consultation_record_for_id(appointment_id)
    if (
        getattr(request.user, 'role', None) != 'student'
        or appointment.student_id != request.user.id
    ):
        raise PermissionDenied('Only the booked student can submit this reflection.')
    _ensure_ended_status(appointment)

    serializer = StudentSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    answers_map = {
        item['question_id']: item['student_answer']
        for item in serializer.validated_data['answers']
    }
    for question in record.follow_up_questions.all():
        if question.id not in answers_map or not answers_map[question.id].strip():
            return Response(
                {'error': f'Answer required for question: "{question.question_text}"'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        question.student_answer = answers_map[question.id]
        question.save()

    record.student_reflection = serializer.validated_data['student_reflection']
    record.student_feedback = serializer.validated_data['student_feedback']
    record.student_submitted_at = timezone.now()
    record.save()

    record.run_completion_check()
    return Response(PostConsultationRecordSerializer(record).data, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def consultation_history(request):
    """FR-32: View consultation history for the logged-in student or lecturer."""
    incomplete_appointments = Appointment.objects.select_related(
        'slot__lecturer', 'student'
    ).filter(
        Q(student=request.user) | Q(slot__lecturer=request.user),
        status=Appointment.Status.INCOMPLETE,
    )
    for apt in incomplete_appointments:
        ensure_consultation_record(apt)

    records = PostConsultationRecord.objects.filter(
        Q(student=request.user) | Q(lecturer=request.user)
    ).order_by('-updated_at')
    return Response(PostConsultationRecordSerializer(records, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_feedback_for_sentiment(request, appointment_id):
    """FR-33: Expose submitted student feedback to the sentiment analysis module."""
    _, record = ensure_consultation_record_for_id(appointment_id)
    if (
        record.lecturer_id != request.user.id
        and getattr(request.user, 'role', None) != 'admin'
    ):
        raise PermissionDenied('Only the assigned lecturer or an admin can access feedback.')
    return Response({
        'appointment_id': record.appointment_id,
        'student_feedback': record.student_feedback,
        'submitted': bool(record.student_submitted_at),
    })
