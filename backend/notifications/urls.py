from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    SemesterRequirementViewSet,
    NotificationViewSet,
    EscalationViewSet,
)

router = DefaultRouter()
router.register(r'semesters', SemesterRequirementViewSet, basename='semester')
router.register(r'alerts', NotificationViewSet, basename='notification')
router.register(r'escalations', EscalationViewSet, basename='escalation')

urlpatterns = [
    path('', include(router.urls)),
]