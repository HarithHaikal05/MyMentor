import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, GraduationCap } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Panel } from './shared';
import { Progress } from './Dashboard';
import './academic.css';

const USM_GRADE_POINTS = {
  A: 4.0,
  'A-': 3.67,
  'B+': 3.33,
  B: 3.0,
  'B-': 2.67,
  'C+': 2.33,
  C: 2.0,
  'C-': 1.67,
  'D+': 1.33,
  D: 1.0,
  'D-': 0.67,
  F: 0.0,
};

function gradeTone(grade) {
  const g = (grade || '').toUpperCase();
  if (g === 'A' || g === 'A-') return 'grade-high';
  if (g === 'B+' || g === 'B' || g === 'B-') return 'grade-good';
  if (g === 'C+' || g === 'C' || g === 'C-') return 'grade-mid';
  return 'grade-low';
}

function semesterSortKey(label) {
  const match = (label || '').match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

function computeSemesterGpa(entries) {
  let credits = 0;
  let points = 0;
  for (const item of entries) {
    const gp = USM_GRADE_POINTS[(item.grade || '').toUpperCase()];
    const cr = Number(item.credit_hours) || 0;
    if (gp !== undefined && cr > 0) {
      credits += cr;
      points += gp * cr;
    }
  }
  return credits > 0 ? (points / credits).toFixed(2) : null;
}

export default function AcademicProfile({ person, self = false, semester, count }) {
  const [fetchState, setFetchState] = useState({ key: null, record: null, error: false });
  const [attempt, retry] = useState(0);
  const [semesterNav, setSemesterNav] = useState({ key: null, index: null, direction: 'none' });

  const endpoint = self ? '/profile/' : '/advisees/' + person.id + '/';
  const requestKey = `${endpoint}#${attempt}`;
  const sessionCount = self ? count : person?.count;

  useEffect(() => {
    let active = true;
    apiRequest(endpoint, { base: '/api/accounts' })
      .then((data) => {
        if (active) setFetchState({ key: requestKey, record: data, error: false });
      })
      .catch(() => {
        if (active) setFetchState({ key: requestKey, record: null, error: true });
      });
    return () => {
      active = false;
    };
  }, [endpoint, requestKey]);

  const record = fetchState.key === requestKey ? fetchState.record : null;
  const error = fetchState.key === requestKey ? fetchState.error : false;

  const semesterGroups = useMemo(() => {
    const gradesList = record?.grades || [];
    if (gradesList.length === 0) return [];
    const grouped = new Map();
    for (const item of gradesList) {
      const sem = item.semester || 'Other';
      if (!grouped.has(sem)) grouped.set(sem, []);
      grouped.get(sem).push(item);
    }
    return [...grouped.entries()]
      .sort(([a], [b]) => semesterSortKey(a) - semesterSortKey(b) || a.localeCompare(b))
      .map(([semName, items]) => ({
        semester: semName,
        items,
        gpa: computeSemesterGpa(items),
        totalCredits: items.reduce((sum, g) => sum + (Number(g.credit_hours) || 0), 0),
      }));
  }, [record]);

  const latestGradedSemester =
    semesterGroups.length > 0 ? semesterGroups[semesterGroups.length - 1].semester : null;

  const rawIndex =
    semesterNav.key === requestKey && semesterNav.index !== null
      ? semesterNav.index
      : semesterGroups.length - 1;
  const activeIndex = Math.max(0, Math.min(semesterGroups.length - 1, rawIndex));
  const activeGroup = semesterGroups[activeIndex] || null;
  const slideDirection = semesterNav.key === requestKey ? semesterNav.direction : 'none';

  const grades = record?.grades || [];
  const isFirstSemester = Boolean(
    record &&
      Number(record.year_of_study) === 1 &&
      /^semester\s*1\b/i.test((record.current_semester || '').trim()) &&
      record.gpa == null &&
      record.cgpa == null &&
      grades.length === 0,
  );

  function goToSemester(nextIndex, direction) {
    if (nextIndex < 0 || nextIndex >= semesterGroups.length) return;
    setSemesterNav({ key: requestKey, index: nextIndex, direction });
  }

  return (
    <div className="academic-stack">
      <div className={self ? 'academic-row academic-row-single' : 'academic-row'}>
        <Panel title={self ? 'My academic profile' : 'Academic details'}>
          {record ? (
            <>
              <dl className="academic-fields">
                <div className="academic-field-wide">
                  <dt>Programme</dt>
                  <dd>{record.programme || <span>Not provided</span>}</dd>
                </div>
                <div>
                  <dt>Matric number</dt>
                  <dd>{record.matric_number || <span>Not provided</span>}</dd>
                </div>
                <div>
                  <dt>Year of study</dt>
                  <dd>
                    {record.year_of_study ? (
                      'Year ' + record.year_of_study
                    ) : (
                      <span>Not provided</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Current semester</dt>
                  <dd>{record.current_semester || <span>Not provided</span>}</dd>
                </div>
                {record.intake_batch && (
                  <div>
                    <dt>Intake batch</dt>
                    <dd>Batch {record.intake_batch}</dd>
                  </div>
                )}
                <div className="academic-metric">
                  <dt>
                    {latestGradedSemester
                      ? `Latest GPA (${latestGradedSemester})`
                      : 'Latest GPA'}
                  </dt>
                  <dd>
                    {record.gpa != null ? (
                      <>
                        {record.gpa} <small>/ 4.00</small>
                      </>
                    ) : isFirstSemester ? (
                      <div className="academic-pending-metric">
                        <span className="academic-status-pill">In progress</span>
                        <span className="academic-metric-sub">
                          Available after Semester 1 results
                        </span>
                      </div>
                    ) : (
                      <span>Pending release</span>
                    )}
                  </dd>
                </div>
                <div className="academic-metric">
                  <dt>Cumulative CGPA</dt>
                  <dd>
                    {record.cgpa != null ? (
                      <>
                        {record.cgpa} <small>/ 4.00</small>
                      </>
                    ) : isFirstSemester ? (
                      <div className="academic-pending-metric">
                        <span className="academic-status-pill">In progress</span>
                        <span className="academic-metric-sub">
                          Available after Semester 1 results
                        </span>
                      </div>
                    ) : (
                      <span>Pending release</span>
                    )}
                  </dd>
                </div>
              </dl>
              {self && !isFirstSemester && (
                <p className="academic-readonly-note">
                  Official GPA, CGPA, and course grades are maintained by your programme
                  administrator.
                </p>
              )}
            </>
          ) : error ? (
            <p role="alert">
              Academic details unavailable.{' '}
              <button
                type="button"
                className="action"
                onClick={() => retry((n) => n + 1)}
              >
                Retry
              </button>
            </p>
          ) : (
            <p role="status">Loading academic details…</p>
          )}
        </Panel>

        {!self && (
          <Panel title="Consultation attendance">
            <p>{semester?.semester_name || 'All semesters'} · With you</p>
            {semester?.min_sessions > 0 ? (
              <Progress count={sessionCount} semester={semester} />
            ) : (
              <h2>
                {sessionCount} verified {sessionCount === 1 ? 'session' : 'sessions'}
              </h2>
            )}
          </Panel>
        )}
      </div>

      {record && (
        <Panel
          title={self ? 'My course grades' : 'Course grades'}
          action={
            activeGroup && (
              <div className="academic-sem-switcher" aria-label="Switch graded semester">
                <button
                  type="button"
                  className="academic-sem-arrow"
                  onClick={() => goToSemester(activeIndex - 1, 'prev')}
                  disabled={activeIndex <= 0}
                  aria-label="Previous semester"
                  title="Previous semester"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="academic-sem-pill">
                  <strong>{activeGroup.semester}</strong>
                  {activeGroup.gpa && (
                    <span className="academic-sem-gpa">GPA {activeGroup.gpa}</span>
                  )}
                  {semesterGroups.length > 1 && (
                    <span className="academic-sem-count">
                      {activeIndex + 1}/{semesterGroups.length}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="academic-sem-arrow"
                  onClick={() => goToSemester(activeIndex + 1, 'next')}
                  disabled={activeIndex >= semesterGroups.length - 1}
                  aria-label="Next semester"
                  title="Next semester"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )
          }
        >
          {activeGroup ? (
            <div
              key={activeGroup.semester}
              className={
                'academic-table-wrap academic-sem-stage' +
                (slideDirection === 'next'
                  ? ' slide-next'
                  : slideDirection === 'prev'
                    ? ' slide-prev'
                    : '')
              }
            >
              <table className="academic-grades-table">
                <thead>
                  <tr>
                    <th scope="col">Course</th>
                    <th scope="col">Credits</th>
                    <th scope="col">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {activeGroup.items.map((item) => (
                    <tr key={item.id || `${item.course_code}-${item.semester}`}>
                      <td>
                        <div className="academic-course-cell">
                          <strong>{item.course_code}</strong>
                          <span>{item.course_name}</span>
                        </div>
                      </td>
                      <td className="academic-num">{item.credit_hours}</td>
                      <td>
                        <span className={'academic-grade-badge ' + gradeTone(item.grade)}>
                          {item.grade}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="academic-sem-footer">
                <span>
                  {activeGroup.items.length} courses · {activeGroup.totalCredits} credit hours
                </span>
                {activeGroup.gpa && (
                  <strong>
                    {activeGroup.semester} GPA: {activeGroup.gpa} / 4.00
                  </strong>
                )}
              </div>
            </div>
          ) : isFirstSemester ? (
            <div className="academic-first-sem-banner">
              <span className="academic-first-sem-icon" aria-hidden="true">
                <GraduationCap size={22} />
              </span>
              <div className="academic-first-sem-copy">
                <h4>
                  {self ? 'First semester in progress' : 'First-semester student'}
                </h4>
                <p>
                  {self
                    ? 'Your official GPA, CGPA, and course grades will appear here once Semester 1 examinations are finalized by the university.'
                    : 'This student is currently in Year 1, Semester 1 and has no official examination results yet. Grades, GPA, and CGPA will appear once Semester 1 results are released.'}
                </p>
              </div>
            </div>
          ) : (
            <p className="academic-empty">
              Official course grades have not been published yet.
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}
