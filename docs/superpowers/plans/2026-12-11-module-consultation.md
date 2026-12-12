# Consultation Module (Module 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect and complete the Post-Consultation Summary and Feedback module (Module 2) end-to-end with Module 1 (Scheduling), enforcing role/workflow rules on the backend and unifying the lecturer and student UI flows.

**Architecture:** Keep `PostConsultationRecord.appointment_id` as an integer field (Option 1) and synchronize lifecycle state with `scheduling.Appointment` through explicit service helpers: creating/ensuring consultation records when appointments expire to `incomplete` (or on first consultation access) and marking `Appointment.status = 'completed'` when both sides submit. On the frontend, update `LecturerSummaryForm` and `StudentReflectionForm` to accept portal appointment props, use `mm-*` styling, and expose direct actions and `ConsultationHistory` across both portals.

**Tech Stack:** Django 5 / Django REST Framework (`backend/`), React 19 + Vite (`frontend/`), Django `TestCase` / DRF `APIClient`, ESLint + Vite build.

**Spec:** [CAT 304 Extended Proposal - Group 32.md](../../../CAT%20304%20Extended%20Proposal%20-%20Group%2032.md) (Module 2: Post-Consultation Summary and Feedback; Section 5.2.2 Session Completion Rules; Table 5 User Workflows).

## Global Constraints

- Follow existing Django app boundaries (`consultation` and `scheduling`) and Option 1 (no schema migration replacing `PostConsultationRecord.appointment_id`).
- Session completion rule (Proposal Section 5.2.2): an ended appointment stays `incomplete` until **both** the lecturer (summary + optional follow-up questions) and the student (reflection + answers to any follow-up questions + evaluation feedback) submit; only then does `Appointment.status` become `completed` with `completed_at` set.
- Follow-up questions from the lecturer are optional (Proposal Table 5).
- Frontend components must use the portal's `mm-*` CSS classes from `frontend/src/styles/scheduling.css` and never issue API calls with `undefined` appointment IDs.

## Review Focus

- **Non-participant access (`403`):** A user who is neither the appointment's `student` nor its `slot.lecturer` (nor an `admin` for read/feedback) calls `/api/consultation/<id>/`, `/lecturer/`, `/student/`, or `/feedback/` -> must return `403 Forbidden`. (Covered in Task 2)
- **Invalid appointment state (`400`):** Submitting a lecturer summary or student reflection for a `scheduled` (not yet ended) or `cancelled` appointment -> must return `400 Bad Request`. (Covered in Task 2)
- **Student submits before lecturer & follow-up questions added later:** Student submits reflection/feedback while `lecturer_submitted_at` is `None` -> must return `200 OK` with `status == 'PENDING_LECTURER'`. If the lecturer then submits a summary *with* follow-up questions, `PostConsultationRecord.status` must become `PENDING_STUDENT` (not `COMPLETED`) until the student answers those questions. (Covered in Tasks 1 & 2)
- **Optional questions vs. blank required answers:** Lecturer submits with `follow_up_questions: []` -> must return `200 OK`; student submits missing or whitespace-only `student_answer` for an existing question -> must return `400 Bad Request`. (Covered in Task 2)
- **Direct sidebar navigation without preselected appointment:** Opening `#lecturer-summary` or `#student-reflection` when `initialAppointmentId` is `null` -> forms must select an eligible `incomplete` appointment (or show an empty state) and never fetch `/api/consultation/undefined/`. (Covered in Tasks 3 & 4)

---

### Task 1: Consultation Record Sync & Completion Hooks (Backend)

**Files:**
- Create: `backend/consultation/services.py`
- Modify: `backend/consultation/models.py:39-54`
- Modify: `backend/scheduling/services.py:325-353`
- Test: `backend/consultation/tests.py`

**Interfaces:**
- Produces in `backend/consultation/services.py`:
  - `ensure_consultation_record(appointment: Appointment) -> PostConsultationRecord`
  - `ensure_consultation_record_for_id(appointment_id: int) -> tuple[Appointment, PostConsultationRecord]` (raises `Http404` if `Appointment` does not exist; raises `ValidationError` if `appointment.status` is `scheduled` or `cancelled` and no record exists)
  - `sync_appointment_completion(record: PostConsultationRecord) -> None`
