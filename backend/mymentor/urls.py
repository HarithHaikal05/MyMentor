from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    # Module 1 - Meeting Scheduling
    path('api/scheduling/', include('scheduling.urls')),
    # Module 2 - Post-Consultation Summary & Feedback
    path('api/consultation/', include('consultation.urls')),
]