
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .models import User, StudentProfile


@admin.register(User)
class CustomUserAdmin(UserAdmin):

    list_display = (
        'username',
        'email',
        'first_name',
        'last_name',
        'role',
        'assigned_advisor',
        'email_verified',
        'is_active',
    )

    list_filter = (
        'role',
        'email_verified',
        'is_active',
        'is_staff',
    )

    fieldsets = UserAdmin.fieldsets + (
        ('MyMentor Information', {
            'fields': (
                'role',
                'assigned_advisor',
                'email_verified',
                'email_verified_at',
            )
        }),
    )

    add_fieldsets = UserAdmin.add_fieldsets + (
        ('MyMentor Information', {
            'fields': (
                'email',
                'first_name',
                'last_name',
                'role',
                'assigned_advisor',
                'email_verified',
            )
        }),
    )

    readonly_fields = (
        'email_verified_at',
    )

    def save_model(self, request, obj, form, change):
        if obj.email_verified and obj.email_verified_at is None:
            obj.email_verified_at = timezone.now()
        super().save_model(request, obj, form, change)


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = ('student', 'matric_number', 'programme', 'year_of_study', 'current_semester')
    search_fields = ('matric_number', 'student__username', 'student__first_name', 'student__last_name')
    autocomplete_fields = ('student',)
