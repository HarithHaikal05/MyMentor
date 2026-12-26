"""Participant-only scheduling endpoints. All times are in the campus time zone."""
import secrets
from datetime import datetime, timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import salted_hmac, constant_time_compare
from rest_framework import serializers as fields
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Appointment, AvailabilitySlot, BlockedDay, Proposal
from .permissions import IsLecturer
from .services import (check_notice, check_pending, book_appointment, cancel_appointment, create_availability,
                       finish_session, slot_datetime, validate_slot_time, validate_hours, validate_venue, is_slot_booked)

User = get_user_model()
formats = AvailabilitySlot.MeetingFormat.values


class Window(fields.Serializer):
    date = fields.DateField()
    start_time = fields.TimeField(input_formats=['%H:%M'])
    end_time = fields.TimeField(input_formats=['%H:%M'])
    meeting_format = fields.ChoiceField(choices=formats)


class Options(fields.Serializer):
    purpose = fields.CharField(min_length=10, max_length=250, required=False)
    options = Window(many=True, min_length=1, max_length=3)
    original = fields.IntegerField(min_value=1, required=False)
    venue = fields.CharField(max_length=500, required=False, allow_blank=True)


class DayHours(fields.Serializer):
    weekday = fields.IntegerField(min_value=0, max_value=4)
    start_time = fields.TimeField(input_formats=['%H:%M'])
    end_time = fields.TimeField(input_formats=['%H:%M'])


class Hours(Window):
    schedule = DayHours(many=True, required=False, min_length=1, max_length=5)
    weekdays = fields.ListField(child=fields.IntegerField(min_value=0, max_value=4),
                                min_length=1, max_length=5, required=False)
    lunch_start = fields.TimeField(required=False)
    lunch_end = fields.TimeField(required=False)
    until = fields.DateField()
    duration = fields.ChoiceField(choices=[30, 60])
    repeat = fields.ChoiceField(choices=["weekly", "weekdays"], default="weekly")
    gap = fields.ChoiceField(choices=[0, 30, 60, 90, 120], default=0)
    venue = fields.CharField(max_length=500)


def parse(serializer, data):
    form = serializer(data=data)
    form.is_valid(raise_exception=True)
    return form.validated_data


def visible(user):
    if user.role not in ('student', 'lecturer'):
        raise PermissionDenied()
    return Proposal.objects.filter(**{user.role: user})


def expire(query):
    now = timezone.now()
    for p in query.filter(state='pending').select_related('original__slot'):
        original_closed = p.original and (
            p.original.status != 'scheduled' or
            slot_datetime(p.original.slot.date, p.original.slot.start_time) <= now)
        if original_closed or all(
            slot_datetime(w['date'], w['start_time']) <= now
            for w in Window(many=True).run_validation(p.options)
        ):
            query.filter(pk=p.pk, state='pending').update(state='expired')


def check_original(a):
    if (a.status != 'scheduled' or a.booking_status != 'accepted' or a.student_checkin or a.lecturer_checkin or
            slot_datetime(a.slot.date, a.slot.start_time) <= timezone.now()):
        raise ValidationError("Only an upcoming appointment can be rescheduled.")


def check_window(student, lecturer, w, original=None):
    date, start, end = w['date'], w['start_time'], w['end_time']
    validate_slot_time(date, start, end)
    if BlockedDay.objects.filter(lecturer=lecturer, date=date).exists():
        raise ValidationError("Your advisor has blocked this date.")
    conflicts = AvailabilitySlot.objects.filter(
        lecturer=lecturer, date=date, is_active=True, start_time__lt=end, end_time__gt=start)
    slot = conflicts.filter(start_time=start, end_time=end, meeting_format=w['meeting_format']).first()
    if conflicts.exists() and (not slot or slot.private or is_slot_booked(slot)):
        raise ValidationError("This overlaps another slot. Choose another time or use a published slot.")
    if Appointment.objects.filter(
        student=student, status='scheduled', slot__date=date,
        slot__start_time__lt=end, slot__end_time__gt=start
    ).exclude(pk=original).exists():
        raise ValidationError("You already have a meeting at this time.")
    return slot


