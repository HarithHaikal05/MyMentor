from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from scheduling.models import Appointment
from scheduling.services import update_expired_appointments
from .models import FollowUpQuestion, PostConsultationRecord
from .serializers import (
    LecturerSubmissionSerializer,
    PostConsultationRecordSerializer,
    StudentSubmissionSerializer,
)
from .services import (
    ensure_consultation_records,
    ensure_ended_consultation_record,
    get_appointment_for_consultation,
)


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
    """FR-21: View appointments requiring post-consultation submission (parallel for lecturer & student)."""
    role = getattr(request.user, 'role', None)
    if role not in ('lecturer', 'student'):
        raise PermissionDenied('Only lecturers or students can view pending consultations.')

    update_expired_appointments()

    if role == 'lecturer':
        incomplete_appointments = (
            Appointment.objects.select_related('slot__lecturer', 'student')
            .filter(
                slot__lecturer=request.user,
                status=Appointment.Status.INCOMPLETE,
            )
            .exclude(attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED)
        )
        ensure_consultation_records(incomplete_appointments)

        records = (
            PostConsultationRecord.objects.filter(
                lecturer=request.user,
                lecturer_submitted_at__isnull=True,
            )
            .select_related('lecturer', 'student')
            .prefetch_related('follow_up_questions')
            .order_by('-updated_at')
        )
        return Response(PostConsultationRecordSerializer(records, many=True).data)

    # Student: pending reflections or unanswered follow-up questions
    incomplete_appointments = (
        Appointment.objects.select_related('slot__lecturer', 'student')
        .filter(
            student=request.user,
            status=Appointment.Status.INCOMPLETE,
        )
        .exclude(attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED)
    )
    ensure_consultation_records(incomplete_appointments)

    not_attended_ids = Appointment.objects.filter(
        student=request.user,
        attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED,
    ).values_list('id', flat=True)

    candidate_records = (
        PostConsultationRecord.objects.filter(student=request.user)
        .exclude(status='COMPLETED')
        .exclude(appointment_id__in=not_attended_ids)
        .select_related('lecturer', 'student')
        .prefetch_related('follow_up_questions')
        .order_by('-updated_at')
    )
    pending_records = [
        rec for rec in candidate_records
        if not rec.student_submitted_at
        or any(not (q.student_answer or '').strip() for q in rec.follow_up_questions.all())
    ]
    return Response(PostConsultationRecordSerializer(pending_records, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_consultation_detail(request, appointment_id):
    """FR-24: Students & lecturers view summary, questions, reflection, and feedback."""
    appointment = get_appointment_for_consultation(appointment_id)
    if (
        request.user.id not in (appointment.student_id, appointment.slot.lecturer_id)
        and getattr(request.user, 'role', None) != 'admin'
    ):
        raise PermissionDenied('You do not have permission to view this consultation.')

    record = ensure_ended_consultation_record(appointment)
    return Response(PostConsultationRecordSerializer(record).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def submit_lecturer_summary(request, appointment_id):
    """FR-22, FR-23, FR-28, FR-29, FR-31: Lecturer submits summary & follow-up questions."""
    appointment = get_appointment_for_consultation(appointment_id)
    if (
        getattr(request.user, 'role', None) != 'lecturer'
        or appointment.slot.lecturer_id != request.user.id
    ):
        raise PermissionDenied('Only the assigned lecturer can submit this summary.')

    record = ensure_ended_consultation_record(appointment)
    _ensure_ended_status(appointment)

    if appointment.status == Appointment.Status.COMPLETED or record.status == 'COMPLETED':
        raise ValidationError('Completed consultations cannot be edited.')

    serializer = LecturerSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    existing_answers = {
        q.question_text.strip(): q.student_answer
        for q in record.follow_up_questions.all()
        if (q.student_answer or '').strip()
    }

    record.lecturer_summary = serializer.validated_data['lecturer_summary']
    record.lecturer_submitted_at = timezone.now()
    record.save()

    record.follow_up_questions.all().delete()
    for q_text in serializer.validated_data['follow_up_questions']:
        cleaned = q_text.strip()
        FollowUpQuestion.objects.create(
            record=record,
            question_text=cleaned,
            student_answer=existing_answers.get(cleaned),
        )

    record.run_completion_check()

    from notifications.services import notify_student_summary_submitted
    notify_student_summary_submitted(record)

    return Response(PostConsultationRecordSerializer(record).data, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def submit_student_reflection(request, appointment_id):
    """FR-25, FR-26, FR-27, FR-28, FR-31, FR-33: Student submits reflection, answers & feedback."""
    appointment = get_appointment_for_consultation(appointment_id)
    if (
        getattr(request.user, 'role', None) != 'student'
        or appointment.student_id != request.user.id
    ):
        raise PermissionDenied('Only the booked student can submit this reflection.')

    record = ensure_ended_consultation_record(appointment)
    _ensure_ended_status(appointment)

    if appointment.status == Appointment.Status.COMPLETED or record.status == 'COMPLETED':
        raise ValidationError('Completed consultations cannot be edited.')

    serializer = StudentSubmissionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    answers_map = {
        item['question_id']: item['student_answer']
        for item in serializer.validated_data['answers']
    }
    if len(answers_map) != len(serializer.validated_data['answers']):
        return Response(
            {
                'detail': 'Please answer each follow-up question once.',
                'code': 'duplicate_answer',
                'fields': {
                    'answers': ['Please answer each follow-up question once.']
                },
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    questions = list(record.follow_up_questions.all())
    question_ids = {question.id for question in questions}
    unknown_ids = sorted(set(answers_map) - question_ids)
    if unknown_ids:
        return Response(
            {
                'detail': (
                    'One or more answers do not belong to this consultation. '
                    'Please refresh the page and try again.'
                ),
                'code': 'unknown_question',
                'fields': {
                    'answers': [
                        'One or more answers do not belong to this consultation.'
                    ]
                },
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    for question in questions:
        if question.id not in answers_map or not answers_map[question.id].strip():
            return Response(
                {
                    'detail': (
                        'Please answer every follow-up question before '
                        'submitting.'
                    ),
                    'code': 'answers_required',
                    'fields': {
                        'answers': [
                            f'Answer required for: "{question.question_text}"'
                        ]
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

    for question in questions:
        question.student_answer = answers_map[question.id]
        question.save()

    record.student_reflection = serializer.validated_data['student_reflection']
    record.student_feedback = serializer.validated_data['student_feedback']
    record.student_submitted_at = timezone.now()
    record.save()

    record.run_completion_check()

    if (record.student_feedback or '').strip():
        from sentiment.services import analyze_consultation_record
        analyze_consultation_record(record, analyzed_by=None)

    from notifications.services import notify_advisor_reflection_submitted
    notify_advisor_reflection_submitted(record)

    return Response(PostConsultationRecordSerializer(record).data, status=status.HTTP_200_OK)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def consultation_history(request):
    """FR-32: View consultation history for the logged-in student, lecturer, or admin."""
    update_expired_appointments()

    is_admin = getattr(request.user, 'role', None) == 'admin'
    not_attended_ids = Appointment.objects.filter(
        attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED
    ).values_list('id', flat=True)

    incomplete_appointments = (
        Appointment.objects.select_related('slot__lecturer', 'student')
        .filter(status=Appointment.Status.INCOMPLETE)
        .exclude(attendance_status=Appointment.AttendanceStatus.NOT_ATTENDED)
    )
    if not is_admin:
        incomplete_appointments = incomplete_appointments.filter(
            Q(student=request.user) | Q(slot__lecturer=request.user)
        )
    ensure_consultation_records(incomplete_appointments)

    records = (
        PostConsultationRecord.objects.exclude(appointment_id__in=not_attended_ids)
        .select_related('student', 'lecturer')
        .prefetch_related('follow_up_questions')
        .order_by('-updated_at')
    )
    if not is_admin:
        records = records.filter(
            Q(student=request.user) | Q(lecturer=request.user)
        )
    return Response(PostConsultationRecordSerializer(records, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_feedback_for_sentiment(request, appointment_id):
    """FR-33: Expose submitted student feedback to the sentiment analysis module."""
    appointment = get_appointment_for_consultation(appointment_id)
    if (
        appointment.slot.lecturer_id != request.user.id
        and getattr(request.user, 'role', None) != 'admin'
    ):
        raise PermissionDenied('Only the assigned lecturer or an admin can access feedback.')

    record = ensure_ended_consultation_record(appointment)
    return Response({
        'appointment_id': record.appointment_id,
        'student_feedback': record.student_feedback,
        'submitted': bool(record.student_submitted_at),
    })
