from django.urls import path
from . import views

urlpatterns = [
    path('pending/', views.pending_lecturer_consultations, name='pending-consultations'),
    path('history/', views.consultation_history, name='consultation-history'),
    path('<int:appointment_id>/', views.get_consultation_detail, name='consultation-detail'),
    path('<int:appointment_id>/lecturer/', views.submit_lecturer_summary, name='submit-lecturer-summary'),
    path('<int:appointment_id>/student/', views.submit_student_reflection, name='submit-student-reflection'),
    path('<int:appointment_id>/feedback/', views.get_feedback_for_sentiment, name='consultation-feedback'),
]