- Consumes: `scheduling.models.Appointment` (`id`, `student`, `slot.lecturer`, `status`, `completed_at`).

- [ ] **Step 1: Write the failing tests for record creation and completion sync**

Write `backend/consultation/tests.py` with `ConsultationSyncTests(TestCase)`:
- `test_update_expired_appointments_creates_consultation_record`: Create a past `AvailabilitySlot` and `Appointment(status='scheduled')`, call `update_expired_appointments()`, assert `Appointment.status == 'incomplete'` and `PostConsultationRecord.objects.filter(appointment_id=apt.id, lecturer=lecturer, student=student, status='PENDING_BOTH').exists()` is `True`.
- `test_run_completion_check_marks_appointment_completed`: Create an `incomplete` `Appointment` and `PostConsultationRecord`, set both `lecturer_submitted_at` and `student_submitted_at`, call `record.run_completion_check()`, refresh `Appointment`, assert `record.status == 'COMPLETED'`, `apt.status == 'completed'`, and `apt.completed_at is not None`.
- `test_run_completion_check_waits_for_unanswered_follow_up_questions`: When both `lecturer_submitted_at` and `student_submitted_at` are set (e.g., student submitted first) and a `FollowUpQuestion` has a blank/`None` `student_answer`, `record.run_completion_check()` sets `record.status == 'PENDING_STUDENT'` and keeps `Appointment.status == 'incomplete'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test consultation`
Expected: FAIL (`AssertionError`: `PostConsultationRecord` does not exist / `Appointment.status` remains `'incomplete'`).

- [ ] **Step 3: Implement `backend/consultation/services.py` and wire hooks**

- In `backend/consultation/services.py`:
  - `ensure_consultation_record(appointment)`: `PostConsultationRecord.objects.get_or_create(appointment_id=appointment.id, defaults={'lecturer': appointment.slot.lecturer, 'student': appointment.student})`.
  - `ensure_consultation_record_for_id(appointment_id)`: Look up `Appointment.objects.select_related('slot__lecturer', 'student')` via `get_object_or_404`. If `PostConsultationRecord` exists, return `(appointment, record)`. Otherwise, if `appointment.status not in (Appointment.Status.INCOMPLETE, Appointment.Status.COMPLETED)`, raise `rest_framework.exceptions.ValidationError("Consultation record is only available after the appointment ends.")`. Else call `ensure_consultation_record(appointment)` and return `(appointment, record)`.
  - `sync_appointment_completion(record)`: When `record.status == 'COMPLETED'`, update `Appointment.objects.filter(id=record.appointment_id).exclude(status=Appointment.Status.COMPLETED).update(status=Appointment.Status.COMPLETED, completed_at=timezone.now())`.
- In `backend/consultation/models.py`: update `PostConsultationRecord.run_completion_check()` so `has_unanswered = any(not (q.student_answer or '').strip() for q in self.follow_up_questions.all())`; set `self.status = 'COMPLETED'` only when `has_lecturer and has_student and not has_unanswered` (when `has_lecturer and has_student and has_unanswered`, set `self.status = 'PENDING_STUDENT'`), and call `sync_appointment_completion(self)` after `self.save()` when `self.status == 'COMPLETED'`.
- In `backend/scheduling/services.py`: inside `update_expired_appointments()`, call `ensure_consultation_record(appointment)` after setting `appointment.status = Appointment.Status.INCOMPLETE`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test consultation scheduling`
Expected: PASS (all consultation and existing scheduling tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/consultation/services.py backend/consultation/models.py backend/scheduling/services.py backend/consultation/tests.py
git commit -m "feat(consultation): sync consultation records and appointment completion"
```

---

### Task 2: Consultation API Authorization & Workflow Guards (Backend)

**Files:**
- Modify: `backend/consultation/views.py:17-105`
- Test: `backend/consultation/tests.py`

