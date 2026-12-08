
from rest_framework.permissions import BasePermission


class IsStudent(BasePermission):
    message = "Only students can perform this action."

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and getattr(request.user, 'role', None) == 'student'
        )


class IsLecturer(BasePermission):
    message = "Only lecturers can perform this action."

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and getattr(request.user, 'role', None) == 'lecturer'
        )


def get_assigned_advisor_id(student):
    return getattr(student, 'assigned_advisor_id', None)
