import {
  demoAdvisor,
  demoSlots,
  demoAppointments,
} from './demoData';

export const demoLecturer = {
  ...demoAdvisor,
  role: 'lecturer',
};

export const lecturerSlots = demoSlots.map(
  (slot) => ({
    ...slot,
    meeting_format: 'online',
    lecturer: demoLecturer.id,
  })
);

const studentNames = [
  'Aina Rahman',
  'Amir Hassan',
  'Siti Lim',
];

export const lecturerAppointments =
  demoAppointments.map((appointment, index) => ({
    ...appointment,
    student_name: studentNames[index],
  }));