from django.contrib import admin

from .models import FollowUpQuestion, PostConsultationRecord


class FollowUpQuestionInline(admin.TabularInline):
    model = FollowUpQuestion
    extra = 0


@admin.register(PostConsultationRecord)
class PostConsultationRecordAdmin(admin.ModelAdmin):
    list_display = (
        'appointment_id',
        'lecturer',
        'student',
        'status',
        'lecturer_submitted_at',
        'student_submitted_at',
        'updated_at',
    )
    list_filter = ('status', 'updated_at')
    search_fields = ('appointment_id', 'lecturer__username', 'student__username')
    inlines = [FollowUpQuestionInline]


@admin.register(FollowUpQuestion)
class FollowUpQuestionAdmin(admin.ModelAdmin):
    list_display = ('id', 'record', 'question_text', 'student_answer')
    search_fields = ('question_text', 'student_answer')
