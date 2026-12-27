from django.contrib import admin
from .models import SemesterRequirement, Notification, Escalation


@admin.register(SemesterRequirement)
class SemesterRequirementAdmin(admin.ModelAdmin):
    list_display = ('semester_name', 'start_date', 'end_date', 'min_sessions', 'is_active')


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = (
        'recipient_name',
        'recipient_role',
        'notification_type',
        'title',
        'appointment',
        'is_read',
        'created_at',
    )
    list_filter = ('notification_type', 'recipient_role', 'is_read')
    search_fields = ('recipient_name', 'recipient_email', 'title')


@admin.register(Escalation)
class EscalationAdmin(admin.ModelAdmin):
    list_display = (
        'student_name',
        'advisor_name',
        'completed_sessions',
        'status',
        'semester',
        'escalated_to_dean_at',
    )
    list_filter = ('status', 'semester')
    search_fields = ('student_name', 'student_email', 'advisor_name', 'advisor_email')
