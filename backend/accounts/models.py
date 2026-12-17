
from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.functions import Lower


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
