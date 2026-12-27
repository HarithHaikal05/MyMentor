from datetime import timedelta
from unittest.mock import patch

from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from consultation.models import PostConsultationRecord
from .models import Appointment, AvailabilitySlot, BlockedDay, Proposal
from .services import update_expired_appointments


class WorkflowTests(APITestCase):
    def setUp(self):
        self.l = User.objects.create_user(username='advisor', role='lecturer')
        self.s = User.objects.create_user(username='student', role='student', assigned_advisor=self.l)
        self.other = User.objects.create_user(username='peer', role='student', assigned_advisor=self.l)
        self.day = timezone.localdate()+timedelta(days=14 - timezone.localdate().weekday())
        self.w = dict(date=str(self.day), start_time='09:00', end_time='09:30', meeting_format='in_person')
        self.topic = 'Discuss study plan'
        self.now = timezone.localtime().replace(hour=9, minute=4, second=0, microsecond=0)+timedelta(days=14 - timezone.localdate().weekday())

    def post(self, user, path, status=200, **data):
        self.client.force_authenticate(user)
        response = self.client.post('/api/scheduling/'+path+'/', data, format='json')
        self.assertEqual(response.status_code, status, response.data)
        return response.data

    def propose(self, **fields):
        data = {'purpose': self.topic, 'options':[self.w], **fields}
        return 'requests/'+str(self.post(self.s,'requests',201,**data)['id'])

    def book(self, accepted=True):
        slot = AvailabilitySlot.objects.create(lecturer=self.l, **self.w)
        pk = self.post(self.s, 'appointments', 201, slot=slot.pk, purpose=self.topic)['id']
        if accepted:
            self.post(self.l, f'appointments/{pk}/accept')
        return Appointment.objects.get(pk=pk)

    def test_counter_and_accept_without_published_hours(self):
        path = self.propose()
        self.post(self.s, path,403,action='accept',venue='A')
        self.post(self.other,path,404,action='accept',venue='A')
        self.post(self.l,path,201,action='counter',options=[self.w],venue='Room 2')
        new = 'requests/'+str(Proposal.objects.get(state='pending').pk)
        self.post(self.s,new,action='accept',venue='Changed')
        self.post(self.s,new,400,action='accept')
        self.assertEqual(Appointment.objects.get().slot.venue,'Room 2')
        self.assertTrue(Appointment.objects.get().slot.private)
        self.assertEqual(Appointment.objects.get().booking_status, 'accepted')

    def test_decline_withdraw_and_expire(self):
        path = self.propose()
        self.post(self.l,path,400,action='decline')
        self.post(self.l,path,action='decline',reason='Teaching')
        path = self.propose()
        self.post(self.s,path,action='withdraw')
        self.propose()
        with patch('django.utils.timezone.now',return_value=self.now):
            self.client.get('/api/scheduling/requests/')
        self.assertEqual(Proposal.objects.first().state,'expired')

    def test_reschedule_preserves_original_when_slot_taken(self):
        a = self.book()
        w = dict(self.w,start_time='11:00',end_time='11:30')
        path = self.propose(original=a.pk,options=[w])
        slot = AvailabilitySlot.objects.create(lecturer=self.l, **w)
        self.post(self.other,'appointments',201,slot=slot.id,purpose=self.topic)
        self.post(self.l,path,400,action='accept',venue='School office')
        a.refresh_from_db()
        self.assertEqual(a.status,'scheduled')
        self.assertEqual(Proposal.objects.get().state,'pending')

    def test_successful_reschedule(self):
        a = self.book()
        w = dict(self.w,start_time='11:00',end_time='11:30')
        p = self.post(self.l,'requests',201,original=a.pk,options=[w],venue='Room 1')
        self.post(self.s,'requests/'+str(p['id']),action='accept')
        a.refresh_from_db()
        self.assertEqual(a.status,'cancelled')
        self.assertFalse(a.slot.is_active)
        self.assertEqual(Appointment.objects.get(status='scheduled').slot.venue,'Room 1')

    def test_series_ignores_legacy_blocks_and_preserves_room_privacy(self):
        values = dict(self.w,end_time='10:00',duration=30,until=str(self.day+timedelta(days=7)),venue='Private')
        self.post(self.s,'hours',403,**values)
        self.assertEqual(self.post(self.l,'hours',201,**values)['count'],4)
        self.post(self.l,'hours',400,**values)
        BlockedDay.objects.create(lecturer=self.l, date=self.day)
        self.client.force_authenticate(self.s)
        rows = self.client.get('/api/scheduling/slots/').data
        self.assertEqual(len(rows), 4)
        self.assertNotIn('venue', rows[0])
        slot = AvailabilitySlot.objects.filter(date=self.day).first()
        self.post(self.s, 'appointments', 201, slot=slot.pk, purpose=self.topic)

    def test_lecturer_cancellation_retires_slot(self):
        a = self.book()
        self.post(self.l,f'appointments/{a.pk}/cancel',cancellation_reason='Not available')
        self.assertFalse(AvailabilitySlot.objects.get(pk=a.slot_id).is_active)

    def test_code_expiry_limit_ownership_and_documentation(self):
        a = self.book()
        path = f'attendance/{a.pk}'
        self.post(self.l,path,400,action='start')
        with patch('django.utils.timezone.now',return_value=self.now):
            self.post(self.other,path,404,action='checkin')
            self.post(self.s,path,403,action='start')
            self.post(self.s,path,action='checkin')
            code = self.post(self.l,path,action='start')['code']
            self.post(self.l,path,400,action='end')
            for _ in range(5):
                self.post(self.s,path,400,action='verify',code='wrong')
            self.post(self.s,path,400,action='verify',code=code)
            code = self.post(self.l,path,action='start')['code']
        with patch('django.utils.timezone.now',return_value=self.now+timedelta(minutes=6)):
            self.post(self.s,path,400,action='verify',code=code)
            code = self.post(self.l,path,action='start')['code']
            self.post(self.s,path,action='verify',code=code)
            self.post(self.s,path,400,action='verify',code=code)
            self.assertFalse(PostConsultationRecord.objects.exists())
            self.post(self.l,path,action='end')
            a.refresh_from_db()
            self.assertTrue(a.verified_at)
            self.assertEqual(a.status,'incomplete')
            self.assertTrue(PostConsultationRecord.objects.filter(appointment_id=a.pk).exists())

    def test_no_show_and_disputed_reports(self):
        a = self.book()
        path=f'attendance/{a.pk}'
        with patch('django.utils.timezone.now',return_value=self.now+timedelta(hours=1)):
            update_expired_appointments()
            self.post(self.s,path,action='report',reason='I waited')
            self.post(self.l,path,action='report',reason='Student absent')
            a.refresh_from_db()
            self.assertTrue(a.student_report and a.lecturer_report)
            self.assertFalse(a.verified_at)
            self.assertEqual(a.status,'ended')
            self.assertFalse(PostConsultationRecord.objects.exists())
            self.assertEqual(self.client.get(f'/api/consultation/{a.pk}/').status_code,400)

    def test_cancelled_student_cannot_read_reused_room(self):
        a = self.book()
        self.post(self.s, f'appointments/{a.pk}/cancel', cancellation_reason='Timetable clash')
        AvailabilitySlot.objects.filter(pk=a.slot_id).update(venue='Private room')
        self.post(self.other, 'appointments', 201, slot=a.slot_id, purpose=self.topic)
        self.client.force_authenticate(self.s)
        response = self.client.get(f'/api/scheduling/appointments/{a.pk}/')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('Private room', str(response.data))

    def test_manual_attendance_is_unavailable_before_and_after_session(self):
        a = self.book()
        self.client.force_authenticate(self.l)
        for expected in ('scheduled', 'ended'):
            if expected == 'ended':
                with patch('django.utils.timezone.now', return_value=self.now + timedelta(hours=1)):
                    update_expired_appointments()
            for value in ('attended', 'not_attended'):
                with self.subTest(status=expected, value=value):
                    response = self.client.post(
                        f'/api/scheduling/appointments/{a.pk}/attendance/',
                        {'attendance_status': value}, format='json',
                    )
                    self.assertEqual(response.status_code, 404)
                    a.refresh_from_db()
                    self.assertEqual(a.status, expected)
                    self.assertIsNone(a.verified_at)
                    self.assertIsNone(a.attendance_marked_at)
                    self.assertFalse(PostConsultationRecord.objects.filter(appointment_id=a.pk).exists())

    def test_guard_applies_to_slots_updates_and_proposals(self):
        slot = self.post(self.l, 'slots', 201, **self.w)
        for invalid in [dict(start_time='07:30'), dict(start_time='09:15'),
                        dict(end_time='10:30'), dict(start_time='17:30', end_time='18:00'),
                        dict(date=str(self.day + timedelta(days=5)))]:
            values = {**self.w, **invalid}
            self.post(self.l, 'slots', 400, **values)
            result = self.client.patch(f"/api/scheduling/slots/{slot['id']}/", invalid, format='json')
            self.assertEqual(result.status_code, 400)
            self.post(self.s, 'requests', 400, purpose=self.topic, options=[values])
        self.post(self.l, 'slots', 201, **dict(self.w,start_time='16:30',end_time='17:30'))

    def test_weekdays_ignore_legacy_blocks_and_preserve_existing(self):
        BlockedDay.objects.create(lecturer=self.l, date=self.day + timedelta(days=1))
        self.post(self.l, 'slots', 201, **self.w)
        values = dict(self.w, start_time='08:00', end_time='17:30', duration=30,
                      until=str(self.day+timedelta(days=6)), repeat='weekdays', venue='Lab')
        result = self.post(self.l, 'hours', 201, **values)
        self.assertEqual(result, {'count':94, 'skipped':1})
        self.assertEqual(AvailabilitySlot.objects.count(), 95)
        self.post(self.l, 'hours', 400, **values)
        self.post(self.l, 'hours', 400, **dict(values, duration=15))

    def test_pending_decision_and_rebooking(self):
        a = self.book(accepted=False)
        self.assertEqual(a.booking_status, 'pending')
        self.post(self.l, f'attendance/{a.pk}', 400, action='start')
        self.post(self.l, f'appointments/{a.pk}/reject', 400, reason=' ')
        self.post(self.l, f'appointments/{a.pk}/reject', reason='Teaching')
        self.post(self.l, f'appointments/{a.pk}/accept', 400)
        b = self.post(self.other,'appointments',201,slot=a.slot_id,purpose=self.topic)
        path = f"appointments/{b['id']}"
        self.post(self.l, path+'/accept')
        self.post(self.l, path+'/reject', 400, reason='Too late')
        self.post(self.l, path+'/accept', 400)

    def test_pending_expires_without_attendance(self):
        a = self.book(accepted=False)
        with patch('django.utils.timezone.now', return_value=self.now):
            update_expired_appointments()
        a.refresh_from_db()
        self.assertEqual(a.status,'cancelled')
        self.assertIsNone(a.verified_at)

    def test_custom_days_lunch_preview_and_stale_publication(self):
        values = dict(self.w, start_time='09:00', end_time='14:00', weekdays=[0, 2, 4],
                      duration=60, lunch_start='12:00', lunch_end='13:00',
                      until=str(self.day + timedelta(days=6)), venue='Office')
        BlockedDay.objects.create(lecturer=self.l, date=self.day + timedelta(days=2))
        preview = self.post(self.l, 'hours', action='preview', **values)
        self.assertEqual(preview['count'], 12)
        self.assertEqual(preview['lunch'], 3)
        self.assertEqual(preview['blocked'], [])
        self.assertFalse(AvailabilitySlot.objects.exists())
        self.post(self.l, 'slots', 201, **self.w)
        self.post(self.l, 'hours', 400, action='publish', plan=preview['plan'], **values)
        self.assertEqual(AvailabilitySlot.objects.count(), 1)
        updated = self.post(self.l, 'hours', action='preview', **values)
        self.post(self.l, 'hours', 201, action='publish', plan=updated['plan'], **values)
        self.assertEqual(AvailabilitySlot.objects.count(), 12)
        self.assertFalse(AvailabilitySlot.objects.filter(start_time='12:00').exists())
        self.post(self.l, 'hours', 400, action='preview', **dict(values, weekdays=[5]))
        self.post(self.l, 'hours', 400, action='preview', **dict(values, lunch_end='11:00'))

    def test_removal_preview_protects_bookings_and_other_lecturers(self):
        dates = dict(date=str(self.day), until=str(self.day))
        self.post(self.l, 'hours', 201, **dict(self.w, end_time='11:00', duration=30,
                  until=str(self.day), venue='Office'))
        other = User.objects.create_user(username='second', role='lecturer')
        separate = AvailabilitySlot.objects.create(lecturer=other, **self.w)
        preview = self.post(self.l, 'hours', action='preview_remove', **dates)
        self.assertEqual(preview['count'], 4)
        self.post(self.s, 'hours', 403, action='remove', plan=preview['plan'], **dates)
        for i, student in enumerate([self.s, self.other]):
            a = self.post(student, 'appointments', 201, slot=preview['plan'][i][0], purpose=self.topic)
            if i == 0:
                self.post(self.l, f"appointments/{a['id']}/accept")
        self.post(self.l, 'hours', 400, action='remove', plan=preview['plan'], **dates)
        self.assertEqual(AvailabilitySlot.objects.filter(is_active=True).count(), 5)
        preview = self.post(self.l, 'hours', action='preview_remove', **dates)
        self.assertEqual(preview['count'], 2)
        self.post(self.l, 'hours', action='remove', plan=preview['plan'], **dates)
        self.assertEqual(Appointment.objects.filter(slot__is_active=True).count(), 2)
        separate.refresh_from_db()
        self.assertTrue(separate.is_active)

    def test_published_slot_two_hour_cutoff_inclusive(self):
        slot = AvailabilitySlot.objects.create(lecturer=self.l, **self.w)
        cutoff = self.now - timedelta(hours=2, minutes=4)
        with patch('django.utils.timezone.now', return_value=cutoff+timedelta(seconds=1)):
            self.post(self.s, 'appointments', 400, slot=slot.pk, purpose=self.topic)
            self.assertEqual(self.client.get('/api/scheduling/slots/').data, [])
        with patch('django.utils.timezone.now', return_value=cutoff):
            rows = self.client.get('/api/scheduling/slots/').data
            self.assertEqual([row['id'] for row in rows], [slot.pk])
            self.post(self.s, 'appointments', 201, slot=slot.pk, purpose=self.topic)
            self.assertEqual(Appointment.objects.get(slot=slot).booking_status, 'pending')

    def test_unused_slot_closes_without_attendance_or_consultation(self):
        slot = AvailabilitySlot.objects.create(lecturer=self.l, **self.w)
        self.client.force_authenticate(self.s)
        with patch('django.utils.timezone.now', return_value=self.now - timedelta(hours=1)):
            self.assertEqual(self.client.get('/api/scheduling/slots/').data, [])
        with patch('django.utils.timezone.now', return_value=self.now + timedelta(days=1)):
            update_expired_appointments()
            self.assertEqual(self.client.get('/api/scheduling/slots/').data, [])
        self.assertTrue(AvailabilitySlot.objects.filter(pk=slot.pk).exists())
        self.assertFalse(Appointment.objects.exists())
        self.assertFalse(PostConsultationRecord.objects.exists())

    def test_pending_limit_across_both_channels_and_close_on_rejection(self):
        later = dict(self.w, start_time='11:00', end_time='11:30')
        slot = AvailabilitySlot.objects.create(lecturer=self.l, **later)
        path = self.propose()
        self.post(self.s, 'appointments', 400, slot=slot.pk, purpose=self.topic)
        self.post(self.s, path, action='withdraw')
        a = self.book(accepted=False)
        self.post(self.s, 'appointments', 400, slot=slot.pk, purpose=self.topic)
        self.post(self.s, 'requests', 400, options=[later], purpose=self.topic)
        self.post(self.l, f'appointments/{a.pk}/reject', reason='Teaching', reopen=False)
        self.assertFalse(AvailabilitySlot.objects.get(pk=a.slot_id).is_active)
        self.post(self.s, 'appointments', 201, slot=slot.pk, purpose=self.topic)

    def test_custom_request_two_hour_boundary(self):
        cutoff = self.now - timedelta(hours=2, minutes=4)
        with patch('django.utils.timezone.now', return_value=cutoff + timedelta(seconds=1)):
            self.post(self.s, 'requests', 400, options=[self.w], purpose=self.topic)
        with patch('django.utils.timezone.now', return_value=cutoff):
            self.propose()

    def test_daily_ranges_and_breaks(self):
        schedule = [dict(weekday=0, start_time='09:00', end_time='10:00'),
                    dict(weekday=2, start_time='13:00', end_time='14:00')]
        values = dict(self.w, weekdays=[0, 2], duration=60, schedule=schedule,
                      lunch_start='12:00', lunch_end='13:00',
                      until=str(self.day+timedelta(days=6)), venue='Office')
        plan = self.post(self.l, 'hours', action='preview', **values)['plan']
        self.assertEqual([r[1] for r in plan], ['09:00', '13:00'])
        self.post(self.l, 'hours', 201, action='publish', plan=plan, **values)
        schedule[1]['end_time'] = '18:00'
        self.post(self.l, 'hours', 400, action='preview', **values)

    def test_retired_date_actions_leave_legacy_rows_unchanged(self):
        legacy = BlockedDay.objects.create(lecturer=self.l, date=self.day)
        self.post(self.l, 'hours', 400, action='unblock', date=str(self.day))
        self.post(self.l, 'hours', 400, action='block', date=str(self.day + timedelta(days=1)))
        self.post(self.l, 'slots', 201, **self.w)
        self.client.force_authenticate(self.s)
        self.assertEqual(self.client.get('/api/scheduling/requests/').data['blocked'], [])
        self.assertEqual(list(BlockedDay.objects.all()), [legacy])

    def test_legacy_block_does_not_prevent_proposals(self):
        BlockedDay.objects.create(lecturer=self.l, date=self.day)
        self.propose()
