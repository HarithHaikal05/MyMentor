
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError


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
