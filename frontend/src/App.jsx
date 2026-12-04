import './styles/scheduling.css';

import StudentScheduling from './pages/scheduling/StudentScheduling';
import LecturerScheduling from './pages/scheduling/LecturerScheduling';

export default function App() {
  const params = new URLSearchParams(
    window.location.search
  );

  const role = params.get('role');

  if (role === 'lecturer') {
    return <LecturerScheduling />;
  }

  return <StudentScheduling />;
}