def submit_options(request, student, lecturer, previous=None):
    data = parse(Options, request.data)
    original = previous.original_id if previous else data.get('original')
    purpose = previous.purpose if previous else data.get('purpose')
    if original:
        a = get_object_or_404(Appointment.objects.select_for_update(),
                               pk=original, student=student, slot__lecturer=lecturer)
        check_original(a)
        purpose = a.purpose
    elif not previous and request.user != student:
        raise PermissionDenied()
    if not purpose:
        raise ValidationError("Describe the consultation topic.")
    if not previous:
        check_pending(student, lecturer)
    windows = data['options']
    for idx, w in enumerate(windows):
        check_window(student, lecturer, w, original)
        if request.user == student and not original:
            check_notice(w["date"], w["start_time"], timedelta(hours=2))
        if any(x['date'] == w['date'] and x['start_time'] < w['end_time']
               and x['end_time'] > w['start_time'] for x in windows[:idx]):
            raise ValidationError("Choose distinct, non-overlapping options.")
    venue = ''
    if request.user == lecturer:
        if len(windows) != 1:
            raise ValidationError("Suggest one alternative at a time.")
        venue = validate_venue(windows[0]['meeting_format'], data.get('venue'))
    if previous:
        previous.state = 'countered'
        previous.save(update_fields=['state'])
    options = [dict(date=w['date'].isoformat(), start_time=w['start_time'].strftime('%H:%M'),
                    end_time=w['end_time'].strftime('%H:%M'), meeting_format=w['meeting_format'])
               for w in windows]
    if venue:
        options[0]['venue'] = venue
    p = Proposal.objects.create(student=student, lecturer=lecturer, author=request.user,
                                original_id=original, previous=previous, purpose=purpose, options=options)
    from notifications.services import notify_proposal_submitted
    notify_proposal_submitted(p)
    return Response({'id': p.id}, status=201)


