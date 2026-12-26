
import re
from decimal import Decimal, ROUND_HALF_UP

from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver


class User(AbstractUser):

    class Role(models.TextChoices):
        STUDENT = 'student', 'Student'
        LECTURER = 'lecturer', 'Lecturer'
        ADMIN = 'admin', 'Administrator'

    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.STUDENT
    )

    assigned_advisor = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='advisees',
        limit_choices_to={'role': 'lecturer'}
    )

    # Accounts created by administrators are trusted by default. Self-service
    # sign-ups explicitly start unverified until the email link is opened.
    email_verified = models.BooleanField(default=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = 'user'
        verbose_name_plural = 'users'
        constraints = [
            models.UniqueConstraint(
                Lower('email'),
                condition=~models.Q(email=''),
                name='unique_user_email_nonblank',
            )
        ]

    def clean(self):
        super().clean()

        if self.assigned_advisor_id:
            if self.role != self.Role.STUDENT:
                raise ValidationError({
                    'assigned_advisor':
                    'Only students can have an assigned advisor.'
                })

            if self.assigned_advisor.role != self.Role.LECTURER:
                raise ValidationError({
                    'assigned_advisor':
                    'The assigned advisor must be a lecturer.'
                })

    def __str__(self):
        return self.get_full_name() or self.username


class StudentProfile(models.Model):
    student = models.OneToOneField(
        User, on_delete=models.CASCADE, related_name='academic_profile',
        limit_choices_to={'role': User.Role.STUDENT},
    )
    matric_number = models.CharField(max_length=32, unique=True, blank=True, null=True)
    programme = models.CharField(max_length=180, blank=True)
    year_of_study = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(6)]
    )
    intake_batch = models.CharField(
        max_length=16,
        blank=True,
        default='',
        help_text='USM intake batch code, for example 231, 241, 251, or 261.',
    )
    current_semester = models.CharField(
        max_length=80, blank=True, help_text='Student semester, for example Semester 5.'
    )
    gpa = models.DecimalField(
        'GPA', max_digits=3, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(4)],
    )
    cgpa = models.DecimalField(
        'CGPA', max_digits=3, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(4)],
    )

    def __str__(self):
        return str(self.student)


class CourseGrade(models.Model):
    class Grade(models.TextChoices):
        A = 'A', 'A'
        A_MINUS = 'A-', 'A-'
        B_PLUS = 'B+', 'B+'
        B = 'B', 'B'
        B_MINUS = 'B-', 'B-'
        C_PLUS = 'C+', 'C+'
        C = 'C', 'C'
        C_MINUS = 'C-', 'C-'
        D_PLUS = 'D+', 'D+'
        D = 'D', 'D'
        D_MINUS = 'D-', 'D-'
        F = 'F', 'F'

    GRADE_POINTS = {
        Grade.A: Decimal('4.00'),
        Grade.A_MINUS: Decimal('3.67'),
        Grade.B_PLUS: Decimal('3.33'),
        Grade.B: Decimal('3.00'),
        Grade.B_MINUS: Decimal('2.67'),
        Grade.C_PLUS: Decimal('2.33'),
        Grade.C: Decimal('2.00'),
        Grade.C_MINUS: Decimal('1.67'),
        Grade.D_PLUS: Decimal('1.33'),
        Grade.D: Decimal('1.00'),
        Grade.D_MINUS: Decimal('0.67'),
        Grade.F: Decimal('0.00'),
    }

    @classmethod
    def compute_gpa(cls, entries):
        total_credits = sum(entry.credit_hours for entry in entries)
        if not total_credits:
            return None
        total_points = sum(
            cls.GRADE_POINTS[entry.grade] * entry.credit_hours
            for entry in entries
            if entry.grade in cls.GRADE_POINTS
        )
        return (total_points / Decimal(total_credits)).quantize(
            Decimal('0.01'),
            rounding=ROUND_HALF_UP,
        )

    student = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='course_grades',
        limit_choices_to={'role': User.Role.STUDENT},
    )
    course_code = models.CharField(max_length=20)
    course_name = models.CharField(max_length=150)
    semester = models.CharField(max_length=80)
    grade = models.CharField(max_length=4, choices=Grade.choices)
    credit_hours = models.PositiveSmallIntegerField(
        default=3,
        validators=[MinValueValidator(1), MaxValueValidator(12)],
    )

    class Meta:
        ordering = ['semester', 'course_code']
        constraints = [
            models.UniqueConstraint(
                fields=['student', 'course_code', 'semester'],
                name='unique_student_course_semester_grade',
            ),
        ]

    def __str__(self):
        return f'{self.student} — {self.course_code} ({self.grade})'


