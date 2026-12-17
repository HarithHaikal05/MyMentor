from django.conf import settings
from django.db import models

from consultation.models import PostConsultationRecord


class SentimentAnalysisResult(models.Model):
    """Stores VADER sentiment evaluation results linked to a consultation record."""

    class Label(models.TextChoices):
        POSITIVE = 'Positive', 'Positive'
        NEUTRAL = 'Neutral', 'Neutral'
        CONCERNING = 'Concerning', 'Concerning'

    consultation = models.OneToOneField(
        PostConsultationRecord,
        on_delete=models.CASCADE,
        related_name='sentiment_result',
    )
    analyzed_text = models.TextField()
    processed_text = models.TextField(blank=True)
    lemmatized_tokens = models.JSONField(default=list, blank=True)

    compound_score = models.FloatField()
    positive_score = models.FloatField(default=0.0)
    neutral_score = models.FloatField(default=0.0)
    negative_score = models.FloatField(default=0.0)

    label = models.CharField(
        max_length=20,
        choices=Label.choices,
        default=Label.NEUTRAL,
    )
    is_at_risk = models.BooleanField(default=False)

    analyzed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sentiment_analyses',
    )
    analyzed_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['compound_score', '-analyzed_at']

    def __str__(self):
        return (
            f"Appointment #{self.consultation.appointment_id}: "
            f"{self.label} ({self.compound_score:.2f})"
        )
