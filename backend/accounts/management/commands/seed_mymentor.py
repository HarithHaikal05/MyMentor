from datetime import time, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import CourseGrade, StudentProfile, User
from consultation.models import FollowUpQuestion, PostConsultationRecord
from notifications.models import Escalation, Notification, SemesterRequirement
from scheduling.models import Appointment, AvailabilitySlot, BlockedDay, Proposal
from sentiment.models import SentimentAnalysisResult
from sentiment.services import analyze_sentiment

LECTURERS_DATA = [
    ('Ahmad', 'Ahmad', 'Bin Abu', 'ahmad@usm.my'),
    ('dr_nadia', 'Dr. Nadia', 'Zainal', 'nadia@usm.my'),
    ('dr_farah', 'Dr. Farah', 'Aziz', 'farah@usm.my'),
    ('dr_lim', 'Dr. Lim', 'Wei Ming', 'lim@usm.my'),
]

STUDENTS_DATA = [
    # Ahmad's 5 mentees (0..4)
    ('Aina', 'Aina', 'Rahman', 'aina@student.usm.my'),
    ('amir_hassan', 'Amir', 'Hassan', 'amir.hassan@student.usm.my'),
    ('siti_nur', 'Siti', 'Nurhaliza', 'siti.nur@student.usm.my'),
    ('danish_ali', 'Danish', 'Ali', 'danish.ali@student.usm.my'),
    ('mei_ling', 'Mei Ling', 'Tan', 'mei.ling@student.usm.my'),
    # Dr. Nadia's 5 mentees (5..9)
    ('faris_azman', 'Faris', 'Azman', 'faris.azman@student.usm.my'),
    ('nurul_huda', 'Nurul', 'Huda', 'nurul.huda@student.usm.my'),
    ('arjun_rao', 'Arjun', 'Rao', 'arjun.rao@student.usm.my'),
    ('hannah_lee', 'Hannah', 'Lee', 'hannah.lee@student.usm.my'),
    ('izzat_hakim', 'Izzat', 'Hakim', 'izzat.hakim@student.usm.my'),
    # Dr. Farah's 5 mentees (10..14)
    ('yasmin_sofia', 'Yasmin', 'Sofia', 'yasmin.sofia@student.usm.my'),
    ('kevin_wong', 'Kevin', 'Wong', 'kevin.wong@student.usm.my'),
    ('nadhirah_zaki', 'Nadhirah', 'Zaki', 'nadhirah.zaki@student.usm.my'),
    ('shafiq_rosli', 'Shafiq', 'Rosli', 'shafiq.rosli@student.usm.my'),
    ('priya_devi', 'Priya', 'Devi', 'priya.devi@student.usm.my'),
    # Dr. Lim's 5 mentees (15..19)
    ('syafiqah_amin', 'Syafiqah', 'Amin', 'syafiqah.amin@student.usm.my'),
    ('jason_chong', 'Jason', 'Chong', 'jason.chong@student.usm.my'),
    ('alia_mansor', 'Alia', 'Mansor', 'alia.mansor@student.usm.my'),
    ('irfan_nordin', 'Irfan', 'Nordin', 'irfan.nordin@student.usm.my'),
    ('chloe_lim', 'Chloe', 'Lim', 'chloe.lim@student.usm.my'),
]

FEEDBACK_SAMPLES = [
    'The consultation was very helpful, clear, and encouraging!',
    'We discussed the project schedule and semester milestones.',
    'I feel very stressed, anxious, and overwhelmed with failing coursework deadlines.',
]

