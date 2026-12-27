from django.urls import path

from . import views

urlpatterns = [
    path('advisees/', views.advisees, name='accounts-advisees'),
    path('advisees/<int:student_id>/', views.advisee_profile, name='advisee-profile'),
    path('profile/', views.my_academic_profile, name='accounts-profile'),
    path(
        'admin/students/<int:student_id>/profile/',
        views.admin_student_profile,
        name='accounts-admin-student-profile',
    ),
    path('auth/csrf/', views.csrf_token, name='accounts-csrf'),
    path('auth/signup/', views.signup, name='accounts-signup'),
    path('auth/login/', views.login_user, name='accounts-login'),
    path('auth/me/', views.current_user, name='accounts-me'),
    path('auth/logout/', views.logout_user, name='accounts-logout'),
    path('auth/verify-email/', views.verify_email, name='accounts-verify-email'),
    path(
        'auth/resend-verification/',
        views.resend_verification,
        name='accounts-resend-verification',
    ),
    path(
        'auth/password-reset/',
        views.password_reset_request,
        name='accounts-password-reset',
    ),
    path(
        'auth/password-reset/confirm/',
        views.password_reset_confirm,
        name='accounts-password-reset-confirm',
    ),
    path(
        'auth/change-password/',
        views.change_password,
        name='accounts-change-password',
    ),
    path('student/dashboard/', views.student_dashboard, name='accounts-student-dashboard'),
    path('lecturer/dashboard/', views.lecturer_dashboard, name='accounts-lecturer-dashboard'),
    path('admin/overview/', views.admin_overview, name='accounts-admin-overview'),
    path(
        'admin/students/<int:student_id>/verify/',
        views.approve_student_account,
        name='accounts-admin-approve-student',
    ),
    path(
        'admin/students/<int:student_id>/advisor/',
        views.assign_student_advisor,
        name='accounts-admin-assign-advisor',
    ),
]
