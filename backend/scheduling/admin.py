
from django.contrib import admin
from .models import AvailabilitySlot, Appointment


@admin.register(AvailabilitySlot)
class AvailabilitySlotAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'lecturer',
        'date',
        'start_time',
        'end_time',
        'is_active'
    )

    list_filter = ('date', 'is_active')


@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'student',
        'slot',
        'status',
        'created_at'
    )

    list_filter = ('status', 'created_at')