**Interfaces:**
- Consumes from Task 1: `ensure_consultation_record`, `ensure_consultation_record_for_id` from `consultation.services`.
- Preserves existing URL routes in `backend/consultation/urls.py`:
  - `GET /api/consultation/pending/`
  - `GET /api/consultation/history/`
  - `GET /api/consultation/<appointment_id>/`
  - `POST /api/consultation/<appointment_id>/lecturer/`
  - `POST /api/consultation/<appointment_id>/student/`
  - `GET /api/consultation/<appointment_id>/feedback/`

- [ ] **Step 1: Write failing API tests covering auth, ordering, states, and optional questions**

Add `ConsultationApiTests(APITestCase)` to `backend/consultation/tests.py`:
- `test_non_participant_forbidden`: Other student or other lecturer receives `403` on `GET /api/consultation/<id>/`, `POST .../lecturer/`, `POST .../student/`, and `GET .../feedback/`.
- `test_submit_rejected_for_scheduled_or_cancelled_appointment`: Lecturer `POST .../lecturer/` on a `scheduled` or `cancelled` appointment returns `400`.
- `test_student_can_submit_before_lecturer_and_lecturer_followup_reopens_pending_student`: Student `POST .../student/` when `lecturer_submitted_at` is `None` returns `200` with `status == 'PENDING_LECTURER'` and `Appointment.status == 'incomplete'`; lecturer `POST .../lecturer/` with 1 follow-up question returns `200` with `status == 'PENDING_STUDENT'` (keeping `Appointment.status == 'incomplete'`); student re-submits with answer -> `200`, `COMPLETED`, `Appointment.status == 'completed'`.
- `test_student_first_then_lecturer_without_questions_completes`: Student `POST .../student/` returns `200` (`PENDING_LECTURER`), lecturer `POST .../lecturer/` with `follow_up_questions: []` returns `200` (`COMPLETED`) and marks `Appointment.status == 'completed'`.
- `test_lecturer_optional_questions_and_blank_answer_rejected`: Lecturer submits `follow_up_questions: []` -> `200`; lecturer submits 1 question, student submits blank answer -> `400`.
- `test_full_consultation_flow_completes_appointment`: Lecturer submits summary + 1 question (`200`, `PENDING_STUDENT`), student submits reflection + answer + feedback (`200`, `COMPLETED`), `Appointment.status` becomes `'completed'`, and `GET .../feedback/` returns `submitted: True` for lecturer (`403` for student).
- `test_pending_lecturer_consultations_includes_incomplete_appointments`: An `incomplete` appointment without a pre-created record appears in `GET /api/consultation/pending/` for its lecturer.

