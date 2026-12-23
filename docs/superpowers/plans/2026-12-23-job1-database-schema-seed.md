# Job 1: Database Schema, Relations & Seed Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add nullable relational `ForeignKey` links, expanded notification types, and 2-step escalation statuses to PostgreSQL (`mymentor_db`) without breaking existing string-based callers, plus create a reusable `python manage.py seed_mymentor --reset` command populating 25 users and realistic end-to-end sample data.

**Architecture:** Keep all existing `*_name` / `*_email` fields on `Notification` and `Escalation` while adding nullable `ForeignKey` fields (`recipient`, `appointment` on `Notification`; `student`, `advisor` on `Escalation`), expanding `TYPE_CHOICES` and `STATUS_CHOICES`, auto-populating FKs in `notifications` views/commands when matching users exist by email, and implementing an atomic, idempotent `seed_mymentor` management command under `accounts` that exercises all 5 apps (`accounts`, `scheduling`, `consultation`, `sentiment`, `notifications`).

**Tech Stack:** Django 6.1.3, Django REST Framework 3.18.3, PostgreSQL (`mymentor_db` via `psycopg`), `vaderSentiment==3.3.2`.

**Spec:** User Job 1 specification + [CAT 304 Extended Proposal - Group 32.md](../../../CAT%20304%20Extended%20Proposal%20-%20Group%2032.md).

## Global Constraints

- Keep PostgreSQL (`mymentor_db`) as configured in `backend/mymentor/settings.py`.
- All new `ForeignKey` fields (`Notification.recipient`, `Notification.appointment`, `Escalation.student`, `Escalation.advisor`) MUST remain `null=True, blank=True` and existing `*_name` / `*_email` fields MUST remain intact so existing frontend screens (`Module4App.jsx`) and tests (`notifications/tests.py`) do not break.
- Notification types must include: `SLOT_AVAILABLE`, `APPOINTMENT_BOOKED`, `MEETING_24H`, `SUMMARY_PENDING`, `REFLECTION_SUBMITTED`, `NON_COMPLIANCE`, `ESCALATION_NOTICE` (plus `GENERAL` retained for backward compatibility).
- Escalation statuses must include: `PENDING_ADVISOR`, `PENDING_ADMIN`, `SENT_TO_DEAN`, `RESOLVED`.
- `python manage.py seed_mymentor --reset` must create exactly 25 users (1 admin, 4 lecturers, 20 students with 5 mentees per lecturer) and realistic slots, appointments, consultation records, sentiment results, escalations, and notifications.

## Review Focus

- **String-only legacy API payloads (`201 Created`):** Existing `Module4App.jsx` and `notifications/tests.py` post `send_reminder` and `check_compliance` with only `*_name` / `*_email` and no FK IDs -> nullable FKs and `EscalationSerializer` must still accept and return `201`/`200` cleanly. (Covered in Tasks 1 & 2)
- **`ProtectedError` during `seed_mymentor --reset`:** `Appointment` and `AvailabilitySlot` use `on_delete=models.PROTECT` for `student`, `slot`, `cancelled_by`, and `lecturer` -> `--reset` must delete child models (`SentimentAnalysisResult`, `FollowUpQuestion`, `PostConsultationRecord`, `Notification`, `Escalation`, `Appointment`, `AvailabilitySlot`, `SemesterRequirement`) before `User` inside `@transaction.atomic`. (Covered in Task 3)
- **Idempotency without `--reset`:** Running `python manage.py seed_mymentor` twice without `--reset` must not crash on `unique_user_email_nonblank`, `unique_active_slot_booking`, or `PostConsultationRecord.appointment_id` uniqueness. (Covered in Task 3)
- **Seeded user login & advisor validity:** All 25 seeded accounts must have `email_verified=True` (added in `accounts` migration `0002`), hashed passwords, and pass `User.clean()` (`5` students per each of the `4` lecturers). (Covered in Task 3)
- **Choice validation for new types and `PENDING_ADMIN`:** Calling `full_clean()` on `Notification` with all 7 new types and on `Escalation` with `PENDING_ADMIN` must succeed without `ValidationError`. (Covered in Task 1)

---

### Task 1: Notification & Escalation Foreign Keys, Choices, Serializers & Migration

**Files:**
- Modify: `backend/notifications/models.py:15-62`
- Modify: `backend/notifications/serializers.py:65-93`
- Modify: `backend/notifications/admin.py:8-16`
- Create: `backend/notifications/migrations/0003_escalation_advisor_escalation_student_and_more.py` (generated via `makemigrations`)
- Test: `backend/notifications/tests.py`