# Completed USM Computer Science courses by semester number (1..6).
# Year 1 Semester 1 students have 0 completed semesters (no official results yet).
# Year 2 Sem 3 -> Semesters 1..2; Year 3 Sem 5 -> Semesters 1..4; Year 4 Sem 7 -> Semesters 1..6.
SEMESTER_COURSES = {
    1: [
        ('CPT111', 'Principles of Programming', 3),
        ('CPT112', 'Discrete Structures', 4),
        ('CST131', 'Computer Organisation', 4),
        ('CCS101', 'Academic English & Computing Communication', 2),
    ],
    2: [
        ('CPT113', 'Programming Methodology & Data Structures', 3),
        ('CPM114', 'Discrete Mathematics', 4),
        ('CMT121', 'Principles of Information Systems', 3),
        ('CST132', 'Computer Architecture & Assembly', 4),
    ],
    3: [
        ('CPT211', 'Programming Language Concepts & Paradigms', 3),
        ('CMT221', 'Database Organisation & Design', 4),
        ('CST231', 'Data Communications & Networking', 4),
        ('CAT201', 'Integrated Software Development Workshop', 2),
    ],
    4: [
        ('CPT212', 'Design & Analysis of Algorithms', 4),
        ('CST232', 'Operating Systems', 4),
        ('CMT222', 'Systems Analysis & Design', 4),
        ('CPC251', 'Machine Learning & Computational Intelligence', 4),
    ],
    5: [
        ('CMT322', 'Web Engineering & Technologies', 4),
        ('CST335', 'Information Security & Assurance', 4),
        ('CPC351', 'Principles of Artificial Intelligence', 4),
        ('CAT304', 'Group Innovation Project & Study for Sustainability', 4),
    ],
    6: [
        ('CST435', 'Parallel & Cloud Computing', 4),
        ('CPC354', 'Natural Language Processing', 4),
        ('CMT425', 'Software Project Management', 3),
        ('CPT316', 'Software Design & Architecture', 4),
    ],
}

YEAR_TO_BATCH = {
    1: '261',
    2: '251',
    3: '241',
    4: '231',
}

GRADE_BANDS = [
    ('A', 'A-', 'A', 'B+'),
    ('A-', 'B+', 'B+', 'A'),
    ('B+', 'B', 'A-', 'B+'),
    ('B', 'B-', 'B+', 'B'),
    ('B-', 'C+', 'B', 'C+'),
]

DEMO_USERNAMES = (
    {'admin_usm'}
    | {u for u, *_ in LECTURERS_DATA}
    | {u for u, *_ in STUDENTS_DATA}
)
DEMO_EMAILS = (
    {'admin@usm.my'}
    | {e for *_, e in LECTURERS_DATA}
    | {e for *_, e in STUDENTS_DATA}
)


def _weekday_offset(base_date, day_offset):
    """Shift weekend dates onto the nearest Mon-Fri workday."""
    d = base_date + timedelta(days=day_offset)
    if d.weekday() == 5:  # Saturday
        return d + timedelta(days=-1 if day_offset <= 0 else 2)
    if d.weekday() == 6:  # Sunday
        return d + timedelta(days=-2 if day_offset <= 0 else 1)
    return d


