import { useEffect, useState } from 'react';

const STATUS_CONFIG = {
  COMPLETED: {
    label: 'Completed',
    style: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
  PENDING_STUDENT: {
    label: 'Reflection due',
    style: 'bg-amber-50 text-amber-700 border border-amber-200',
  },
  PENDING_LECTURER: {
    label: 'Summary due',
    style: 'bg-amber-50 text-amber-700 border border-amber-200',
  },
  PENDING_BOTH: {
    label: 'Scheduled',
    style: 'bg-purple-50 text-purple-700 border border-purple-200',
  },
};

export default function ConsultationHistory({ onSelectRecord }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [semesterFilter, setSemesterFilter] = useState('Semester 1 · 2026/2027');

  useEffect(() => {
    fetch('/api/consultation/history/', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        setRecords(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleActionClick = (rec) => {
    if (rec.status === 'PENDING_STUDENT') {
      onSelectRecord?.(rec.appointment_id);
    } else {
      setSelectedRecord(rec);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Page Header matching Figma Screen 6 */}
      <div>
        <p className="text-xs font-medium text-purple-900/70">Student portal / History</p>
        <h1 className="text-2xl font-bold text-[#240B44] mt-1">Consultation history</h1>
        <p className="text-sm text-gray-500 mt-1">
          Review completed sessions and revisit your advisor&apos;s feedback.
        </p>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#240B44]">Completed consultations</h2>
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-purple-700"
          >
            <option value="Semester 1 · 2026/2027">Semester 1 · 2026/2027</option>
            <option value="Semester 2 · 2025/2026">Semester 2 · 2025/2026</option>
          </select>
        </div>

        {loading ? (
          <p className="p-6 text-sm text-gray-500">Loading consultation records...</p>
        ) : records.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">No consultation records found yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-xs font-semibold text-gray-500">
                  <th className="py-3.5 px-6">Consultation</th>
                  <th className="py-3.5 px-6">Date</th>
                  <th className="py-3.5 px-6">Status</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {records.map((rec) => {
                  const badge = STATUS_CONFIG[rec.status] || STATUS_CONFIG.PENDING_BOTH;
                  const formattedDate = rec.updated_at
                    ? new Date(rec.updated_at).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '—';

                  return (
                    <tr key={rec.id} className="hover:bg-gray-50/70 transition">
                      <td className="py-4 px-6 font-semibold text-gray-900">
                        Consultation #{rec.appointment_id}
                      </td>
                      <td className="py-4 px-6 text-gray-600">{formattedDate}</td>
                      <td className="py-4 px-6">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${badge.style}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => handleActionClick(rec)}
                          className="text-sm font-semibold text-[#4A1D7A] hover:underline"
                        >
                          {rec.status === 'PENDING_STUDENT'
                            ? 'Submit reflection'
                            : rec.status === 'COMPLETED'
                              ? 'View summary'
                              : 'View details'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Detail Modal when clicking "View summary" / "View details" */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-xl max-w-2xl w-full p-6 space-y-5 shadow-lg max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <p className="text-xs font-medium text-purple-900/70">Consultation Record</p>
                <h3 className="text-lg font-bold text-[#240B44]">
                  Consultation #{selectedRecord.appointment_id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="text-sm font-medium text-gray-500 hover:text-gray-800 px-2.5 py-1 rounded-lg hover:bg-gray-100"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div>
                <p className="font-semibold text-gray-900 mb-1">Lecturer&apos;s summary</p>
                <div className="border border-gray-200 bg-gray-50/70 rounded-lg p-3 text-gray-700 whitespace-pre-line">
                  {selectedRecord.lecturer_summary || 'No summary recorded yet.'}
                </div>
              </div>

              {selectedRecord.follow_up_questions?.length > 0 && (
                <div>
                  <p className="font-semibold text-gray-900 mb-1.5">Follow-up questions &amp; answers</p>
                  <div className="space-y-2.5">
                    {selectedRecord.follow_up_questions.map((q) => (
                      <div
                        key={q.id}
                        className="border border-gray-200 rounded-lg p-3 bg-purple-50/30 space-y-1"
                      >
                        <p className="font-medium text-[#240B44]">Q: {q.question_text}</p>
                        <p className="text-gray-700">
                          A: {q.student_answer || <span className="italic text-gray-400">Pending answer</span>}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="font-semibold text-gray-900 mb-1">Student reflection</p>
                <div className="border border-gray-200 bg-gray-50/70 rounded-lg p-3 text-gray-700 whitespace-pre-line">
                  {selectedRecord.student_reflection || 'No reflection submitted yet.'}
                </div>
              </div>

              <div>
                <p className="font-semibold text-gray-900 mb-1">Consultation evaluation feedback</p>
                <div className="border border-gray-200 bg-gray-50/70 rounded-lg p-3 text-gray-700 whitespace-pre-line">
                  {selectedRecord.student_feedback || 'No feedback submitted yet.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}