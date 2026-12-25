"""Validation for the account lifecycle endpoints."""

import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import StudentProfile


User = get_user_model()
USERNAME_VALIDATOR = UnicodeUsernameValidator()
RESERVED_USERNAMES = {
    'admin',
    'administrator',
    'mymentor',
    'root',
    'support',
    'system',
}
NAME_ALLOWED_EXTRA = {' ', "'", '-', '.', '/'}


def _normalise_name(value):
    return re.sub(r'\s+', ' ', (value or '').strip())


def _validate_name(value):
    cleaned = _normalise_name(value)

    if len(cleaned) < 2:
        raise serializers.ValidationError(
            'Please enter your full name (at least 2 characters).'
        )

    if len(cleaned) > 150:
        raise serializers.ValidationError(
            'Your name must be 150 characters or fewer.'
        )

    for char in cleaned:
        if char.isalpha() or char in NAME_ALLOWED_EXTRA:
            continue
        raise serializers.ValidationError(
            'Your name can only contain letters, spaces, apostrophes, '
            'hyphens, periods and slashes.'
        )

    return cleaned


def _validate_password_for_user(password, user):
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(
            {'password': list(exc.messages)}
        ) from exc
    return password


class SignupSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150, trim_whitespace=True)
    email = serializers.EmailField(max_length=254)
    username = serializers.CharField(
        min_length=3,
        max_length=150,
        trim_whitespace=True,
        validators=[USERNAME_VALIDATOR],
    )
    password = serializers.CharField(
        write_only=True,
        min_length=8,
        max_length=128,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    matric_number = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
    )
    programme = serializers.CharField(
        max_length=180,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
    )
    year_of_study = serializers.IntegerField(
        min_value=1,
        max_value=6,
        required=False,
        allow_null=True,
    )
    intake_batch = serializers.CharField(
        max_length=16,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
    )
    current_semester = serializers.CharField(
        max_length=80,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
    )
    agree_terms = serializers.BooleanField()

    def validate_full_name(self, value):
        return _validate_name(value)

    def validate_matric_number(self, value):
        cleaned = (value or '').strip()
        if not cleaned:
            return ''
        if StudentProfile.objects.filter(matric_number__iexact=cleaned).exists():
            raise serializers.ValidationError(
                'This matric number is already registered to another student.'
            )
        return cleaned

    def validate_email(self, value):
        email = value.strip().lower()
        domain = email.rsplit('@', 1)[-1]

        allowed_domains = settings.SIGNUP_EMAIL_DOMAINS
        if allowed_domains and not any(
            domain == allowed or domain.endswith(f'.{allowed}')
            for allowed in allowed_domains
        ):
            allowed_text = ', '.join(f'@{item}' for item in allowed_domains)
            raise serializers.ValidationError(
                f'Please use your USM email address ({allowed_text}).'
            )

        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                'An account with this email address already exists. '
                'Try signing in or resetting your password.'
            )

        return email

    def validate_username(self, value):
        username = value.strip()

        if username.lower() in RESERVED_USERNAMES:
            raise serializers.ValidationError(
                'This username is reserved. Please choose another one.'
            )

        if User.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError(
                'This username is already taken. Please choose another one.'
            )

        return username

    def validate(self, attrs):
        if not attrs.get('agree_terms'):
            raise serializers.ValidationError({
                'agree_terms': (
                    'Please confirm that your details are correct and that '
                    'you agree to use MyMentor for academic mentoring.'
                )
            })

        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({
                'password_confirm': 'The two passwords do not match.'
            })

        full_name = attrs['full_name']
        first_name, _, last_name = full_name.partition(' ')

        candidate = User(
            username=attrs['username'],
            email=attrs['email'],
            first_name=first_name,
            last_name=last_name,
        )
        _validate_password_for_user(attrs['password'], candidate)

        return attrs

    def create(self, validated_data):
        first_name, _, last_name = validated_data['full_name'].partition(' ')

        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=first_name,
            last_name=last_name,
            role=User.Role.STUDENT,
            email_verified=False,
            email_verified_at=None,
        )

        profile_defaults = {}
        matric = (validated_data.get('matric_number') or '').strip()
        if matric:
            profile_defaults['matric_number'] = matric
        programme = (validated_data.get('programme') or '').strip()
        if programme:
            profile_defaults['programme'] = programme
        year_of_study = validated_data.get('year_of_study')
        if year_of_study is not None:
            profile_defaults['year_of_study'] = year_of_study
        intake_batch = (validated_data.get('intake_batch') or '').strip()
        if intake_batch:
            profile_defaults['intake_batch'] = intake_batch
        current_semester = (validated_data.get('current_semester') or '').strip()
        if current_semester:
            profile_defaults['current_semester'] = current_semester

        StudentProfile.objects.update_or_create(
            student=user,
            defaults=profile_defaults,
        )
        return user


class EmailOnlySerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        return value.strip().lower()


class VerifyEmailSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=2048, trim_whitespace=True)


class ResendVerificationSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        return value.strip().lower()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64, trim_whitespace=True)
    token = serializers.CharField(max_length=256, trim_whitespace=True)
    password = serializers.CharField(
        write_only=True,
        min_length=8,
        max_length=128,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({
                'password_confirm': 'The two passwords do not match.'
            })

        _validate_password_for_user(attrs['password'], None)
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    password = serializers.CharField(
        write_only=True,
        min_length=8,
        max_length=128,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    password_confirm = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )

    def validate(self, attrs):
        user = self.context.get('user')

        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({
                'password_confirm': 'The two passwords do not match.'
            })

        _validate_password_for_user(attrs['password'], user)
        return attrs
