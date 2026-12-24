import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { Panel } from './shared';
import { Progress } from './Dashboard';
import './academic.css';

export default function AcademicProfile({ person, semester }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest('/advisees/' + person.id + '/', { base: '/api/accounts' })
      .then((data) => {
        if (active) setRecord(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [person.id, attempt]);

  return (
    <div className="academic-row">
      <Panel title="Academic details">
        {record ? (
          <dl className="academic-fields">
            {[
              ['Matric number', record.matric_number],
              ['Programme', record.programme],
              ['Year of study', record.year_of_study && 'Year ' + record.year_of_study],
              ['Current semester', record.current_semester],
              ['CGPA', record.cgpa != null && record.cgpa + ' / 4.00'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || <span>Not recorded</span>}</dd>
              </div>
            ))}
          </dl>
        ) : error ? (
          <p role="alert">
            Academic details unavailable.{' '}
            <button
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
      <Panel title="Consultation attendance">
        <p>{semester?.semester_name || 'All semesters'} · With you</p>
        {semester?.min_sessions > 0 ? (
          <Progress count={person.count} semester={semester} />
        ) : (
          <h2>
            {person.count} verified {person.count === 1 ? 'session' : 'sessions'}
          </h2>
        )}
      </Panel>
    </div>
  );
}