- [ ] **Step 2: Run tests to verify they fail**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test consultation`
Expected: FAIL (`404` or `200` instead of `403`/`400`).

- [ ] **Step 3: Add role/ownership checks and workflow guards in `backend/consultation/views.py`**

- In `pending_lecturer_consultations(request)`: if `request.user.role != 'lecturer'`, return `403`; ensure `PostConsultationRecord` exists for any `Appointment` where `slot__lecturer=request.user` and `status=Appointment.Status.INCOMPLETE`, then return unsubmitted records (`lecturer_submitted_at__isnull=True`).
- In `get_consultation_detail(request, appointment_id)`: call `ensure_consultation_record_for_id(appointment_id)`; allow only `record.student_id == request.user.id`, `record.lecturer_id == request.user.id`, or `request.user.role == 'admin'` (else `403`).
- In `submit_lecturer_summary(request, appointment_id)`: call `ensure_consultation_record_for_id(appointment_id)`; require `request.user.role == 'lecturer'` and `appointment.slot.lecturer_id == request.user.id` (else `403`); require `appointment.status in ('incomplete', 'completed')` (else `400`).
- In `submit_student_reflection(request, appointment_id)`: call `ensure_consultation_record_for_id(appointment_id)`; require `request.user.role == 'student'` and `appointment.student_id == request.user.id` (else `403`); require `appointment.status in ('incomplete', 'completed')` (else `400`). Allow submission whether `record.lecturer_submitted_at` is set or `None` (validating answers for any existing `follow_up_questions`).
- In `get_feedback_for_sentiment(request, appointment_id)`: call `ensure_consultation_record_for_id(appointment_id)`; require `record.lecturer_id == request.user.id` or `request.user.role == 'admin'` (else `403`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `.\backend\venv\Scripts\python.exe .\backend\manage.py test consultation`
Expected: PASS (all tests in `consultation` pass).

- [ ] **Step 5: Commit**

```bash
git add backend/consultation/views.py backend/consultation/tests.py
git commit -m "feat(consultation): enforce participant permissions and submission order"
```

---

### Task 3: Lecturer Summary Form, Table Action & Lecturer History (Frontend)

**Files:**
- Modify: `frontend/src/consultation/LecturerSummaryForm.jsx`
- Modify: `frontend/src/consultation/ConsultationHistory.jsx:83-89`
- Modify: `frontend/src/components/scheduling/AppointmentTable.jsx`
- Modify: `frontend/src/pages/scheduling/ManageAppointments.jsx`
- Modify: `frontend/src/pages/scheduling/LecturerScheduling.jsx`

**Interfaces:**
- `LecturerSummaryForm({ appointments = [], initialAppointmentId = null, onSubmitted, onCancel })`
- `AppointmentTable({ appointments = [], role = 'student', onView, onCancel, onConsultationAction })`
- `ManageAppointments({ ..., onOpenSummary })`

- [ ] **Step 1: Update `LecturerSummaryForm.jsx` to support appointment selection and `mm-*` styling**

- Filter `appointments` to `status === 'incomplete'` (plus `initialAppointmentId` if provided and `completed`).
- Maintain `selectedAppointmentId` initialized from `initialAppointmentId || eligibleAppointments[0]?.id || ''`.
- Never fetch `/api/consultation/undefined/`; only fetch `/api/consultation/${selectedAppointmentId}/` when `selectedAppointmentId` is truthy, pre-filling `summary` and `questions` if a record already has `lecturer_summary`.
- If `eligibleAppointments.length === 0`, render an `mm-card mm-empty-state` explaining there are no ended consultations awaiting a summary, with a button/link back to `#lecturer-appointments`.
- Replace hardcoded `'Amir Hassan · Project progress'` with a `<select className="mm-input">` (when multiple eligible appointments exist) or read-only summary displaying `${apt.student_name} · ${apt.purpose}`.
- Use `mm-card`, `mm-form`, `mm-field`, `mm-input`, `mm-button`, `mm-button-secondary`, `mm-error-message` classes matching `ManageAppointments.jsx`.

- [ ] **Step 2: Wire direct "Submit summary" actions and Lecturer Consultation History**

- In `frontend/src/components/scheduling/AppointmentTable.jsx`: add optional `onConsultationAction` prop; when `appointment.status === 'incomplete'` and `onConsultationAction` is provided, render `<button type="button" className="mm-text-button" onClick={() => onConsultationAction(appointment)}>{role === 'lecturer' ? 'Submit summary' : 'Submit reflection'}</button>`.
- In `frontend/src/pages/scheduling/ManageAppointments.jsx`: accept `onOpenSummary`, pass `onConsultationAction={onOpenSummary}` to `AppointmentTable`, and include a `"Submit summary"` button inside the `incomplete` detail modal footer when `onOpenSummary` is provided.
- In `frontend/src/consultation/ConsultationHistory.jsx`: update `handleActionClick` so `if (rec.status === 'PENDING_STUDENT' && onSelectRecord)` navigates, and otherwise `setSelectedRecord(rec)` opens the detail dialog (so lecturers viewing `PENDING_STUDENT` records see the modal instead of a no-op).
- In `frontend/src/pages/scheduling/LecturerScheduling.jsx`:
  - Add `{ label: 'Consultation history', href: '#lecturer-history' }` to `navigation` and handle `'#lecturer-history'` in `getCurrentPage()`.
  - Render `<ConsultationHistory appointments={appointments} />` inside `<SchedulingLayout>` when `page === 'history'`.
  - Pass `onOpenSummary={(apt) => { setSelectedBookingId(apt.id); window.location.hash = '#lecturer-summary'; setPage('summary'); }}` to `<ManageAppointments>`.
  - On `LecturerSummaryForm` `onSubmitted`, clear `selectedBookingId`, refresh data, and navigate to `#lecturer-appointments`.

