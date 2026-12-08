import { useEffect, useState } from 'react';
import { postConsultationJson } from './api';

export default function StudentReflectionForm({ appointmentId, onSubmitted }) {
  const [record, setRecord] = useState(null);
  const [reflection, setReflection] = useState('');
  const [feedback, setFeedback] = useState('');
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/consultation/${appointmentId}/`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setRecord(data);
        const initialAnswers = {};
        (data.follow_up_questions || []).forEach((q) => {
          initialAnswers[q.id] = q.student_answer || '';
        });
        setAnswers(initialAnswers);
      });
  }, [appointmentId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reflection.trim() || !feedback.trim()) {
      setError('Please complete both your reflection takeaway and evaluation feedback.');
      return;
    }

    const formattedAnswers = Object.entries(answers).map(([question_id, student_answer]) => ({
      question_id: Number(question_id),
      student_answer,
    }));

    const res = await postConsultationJson(`/api/consultation/${appointmentId}/student/`, {
      student_reflection: reflection,
      student_feedback: feedback,
      answers: formattedAnswers,
    });

    if (res.ok) {
      setError('');
      onSubmitted?.(await res.json());
    } else {
      const errData = await res.json();
      setError(errData.error || 'Please answer all follow-up questions before submitting.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <p className="text-xs font-medium text-purple-900/70">Student portal / Appointments</p>
        <h1 className="text-2xl font-bold text-[#240B44] mt-1">Submit reflection</h1>
        <p className="text-sm text-gray-500 mt-1">
          Record what you learned and the next steps you agreed on.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5 shadow-xs">
        <h2 className="text-lg font-bold text-[#240B44]">Your reflection</h2>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg">{error}</p>}

        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1.5">Lecturer's summary</label>
          <div className="w-full border border-gray-200 bg-gray-50/60 rounded-lg px-3.5 py-2.5 text-sm text-gray-600 whitespace-pre-line">
            {record?.lecturer_summary || 'Review project milestones before the next meeting.'}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1.5">
            What did you take away from the consultation? <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={4}
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            placeholder="Write your reflection..."
            className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-700"
          />
        </div>

        {record?.follow_up_questions?.length > 0 && (
          <div className="space-y-4">
            {record.follow_up_questions.map((q) => (
              <div key={q.id}>
                <label className="block text-sm font-semibold text-gray-900 mb-1.5">
                  {q.question_text} <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  placeholder="Describe your next steps..."
                  className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-700"
                />
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1.5">
            Consultation evaluation feedback <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Share your feedback on how helpful this consultation was..."
            className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-700"
          />
        </div>

        <div className="pt-1">
          <button
            type="submit"
            className="px-5 py-2.5 bg-[#4A1D7A] hover:bg-[#38145E] text-white text-sm font-semibold rounded-lg transition"
          >
            Submit reflection
          </button>
        </div>
      </form>
    </div>
  );
}