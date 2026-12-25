
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .models import CourseGrade, StudentProfile, User


class StudentProfileInline(admin.StackedInline):
    model = StudentProfile
    can_delete = False
    extra = 0
    fields = (
        'matric_number',
        'programme',
        'year_of_study',
        'intake_batch',
        'current_semester',
        'gpa',
        'cgpa',
    )
    readonly_fields = ('gpa', 'cgpa')


class CourseGradeInline(admin.TabularInline):
    model = CourseGrade
    extra = 1
    fields = ('course_code', 'course_name', 'semester', 'credit_hours', 'grade')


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

    def get_inlines(self, request, obj=None):
        if obj is not None and obj.role == User.Role.STUDENT:
            return (StudentProfileInline, CourseGradeInline)
        return ()

    def save_model(self, request, obj, form, change):
        if obj.email_verified and obj.email_verified_at is None:
            obj.email_verified_at = timezone.now()
        super().save_model(request, obj, form, change)


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = (
        'student',
        'matric_number',
        'programme',
        'year_of_study',
        'intake_batch',
        'current_semester',
        'gpa',
        'cgpa',
    )
    list_filter = ('year_of_study', 'intake_batch')
    readonly_fields = ('gpa', 'cgpa')
    search_fields = (
        'matric_number',
        'intake_batch',
        'student__username',
        'student__first_name',
        'student__last_name',
    )
    autocomplete_fields = ('student',)


@admin.register(CourseGrade)
class CourseGradeAdmin(admin.ModelAdmin):
    list_display = ('student', 'course_code', 'course_name', 'semester', 'credit_hours', 'grade')
    list_filter = ('semester', 'grade')
    search_fields = (
        'course_code',
        'course_name',
        'student__username',
        'student__first_name',
        'student__last_name',
    )
    autocomplete_fields = ('student',)
