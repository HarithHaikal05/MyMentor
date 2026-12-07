"""
URL configuration for mymentor project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
"""

from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),

    # Module 1 - Meeting Scheduling
    path('api/scheduling/', include('scheduling.urls')),

    # Module 4 - Notifications, Compliance Tracking & Escalations
    path('api/notifications/', include('notifications.urls')),
]