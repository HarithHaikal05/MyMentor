from django.urls import path

from .views import (
    ConsultationSentimentAnalyzeView,
    SentimentAnalysisView,
    SentimentOverviewView,
)

urlpatterns = [
    path('analyze/', SentimentAnalysisView.as_view(), name='sentiment-analyze'),
    path(
        'consultations/<int:appointment_id>/analyze/',
        ConsultationSentimentAnalyzeView.as_view(),
        name='sentiment-consultation-analyze',
    ),
    path('overview/', SentimentOverviewView.as_view(), name='sentiment-overview'),
]
