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

    def test_student_and_admin_profile_api(self):
        admin = User.objects.create(username='prof_admin', role='admin')

        # Lecturer cannot use student self-profile endpoint
        self.assertEqual(self.client.get('/api/accounts/profile/').status_code, 403)

        # Student updates and reads own academic profile
        self.client.force_login(self.student)
        bad = self.client.patch(
            '/api/accounts/profile/',
            {'cgpa': '4.50'},
            content_type='application/json',
        )
        self.assertEqual(bad.status_code, 400)

        ok = self.client.patch(
            '/api/accounts/profile/',
            {
                'matric_number': '160999',
                'programme': 'Computer Science',
                'year_of_study': 3,
                'current_semester': 'Semester 5',
                'cgpa': '3.75',
            },
            content_type='application/json',
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()['matric_number'], '160999')
        self.assertIn('no-store', ok['Cache-Control'])

        fetched = self.client.get('/api/accounts/profile/')
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()['cgpa'], '3.75')

        # Non-admin cannot use admin profile endpoint
        admin_url = f'/api/accounts/admin/students/{self.student.pk}/profile/'
        self.assertEqual(self.client.get(admin_url).status_code, 403)

        # Admin can update student profile
        self.client.force_login(admin)
        admin_patch = self.client.patch(
            admin_url,
            {'cgpa': '3.88'},
            content_type='application/json',
        )
        self.assertEqual(admin_patch.status_code, 200)
        self.assertEqual(admin_patch.json()['cgpa'], '3.88')
