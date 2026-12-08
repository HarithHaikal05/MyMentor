
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class CustomUserAdmin(UserAdmin):

    list_display = (
        'username',
        'email',
        'first_name',
        'last_name',
        'role',
        'assigned_advisor',
        'is_active',
    )

    list_filter = (
        'role',
        'is_active',
        'is_staff',
    )

    fieldsets = UserAdmin.fieldsets + (
        ('MyMentor Information', {
            'fields': (
                'role',
                'assigned_advisor',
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
            )
        }),
    )
