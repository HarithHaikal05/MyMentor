from django.test import TestCase

from notifications.models import Notification
from .models import User


class PortalAccessTests(TestCase):
    def setUp(self):
        self.mentor = User.objects.create_user(
            username='mentor', role='lecturer', email='mentor@usm.my'
        )
        self.student = User.objects.create_user(
            username='learner', role='student', assigned_advisor=self.mentor,
            email='learner@student.usm.my'
        )
        self.other = User.objects.create_user(username='other', role='lecturer')
        User.objects.create_user(username='another', role='student', assigned_advisor=self.other)

    def test_directory_only_includes_assigned_students(self):
        self.client.force_login(self.mentor)
        data = self.client.get('/api/accounts/advisees/').json()
        self.assertEqual([row['id'] for row in data], [self.student.id])
        self.assertEqual(
            set(data[0]),
            {'id', 'name', 'username', 'email', 'year_of_study', 'intake_batch'},
        )

    def test_student_and_guest_cannot_open_directory(self):
        self.assertEqual(self.client.get('/api/accounts/advisees/').status_code, 403)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get('/api/accounts/advisees/').status_code, 403)

    def test_private_alerts(self):
        url = '/api/notifications/alerts/'
        private = Notification.objects.create(recipient_email='another@student.usm.my')
        mine = Notification.objects.create(recipient_email=self.student.email.upper())
        self.assertEqual(self.client.get(url).json(), [])
        self.client.force_login(self.student)
        self.assertEqual([a['id'] for a in self.client.get(url).json()], [mine.id])
        self.assertEqual(self.client.post(f'{url}{private.pk}/mark_as_read/').status_code, 404)