**Interfaces:**
- Produces on `notifications.models.Notification`:
  - `recipient = ForeignKey(AUTH_USER_MODEL, on_delete=CASCADE, null=True, blank=True, related_name='notifications')`
  - `appointment = ForeignKey('scheduling.Appointment', on_delete=SET_NULL, null=True, blank=True, related_name='notifications')`
  - `TYPE_CHOICES` containing `'SLOT_AVAILABLE'`, `'APPOINTMENT_BOOKED'`, `'MEETING_24H'`, `'SUMMARY_PENDING'`, `'REFLECTION_SUBMITTED'`, `'NON_COMPLIANCE'`, `'ESCALATION_NOTICE'`, `'GENERAL'`
- Produces on `notifications.models.Escalation`:
  - `student = ForeignKey(AUTH_USER_MODEL, on_delete=SET_NULL, null=True, blank=True, related_name='student_escalations')`
  - `advisor = ForeignKey(AUTH_USER_MODEL, on_delete=SET_NULL, null=True, blank=True, related_name='advisor_escalations')`
  - `STATUS_CHOICES` containing `'PENDING_ADVISOR'`, `'PENDING_ADMIN'`, `'SENT_TO_DEAN'`, `'RESOLVED'`
- Produces on `EscalationSerializer`: includes `'student'` and `'advisor'` fields alongside existing fields.

- [ ] **Step 1: Write failing schema and serializer tests**