- [ ] **Step 3: Verify frontend lint and build**

Run: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
Expected: Both exit `0` with no errors.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/consultation/LecturerSummaryForm.jsx frontend/src/components/scheduling/AppointmentTable.jsx frontend/src/pages/scheduling/ManageAppointments.jsx frontend/src/pages/scheduling/LecturerScheduling.jsx
git commit -m "feat(frontend): wire lecturer summary form, table action, and history"
```

---

### Task 4: Student Reflection Form & Table Action (Frontend)

**Files:**
- Modify: `frontend/src/consultation/StudentReflectionForm.jsx`
- Modify: `frontend/src/pages/scheduling/MyAppointments.jsx`
- Modify: `frontend/src/pages/scheduling/StudentScheduling.jsx`

**Interfaces:**
- `StudentReflectionForm({ appointments = [], initialAppointmentId = null, onSubmitted, onCancel })`
- `MyAppointments({ ..., onOpenReflection })`

- [ ] **Step 1: Update `StudentReflectionForm.jsx` to support appointment selection, student-first submission, pre-fill, `onCancel`, and `mm-*` styling**

- Filter `appointments` to `status === 'incomplete'` (plus `initialAppointmentId` if provided).
- Initialize `selectedAppointmentId` from `initialAppointmentId || eligibleAppointments[0]?.id || ''`.
- Only fetch `/api/consultation/${selectedAppointmentId}/` when `selectedAppointmentId` is truthy, and pre-fill `reflection` (`data.student_reflection`), `feedback` (`data.student_feedback`), and `answers` from the fetched record so a student returning to answer newly added follow-up questions keeps their earlier reflection and feedback.
- If `eligibleAppointments.length === 0`, render an `mm-card mm-empty-state` explaining there are no consultations awaiting reflection, with a link back to `#appointments`.
- Remove the hardcoded fallback string `'Review project milestones before the next meeting.'`. If `!record?.lecturer_submitted_at`, show an `mm-info-message` ("Your advisor has not submitted their consultation summary yet. You can still submit your reflection and feedback now.") and keep submission enabled.
- Render an `onCancel` secondary button (`mm-button mm-button-secondary`) when `onCancel` is provided, and style the form with `mm-card`, `mm-form`, `mm-field`, `mm-input`, `mm-button`, `mm-error-message`.

- [ ] **Step 2: Wire "Submit reflection" action from `MyAppointments.jsx` and `StudentScheduling.jsx`**

- In `frontend/src/pages/scheduling/MyAppointments.jsx`: accept `onOpenReflection`, pass `onConsultationAction={onOpenReflection}` to `AppointmentTable`, and include a `"Submit reflection"` button inside the `incomplete` detail modal footer when `onOpenReflection` is provided.
- In `frontend/src/pages/scheduling/StudentScheduling.jsx`: pass `onOpenReflection={(apt) => { setSelectedConsultationId(apt.id); window.location.hash = '#student-reflection'; setPage('reflection'); }}` to `<MyAppointments>`, and clear `selectedConsultationId` in `StudentReflectionForm`'s `onSubmitted` / `onCancel`.

- [ ] **Step 3: Run full verification (backend tests + frontend lint & build)**

Run:
- `.\backend\venv\Scripts\python.exe .\backend\manage.py test`
- `npm --prefix frontend run lint`
- `npm --prefix frontend run build`
Expected: All backend tests pass; frontend lint and production build exit `0`.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/consultation/StudentReflectionForm.jsx frontend/src/pages/scheduling/MyAppointments.jsx frontend/src/pages/scheduling/StudentScheduling.jsx
git commit -m "feat(frontend): wire student reflection form and appointment actions"
```