def accept(p, request):
    i = fields.IntegerField(min_value=0, max_value=len(p.options)-1).run_validation(
        request.data.get('choice', 0))
    option = p.options[i]
    w = parse(Window, option)
    venue = option.get('venue') if request.user == p.student else request.data.get('venue')
    venue = validate_venue(w['meeting_format'], fields.CharField(max_length=500).run_validation(venue))
    slot = check_window(p.student, p.lecturer, w, p.original_id)
    if p.original_id:
        check_original(p.original)
        # The transaction rolls back the cancellation if the new booking fails.
        cancel_appointment(p.original, request.user, 'Rescheduled by mutual agreement')
        AvailabilitySlot.objects.filter(pk=p.original.slot_id).update(is_active=False)
    if not slot:
        slot = create_availability(p.lecturer, **w, private=True, venue=venue)
    else:
        slot.venue = venue
        slot.save(update_fields=['venue'])
    booking = book_appointment(p.student, slot.pk, p.purpose, negotiated=True, notify=False)
    p.booking = booking
    p.state = 'accepted'
    p.save(update_fields=['state', 'booking'])
    from notifications.services import notify_proposal_accepted
    notify_proposal_accepted(p, request.user, booking)
    return Response({'appointment': booking.pk})


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def proposals(request, pk=None):
    user = request.user
    query = visible(user)
    if request.method == 'GET':
        expire(query)
        rows = [{
            'id': p.pk, 'purpose': p.purpose, 'options': p.options, 'state': p.state,
            'mine': p.author_id == user.pk, 'original': p.original_id, 'booking': p.booking_id,
            'previous': p.previous_id, 'reason': p.reason, 'created_at': p.created_at,
            'name': str(p.student if user.role == 'lecturer' else p.lecturer),
        } for p in query.select_related('student', 'lecturer')]
        return Response({'requests': rows, 'blocked': list(BlockedDay.objects.filter(
            lecturer_id=user.pk if user.role == 'lecturer' else user.assigned_advisor_id,
            date__gte=timezone.localdate()).values_list('date', flat=True))})
    if pk:
        existing = get_object_or_404(query, pk=pk)
        sid, lid = existing.student_id, existing.lecturer_id
    elif user.role == 'student':
        sid, lid = user.pk, user.assigned_advisor_id
    else:
        original = fields.IntegerField(min_value=1).run_validation(request.data.get('original'))
        sid = get_object_or_404(Appointment, pk=original, slot__lecturer=user).student_id
        lid = user.pk
    if not lid:
        raise ValidationError("An advisor must be assigned first.")
    student = get_object_or_404(User.objects.select_for_update(), pk=sid, role='student')
    lecturer = get_object_or_404(User.objects.select_for_update(), pk=lid, role='lecturer')
    if pk and existing.original_id:
        Appointment.objects.select_for_update().get(pk=existing.original_id)
    expire(query.filter(student=student, lecturer=lecturer))
    action = request.data.get('action')
    if pk:
        p = get_object_or_404(query.select_for_update(), pk=pk)
        if p.state != 'pending':
            raise ValidationError("This request is closed or expired.")
        if (p.author_id == user.pk) != (action == 'withdraw'):
            raise PermissionDenied()
        if action in ('decline', 'withdraw'):
            if action == 'decline':
                p.reason = fields.CharField(max_length=500).run_validation(request.data.get('reason'))
            p.state = 'declined' if action == 'decline' else 'withdrawn'
            p.save(update_fields=['state', 'reason'])
            from notifications.services import notify_proposal_closed
            notify_proposal_closed(p, user)
            return Response({'state': p.state})
    if student.assigned_advisor_id != lecturer.id or not student.is_active or not lecturer.is_active:
        raise ValidationError("The advisor assignment is no longer active.")
    if not pk:
        return submit_options(request, student, lecturer)
    if action == 'counter':
        return submit_options(request, student, lecturer, p)
    if action == 'accept':
        return accept(p, request)
    raise ValidationError("Unknown request action.")


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsLecturer])
@transaction.atomic
def hours(request):
    lecturer = User.objects.select_for_update().get(pk=request.user.pk)
    action = request.data.get('action')
    today = timezone.localdate()
    day = fields.DateField().run_validation(request.data.get('date'))
    if not today <= day <= today + timedelta(days=90):
        raise ValidationError("Choose a date within the next 90 days.")
    if action == 'unblock':
        BlockedDay.objects.filter(lecturer=lecturer, date=day).delete()
        return Response({'date': day})
    if action == 'block':
        slots = AvailabilitySlot.objects.filter(lecturer=lecturer, date=day, is_active=True)
        affected = Appointment.objects.filter(slot__in=slots, status='scheduled')
        pending = affected.filter(booking_status='pending').count()
        confirmed = affected.exclude(booking_status='pending').count()
        if pending or confirmed:
            raise ValidationError(f"Resolve {pending} pending and {confirmed} confirmed bookings before blocking this date.")
        BlockedDay.objects.get_or_create(lecturer=lecturer, date=day)
        return Response({'date': day})
    if action in ('preview_remove', 'remove'):
        until = fields.DateField().run_validation(request.data.get('until'))
        if not day <= until <= today + timedelta(days=90):
            raise ValidationError("Choose a valid range within 90 days.")
        from django.db.models import Q
        now = timezone.localtime()
        candidates = AvailabilitySlot.objects.select_for_update().filter(
            lecturer=lecturer, date__range=(day, until), is_active=True, private=False
        ).filter(Q(date__gt=today) | Q(date=today, start_time__gt=now.time()))
        reserved = Appointment.objects.exclude(status='cancelled').values('slot_id')
        rows = list(candidates.exclude(pk__in=reserved).order_by('date','start_time','pk'))
        plan = [[r.pk, str(r.date), str(r.start_time), str(r.end_time)] for r in rows]
        if action == 'remove':
            if not plan or plan != request.data.get('plan'):
                raise ValidationError("Availability changed. Preview again before removing.")
            AvailabilitySlot.objects.filter(pk__in=[r.pk for r in rows]).update(is_active=False)
        return Response({'plan': plan, 'count': len(rows)})
    if action not in (None, 'preview', 'publish'):
        raise ValidationError("Unknown scheduling action.")
    data = parse(Hours, request.data)
    if not day <= data['until'] <= today + timedelta(days=90):
        raise ValidationError("Choose an end date within the next 90 days.")
    weekdays = data.get('weekdays', range(5) if data['repeat']=='weekdays' else [day.weekday()])
    if not data.get('weekdays') and data['repeat']=='weekly' and day.weekday() >= 5:
        raise ValidationError("Choose a weekday.")
    monday = day - timedelta(days=day.weekday())
    validate_hours(monday, data['start_time'], data['end_time'], window=True)
    schedule = {}
    for row in data.get('schedule', []):
        index = row['weekday']
        if index in schedule or index not in weekdays:
            raise ValidationError("Choose one time range per selected weekday.")
        validate_hours(monday, row['start_time'], row['end_time'], window=True)
        schedule[index] = row
    if schedule and set(schedule) != set(weekdays):
        raise ValidationError("Set hours for every selected weekday.")
    lunch = data.get('lunch_start')
    resume = data.get('lunch_end')
    if lunch is not None or resume is not None:
        if not lunch or not resume or not lunch < resume or (not schedule and not data['start_time'] <= lunch < resume <= data['end_time']):
            raise ValidationError("Choose a lunch break inside your working hours.")
        validate_hours(monday, lunch, resume, window=True)
    venue = validate_venue(data['meeting_format'], data['venue'])
    length = timedelta(minutes=data['duration'])
    step = length + timedelta(minutes=data['gap'])
    # The lecturer row is locked above for the entire batch.
    period = dict(lecturer=lecturer, date__range=(day, data['until']))
    blocked = set(BlockedDay.objects.filter(**period).values_list('date', flat=True))
    existing = {}
    for slot in AvailabilitySlot.objects.filter(**period, is_active=True):
        existing.setdefault(slot.date, []).append((slot.start_time, slot.end_time))
    batch = []
    skipped = 0
    skipped_days = []
    lunch_skips = 0
    now = timezone.now()
    while day <= data['until']:
        window = schedule.get(day.weekday(), data)
        start = datetime.combine(day, window['start_time'])
        stop = datetime.combine(day, window['end_time'])
        if day.weekday() in weekdays and day in blocked:
            skipped_days.append(str(day))
        if day.weekday() in weekdays and day not in blocked:
            while start + length <= stop:
                a, b = start.time(), (start + length).time()
                if lunch and a < resume and b > lunch:
                    lunch_skips += 1
                elif slot_datetime(day, a) <= now or any(
                        x < b and y > a for x, y in existing.get(day, [])):
                    skipped += 1
                else:
                    batch.append(AvailabilitySlot(lecturer=lecturer, date=day, start_time=a,
                        end_time=b, meeting_format=data['meeting_format'], venue=venue))
                start += step
        day += timedelta(days=1)
    count = len(batch)
    plan = [[str(r.date), str(r.start_time)[:5], str(r.end_time)[:5]] for r in batch]
    if action == 'preview':
        return Response(dict(plan=plan, count=count, skipped=skipped,
                             blocked=skipped_days, lunch=lunch_skips))
    if action == 'publish' and plan != request.data.get('plan'):
        raise ValidationError("Availability changed. Preview the new schedule before publishing.")
    if not count:
        raise ValidationError("No sessions fit these hours and unblocked dates.")
    AvailabilitySlot.objects.bulk_create(batch)
    first_opened, last_opened = batch[0].date, batch[-1].date
    from notifications.services import notify_students_hours_opened
    notify_students_hours_opened(lecturer, count, first_opened, last_opened)
    return Response({'count': count, 'skipped': skipped}, status=201)


