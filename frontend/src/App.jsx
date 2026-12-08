import { useState } from 'react';
import LecturerSummaryForm from './consultation/LecturerSummaryForm';
import StudentReflectionForm from './consultation/StudentReflectionForm';
import ConsultationHistory from './consultation/ConsultationHistory';

export default function App() {
  const [activeTab, setActiveTab] = useState('history');
  const [appointmentId, setAppointmentId] = useState(1);

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto mb-6 flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-xl shadow">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'history'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lecturer')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'lecturer'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Lecturer Form
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('student')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'student'
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            Student Form
          </button>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="appointmentIdInput" className="text-gray-600 font-medium">
            Appointment ID:
          </label>
          <input
            id="appointmentIdInput"
            type="number"
            min={1}
            value={appointmentId}
            onChange={(e) => setAppointmentId(Number(e.target.value))}
            className="w-20 border border-gray-300 rounded-lg px-2 py-1"
          />
        </div>
      </div>

      {activeTab === 'history' && (
        <ConsultationHistory
          onSelectRecord={(id) => {
            setAppointmentId(id);
            setActiveTab('student');
          }}
        />
      )}
      {activeTab === 'lecturer' && (
        <LecturerSummaryForm
          appointmentId={appointmentId}
          onSubmitted={() => setActiveTab('history')}
        />
      )}
      {activeTab === 'student' && (
        <StudentReflectionForm
          appointmentId={appointmentId}
          onSubmitted={() => setActiveTab('history')}
        />
      )}
    </div>
  );
}