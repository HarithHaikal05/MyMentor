from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from consultation.models import PostConsultationRecord
from scheduling.models import Appointment, AvailabilitySlot
from .models import SentimentAnalysisResult
from .services import analyze_sentiment, preprocess_text

User = get_user_model()


class SentimentPreprocessingUnitTests(TestCase):
    def test_preprocessing_tokenizes_removes_stopwords_and_lemmatizes(self):
        result = preprocess_text('I am feeling very stressed about my assignments!')

        self.assertIn('feeling', result['tokens'])
        self.assertNotIn('am', [t.lower() for t in result['filtered_tokens']])
        self.assertNotIn('about', [t.lower() for t in result['filtered_tokens']])
        self.assertIn('very', [t.lower() for t in result['filtered_tokens']])
        self.assertIn('feel', result['lemmatized_tokens'])
        self.assertIn('assignment', result['lemmatized_tokens'])
        self.assertTrue(result['processed_text'].endswith('!'))

    def test_negation_preserved_so_negative_feedback_remains_concerning(self):
        result = analyze_sentiment('I am not happy and I cannot cope with my coursework.')

        self.assertIn('not', result['preprocessing']['lemmatized_tokens'])
        self.assertIn('cannot', result['preprocessing']['lemmatized_tokens'])
        self.assertEqual(result['label'], 'Concerning')
        self.assertTrue(result['is_at_risk'])
        self.assertLess(result['score'], -0.05)

    def test_academic_distress_idioms_and_manglish_flagged_concerning(self):
        cases = [
            'I am not coping well with the workload this semester and I feel like giving up.',
            'Honestly I x okay. Too many assignments and I cant sleep properly.',
            'Feeling overwhelmed and burnt out, I think I want to drop out.',
        ]
        for text in cases:
            with self.subTest(text=text):
                result = analyze_sentiment(text)
                self.assertEqual(result['label'], 'Concerning')
                self.assertTrue(result['is_at_risk'])
                self.assertLess(result['score'], -0.05)

    def test_nothing_and_not_bad_handled_without_lemmatizer_corruption(self):
        brief = preprocess_text('Session ok. Nothing much to share.')
        self.assertIn('nothing', brief['lemmatized_tokens'])

        mild_pos = analyze_sentiment('Not bad, but I wish we had more time to talk about internship.')
        self.assertEqual(mild_pos['label'], 'Positive')
        self.assertFalse(mild_pos['is_at_risk'])
        self.assertGreater(mild_pos['score'], 0.05)