def digest(appointment, code):
    return salted_hmac('consultation-checkin', f'{appointment.pk}:{appointment.code_expiry.timestamp()}:{code}',
                       algorithm='sha256').hexdigest()


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def attendance(request, pk):
    user = request.user
    lecturer = user.role == 'lecturer'
    if lecturer:
        User.objects.select_for_update().get(pk=user.pk)
    allowed = {'slot__lecturer': user} if lecturer else {'student': user}
    a = get_object_or_404(Appointment.objects.select_for_update(of=('self',)), pk=pk, **allowed)
    if a.booking_status != 'accepted':
        raise ValidationError("Attendance requires an accepted booking.")
    action = request.data.get('action')
    now = timezone.now()
    start = slot_datetime(a.slot.date, a.slot.start_time)
    end = slot_datetime(a.slot.date, a.slot.end_time)
    if action == 'venue' and lecturer and a.status == 'scheduled' and now < end:
        text = fields.CharField(max_length=500).run_validation(request.data.get('venue'))
        a.slot.venue = validate_venue(a.slot.meeting_format, text)
        a.slot.save(update_fields=['venue'])
        return Response({'venue': a.slot.venue})
    if action == 'report' and now >= end and not a.verified_at and a.status in ('scheduled', 'ended'):
        if a.status == 'scheduled':
            finish_session(a)
        field = 'lecturer_report' if lecturer else 'student_report'
        if getattr(a, field):
            raise ValidationError("Your report has already been recorded.")
        setattr(a, field, fields.CharField(max_length=500).run_validation(request.data.get('reason')))
        a.save(update_fields=[field])
        return Response({'state': 'under review'})
    if a.status != 'scheduled' or not start-timedelta(minutes=10) <= now < end:
        raise ValidationError("Check-in opens 10 minutes before the meeting and closes at its end.")
    if action == 'end' and lecturer:
        if not a.verified_at:
            raise ValidationError('Verify attendance before ending the consultation.')
        finish_session(a)
        return Response({'state': a.status})
    if a.verified_at:
        raise ValidationError("Attendance already verified.")
    result = {}
    if action == 'start' and lecturer:
        a.lecturer_checkin = a.lecturer_checkin or now
        code = f'{secrets.randbelow(1000000):06d}'
        a.code_expiry = min(now + timedelta(minutes=5), end)
        a.code_digest = digest(a, code)
        a.attempts = 0
        result = {'code': code, 'expires': a.code_expiry}
    elif action == 'checkin' and user.role == 'student':
        a.student_checkin = a.student_checkin or now
    elif action == 'verify' and user.role == 'student':
        if not a.code_digest or now >= a.code_expiry or a.attempts >= 5:
            raise ValidationError("Ask your lecturer for a new code.")
        code = str(request.data.get('code', ''))
        if not constant_time_compare(a.code_digest, digest(a, code)):
            a.attempts += 1
            a.save(update_fields=['attempts'])
            return Response({'detail': f'Invalid code. {5-a.attempts} attempts left.'}, status=400)
        a.student_checkin = a.student_checkin or now
        a.verified_at = now
        a.code_digest = ''
    else:
        raise PermissionDenied()
    a.save()
    return Response(result)