@receiver(post_save, sender=User)
def ensure_student_profile(sender, instance, raw=False, **kwargs):
    if raw:
        return
    if instance.role == User.Role.STUDENT:
        StudentProfile.objects.get_or_create(student=instance)


def _semester_sort_key(label):
    match = re.search(r'\d+', label or '')
    return (int(match.group(0)) if match else 0, label or '')


def recalculate_student_gpa_cgpa(student):
    grades = list(CourseGrade.objects.filter(student=student))
    profile, _ = StudentProfile.objects.get_or_create(student=student)
    if not grades:
        profile.gpa = None
        profile.cgpa = None
    else:
        semesters = sorted({g.semester for g in grades}, key=_semester_sort_key)
        latest_sem = semesters[-1]
        latest_grades = [g for g in grades if g.semester == latest_sem]
        profile.gpa = CourseGrade.compute_gpa(latest_grades)
        profile.cgpa = CourseGrade.compute_gpa(grades)
    profile.save(update_fields=['gpa', 'cgpa'])


@receiver(post_save, sender=CourseGrade)
def update_gpa_on_grade_save(sender, instance, raw=False, **kwargs):
    if raw:
        return
    recalculate_student_gpa_cgpa(instance.student)


@receiver(post_delete, sender=CourseGrade)
def update_gpa_on_grade_delete(sender, instance, **kwargs):
    if not instance.student_id:
        return
    recalculate_student_gpa_cgpa(instance.student)


class AuditLog(models.Model):
    class Action(models.TextChoices):
        LOGIN = 'LOGIN', 'Login'
        LOGIN_FAILED = 'LOGIN_FAILED', 'Login Failed'
        LOGOUT = 'LOGOUT', 'Logout'
        REGISTER = 'REGISTER', 'Account Registered'
        USER_APPROVED = 'USER_APPROVED', 'User Approved'
        ADVISOR_ASSIGNED = 'ADVISOR_ASSIGNED', 'Advisor Assigned'
        BOOKING_CREATED = 'BOOKING_CREATED', 'Booking Created'
        BOOKING_ACCEPTED = 'BOOKING_ACCEPTED', 'Booking Accepted'
        BOOKING_REJECTED = 'BOOKING_REJECTED', 'Booking Rejected'
        BOOKING_CANCELLED = 'BOOKING_CANCELLED', 'Booking Cancelled'
        GRADE_UPDATED = 'GRADE_UPDATED', 'Grade Updated'
        PROFILE_UPDATED = 'PROFILE_UPDATED', 'Profile Updated'
        REMINDER_SENT = 'REMINDER_SENT', 'Reminder Sent'
        BROADCAST_SENT = 'BROADCAST_SENT', 'Broadcast Sent'
        ESCALATION_CREATED = 'ESCALATION_CREATED', 'Escalation Created'
        ESCALATION_SENT_TO_DEAN = 'ESCALATION_SENT_TO_DEAN', 'Escalation Sent to Dean'
        ESCALATION_RESOLVED = 'ESCALATION_RESOLVED', 'Escalation Resolved'

    actor = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    actor_username = models.CharField(max_length=150, blank=True, default='')
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)
    action = models.CharField(max_length=40, choices=Action.choices, db_index=True)
    target = models.CharField(max_length=255, blank=True, default='')
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    details = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-timestamp', '-id']

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise ValueError('AuditLog entries are immutable and cannot be modified.')
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError('AuditLog entries are immutable and cannot be deleted.')

    def __str__(self):
        who = self.actor_username or 'system'
        return f'[{self.action}] {who} -> {self.target}'
