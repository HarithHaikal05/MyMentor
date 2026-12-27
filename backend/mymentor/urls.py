from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    # Accounts / Portal Authentication
    path('api/accounts/', include('accounts.urls')),
    # Module 1 - Meeting Scheduling
    path('api/scheduling/', include('scheduling.urls')),
    # Module 2 - Post-Consultation Summary & Feedback
    path('api/consultation/', include('consultation.urls')),
    # Module 4 - Notifications, Compliance Tracking & Escalations
    path('api/notifications/', include('notifications.urls')),
    path('api/sentiment/', include('sentiment.urls')),
]
