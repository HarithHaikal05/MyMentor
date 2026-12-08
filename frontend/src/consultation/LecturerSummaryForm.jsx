import { useState } from 'react';
import { postConsultationJson } from './api';

export default function LecturerSummaryForm({ appointmentId, studentLabel = 'Amir Hassan · Project progress', onSubmitted }) {
  const [summary, setSummary] = useState('');
  const [questions, setQuestions] = useState(['']);
  const [error, setError] = useState('');

  const handleQuestionChange = (index, value) => {
    const updated = [...questions];
    updated[index] = value;
    setQuestions(updated);
  };

  const addQuestion = () => setQuestions([...questions, '']);
  const removeQuestion = (index) => setQuestions(questions.filter((_, i) => i !== index));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!summary.trim()) {
      setError('Discussion and agreed actions summary is required.');
      return;
    }

    const filteredQuestions = questions.filter((q) => q.trim() !== '');
    const res = await postConsultationJson(`/api/consultation/${appointmentId}/lecturer/`, {
      lecturer_summary: summary,
      follow_up_questions: filteredQuestions,
    });

    if (res.ok) {
      setError('');
      onSubmitted?.(await res.json());
    } else {
      const data = await res.json();
      setError(data.detail || 'Failed to submit consultation summary.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <p className="text-xs font-medium text-purple-900/70">Lecturer portal / Appointments</p>
        <h1 className="text-2xl font-bold text-[#240B44] mt-1">Submit consultation summary</h1>
        <p className="text-sm text-gray-500 mt-1">
          Record the discussion and share follow-up questions with your mentee.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5 shadow-xs">
        <h2 className="text-lg font-bold text-[#240B44]">Consultation summary</h2>
        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded-lg">{error}</p>}

        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1.5">Student</label>
          <div className="w-full border border-gray-200 bg-gray-50/60 rounded-lg px-3.5 py-2.5 text-sm text-gray-600">
            {studentLabel}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-900 mb-1.5">
            Discussion and agreed actions <span className="text-red-500">*</span>
          </label>
          <textarea
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Write a summary of the consultation..."
            className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-700"
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="block text-sm font-semibold text-gray-900">Follow-up question</label>
            <button
              type="button"
              onClick={addQuestion}
              className="text-xs font-semibold text-[#4A1D7A] hover:underline"
            >
              + Add another question
            </button>
          </div>
          {questions.map((q, idx) => (
            <div key={idx} className="flex gap-2">
              <textarea
                rows={2}
                value={q}
                onChange={(e) => handleQuestionChange(idx, e.target.value)}
                placeholder="Add a question for the student..."
                className="flex-1 border border-gray-300 rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-purple-700"
              />
              {questions.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeQuestion(idx)}
                  className="px-3 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="pt-1">
          <button
            type="submit"
            className="px-5 py-2.5 bg-[#4A1D7A] hover:bg-[#38145E] text-white text-sm font-semibold rounded-lg transition"
          >
            Submit summary
          </button>
        </div>
      </form>
    </div>
  );
}