function dateFromToday(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export const demoStudent = {
  id: 1,
  name: 'Aina Rahman',
  role: 'student',
};

export const demoAdvisor = {
  id: 2,
  name: 'Dr. Nadia',
  school: 'School of Computer Sciences',
};

export const demoSlots = [
  {
    id: 1,
    date: dateFromToday(2),
    start_time: '09:00:00',
    end_time: '09:30:00',
    is_active: true,
  },
  {
    id: 2,
    date: dateFromToday(2),
    start_time: '10:00:00',
    end_time: '10:30:00',
    is_active: true,
  },
  {
    id: 3,
    date: dateFromToday(4),
    start_time: '14:00:00',
    end_time: '14:30:00',
    is_active: true,
  },
  {
    id: 4,
    date: dateFromToday(6),
    start_time: '11:00:00',
    end_time: '11:30:00',
    is_active: true,
  },
  {
    id: 5,
    date: dateFromToday(8),
    start_time: '10:00:00',
    end_time: '10:30:00',
    is_active: true,
  },
];

export const demoAppointments = [
  {
    id: 1,
    student_name: demoStudent.name,
    lecturer_name: demoAdvisor.name,
    purpose: 'Academic planning',
    meeting_format: 'online',
    status: 'scheduled',
    cancellation_reason: '',
    slot: 5,
    slot_details: demoSlots[4],
  },
  {
    id: 2,
    student_name: demoStudent.name,
    lecturer_name: demoAdvisor.name,
    purpose: 'Project progress',
    meeting_format: 'in_person',
    status: 'incomplete',
    cancellation_reason: '',
    slot: 101,
    slot_details: {
      id: 101,
      date: dateFromToday(-7),
      start_time: '10:00:00',
      end_time: '10:30:00',
    },
  },
  {
    id: 3,
    student_name: demoStudent.name,
    lecturer_name: demoAdvisor.name,
    purpose: 'Course selection',
    meeting_format: 'online',
    status: 'completed',
    cancellation_reason: '',
    slot: 102,
    slot_details: {
      id: 102,
      date: dateFromToday(-21),
      start_time: '09:00:00',
      end_time: '09:30:00',
    },
  },
];