import { useEffect, useState } from 'react';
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

export default function AcademicProfile({ person, self = false, semester, count }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);

  const endpoint = self ? '/profile/' : '/advisees/' + person.id + '/';
  const sessionCount = self ? count : person?.count;

  useEffect(() => {
    let active = true;
    setRecord(null);
    setError(false);
    apiRequest(endpoint, { base: '/api/accounts' })
      .then((data) => {
        if (active) setRecord(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [endpoint, attempt]);

  const grades = record?.grades || [];

  return (
    <div className="academic-stack">
      <div className={self ? 'academic-row academic-row-single' : 'academic-row'}>
        <Panel title={self ? 'My academic profile' : 'Academic details'}>
          {record ? (
            <>
              <dl className="academic-fields">
                <div className="academic-field-wide">
                  <dt>Programme</dt>
                  <dd>{record.programme || <span>Not recorded</span>}</dd>
                </div>
                <div>
                  <dt>Matric number</dt>
                  <dd>{record.matric_number || <span>Not recorded</span>}</dd>
                </div>
                <div>
                  <dt>Year of study</dt>
                  <dd>
                    {record.year_of_study ? (
                      'Year ' + record.year_of_study
                    ) : (
                      <span>Not recorded</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Current semester</dt>
                  <dd>{record.current_semester || <span>Not recorded</span>}</dd>
                </div>
                <div className="academic-metric">
                  <dt>Current GPA</dt>
                  <dd>
                    {record.gpa != null ? (
                      <>
                        {record.gpa} <small>/ 4.00</small>
                      </>
                    ) : (
                      <span>Not recorded</span>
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
                    ) : (
                      <span>Not recorded</span>
                    )}
                  </dd>
                </div>
              </dl>
              {self && (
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
                onClick={() => {
                  setError(false);
                  retry(attempt + 1);
                }}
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
        <Panel title={self ? 'My course grades' : 'Course grades'}>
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
          ) : (
            <p className="academic-empty">No course grades recorded yet.</p>
          )}
        </Panel>
      )}
    </div>
  );
}