class Command(BaseCommand):
    help = 'Populate PostgreSQL with 25 realistic MyMentor users and cross-module sample data.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--reset',
            action='store_true',
            help='Delete existing MyMentor data in FK-safe order before seeding.',
        )
        parser.add_argument(
            '--force',
            action='store_true',
            help='Allow --reset even when DEBUG is False.',
        )

    @transaction.atomic
    def handle(self, *args, **options):
        now = timezone.now()
        today = timezone.localdate()

        if options['reset']:
            if not settings.DEBUG and not options['force']:
                raise CommandError(
                    'Refusing to run --reset when DEBUG=False without --force.'
                )
            # Option A: wipe and rebuild ONLY the 25 demo accounts' data so
            # manually created teammate accounts (e.g. Haris_Test, haikal_esham)
            # and their records stay untouched.
            demo_users = User.objects.filter(username__in=DEMO_USERNAMES)
            non_demo_users = User.objects.exclude(username__in=DEMO_USERNAMES)

            demo_consults = PostConsultationRecord.objects.filter(
                student__in=demo_users,
                lecturer__in=demo_users,
            )
            SentimentAnalysisResult.objects.filter(consultation__in=demo_consults).delete()
            FollowUpQuestion.objects.filter(record__in=demo_consults).delete()
            demo_consults.delete()

            Notification.objects.filter(
                Q(recipient__in=demo_users) | Q(recipient_email__in=DEMO_EMAILS)
            ).delete()
            Escalation.objects.filter(
                Q(student__in=demo_users) | Q(student_email__in=DEMO_EMAILS)
            ).delete()

            demo_proposals = Proposal.objects.filter(
                student__in=demo_users,
                lecturer__in=demo_users,
            )
            demo_proposals.update(previous=None)
            demo_proposals.delete()

            BlockedDay.objects.filter(lecturer__in=demo_users).delete()
            Appointment.objects.filter(
                student__in=demo_users,
                slot__lecturer__in=demo_users,
            ).delete()

            non_demo_booked_slot_ids = Appointment.objects.filter(
                student__in=non_demo_users
            ).values_list('slot_id', flat=True)
            AvailabilitySlot.objects.filter(lecturer__in=demo_users).exclude(
                id__in=non_demo_booked_slot_ids
            ).delete()

            CourseGrade.objects.filter(student__in=demo_users).delete()

        dev_password = make_password('123456')

        def ensure_unique_email(username, email):
            if User.objects.filter(email__iexact=email).exclude(username=username).exists():
                raise CommandError(
                    f'Email "{email}" already belongs to another user; use --reset or resolve conflict.'
                )

        ensure_unique_email('admin_usm', 'admin@usm.my')
        admin_user, _ = User.objects.update_or_create(
            username='admin_usm',
            defaults={
                'first_name': 'System',
                'last_name': 'Admin',
                'email': 'admin@usm.my',
                'role': User.Role.ADMIN,
                'is_staff': True,
                'is_superuser': True,
                'email_verified': True,
                'email_verified_at': now,
                'password': dev_password,
            },
        )

        lecturers = []
        for username, first_name, last_name, email in LECTURERS_DATA:
            ensure_unique_email(username, email)
            lec, _ = User.objects.update_or_create(
                username=username,
                defaults={
                    'first_name': first_name,
                    'last_name': last_name,
                    'email': email,
                    'role': User.Role.LECTURER,
                    'assigned_advisor': None,
                    'is_staff': False,
                    'is_superuser': False,
                    'email_verified': True,
                    'email_verified_at': now,
                    'password': dev_password,
                },
            )
            lec.full_clean()
            lecturers.append(lec)

        students = []
        for idx, (username, first_name, last_name, email) in enumerate(STUDENTS_DATA):
            ensure_unique_email(username, email)
            advisor = lecturers[idx // 5]
            stu, _ = User.objects.update_or_create(
                username=username,
                defaults={
                    'first_name': first_name,
                    'last_name': last_name,
                    'email': email,
                    'role': User.Role.STUDENT,
                    'assigned_advisor': advisor,
                    'is_staff': False,
                    'is_superuser': False,
                    'email_verified': True,
                    'email_verified_at': now,
                    'password': dev_password,
                },
            )
            stu.full_clean()
            year = (idx % 4) + 1
            sem_label = f'Semester {year * 2 - 1}'
            completed_count = (year - 1) * 2  # Y1->0, Y2->2, Y3->4, Y4->6

            StudentProfile.objects.update_or_create(
                student=stu,
                defaults={
                    'matric_number': f'160{idx + 1:03d}',
                    'programme': 'Bachelor of Computer Science (Hons)',
                    'year_of_study': year,
                    'intake_batch': YEAR_TO_BATCH.get(year, ''),
                    'current_semester': sem_label,
                },
            )

            valid_semesters = [f'Semester {s}' for s in range(1, completed_count + 1)]
            CourseGrade.objects.filter(student=stu).exclude(semester__in=valid_semesters).delete()

            if completed_count == 0:
                # Year 1, Semester 1: first semester in progress, no official exam results yet
                StudentProfile.objects.filter(student=stu).update(gpa=None, cgpa=None)
            else:
                for sem_num in range(1, completed_count + 1):
                    sem_name = f'Semester {sem_num}'
                    band = GRADE_BANDS[(idx + sem_num) % len(GRADE_BANDS)]
                    for c_idx, (code, cname, credits) in enumerate(SEMESTER_COURSES[sem_num]):
                        CourseGrade.objects.update_or_create(
                            student=stu,
                            course_code=code,
                            semester=sem_name,
                            defaults={
                                'course_name': cname,
                                'credit_hours': credits,
                                'grade': band[c_idx],
                            },
                        )
            students.append(stu)

        semester, _ = SemesterRequirement.objects.update_or_create(
            semester_name='Semester 1 · 2026/2027',
            defaults={
                'start_date': today - timedelta(days=65),
                'end_date': today + timedelta(days=60),
                'reminder_deadline': today + timedelta(days=45),
                'min_sessions': 2,
                'is_active': True,
            },
        )
        SemesterRequirement.objects.filter(is_active=True).exclude(pk=semester.pk).update(
            is_active=False
        )

        def get_or_create_slot(lecturer, day_offset, hour, fmt):
            slot, _ = AvailabilitySlot.objects.get_or_create(
                lecturer=lecturer,
                date=_weekday_offset(today, day_offset),
                start_time=time(hour, 0),
                end_time=time(hour + 1, 0),
                defaults={'meeting_format': fmt, 'is_active': True},
            )
            return slot

        def get_or_create_appointment(student, slot, purpose, status, **extra):
            apt = Appointment.objects.filter(
                slot=slot,
                student=student,
                purpose=purpose,
            ).first()
            if apt is not None:
                return apt
            if status != Appointment.Status.CANCELLED:
                active = (
                    Appointment.objects.filter(slot=slot)
                    .exclude(status=Appointment.Status.CANCELLED)
                    .first()
                )
                if active is not None:
                    return active
            return Appointment.objects.create(
                student=student,
                slot=slot,
                purpose=purpose,
                status=status,
                **extra,
            )

        def create_completed_consultation(apt, feedback_text, answer_text):
            rec, _ = PostConsultationRecord.objects.get_or_create(
                appointment_id=apt.id,
                defaults={
                    'lecturer': apt.slot.lecturer,
                    'student': apt.student,
                    'lecturer_summary': f'Reviewed academic progress for {apt.purpose}.',
                    'lecturer_submitted_at': now - timedelta(days=2),
                    'student_reflection': 'Clarified milestones and weekly study schedule.',
                    'student_feedback': feedback_text,
                    'student_submitted_at': now - timedelta(days=1),
                    'status': 'COMPLETED',
                },
            )
            if not rec.follow_up_questions.exists():
                FollowUpQuestion.objects.create(
                    record=rec,
                    question_text='What deliverable will you complete before our next check-in?',
                    student_answer=answer_text,
                )
            analysis = analyze_sentiment(feedback_text)
            SentimentAnalysisResult.objects.update_or_create(
                consultation=rec,
                defaults={
                    'analyzed_text': feedback_text,
                    'processed_text': analysis['preprocessing']['processed_text'],
                    'lemmatized_tokens': analysis['preprocessing']['lemmatized_tokens'],
                    'compound_score': analysis['score'],
                    'positive_score': analysis['scores']['positive'],
                    'neutral_score': analysis['scores']['neutral'],
                    'negative_score': analysis['scores']['negative'],
                    'label': analysis['label'],
                    'is_at_risk': analysis['is_at_risk'],
                    'analyzed_by': apt.slot.lecturer,
                },
            )
            return rec

        sample_appointments = {}

        # Per lecturer (5 mentees each: local_idx 0..4):
        # - 0, 1: 2 completed sessions each (compliant)
        # - 2: 1 completed + 1 incomplete + 1 upcoming within 24h
        # - 3: 1 completed + 1 cancelled
        # - 4: 1 incomplete only (0 completed -> escalation candidate)
        for lec_idx, lecturer in enumerate(lecturers):
            mentees = students[lec_idx * 5:(lec_idx + 1) * 5]

            # Compliant mentees (0, 1) — Green (2/2) across 2 months
            for m_idx in (0, 1):
                student = mentees[m_idx]
                for s_idx, (day_off, hour, topic) in enumerate([
                    (-50 - m_idx * 3, 9 + m_idx, 'Course registration & study plan'),
                    (-22 - m_idx * 3, 11 + m_idx, 'Mid-semester progress review'),
                ]):
                    slot = get_or_create_slot(lecturer, day_off, hour, 'online')
                    apt = get_or_create_appointment(
                        student,
                        slot,
                        topic,
                        Appointment.Status.COMPLETED,
                        booking_status=Appointment.BookingStatus.ACCEPTED,
                        completed_at=now - timedelta(days=abs(day_off) - 1),
                    )
                    fb = FEEDBACK_SAMPLES[(lec_idx + m_idx + s_idx) % len(FEEDBACK_SAMPLES)]
                    create_completed_consultation(apt, fb, 'Completed milestone draft.')
                    sample_appointments.setdefault('completed', apt)

            # Mid-progress mentee (2) — Orange (1/2): 1 completed, 1 incomplete, 1 scheduled upcoming
            s2 = mentees[2]
            c_slot = get_or_create_slot(lecturer, -36, 14, 'in_person')
            c_apt = get_or_create_appointment(
                s2,
                c_slot,
                'FYP topic alignment',
                Appointment.Status.COMPLETED,
                booking_status=Appointment.BookingStatus.ACCEPTED,
                completed_at=now - timedelta(days=35),
            )
            create_completed_consultation(c_apt, FEEDBACK_SAMPLES[2], 'Submitted outline.')

            inc_slot = get_or_create_slot(lecturer, -3, 15, 'online')
            inc_apt = get_or_create_appointment(
                s2,
                inc_slot,
                'Coursework workload check-in',
                Appointment.Status.INCOMPLETE,
                booking_status=Appointment.BookingStatus.ACCEPTED,
            )
            pending_states = ['PENDING_BOTH', 'PENDING_STUDENT', 'PENDING_LECTURER', 'PENDING_STUDENT']
            p_state = pending_states[lec_idx]
            rec, _ = PostConsultationRecord.objects.get_or_create(
                appointment_id=inc_apt.id,
                defaults={
                    'lecturer': lecturer,
                    'student': s2,
                    'lecturer_summary': (
                        'Discussed upcoming assignment deadlines.'
                        if p_state == 'PENDING_STUDENT'
                        else None
                    ),
                    'lecturer_submitted_at': now - timedelta(days=1) if p_state == 'PENDING_STUDENT' else None,
                    'student_reflection': (
                        'Will prioritize algorithms lab first.'
                        if p_state == 'PENDING_LECTURER'
                        else None
                    ),
                    'student_feedback': (
                        'Useful checklist for exam prep.'
                        if p_state == 'PENDING_LECTURER'
                        else None
                    ),
                    'student_submitted_at': now - timedelta(hours=12) if p_state == 'PENDING_LECTURER' else None,
                    'status': p_state,
                },
            )
            if p_state == 'PENDING_STUDENT' and not rec.follow_up_questions.exists():
                FollowUpQuestion.objects.create(
                    record=rec,
                    question_text='Which coursework deadline needs priority this week?',
                )
            if rec.student_feedback:
                analysis = analyze_sentiment(rec.student_feedback)
                SentimentAnalysisResult.objects.update_or_create(
                    consultation=rec,
                    defaults={
                        'analyzed_text': rec.student_feedback,
                        'processed_text': analysis['preprocessing']['processed_text'],
                        'lemmatized_tokens': analysis['preprocessing']['lemmatized_tokens'],
                        'compound_score': analysis['score'],
                        'positive_score': analysis['scores']['positive'],
                        'neutral_score': analysis['scores']['neutral'],
                        'negative_score': analysis['scores']['negative'],
                        'label': analysis['label'],
                        'is_at_risk': analysis['is_at_risk'],
                        'analyzed_by': lecturer,
                    },
                )
            sample_appointments.setdefault('incomplete', inc_apt)

            sched_slot = get_or_create_slot(lecturer, 1, 10 + lec_idx, 'online')
            sched_apt = get_or_create_appointment(
                s2,
                sched_slot,
                'Follow-up academic check-in',
                Appointment.Status.SCHEDULED,
                booking_status=Appointment.BookingStatus.ACCEPTED,
            )
            sample_appointments.setdefault('scheduled', sched_apt)

            # Cancelled-session mentee (3) — Orange (1/2): 1 completed + 1 cancelled
            s3 = mentees[3]
            c3_slot = get_or_create_slot(lecturer, -18, 16, 'online')
            c3_apt = get_or_create_appointment(
                s3,
                c3_slot,
                'Initial semester briefing',
                Appointment.Status.COMPLETED,
                booking_status=Appointment.BookingStatus.ACCEPTED,
                completed_at=now - timedelta(days=17),
            )
            create_completed_consultation(c3_apt, FEEDBACK_SAMPLES[1], 'Confirmed timetable.')

            can_slot = get_or_create_slot(lecturer, 3, 14, 'in_person')
            can_apt = get_or_create_appointment(
                s3,
                can_slot,
                'Lab schedule review',
                Appointment.Status.CANCELLED,
                booking_status=Appointment.BookingStatus.ACCEPTED,
                cancellation_reason='Schedule clash with tutorial',
                cancelled_by=s3,
                cancelled_at=now - timedelta(hours=6),
            )
            sample_appointments.setdefault('cancelled', can_apt)

            # Zero-completed mentee (4) — Red (0/2): 1 incomplete (PENDING_BOTH)
            s4 = mentees[4]
            s4_slot = get_or_create_slot(lecturer, -2, 9 + lec_idx, 'online')
            s4_apt = get_or_create_appointment(
                s4,
                s4_slot,
                'First compulsory consultation',
                Appointment.Status.INCOMPLETE,
                booking_status=Appointment.BookingStatus.ACCEPTED,
            )
            PostConsultationRecord.objects.get_or_create(
                appointment_id=s4_apt.id,
                defaults={'lecturer': lecturer, 'student': s4, 'status': 'PENDING_BOTH'},
            )

            # Two open future availability slots per lecturer for live booking
            get_or_create_slot(lecturer, 4, 10, 'online')
            get_or_create_slot(lecturer, 7, 15, 'in_person')

        # Escalations across current 1-step Advisor -> Dean lifecycle statuses
        escalation_specs = [
            (students[4], 0, 'PENDING_ADVISOR', '', None),
            (
                students[9],
                0,
                'SENT_TO_DEAN',
                'Advisor confirmed student missed two reminders and escalated directly to the Dean Office.',
                now - timedelta(days=2),
            ),
            (
                students[14],
                0,
                'SENT_TO_DEAN',
                'Escalated to Dean Office for formal follow-up.',
                now - timedelta(days=1),
            ),
            (
                students[18],
                1,
                'RESOLVED',
                'Student provided verified medical leave documentation.',
                None,
            ),
        ]
        for stu, count, esc_status, notes, dean_sent_at in escalation_specs:
            adv = stu.assigned_advisor
            Escalation.objects.update_or_create(
                semester=semester,
                student_email=stu.email,
                defaults={
                    'student': stu,
                    'advisor': adv,
                    'student_name': stu.get_full_name() or stu.username,
                    'advisor_name': adv.get_full_name() or adv.username,
                    'advisor_email': adv.email,
                    'completed_sessions': count,
                    'status': esc_status,
                    'advisor_notes': notes,
                    'escalated_to_dean_at': dean_sent_at,
                },
            )
            if esc_status == 'SENT_TO_DEAN':
                Notification.objects.get_or_create(
                    recipient_email=stu.email,
                    notification_type='ESCALATION_NOTICE',
                    title='Academic mentoring case escalated to Dean Office',
                    defaults={
                        'recipient': stu,
                        'recipient_name': stu.get_full_name() or stu.username,
                        'recipient_role': 'STUDENT',
                        'message': (
                            f'Your academic advisor ({adv.get_full_name() or adv.username}) '
                            f'has escalated your mentoring compliance case for '
                            f'{semester.semester_name} to the Dean Office. '
                            'Please contact your advisor or school office as soon as possible.'
                        ),
                    },
                )

        # Backfill consistent notifications for all seeded appointments & slots
        call_command('backfill_appointment_notifications', stdout=self.stdout)

        # Ensure baseline slot-available & non-compliance alerts for demo visibility
        Notification.objects.get_or_create(
            recipient_email=students[0].email,
            notification_type='SLOT_AVAILABLE',
            title='New consultation slots available',
            defaults={
                'recipient': students[0],
                'recipient_name': students[0].get_full_name() or students[0].username,
                'recipient_role': 'STUDENT',
                'message': (
                    f'{lecturers[0].get_full_name()} published new advising slots for this week.'
                ),
            },
        )
        Notification.objects.get_or_create(
            recipient_email=lecturers[0].email,
            notification_type='NON_COMPLIANCE',
            title=f'Non-compliance alert: {students[4].get_full_name()}',
            defaults={
                'recipient': lecturers[0],
                'recipient_name': lecturers[0].get_full_name() or lecturers[0].username,
                'recipient_role': 'LECTURER',
                'message': (
                    f'{students[4].get_full_name()} has 0 of 2 compulsory sessions completed.'
                ),
            },
        )

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded MyMentor: {User.objects.count()} users '
                f'(1 admin, {len(lecturers)} lecturers, {len(students)} students), '
                f'{AvailabilitySlot.objects.count()} slots, '
                f'{Appointment.objects.count()} appointments, '
                f'{PostConsultationRecord.objects.count()} consultation records, '
                f'{SentimentAnalysisResult.objects.count()} sentiment results, '
                f'{Escalation.objects.count()} escalations, '
                f'{Notification.objects.count()} notifications.'
            )
        )
