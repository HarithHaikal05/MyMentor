from django.core.exceptions import ValidationError
from django.test import TestCase

from .models import CourseGrade, StudentProfile, User


class ProfileTests(TestCase):
    def setUp(self):
        self.advisor = User.objects.create(username='advisor', role='lecturer')
        self.student = User.objects.create(username='learner', assigned_advisor=self.advisor)
        self.url = f'/api/accounts/advisees/{self.student.pk}/'
        self.client.force_login(self.advisor)

    def test_student_profile_auto_created_on_user_creation(self):
        self.assertTrue(StudentProfile.objects.filter(student=self.student).exists())
        self.assertFalse(StudentProfile.objects.filter(student=self.advisor).exists())

    def test_optional_details_grades_and_privacy(self):
        initial = self.client.get(self.url).json()
        self.assertIsNone(initial['cgpa'])
        self.assertIsNone(initial['gpa'])
        self.assertEqual(initial['grades'], [])

        StudentProfile.objects.update_or_create(
            student=self.student,
            defaults=dict(
                matric_number='00124',
                programme='Computing',
                current_semester='Semester 3',
                year_of_study=2,
                intake_batch='',
                gpa='3.67',
                cgpa='3.67',
            ),
        )
        grade = CourseGrade.objects.create(
            student=self.student,
            course_code='CPT212',
            course_name='Design & Analysis of Algorithms',
            semester='Semester 3',
            grade='A-',
            credit_hours=4,
        )

        response = self.client.get(self.url)
        self.assertEqual(
            response.json(),
            dict(
                matric_number='00124',
                programme='Computing',
                current_semester='Semester 3',
                year_of_study=2,
                intake_batch='',
                gpa='3.67',
                cgpa='3.67',
                grades=[
                    dict(
                        id=grade.pk,
                        course_code='CPT212',
                        course_name='Design & Analysis of Algorithms',
                        semester='Semester 3',
                        grade='A-',
                        credit_hours=4,
                    )
                ],
            ),
        )
        self.assertIn('no-store', response['Cache-Control'])
        self.assertNotIn('cgpa', self.client.get('/api/accounts/advisees/').json()[0])

        # Unassigned advisor loses access
        self.student.assigned_advisor = None
        self.student.save()
        self.assertEqual(self.client.get(self.url).status_code, 404)

        # Student and anonymous cannot access advisee endpoint
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_validation(self):
        for field, value in [
            ('year_of_study', 0),
            ('gpa', '4.01'),
            ('gpa', '-0.01'),
            ('cgpa', '4.01'),
            ('cgpa', '-0.01'),
        ]:
            profile = StudentProfile.objects.get(student=self.student)
            setattr(profile, field, value)
            with self.assertRaises(ValidationError):
                profile.full_clean()

    def test_option1_student_and_admin_profile_permissions(self):
        admin = User.objects.create(username='prof_admin', role='admin')

        # Lecturer cannot use student self-profile endpoint
        self.assertEqual(self.client.get('/api/accounts/profile/').status_code, 403)

        # Student CANNOT update official GPA, CGPA, or grades (Option 1)
        self.client.force_login(self.student)
        for forbidden_payload in (
            {'gpa': '3.90'},
            {'cgpa': '3.75'},
            {'grades': [{'course_code': 'CPT111', 'course_name': 'Prog', 'semester': 'Semester 1', 'grade': 'A'}]},
        ):
            res = self.client.patch(
                '/api/accounts/profile/',
                forbidden_payload,
                content_type='application/json',
            )
            self.assertEqual(res.status_code, 403)
            self.assertEqual(res.json()['code'], 'academic_results_admin_only')

        # Student CAN update basic academic details
        ok = self.client.patch(
            '/api/accounts/profile/',
            {
                'matric_number': '160999',
                'programme': 'Computer Science',
                'year_of_study': 3,
                'current_semester': 'Semester 5',
            },
            content_type='application/json',
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()['matric_number'], '160999')
        self.assertIn('no-store', ok['Cache-Control'])

        # Non-admin cannot use admin profile endpoint
        admin_url = f'/api/accounts/admin/students/{self.student.pk}/profile/'
        self.assertEqual(self.client.get(admin_url).status_code, 403)

        # Admin CAN update GPA, CGPA, and course grades
        self.client.force_login(admin)
        admin_patch = self.client.patch(
            admin_url,
            {
                'gpa': '3.92',
                'cgpa': '3.88',
                'grades': [
                    {
                        'course_code': 'CMT322',
                        'course_name': 'Web Engineering & Technologies',
                        'semester': 'Semester 5',
                        'grade': 'A',
                        'credit_hours': 4,
                    },
                ],
            },
            content_type='application/json',
        )
        self.assertEqual(admin_patch.status_code, 200)
        self.assertEqual(admin_patch.json()['gpa'], '3.92')
        self.assertEqual(admin_patch.json()['cgpa'], '3.88')
        self.assertEqual(len(admin_patch.json()['grades']), 1)
        self.assertEqual(admin_patch.json()['grades'][0]['course_code'], 'CMT322')

        # Student sees their own updated GPA, CGPA, and grades read-only
        self.client.force_login(self.student)
        fetched = self.client.get('/api/accounts/profile/')
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.json()['gpa'], '4.00')
        self.assertEqual(fetched.json()['cgpa'], '4.00')
        self.assertEqual(len(fetched.json()['grades']), 1)

    def test_signup_saves_academic_profile_details(self):
        self.client.logout()
        res = self.client.post(
            '/api/accounts/auth/signup/',
            {
                'full_name': 'Nurul Aisyah',
                'email': 'nurul.aisyah@student.usm.my',
                'username': 'nurul_aisyah',
                'matric_number': '165432',
                'programme': 'Bachelor of Computer Science (Hons)',
                'year_of_study': 2,
                'current_semester': 'Semester 3',
                'password': 'StrongPassword123!',
                'password_confirm': 'StrongPassword123!',
                'agree_terms': True,
            },
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 201)
        created_user = User.objects.get(username='nurul_aisyah')
        profile = StudentProfile.objects.get(student=created_user)
        self.assertEqual(profile.matric_number, '165432')
        self.assertEqual(profile.programme, 'Bachelor of Computer Science (Hons)')
        self.assertEqual(profile.year_of_study, 2)
        self.assertEqual(profile.current_semester, 'Semester 3')

    def test_login_expected_role_guard(self):
        self.client.logout()
        self.advisor.set_password('Pass12345!')
        self.advisor.email_verified = True
        self.advisor.save()
        self.student.set_password('Pass12345!')
        self.student.email_verified = True
        self.student.save()

        # Lecturer trying to sign in on Student sign-in screen -> 403 wrong_portal
        wrong_lec = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'advisor', 'password': 'Pass12345!', 'expected_role': 'student'},
            content_type='application/json',
        )
        self.assertEqual(wrong_lec.status_code, 403)
        self.assertEqual(wrong_lec.json()['code'], 'wrong_portal')
        self.assertEqual(wrong_lec.json()['actual_role'], 'lecturer')

        # Student trying to sign in on Lecturer sign-in screen -> 403 wrong_portal
        wrong_stu = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'learner', 'password': 'Pass12345!', 'expected_role': 'lecturer'},
            content_type='application/json',
        )
        self.assertEqual(wrong_stu.status_code, 403)
        self.assertEqual(wrong_stu.json()['code'], 'wrong_portal')
        self.assertEqual(wrong_stu.json()['actual_role'], 'student')

        # Matching role succeeds
        ok_lec = self.client.post(
            '/api/accounts/auth/login/',
            {'username': 'advisor', 'password': 'Pass12345!', 'expected_role': 'lecturer'},
            content_type='application/json',
        )
        self.assertEqual(ok_lec.status_code, 200)
        self.assertEqual(ok_lec.json()['role'], 'lecturer')

    def test_usm_compute_gpa_weighted_by_credit_hours(self):
        from decimal import Decimal
        entries = [
            CourseGrade(student=self.student, course_code='CPT111', course_name='Prog', semester='Semester 1', grade='A', credit_hours=3),
            CourseGrade(student=self.student, course_code='CPT112', course_name='Discrete', semester='Semester 1', grade='A-', credit_hours=4),
            CourseGrade(student=self.student, course_code='CPT113', course_name='DS', semester='Semester 1', grade='A', credit_hours=3),
            CourseGrade(student=self.student, course_code='CST131', course_name='Org', semester='Semester 1', grade='B+', credit_hours=4),
        ]
        # (4.00*3 + 3.67*4 + 4.00*3 + 3.33*4) / 14 = 52.00 / 14 = 3.714... -> 3.71
        self.assertEqual(CourseGrade.compute_gpa(entries), Decimal('3.71'))
        self.assertIsNone(CourseGrade.compute_gpa([]))

    def test_auto_recalculates_gpa_and_cgpa_on_grade_save_and_delete(self):
        from decimal import Decimal
        profile = StudentProfile.objects.get(student=self.student)
        self.assertIsNone(profile.gpa)
        self.assertIsNone(profile.cgpa)

        # First semester grades: A (3cr) + B (3cr) -> GPA = CGPA = 3.50
        g1 = CourseGrade.objects.create(
            student=self.student, course_code='CPT111', course_name='Prog',
            semester='Semester 1', grade='A', credit_hours=3,
        )
        g2 = CourseGrade.objects.create(
            student=self.student, course_code='CPT112', course_name='Discrete',
            semester='Semester 1', grade='B', credit_hours=3,
        )
        profile.refresh_from_db()
        self.assertEqual(profile.gpa, Decimal('3.50'))
        self.assertEqual(profile.cgpa, Decimal('3.50'))

        # Second semester grade: A (3cr) -> GPA = 4.00, CGPA = (12 + 9 + 12) / 9 = 3.67
        g3 = CourseGrade.objects.create(
            student=self.student, course_code='CPT212', course_name='Algo',
            semester='Semester 2', grade='A', credit_hours=3,
        )
        profile.refresh_from_db()
        self.assertEqual(profile.gpa, Decimal('4.00'))
        self.assertEqual(profile.cgpa, Decimal('3.67'))

        # Delete Semester 2 grade -> reverts to Semester 1 (3.50 / 3.50)
        g3.delete()
        profile.refresh_from_db()
        self.assertEqual(profile.gpa, Decimal('3.50'))
        self.assertEqual(profile.cgpa, Decimal('3.50'))

        # Delete all remaining grades -> back to None
        g1.delete()
        g2.delete()
        profile.refresh_from_db()
        self.assertIsNone(profile.gpa)
        self.assertIsNone(profile.cgpa)

    def test_intake_batch_saved_and_returned_by_advisees_and_profile(self):
        profile = StudentProfile.objects.get(student=self.student)
        profile.year_of_study = 3
        profile.intake_batch = '241'
        profile.save(update_fields=['year_of_study', 'intake_batch'])

        # Lecturer advisees list exposes year_of_study and intake_batch
        self.client.force_login(self.advisor)
        res = self.client.get('/api/accounts/advisees/')
        self.assertEqual(res.status_code, 200)
        items = res.json()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['year_of_study'], 3)
        self.assertEqual(items[0]['intake_batch'], '241')

        # Profile endpoint serializes intake_batch
        prof_res = self.client.get(f'/api/accounts/advisees/{self.student.id}/')
        self.assertEqual(prof_res.status_code, 200)
        self.assertEqual(prof_res.json()['intake_batch'], '241')

        # Signup persists optional intake_batch
        self.client.logout()
        signup_res = self.client.post(
            '/api/accounts/auth/signup/',
            {
                'full_name': 'Hafiz Hakim',
                'email': 'hafiz.hakim@student.usm.my',
                'username': 'hafiz_hakim',
                'matric_number': '169999',
                'programme': 'Bachelor of Computer Science (Hons)',
                'year_of_study': 1,
                'intake_batch': '261',
                'current_semester': 'Semester 1',
                'password': 'StrongPassword123!',
                'password_confirm': 'StrongPassword123!',
                'agree_terms': True,
            },
            content_type='application/json',
        )
        self.assertEqual(signup_res.status_code, 201)
        new_profile = StudentProfile.objects.get(student__username='hafiz_hakim')
        self.assertEqual(new_profile.intake_batch, '261')
