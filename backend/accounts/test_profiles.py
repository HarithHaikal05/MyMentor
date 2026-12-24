from django.core.exceptions import ValidationError
from django.test import TestCase

from .models import StudentProfile, User


class ProfileTests(TestCase):
    def setUp(self):
        self.advisor = User.objects.create(username='advisor', role='lecturer')
        self.student = User.objects.create(username='learner', assigned_advisor=self.advisor)
        self.url = f'/api/accounts/advisees/{self.student.pk}/'
        self.client.force_login(self.advisor)

    def test_optional_details_and_privacy(self):
        self.assertIsNone(self.client.get(self.url).json()['cgpa'])
        StudentProfile.objects.create(student=self.student, matric_number='00124',
                                      programme='Computing', current_semester='Semester 3',
                                      year_of_study=2, cgpa='3.50')
        response = self.client.get(self.url)
        self.assertEqual(response.json(), dict(matric_number='00124', programme='Computing',
                         current_semester='Semester 3', year_of_study=2, cgpa='3.50'))
        self.assertIn('no-store', response['Cache-Control'])
        self.assertNotIn('cgpa', self.client.get('/api/accounts/advisees/').json()[0])
        self.student.assigned_advisor = None
        self.student.save()
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_validation(self):
        for field, value in [('year_of_study', 0), ('cgpa', '4.01'), ('cgpa', '-0.01')]:
            with self.assertRaises(ValidationError):
                StudentProfile(student=self.student, **{field: value}).full_clean()