class SentimentAnalysisApiTests(APITestCase):
    def setUp(self):
        self.lecturer = User.objects.create_user(
            username='sent_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Ahmad',
            email='ahmad@usm.my',
            role='lecturer',
        )
        self.other_lecturer = User.objects.create_user(
            username='sent_other_lecturer',
            password='TestPassword123!',
            first_name='Dr.',
            last_name='Nadia',
            email='nadia@usm.my',
            role='lecturer',
        )
        self.student = User.objects.create_user(
            username='sent_student',
            password='TestPassword123!',
            first_name='Haris',
            last_name='Sufyan',
            email='haris@student.usm.my',
            role='student',
            assigned_advisor=self.lecturer,
        )
        self.admin = User.objects.create_user(
            username='sent_admin',
            password='TestPassword123!',
            first_name='School',
            last_name='Admin',
            email='admin@usm.my',
            role='admin',
        )
        self.analyze_url = '/api/sentiment/analyze/'
        self.overview_url = '/api/sentiment/overview/'

    def _create_consultation(self, lecturer, student, feedback, purpose='Academic check-in'):
        slot = AvailabilitySlot.objects.create(
            lecturer=lecturer,
            date=timezone.localdate() - timedelta(days=2),
            start_time=time(10, 0),
            end_time=time(11, 0),
        )
        apt = Appointment.objects.create(
            student=student,
            slot=slot,
            purpose=purpose,
            status=Appointment.Status.COMPLETED,
            completed_at=timezone.now(),
        )
        record = PostConsultationRecord.objects.create(
            appointment_id=apt.id,
            lecturer=lecturer,
            student=student,
            lecturer_summary='Discussed study plan.',
            lecturer_submitted_at=timezone.now(),
            student_reflection='Will follow schedule.',
            student_feedback=feedback,
            student_submitted_at=timezone.now() if feedback else None,
            status='COMPLETED' if feedback else 'PENDING_STUDENT',
        )
        return apt, record

    def test_unauthenticated_and_student_are_blocked_from_sentiment_endpoints(self):
        res_anon = self.client.post(self.analyze_url, {'text': 'Good session'}, format='json')
        self.assertIn(res_anon.status_code, (401, 403))

        self.client.force_authenticate(user=self.student)
        res_student = self.client.post(self.analyze_url, {'text': 'Good session'}, format='json')
        self.assertEqual(res_student.status_code, 403)

        res_overview = self.client.get(self.overview_url)
        self.assertEqual(res_overview.status_code, 403)

    def test_positive_neutral_and_concerning_text_classification(self):
        self.client.force_authenticate(user=self.lecturer)

        pos = self.client.post(
            self.analyze_url,
            {'text': 'I had a wonderful and helpful mentoring session!'},
            format='json',
        )
        self.assertEqual(pos.status_code, 200)
        self.assertEqual(pos.data['label'], 'Positive')
        self.assertFalse(pos.data['is_at_risk'])
        self.assertGreater(pos.data['score'], 0.05)
        self.assertIn('preprocessing', pos.data)

        neg = self.client.post(
            self.analyze_url,
            {'text': 'I feel overwhelmed, stressed, and burnt out from failing my exams.'},
            format='json',
        )
        self.assertEqual(neg.status_code, 200)
        self.assertEqual(neg.data['label'], 'Concerning')
        self.assertTrue(neg.data['is_at_risk'])
        self.assertLess(neg.data['score'], -0.05)

        neu = self.client.post(
            self.analyze_url,
            {'text': 'The meeting is scheduled for Tuesday.'},
            format='json',
        )
        self.assertEqual(neu.status_code, 200)
        self.assertEqual(neu.data['label'], 'Neutral')
        self.assertFalse(neu.data['is_at_risk'])

    def test_missing_text_returns_validation_error(self):
        self.client.force_authenticate(user=self.lecturer)
        response = self.client.post(self.analyze_url, {}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('text', response.data['fields'])

    def test_run_consultation_sentiment_saves_result_and_enforces_ownership(self):
        apt, record = self._create_consultation(
            self.lecturer,
            self.student,
            'I am very stressed and depressed about my coursework deadlines.',
            purpose='Midterm stress check',
        )
        url = f'/api/sentiment/consultations/{apt.id}/analyze/'

        # Another lecturer cannot analyze this consultation
        self.client.force_authenticate(user=self.other_lecturer)
        res_other = self.client.post(url, format='json')
        self.assertEqual(res_other.status_code, 403)

        # Assigned lecturer runs sentiment analysis
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post(url, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['label'], 'Concerning')
        self.assertTrue(res.data['is_at_risk'])
        self.assertLess(res.data['compound_score'], -0.05)

        saved = SentimentAnalysisResult.objects.get(consultation=record)
        self.assertEqual(saved.label, 'Concerning')
        self.assertTrue(saved.is_at_risk)
        self.assertEqual(saved.analyzed_by, self.lecturer)

    def test_run_consultation_sentiment_requires_submitted_feedback(self):
        apt, _ = self._create_consultation(self.lecturer, self.student, '')
        self.client.force_authenticate(user=self.lecturer)
        res = self.client.post(
            f'/api/sentiment/consultations/{apt.id}/analyze/',
            format='json',
        )
        self.assertEqual(res.status_code, 400)

    def test_sentiment_overview_returns_at_risk_sorted_by_severity(self):
        apt_pos, _ = self._create_consultation(
            self.lecturer,
            self.student,
            'Really encouraging and clear guidance today!',
            purpose='Career guidance',
        )
        apt_mild_neg, _ = self._create_consultation(
            self.lecturer,
            self.student,
            'I am slightly worried about the next quiz.',
            purpose='Quiz prep',
        )
        apt_severe_neg, _ = self._create_consultation(
            self.lecturer,
            self.student,
            'I feel hopeless, overwhelmed, exhausted, and terrible about failing everything.',
            purpose='Academic distress',
        )
        apt_other, _ = self._create_consultation(
            self.other_lecturer,
            self.student,
            'Awful experience and very stressful.',
            purpose='Other lecturer session',
        )

        self.client.force_authenticate(user=self.lecturer)
        for apt in (apt_pos, apt_mild_neg, apt_severe_neg):
            res = self.client.post(
                f'/api/sentiment/consultations/{apt.id}/analyze/',
                format='json',
            )
            self.assertEqual(res.status_code, 200)

        overview = self.client.get(self.overview_url)
        self.assertEqual(overview.status_code, 200)
        summary = overview.data['summary']
        self.assertEqual(summary['total_feedback'], 3)
        self.assertEqual(summary['analyzed_count'], 3)
        self.assertEqual(summary['positive_count'], 1)
        self.assertEqual(summary['concerning_count'], 2)

        at_risk = overview.data['at_risk']
        self.assertEqual(len(at_risk), 2)
        self.assertEqual(at_risk[0]['appointment_id'], apt_severe_neg.id)
        self.assertLessEqual(
            at_risk[0]['sentiment']['compound_score'],
            at_risk[1]['sentiment']['compound_score'],
        )

        # Admin sees records across all lecturers
        self.client.force_authenticate(user=self.admin)
        admin_overview = self.client.get(self.overview_url)
        self.assertEqual(admin_overview.status_code, 200)
        self.assertEqual(admin_overview.data['summary']['total_feedback'], 4)
        self.assertEqual(admin_overview.data['summary']['pending_analysis_count'], 1)
