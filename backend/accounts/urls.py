from django.urls import path

from . import views

urlpatterns = [
    path('auth/csrf/', views.csrf_token, name='accounts-csrf'),
    path('auth/login/', views.login_user, name='accounts-login'),
    path('auth/me/', views.current_user, name='accounts-me'),
    path('auth/logout/', views.logout_user, name='accounts-logout'),
    path('admin/overview/', views.admin_overview, name='accounts-admin-overview'),
    path(
        'admin/students/<int:student_id>/advisor/',
        views.assign_student_advisor,
        name='accounts-admin-assign-advisor',
    ),
]
