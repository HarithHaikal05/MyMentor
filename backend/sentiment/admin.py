from django.contrib import admin

from .models import SentimentAnalysisResult


@admin.register(SentimentAnalysisResult)
class SentimentAnalysisResultAdmin(admin.ModelAdmin):
    list_display = (
        'consultation',
        'label',
        'compound_score',
        'is_at_risk',
        'analyzed_by',
        'analyzed_at',
    )
    list_filter = ('label', 'is_at_risk')
    search_fields = (
        'consultation__student__username',
        'consultation__student__first_name',
        'consultation__lecturer__username',
        'analyzed_text',
    )
    readonly_fields = ('analyzed_at',)
