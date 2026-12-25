import { useEffect, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { Panel } from './shared';
import { Progress } from './Dashboard';
import './academic.css';

function gradeTone(grade) {
  const g = (grade || '').toUpperCase();
  if (g === 'A' || g === 'A-') return 'grade-high';
  if (g === 'B+' || g === 'B' || g === 'B-') return 'grade-good';
  if (g === 'C+' || g === 'C' || g === 'C-') return 'grade-mid';
  return 'grade-low';
}

function getLatestGradedSemester(grades) {
  if (!grades || grades.length === 0) return null;
  const semesters = [...new Set(grades.map((g) => g.semester).filter(Boolean))];
  if (semesters.length === 0) return null;
  semesters.sort((a, b) => {
    const numA = parseInt((a.match(/\d+/) || ['0'])[0], 10);
    const numB = parseInt((b.match(/\d+/) || ['0'])[0], 10);
    return numA - numB || a.localeCompare(b);
  });
  return semesters[semesters.length - 1];
}

export default function AcademicProfile({ person, self = false, semester, count }) {
  const [fetchState, setFetchState] = useState({ key: null, record: null, error: false });
  const [attempt, retry] = useState(0);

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

  const grades = record?.grades || [];
  const latestGradedSemester = getLatestGradedSemester(grades);
  const isFirstSemester = Boolean(
    record &&
      Number(record.year_of_study) === 1 &&
      /^semester\s*1\b/i.test((record.current_semester || '').trim()) &&
      record.gpa == null &&
      record.cgpa == null &&
      grades.length === 0,
  );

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
          title={
            self
              ? latestGradedSemester
                ? `My course grades · ${latestGradedSemester}`
                : 'My course grades'
              : latestGradedSemester
                ? `Course grades · ${latestGradedSemester}`
                : 'Course grades'
          }
        >
          {grades.length > 0 ? (
            <div className="academic-table-wrap">
              <table className="academic-grades-table">
                <thead>
                  <tr>
                    <th scope="col">Course</th>
                    <th scope="col">Semester</th>
                    <th scope="col">Credits</th>
                    <th scope="col">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.map((item) => (
                    <tr key={item.id || `${item.course_code}-${item.semester}`}>
                      <td>
                        <div className="academic-course-cell">
                          <strong>{item.course_code}</strong>
                          <span>{item.course_name}</span>
                        </div>
                      </td>
                      <td>{item.semester}</td>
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
