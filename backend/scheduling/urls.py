
from . import workflow

from django.urls import path, include
from rest_framework.routers import DefaultRouter

from .views import (
    AvailabilitySlotViewSet,
    AppointmentViewSet,
)

from .session_views import (
    csrf_token,
    login_user,
    current_user,
    logout_user,
)


router = DefaultRouter()

router.register(
    'slots',
    AvailabilitySlotViewSet,
    basename='availability-slot'
)

router.register(
    'appointments',
    AppointmentViewSet,
    basename='appointment'
)


urlpatterns = [
    path('requests/', workflow.proposals),
    path('requests/<int:pk>/', workflow.proposals),
    path('hours/', workflow.hours),
    path('attendance/<int:pk>/', workflow.attendance),

    # Temporary scheduling authentication
    path('auth/csrf/', csrf_token),
    path('auth/login/', login_user),
    path('auth/me/', current_user),
    path('auth/logout/', logout_user),

    # Scheduling API endpoints
    path('', include(router.urls)),
]
