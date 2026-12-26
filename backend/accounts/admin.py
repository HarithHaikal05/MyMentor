
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .audit import log_audit
from .models import AuditLog, CourseGrade, StudentProfile, User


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
        prev_verified = False
        prev_advisor_id = None
        if change and obj.pk:
            prev = User.objects.filter(pk=obj.pk).values('email_verified', 'assigned_advisor_id').first()
            if prev:
                prev_verified = prev['email_verified']
                prev_advisor_id = prev['assigned_advisor_id']

        if obj.email_verified and obj.email_verified_at is None:
            obj.email_verified_at = timezone.now()
        super().save_model(request, obj, form, change)

        if not prev_verified and obj.email_verified:
            log_audit(
                AuditLog.Action.USER_APPROVED,
                request=request,
                target=f'User:{obj.username}',
                details={'source': 'django_admin', 'user_id': obj.pk},
            )
        if prev_advisor_id != obj.assigned_advisor_id:
            log_audit(
                AuditLog.Action.ADVISOR_ASSIGNED,
                request=request,
                target=f'User:{obj.username}',
                details={
                    'source': 'django_admin',
                    'previous_advisor_id': prev_advisor_id,
                    'advisor_id': obj.assigned_advisor_id,
                },
            )

    def save_formset(self, request, form, formset, change):
        super().save_formset(request, form, formset, change)
        has_changes = bool(
            formset.new_objects or formset.changed_objects or formset.deleted_objects
        )
        if not has_changes:
            return
        if formset.model is CourseGrade:
            log_audit(
                AuditLog.Action.GRADE_UPDATED,
                request=request,
                target=f'User:{form.instance.username}',
                details={
                    'source': 'django_admin',
                    'created': len(formset.new_objects),
                    'updated': len(formset.changed_objects),
                    'deleted': len(formset.deleted_objects),
                },
            )
        elif formset.model is StudentProfile:
            log_audit(
                AuditLog.Action.PROFILE_UPDATED,
                request=request,
                target=f'StudentProfile:{form.instance.username}',
                details={'source': 'django_admin'},
            )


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

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        log_audit(
            AuditLog.Action.PROFILE_UPDATED,
            request=request,
            target=f'StudentProfile:{obj.student.username}',
            details={'source': 'django_admin', 'operation': 'updated' if change else 'created'},
        )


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

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        log_audit(
            AuditLog.Action.GRADE_UPDATED,
            request=request,
            target=f'CourseGrade:{obj.student.username}:{obj.course_code}',
            details={
                'source': 'django_admin',
                'operation': 'updated' if change else 'created',
                'course_code': obj.course_code,
                'semester': obj.semester,
                'grade': obj.grade,
            },
        )

    def delete_model(self, request, obj):
        details = {
            'source': 'django_admin',
            'operation': 'deleted',
            'course_code': obj.course_code,
            'semester': obj.semester,
            'grade': obj.grade,
        }
        target = f'CourseGrade:{obj.student.username}:{obj.course_code}'
        super().delete_model(request, obj)
        log_audit(
            AuditLog.Action.GRADE_UPDATED,
            request=request,
            target=target,
            details=details,
        )


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('timestamp', 'action', 'actor_username', 'target', 'ip_address')
    list_filter = ('action', 'timestamp')
    search_fields = ('actor_username', 'target', 'ip_address')
    readonly_fields = (
        'timestamp',
        'actor',
        'actor_username',
        'action',
        'target',
        'ip_address',
        'details',
    )

    def get_actions(self, request):
        return {}

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