Add `NotificationSchemaTests(APITestCase)` to `backend/notifications/tests.py`:
- `test_notification_supports_all_new_types_and_nullable_fks`: Create lecturer, student, slot, and appointment; instantiate `Notification` for each of `('SLOT_AVAILABLE', 'APPOINTMENT_BOOKED', 'MEETING_24H', 'SUMMARY_PENDING', 'REFLECTION_SUBMITTED', 'NON_COMPLIANCE', 'ESCALATION_NOTICE')` with `recipient` and `appointment` FKs and call `full_clean()` + `save()`; also create a `Notification` with `recipient=None, appointment=None` and call `full_clean()` + `save()`.
- `test_escalation_supports_pending_admin_and_nullable_fks`: Create `Escalation` with `status='PENDING_ADMIN'`, `student=student`, `advisor=lecturer`, call `full_clean()` + `save()`; serialize with `EscalationSerializer` and assert keys `'student'`, `'advisor'`, `'student_name'`, `'status'` match expected values.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test notifications`
Expected: FAIL (`TypeError: Notification() got unexpected keyword arguments: 'recipient', 'appointment'` / `ValidationError` on choices).

- [ ] **Step 3: Update `backend/notifications/models.py`, `serializers.py`, `admin.py` and generate migration**

- In `backend/notifications/models.py`:
  - Import `settings` from `django.conf`.
  - Add `recipient` and `appointment` nullable FKs and update `TYPE_CHOICES` on `Notification` (keeping `default='GENERAL'`).
  - Add `student` and `advisor` nullable FKs and update `STATUS_CHOICES` on `Escalation` (`PENDING_ADVISOR` -> `PENDING_ADMIN` -> `SENT_TO_DEAN` / `RESOLVED`).
- In `backend/notifications/serializers.py`: add `'student'` and `'advisor'` to `EscalationSerializer.Meta.fields`.
- In `backend/notifications/admin.py`: add `raw_id_fields = ('recipient', 'appointment')` on `NotificationAdmin` and `raw_id_fields = ('student', 'advisor')` on `EscalationAdmin`.
- Generate and apply migration:
  `.\backend\venv\Scripts\python.exe .\backend\manage.py makemigrations notifications`
  `.\backend\venv\Scripts\python.exe .\backend\manage.py migrate`

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test notifications`
Expected: PASS (all existing and new `notifications` tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/notifications/models.py backend/notifications/serializers.py backend/notifications/admin.py backend/notifications/migrations/ backend/notifications/tests.py
git commit -m "feat(notifications): add nullable user/appointment FKs and new status/type choices"
```

---

### Task 2: Auto-Populate Notification & Escalation Foreign Keys in Existing Creators

**Files:**
- Modify: `backend/notifications/views.py:46-230`
- Modify: `backend/notifications/management/commands/send_scheduled_reminders.py:22-187`
- Test: `backend/notifications/tests.py`

**Interfaces:**
- Consumes from Task 1: `Notification.recipient`, `Notification.appointment`, `Escalation.student`, `Escalation.advisor`.
- Preserves existing request/response contracts of `/api/notifications/alerts/send_reminder/`, `/api/notifications/escalations/check_compliance/`, `/api/notifications/escalations/<id>/confirm_and_escalate/`, and `send_scheduled_reminders --demo`.

- [ ] **Step 1: Write failing tests for automatic FK linking**

Add tests to `backend/notifications/tests.py`:
- `test_api_populates_fk_links_when_users_exist_by_email`: Create `student` (`aina@student.usm.my`) and `lecturer` (`nadia@usm.my`); `POST /api/notifications/alerts/send_reminder/` with `recipient_email='aina@student.usm.my'` -> assert `Notification.recipient == student`; `POST /api/notifications/escalations/check_compliance/` with `completed_sessions=1`, `student_email='aina@student.usm.my'`, `advisor_email='nadia@usm.my'` -> assert `Escalation.student == student`, `Escalation.advisor == lecturer`, and the created `NON_COMPLIANCE` `Notification.recipient == lecturer`.
- `test_send_scheduled_reminders_links_recipient_and_appointment_fk`: Create an `incomplete` `Appointment` and `PostConsultationRecord(status='PENDING_BOTH')`, run `call_command('send_scheduled_reminders')`, assert created `SUMMARY_PENDING` notifications have `recipient` (`lecturer` / `student`) and `appointment` populated.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test notifications`
Expected: FAIL (`AssertionError: None != <User: ...>`).

- [ ] **Step 3: Implement automatic FK resolution in `views.py` and `send_scheduled_reminders.py`**

- In `backend/notifications/views.py`:
  - Add helper `_resolve_user_by_email(email)` returning `User.objects.filter(email__iexact=email.strip()).first()` when `email` is truthy.
  - In `send_reminder`: set `recipient_id = request.data.get('recipient')` or `_resolve_user_by_email(request.data['recipient_email'])`, and pass `appointment_id=request.data.get('appointment')` if given.
  - In `check_compliance`: look up `student_user = _resolve_user_by_email(student_email)` and `advisor_user = _resolve_user_by_email(advisor_email)`; set `'student': student_user`, `'advisor': advisor_user` in `Escalation.objects.update_or_create` defaults; set `recipient=advisor_user` on the `NON_COMPLIANCE` `Notification`.
  - In `confirm_and_escalate`: set `recipient=_resolve_user_by_email(dean_email)` on the Dean `Notification` (preserving `status = 'SENT_TO_DEAN'` so existing tests remain green).
- In `backend/notifications/management/commands/send_scheduled_reminders.py`:
  - Extend `_create_and_email(..., recipient=None, appointment=None, appointment_id=None)` to pass `recipient=recipient` and `appointment=appointment` / `appointment_id=appointment_id` into `Notification.objects.create(...)`.
  - Pass `recipient=lecturer, appointment_id=record.appointment_id` and `recipient=student, appointment_id=record.appointment_id` in `_send_pending_summary_reminders()`, and `recipient=case.advisor` for `PENDING_ADVISOR` escalations.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test notifications`
Expected: PASS (all `notifications` tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/notifications/views.py backend/notifications/management/commands/send_scheduled_reminders.py backend/notifications/tests.py
git commit -m "feat(notifications): populate recipient, appointment, student, and advisor FKs"
```

---

### Task 3: `seed_mymentor` Management Command (`--reset` & 25-User Dataset)

**Files:**
- Create: `backend/accounts/management/__init__.py`
- Create: `backend/accounts/management/commands/__init__.py`
- Create: `backend/accounts/management/commands/seed_mymentor.py`
- Test: `backend/accounts/tests.py`

**Interfaces:**
- CLI command: `python manage.py seed_mymentor [--reset]`
- Consumes: `accounts.models.User`, `scheduling.models.{AvailabilitySlot, Appointment}`, `consultation.models.{PostConsultationRecord, FollowUpQuestion}`, `sentiment.models.SentimentAnalysisResult`, `sentiment.services.analyze_sentiment`, `notifications.models.{SemesterRequirement, Notification, Escalation}`.

- [ ] **Step 1: Write failing tests for `seed_mymentor` and `--reset`**

Add `SeedMyMentorCommandTests(TestCase)` to `backend/accounts/tests.py`:
- `test_seed_mymentor_creates_25_users_and_linked_domain_data`: Run `call_command('seed_mymentor', '--reset')`. Assert:
  - `User.objects.count() == 25` (`1` `'admin'`, `4` `'lecturer'`, `20` `'student'`, all `email_verified=True`).
  - Each of the 4 lecturers has exactly `5` mentees (`advisees.count() == 5`).
  - `SemesterRequirement.objects.filter(is_active=True).count() == 1`.
  - `AvailabilitySlot.objects.exists()`, `Appointment.objects.exists()`, `PostConsultationRecord.objects.exists()`, and `SentimentAnalysisResult.objects.filter(is_at_risk=True).exists()` are all `True`.
  - `Escalation` has at least one row for each of `('PENDING_ADVISOR', 'PENDING_ADMIN', 'SENT_TO_DEAN', 'RESOLVED')` with non-null `student` and `advisor` FKs.
  - `Notification` has at least one row for each of `('SLOT_AVAILABLE', 'APPOINTMENT_BOOKED', 'MEETING_24H', 'SUMMARY_PENDING', 'REFLECTION_SUBMITTED', 'NON_COMPLIANCE', 'ESCALATION_NOTICE')` with non-null `recipient`.
- `test_seed_mymentor_is_idempotent_and_resets_with_protected_appointments`: Run `call_command('seed_mymentor')` twice without `--reset` (no exception, still `25` users), then run `call_command('seed_mymentor', '--reset')` (deletes protected records in safe order without `ProtectedError`, leaves `25` users).

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test accounts`
Expected: FAIL (`CommandError: Unknown command: 'seed_mymentor'`).

- [ ] **Step 3: Implement `backend/accounts/management/commands/seed_mymentor.py`**

Create `Command(BaseCommand)` with `--reset` option inside `@transaction.atomic`:
- When `--reset` is set, delete in FK-safe order:
  `SentimentAnalysisResult` -> `FollowUpQuestion` -> `PostConsultationRecord` -> `Notification` -> `Escalation` -> `Appointment` -> `AvailabilitySlot` -> `SemesterRequirement` -> `User`.
- Seed **25 Users** (idempotently via `update_or_create` by `username`, default dev password `'123456'`, `email_verified=True`, `email_verified_at=now`):
  - 1 admin: `admin_usm` (`System Admin`, `admin@usm.my`, `is_staff=True`, `is_superuser=True`)
  - 4 lecturers: `Ahmad` (`Ahmad Bin Abu`, `ahmad@usm.my`), `dr_nadia` (`Dr. Nadia Zainal`, `nadia@usm.my`), `dr_farah` (`Dr. Farah Aziz`, `farah@usm.my`), `dr_lim` (`Dr. Lim Wei Ming`, `lim@usm.my`)
  - 20 students: 5 mentees per lecturer (starting with `Aina` / `Aina Rahman` / `aina@student.usm.my` under `Ahmad`, plus 19 more students across all 4 advisors).
- Seed 1 active `SemesterRequirement` (`Semester 1 · 2026/2027`, `min_sessions=2`, spanning `today - 60d` to `today + 60d`, `reminder_deadline = today + 45d`).
- Seed past and future `AvailabilitySlot`s + `Appointment`s (`completed`, `incomplete`, `cancelled`, `scheduled` including slots within 24h + open unbooked future slots) + `PostConsultationRecord`s (covering `COMPLETED`, `PENDING_BOTH`, `PENDING_STUDENT`, `PENDING_LECTURER`) + `FollowUpQuestion`s + `SentimentAnalysisResult`s (calling `analyze_sentiment(...)` with `'Positive'`, `'Neutral'`, and `'Concerning'` feedback samples).
- Seed `Escalation` rows for below-minimum students across all 4 statuses (`PENDING_ADVISOR`, `PENDING_ADMIN`, `SENT_TO_DEAN`, `RESOLVED`) with `student` and `advisor` FKs populated.
- Seed `Notification` rows across all 7 new types (`SLOT_AVAILABLE`, `APPOINTMENT_BOOKED`, `MEETING_24H`, `SUMMARY_PENDING`, `REFLECTION_SUBMITTED`, `NON_COMPLIANCE`, `ESCALATION_NOTICE`) with `recipient` and `appointment` FKs populated.

- [ ] **Step 4: Run full backend test suite & verify live `--reset` seeding**

Run:
- `.\backend\venv\Scripts\python.exe .\backend\manage.py test accounts notifications consultation scheduling sentiment`
- `.\backend\venv\Scripts\python.exe .\backend\manage.py seed_mymentor --reset`
Expected: All backend tests pass, and `seed_mymentor --reset` prints clean summary counts (`25 users: 1 admin, 4 lecturers, 20 students...`).

- [ ] **Step 5: Commit**

```bash
git add backend/accounts/management/ backend/accounts/tests.py
git commit -m "feat(accounts): add seed_mymentor management command with 25-user dataset"
```
