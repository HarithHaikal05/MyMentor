from django.contrib import admin
from .models import SemesterRequirement, Notification, Escalation

@admin.register(SemesterRequirement)
class SemesterRequirementAdmin(admin.ModelAdmin):
    list_display = ('semester_name', 'start_date', 'end_date', 'min_sessions', 'is_active')

@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('recipient_name', 'recipient_role', 'notification_type', 'title', 'is_read', 'created_at')
    list_filter = ('notification_type', 'recipient_role', 'is_read')
    raw_id_fields = ('recipient', 'appointment')


@admin.register(Escalation)
class EscalationAdmin(admin.ModelAdmin):
    list_display = ('student_name', 'advisor_name', 'completed_sessions', 'status', 'semester')
    list_filter = ('status', 'semester')
    raw_id_fields = ('student', 'advisor')
